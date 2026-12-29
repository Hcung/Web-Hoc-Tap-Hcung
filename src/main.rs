//! exam-server — a study platform with silent proctoring.
//!
//! Run:  `exam-server` (uses ./data/exam.db and ./data/bank.json)
//! Env:  `EXAM_PORT`, `EXAM_DATA`, `EXAM_STATIC`, `RUST_LOG`
//!
//! ## Request path
//!
//! ```text
//! client ──> rate limit (per device) ──> auth cookie ──> handler
//!                                                     ├── bank (memory)
//!                                                     └── sqlite (WAL pool)
//! ```

mod api;
mod arena;
mod auth;
mod compare;
mod db;
mod english;
mod exams;
mod gemini;
mod mastery;
mod path;
mod proctor;
mod rules;
mod state;

use axum::http::StatusCode;
use axum::response::IntoResponse;
use std::path::PathBuf;
use tower_http::compression::CompressionLayer;
use tower_http::services::{ServeDir, ServeFile};
use tower_http::trace::TraceLayer;

pub use state::AppState;

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "exam_server=info,tower_http=warn".into()),
        )
        .init();

    let data_dir = PathBuf::from(env_or("EXAM_DATA", "data"));
    let static_dir = PathBuf::from(env_or("EXAM_STATIC", "web"));
    let port: u16 = env_or("EXAM_PORT", "8787").parse().unwrap_or(8787);

    let db_path = data_dir.join("exam.db");
    let bank_path = data_dir.join("bank.json");

    if !bank_path.is_file() {
        anyhow::bail!(
            "không thấy ngân hàng câu hỏi tại {} — chép bank.json vào thư mục data/",
            bank_path.display()
        );
    }

    let pool = db::init(&db_path)?;
    let english = english::English::load(
        &data_dir.join("vocab.json"),
        &data_dir.join("grammar.json"),
    )?;
    tracing::info!(
        "english: {} từ vựng, {} câu ngữ pháp",
        english.vocab_len(),
        english.grammar_len()
    );
    let app_state = AppState::load(pool, &bank_path)?.with_english(std::sync::Arc::new(english));

    let exams = exams::Exams::load(&data_dir.join("exam.json"))?;
    tracing::info!(
        "đề thi: {} đề, {} câu",
        exams.len(),
        exams.question_total()
    );
    let app_state = app_state.with_exams(std::sync::Arc::new(exams));

    tracing::info!(
        "bank {} câu, db {}, cổng {}",
        app_state.bank_size(),
        db_path.display(),
        port
    );

    seed_admin(&app_state);
    seed_events(&app_state);
    seed_tiers(&app_state);

    let index = static_dir.join("index.html");
    let serve = ServeDir::new(&static_dir).not_found_service(ServeFile::new(&index));

    let app = axum::Router::new()
        .merge(api::router(app_state.clone()))
        .fallback_service(serve)
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .layer(axum::middleware::from_fn_with_state(
            app_state.clone(),
            maintenance_gate,
        ));

    let addr = std::net::SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("nghe tại http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

/// When maintenance is on, every `/api` call except meta, health, auth and admin gets a
/// 503 carrying the operator's message. The static site still loads, so the page can
/// render that message full-screen.
async fn maintenance_gate(
    axum::extract::State(st): axum::extract::State<AppState>,
    req: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    let path = req.uri().path().to_string();
    let exempt = path.starts_with("/api/meta")
        || path.starts_with("/api/health")
        || path.starts_with("/api/auth")
        || path.starts_with("/api/admin");
    if path.starts_with("/api") && !exempt && db::setting(&st.db, "maintenance") == "1" {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            axum::Json(serde_json::json!({
                "maintenance": true,
                "title": db::setting(&st.db, "maintenance_title"),
                "body": db::setting(&st.db, "maintenance_body"),
            })),
        )
            .into_response();
    }
    next.run(req).await
}

/// A fresh database has no admin. Create one with a random password and print it once.
/// Printing a password is normally wrong; the alternative here is an admin panel with
/// no way in and no recovery path.
fn seed_admin(st: &AppState) {
    let Ok(conn) = st.db.get() else { return };
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM users WHERE role = 'admin'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if count > 0 {
        return;
    }
    let pw = auth::new_id();
    let Ok(hash) = auth::hash_password(&pw) else { return };
    let uid = auth::new_id();
    let now = chrono::Utc::now().to_rfc3339();
    let ok = conn
        .execute(
            "INSERT INTO users(id, username, pass_hash, display_name, avatar, role,
                               created_at, last_seen)
             VALUES (?1, 'admin', ?2, 'Quản trị', 'crown', 'admin', ?3, ?3)",
            rusqlite::params![uid, hash, now],
        )
        .is_ok();
    if ok {
        tracing::warn!("admin mới — đăng nhập: admin / {pw}");
        tracing::warn!("đổi mật khẩu này ngay sau lần đăng nhập đầu tiên");
    }
}

/// Copy each paper's tier into SQLite, once.
///
/// The unlock check is a SQL query because it runs for every paper-list request; the tier
/// itself lives in `exam.json`, which is loaded into memory. Seeding bridges the two
/// without making the exam corpus depend on the database.
fn seed_tiers(st: &AppState) {
    let Ok(conn) = st.db.get() else { return };
    let existing: i64 = conn
        .query_row("SELECT COUNT(*) FROM paper_tiers", [], |r| r.get(0))
        .unwrap_or(0);
    if existing >= st.exams.len() as i64 {
        return;
    }

    let mut written = 0usize;
    for i in 0..st.exams.len() {
        // `list` is the only public iteration; it returns metadata, which carries the tier
        if let Some(meta) = st.exams.meta_at(i) {
            if conn
                .execute(
                    "INSERT INTO paper_tiers(paper_id, tier) VALUES (?1, ?2)
                     ON CONFLICT(paper_id) DO UPDATE SET tier = excluded.tier",
                    rusqlite::params![meta.0, meta.1],
                )
                .is_ok()
            {
                written += 1;
            }
        }
    }
    tracing::info!("seed {written} paper tiers");
}

/// The brief asks for 1–2 events every day. A brand-new database has none, so the
/// learner opens the Event tab and finds it empty on the one day curiosity is highest.
/// Seeding two is not inventing engagement: it is making the feature the operator
/// already asked for exist on day one.
fn seed_events(st: &AppState) {
    let Ok(conn) = st.db.get() else { return };
    let today = mastery::today_key();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM daily_events WHERE day = ?1",
            rusqlite::params![today],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if count > 0 {
        return;
    }

    let now = chrono::Utc::now().to_rfc3339();
    let day_start = format!("{today}T00:00:00Z");
    let day_end = format!("{today}T23:59:59Z");

    let seeds: [(&str, &str, Option<&str>, i64); 2] = [
        (
            "Khởi động ngày mới",
            "Trả lời đúng 5 câu bất kỳ để nhận thưởng khởi động. Mỗi ngày một lần.",
            None,
            25i64,
        ),
        (
            "Thử thách chuỗi",
            "Giữ chuỗi đúng liên tiếp trong hôm nay. Nhận thưởng một lần, cộng vào bảng tuần.",
            None,
            40i64,
        ),
    ];

    for (title, body, subject, bonus) in seeds {
        let eid = auth::new_id();
        let _ = conn.execute(
            "INSERT INTO daily_events(id, day, title, body, subject, bonus,
                                      starts_at, ends_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            rusqlite::params![eid, today, title, body, subject, bonus, day_start, day_end, now],
        );
    }
    tracing::info!("seed 2 event cho ngày {today}");
}
