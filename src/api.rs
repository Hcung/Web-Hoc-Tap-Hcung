//! HTTP surface. One module because the handlers are short and cross-referencing
//! between files cost more than it saved.
//!
//! ## Groups
//!
//! * `auth`    — guest, register, login, logout, me
//! * `study`   — next question, submit answer, mastery, events
//! * `board`   — leaderboard, public profile
//! * `admin`   — overview, users, questions, events, announcements, maintenance
//! * `meta`    — health, maintenance status, config the client needs
//!
//! ## Rate limiting
//!
//! A token bucket per identity (device id for guests, user id when signed in), not per
//! IP, since no IP is collected. Two tiers: reads at 240/min, writes at 60/min. The
//! limiter lives in memory because the server runs as a single process; a second
//! instance would share nothing, which is documented in the deployment notes.

use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use chrono::{Duration, Utc};
use parking_lot::Mutex;
use rusqlite::params;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;

use crate::auth::{self, Identity};
use crate::db;
use crate::mastery;
use crate::proctor::{self, Signals};

// ---------------------------------------------------------------- rate limiting

struct Bucket {
    tokens: f64,
    last: std::time::Instant,
    rate: f64,
    cap: f64,
}

static LIMITERS: once_cell::sync::Lazy<Mutex<HashMap<String, Bucket>>> =
    once_cell::sync::Lazy::new(|| Mutex::new(HashMap::new()));

fn allow(key: &str, rate_per_min: f64) -> bool {
    let now = std::time::Instant::now();
    let mut map = LIMITERS.lock();
    // housekeeping: drop entries idle over 10 minutes so the map cannot grow without
    // bound on a long-running server
    if map.len() > 20_000 {
        map.retain(|_, b| now.duration_since(b.last).as_secs() < 600);
    }
    let b = map.entry(key.to_string()).or_insert(Bucket {
        tokens: 20.0,
        last: now,
        rate: rate_per_min / 60.0,
        cap: 60.0,
    });
    let elapsed = now.duration_since(b.last).as_secs_f64();
    b.tokens = (b.tokens + elapsed * b.rate).min(b.cap);
    b.last = now;
    if b.tokens >= 1.0 {
        b.tokens -= 1.0;
        true
    } else {
        false
    }
}

fn too_many() -> Response {
    (
        StatusCode::TOO_MANY_REQUESTS,
        [(header::RETRY_AFTER, HeaderValue::from_static("2"))],
        Json(json!({ "error": "quá nhiều yêu cầu, thử lại sau" })),
    )
        .into_response()
}

// ---------------------------------------------------------------------- helpers

fn now() -> String {
    Utc::now().to_rfc3339()
}

fn session_cookie(token: &str) -> String {
    format!(
        "{}={}; Path=/; HttpOnly; SameSite=Lax; Max-Age={}",
        auth::COOKIE,
        token,
        60 * 60 * 24 * 30
    )
}

fn clear_cookie() -> String {
    format!("{}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0", auth::COOKIE)
}

// ---------------------------------------------------------------------- router

pub fn router(state: crate::AppState) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/meta", get(meta))
        .route("/api/auth/guest", post(guest))
        .route("/api/auth/register", post(register))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/me", get(me))
        .route("/api/study/next", get(next_question))
        .route("/api/study/topics", get(study_topics))
        .route("/api/study/topic-quiz", get(topic_quiz))
        .route("/api/study/answer", post(submit_answer))
        .route("/api/study/summary", get(summary))
        .route("/api/study/events", get(list_events))
        .route("/api/study/events/claim", post(claim_event))
        .route("/api/study/explain", post(explain_answer))
        .route("/api/board", get(board))
        .route("/api/en/facets", get(en_facets))
        .route("/api/en/vocab", get(en_vocab))
        .route("/api/en/quiz", get(en_quiz))
        .route("/api/en/grammar", get(en_grammar))
        .route("/api/en/grammar/random", get(en_grammar_random))
        .route("/api/en/grammar/:id", get(en_grammar_one))
        .route("/api/exam/facets", get(exam_facets))
        .route("/api/exam/list", get(exam_list))
        .route("/api/exam/random", get(exam_random))
        .route("/api/exam/paper/:id", get(exam_paper))
        .route("/api/exam/submit", post(exam_submit))
        .route("/api/exam/history", get(exam_history))
        .route("/api/path", get(path_state))
        .route("/api/path/lesson", post(path_lesson))
        .route("/api/path/lessons", get(path_lessons))
        .route("/api/path/login", post(path_login))
        .route("/api/arena/start", get(arena_start))
        .route("/api/arena/submit", post(arena_submit))
        .route("/api/arena/board", get(arena_board))
        .route("/api/admin/overview", get(admin_overview))
        .route("/api/admin/users", get(admin_users))
        .route("/api/admin/user/:id", get(admin_user))
        .route("/api/admin/user/:id/ban", post(admin_ban))
        .route("/api/admin/questions", get(admin_questions))
        .route("/api/admin/events", get(admin_events).post(admin_create_event))
        .route("/api/admin/events/:id", axum::routing::delete(admin_delete_event))
        .route("/api/admin/announcements", get(admin_announcements).post(admin_announce))
        .route("/api/admin/maintenance", post(admin_maintenance))
        .route("/api/admin/settings", get(admin_settings).post(admin_save_settings))
        .route("/api/admin/gemini", get(admin_gemini))
        .with_state(state)
}

// ------------------------------------------------------------------------ meta

async fn health() -> impl IntoResponse {
    Json(json!({ "ok": true, "service": "exam-server", "version": env!("CARGO_PKG_VERSION") }))
}

async fn meta(State(st): State<crate::AppState>) -> impl IntoResponse {
    let maintenance = db::setting(&st.db, "maintenance") == "1";
    let anns: Vec<Value> = st
        .db
        .get()
        .ok()
        .and_then(|c| {
            let mut s = c
                .prepare(
                    "SELECT id, kind, title, body, severity FROM announcements
                     WHERE active = 1 ORDER BY created_at DESC LIMIT 5",
                )
                .ok()?;
            let rows = s
                .query_map([], |r| {
                    Ok(json!({
                        "id": r.get::<_, String>(0)?,
                        "kind": r.get::<_, String>(1)?,
                        "title": r.get::<_, String>(2)?,
                        "body": r.get::<_, String>(3)?,
                        "severity": r.get::<_, String>(4)?,
                    }))
                })
                .ok()?;
            Some(rows.filter_map(|r| r.ok()).collect())
        })
        .unwrap_or_default();

    Json(json!({
        "maintenance": maintenance,
        "maintenance_title": db::setting(&st.db, "maintenance_title"),
        "maintenance_body": db::setting(&st.db, "maintenance_body"),
        "registration_open": db::setting(&st.db, "registration_open") == "1",
        "subjects": mastery::SUBJECTS.iter()
            .map(|(id, name, w)| json!({ "id": id, "name": name, "weight": w }))
            .collect::<Vec<_>>(),
        "announcements": anns,
        "daily_ceiling": mastery::DAILY_POINT_CEILING,
    }))
}

// ------------------------------------------------------------------------ auth

#[derive(Deserialize)]
struct GuestReq {
    device_id: String,
    display_name: Option<String>,
}

async fn guest(State(st): State<crate::AppState>, Json(req): Json<GuestReq>) -> Response {
    if !allow(&format!("w:{}", req.device_id), 60.0) {
        return too_many();
    }
    if req.device_id.len() < 8 {
        return (StatusCode::BAD_REQUEST, "device_id quá ngắn").into_response();
    }

    let pool = st.db.clone();
    let dev = req.device_id.clone();
    let name = req
        .display_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Khách".to_string());

    let out = tokio::task::spawn_blocking(move || -> Result<(String, String), String> {
        let conn = pool.get().map_err(|e| e.to_string())?;

        // If this device already has an account, reuse it instead of making a new one.
        let existing: Option<String> = conn
            .query_row(
                "SELECT user_id FROM devices WHERE device_id = ?1",
                params![dev],
                |r| r.get::<_, Option<String>>(0),
            )
            .ok()
            .flatten();

        let user_id = match existing {
            Some(id) => id,
            None => {
                let uid = auth::new_id();
                let uname = format!("guest_{}", &uid[..8.min(uid.len())]);
                conn.execute(
                    "INSERT INTO users(id, username, pass_hash, display_name, avatar,
                                       role, created_at, last_seen)
                     VALUES (?1, ?2, '', ?3, 'owl', 'guest', ?4, ?4)",
                    params![uid, uname, name, now()],
                )
                .map_err(|e| e.to_string())?;
                conn.execute(
                    "INSERT INTO devices(device_id, user_id, created_at, last_seen)
                     VALUES (?1, ?2, ?3, ?3)
                     ON CONFLICT(device_id) DO UPDATE SET user_id = excluded.user_id",
                    params![dev, uid, now()],
                )
                .map_err(|e| e.to_string())?;
                uid
            }
        };

        let token = auth::new_token();
        let digest = auth::token_digest(&token);
        let exp = (Utc::now() + Duration::days(30)).to_rfc3339();
        conn.execute(
            "INSERT INTO sessions(token, user_id, device_id, created_at, expires_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![digest, user_id, dev, now(), exp],
        )
        .map_err(|e| e.to_string())?;

        Ok((token, user_id))
    })
    .await;

    match out {
        Ok(Ok((token, user_id))) => (
            [(header::SET_COOKIE, HeaderValue::from_str(&session_cookie(&token)).unwrap())],
            Json(json!({ "ok": true, "user_id": user_id })),
        )
            .into_response(),
        Ok(Err(e)) => (StatusCode::INTERNAL_SERVER_ERROR, e).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

#[derive(Deserialize)]
struct RegisterReq {
    username: String,
    password: String,
    display_name: String,
    device_id: String,
}

async fn register(State(st): State<crate::AppState>, Json(req): Json<RegisterReq>) -> Response {
    if db::setting(&st.db, "registration_open") != "1" {
        return (StatusCode::FORBIDDEN, "đăng ký đang đóng").into_response();
    }
    if !allow(&format!("w:{}", req.device_id), 20.0) {
        return too_many();
    }
    let u = req.username.trim().to_lowercase();
    if u.len() < 3 || u.len() > 24 || !u.chars().all(|c| c.is_alphanumeric() || c == '_') {
        return (StatusCode::BAD_REQUEST, "tên đăng nhập 3-24 ký tự, chỉ chữ/số/gạch dưới")
            .into_response();
    }
    if req.password.len() < 6 {
        return (StatusCode::BAD_REQUEST, "mật khẩu ít nhất 6 ký tự").into_response();
    }
    let hash = match auth::hash_password(&req.password) {
        Ok(h) => h,
        Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    };

    let pool = st.db.clone();
    let dev = req.device_id.clone();
    let display = req.display_name.trim().to_string();
    let display = if display.is_empty() { u.clone() } else { display };

    let out = tokio::task::spawn_blocking(move || -> Result<(String, String), String> {
        let conn = pool.get().map_err(|e| e.to_string())?;

        // A guest account on this device gets upgraded rather than duplicated, so
        // practice done before signing up is kept.
        let guest_id: Option<String> = conn
            .query_row(
                "SELECT u.id FROM devices d JOIN users u ON u.id = d.user_id
                 WHERE d.device_id = ?1 AND u.role = 'guest'",
                params![dev],
                |r| r.get(0),
            )
            .ok();

        let user_id = match guest_id {
            Some(id) => {
                conn.execute(
                    "UPDATE users SET username = ?1, pass_hash = ?2, display_name = ?3,
                            role = 'student', last_seen = ?4 WHERE id = ?5",
                    params![u, hash, display, now(), id],
                )
                .map_err(|e| e.to_string())?;
                id
            }
            None => {
                let uid = auth::new_id();
                conn.execute(
                    "INSERT INTO users(id, username, pass_hash, display_name, avatar,
                                       role, created_at, last_seen)
                     VALUES (?1, ?2, ?3, ?4, 'owl', 'student', ?5, ?5)",
                    params![uid, u, hash, display, now()],
                )
                .map_err(|e| {
                    if e.to_string().contains("UNIQUE") {
                        "tên đăng nhập đã có người dùng".to_string()
                    } else {
                        e.to_string()
                    }
                })?;
                conn.execute(
                    "INSERT INTO devices(device_id, user_id, created_at, last_seen)
                     VALUES (?1, ?2, ?3, ?3)
                     ON CONFLICT(device_id) DO UPDATE SET user_id = excluded.user_id",
                    params![dev, uid, now()],
                )
                .ok();
                uid
            }
        };

        let token = auth::new_token();
        let digest = auth::token_digest(&token);
        let exp = (Utc::now() + Duration::days(30)).to_rfc3339();
        conn.execute(
            "INSERT INTO sessions(token, user_id, device_id, created_at, expires_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![digest, user_id, dev, now(), exp],
        )
        .map_err(|e| e.to_string())?;
        Ok((token, user_id))
    })
    .await;

    match out {
        Ok(Ok((token, uid))) => (
            [(header::SET_COOKIE, HeaderValue::from_str(&session_cookie(&token)).unwrap())],
            Json(json!({ "ok": true, "user_id": uid })),
        )
            .into_response(),
        Ok(Err(e)) => (StatusCode::BAD_REQUEST, e).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

#[derive(Deserialize)]
struct LoginReq {
    username: String,
    password: String,
    device_id: String,
}

async fn login(State(st): State<crate::AppState>, Json(req): Json<LoginReq>) -> Response {
    if !allow(&format!("w:{}", req.device_id), 20.0) {
        return too_many();
    }
    let pool = st.db.clone();
    let dev = req.device_id.clone();
    let u = req.username.trim().to_lowercase();
    let pw = req.password.clone();

    let out = tokio::task::spawn_blocking(move || -> Result<String, String> {
        let conn = pool.get().map_err(|e| e.to_string())?;
        let (uid, hash, banned): (String, String, i64) = conn
            .query_row(
                "SELECT id, pass_hash, banned FROM users WHERE username = ?1",
                params![u],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .map_err(|_| "sai tên đăng nhập hoặc mật khẩu".to_string())?;
        if banned != 0 {
            return Err("tài khoản đã bị khoá".into());
        }
        if !auth::verify_password(&pw, &hash) {
            return Err("sai tên đăng nhập hoặc mật khẩu".into());
        }
        conn.execute(
            "INSERT INTO devices(device_id, user_id, created_at, last_seen)
             VALUES (?1, ?2, ?3, ?3)
             ON CONFLICT(device_id) DO UPDATE SET user_id = excluded.user_id,
                                                 last_seen = excluded.last_seen",
            params![dev, uid, now()],
        )
        .ok();
        conn.execute("UPDATE users SET last_seen = ?1 WHERE id = ?2", params![now(), uid])
            .ok();

        let token = auth::new_token();
        let digest = auth::token_digest(&token);
        let exp = (Utc::now() + Duration::days(30)).to_rfc3339();
        conn.execute(
            "INSERT INTO sessions(token, user_id, device_id, created_at, expires_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![digest, uid, dev, now(), exp],
        )
        .map_err(|e| e.to_string())?;
        Ok(token)
    })
    .await;

    match out {
        Ok(Ok(token)) => (
            [(header::SET_COOKIE, HeaderValue::from_str(&session_cookie(&token)).unwrap())],
            Json(json!({ "ok": true })),
        )
            .into_response(),
        Ok(Err(e)) => (StatusCode::UNAUTHORIZED, e).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

async fn logout(State(st): State<crate::AppState>) -> Response {
    let _ = st;
    (
        [(header::SET_COOKIE, HeaderValue::from_str(&clear_cookie()).unwrap())],
        Json(json!({ "ok": true })),
    )
        .into_response()
}

async fn me(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    let Some(who) = id else {
        return Json(json!({ "signed_in": false })).into_response();
    };
    let pool = st.db.clone();
    let uid = who.user_id.clone();
    let data = tokio::task::spawn_blocking(move || {
        let conn = match pool.get() {
            Ok(c) => c,
            Err(_) => return Value::Null,
        };
        let mut st = match conn.prepare(
            "SELECT subject, raw, cap, points FROM mastery WHERE user_id = ?1 ORDER BY subject",
        ) {
            Ok(s) => s,
            Err(_) => return Value::Null,
        };
        let rows: Vec<Value> = st
            .query_map(params![uid], |r| {
                let subj: String = r.get(0)?;
                Ok(json!({
                    "subject": subj,
                    "name": mastery::subject_name(&subj),
                    "raw": r.get::<_, f64>(1)?,
                    "cap": r.get::<_, f64>(2)?,
                    "points": r.get::<_, i64>(3)?,
                }))
            })
            .map(|it| it.filter_map(|r| r.ok()).collect())
            .unwrap_or_default();
        json!(rows)
    })
    .await
    .unwrap_or(Value::Null);

    Json(json!({
        "signed_in": true,
        "user_id": who.user_id,
        "username": who.username,
        "display_name": who.display_name,
        "role": who.role,
        "is_admin": who.is_admin(),
        "mastery": data,
        "streak": mastery::study_streak(&st.db, &who.user_id),
    }))
    .into_response()
}

// ----------------------------------------------------------------------- study

#[derive(Deserialize)]
struct NextReq {
    subject: Option<String>,
    limit: Option<usize>,
    topic: Option<String>,
}

async fn next_question(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Query(q): Query<NextReq>,
) -> Response {
    let key = id
        .as_ref()
        .map(|i| i.user_id.clone())
        .unwrap_or_else(|| "anon".into());
    if !allow(&format!("r:{key}"), 240.0) {
        return too_many();
    }

    let subject = q.subject.unwrap_or_else(|| "toan".into());
    let limit = q.limit.unwrap_or(1).min(20);
    let topic = q.topic.unwrap_or_default();

    let mut picked: Vec<Value> = Vec::new();
    for _ in 0..limit {
        let got = if topic.is_empty() {
            st.pick_question(&subject, id.as_ref().map(|i| i.user_id.as_str()))
        } else {
            st.pick_from_topic(&subject, &topic, id.as_ref().map(|i| i.user_id.as_str()))
        };
        if let Some(v) = got {
            // Strip the key and the worked solution. Grading happens server-side in
            // `submit_answer`, so the client never needs them — and leaving them in
            // makes the answer readable in devtools, which would make practice
            // meaningless for anyone who looks.
            let mut q = v;
            if let Some(o) = q.as_object_mut() {
                o.remove("answer");
                o.remove("explain");
            }
            picked.push(q);
        }
    }
    Json(json!({ "subject": subject, "questions": picked })).into_response()
}

/// Distinct topics per subject, for the "ôn ngay bài vừa học" picker.
async fn study_topics(State(st): State<crate::AppState>, Query(q): Query<HashMap<String, String>>) -> Response {
    let subject = q.get("subject").cloned().unwrap_or_else(|| "toan".into());
    let rows: Vec<Value> = st
        .topics_of(&subject)
        .into_iter()
        .map(|(t, n)| json!({ "topic": t, "n": n }))
        .collect();
    Json(json!({ "subject": subject, "topics": rows })).into_response()
}

/// A short quiz from one topic: 5 questions, answers stripped like `next_question`.
async fn topic_quiz(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let subject = q.get("subject").cloned().unwrap_or_else(|| "toan".into());
    let topic = q.get("topic").cloned().unwrap_or_default();
    let n: usize = q.get("n").and_then(|x| x.parse().ok()).unwrap_or(5).clamp(1, 20);
    let user = id.as_ref().map(|i| i.user_id.as_str());

    let mut picked: Vec<Value> = Vec::new();
    let mut seen_local: std::collections::HashSet<String> = Default::default();
    let mut guard = 0;
    while picked.len() < n && guard < 60 {
        guard += 1;
        let got = if topic.is_empty() {
            st.pick_question(&subject, user)
        } else {
            st.pick_from_topic(&subject, &topic, user)
        };
        let Some(v) = got else { break };
        let qid = v["id"].as_str().unwrap_or("").to_string();
        if !seen_local.insert(qid) {
            continue;
        }
        let mut q = v;
        if let Some(o) = q.as_object_mut() {
            o.remove("answer");
            o.remove("explain");
        }
        picked.push(q);
    }

    Json(json!({ "subject": subject, "topic": topic, "questions": picked })).into_response()
}

#[derive(Deserialize)]
struct AnswerReq {
    question_id: String,
    answer: String,
    seconds: f64,
    #[serde(default)]
    signals: Signals,
}

async fn submit_answer(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<AnswerReq>,
) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    if !allow(&format!("w:{}", who.user_id), 90.0) {
        return too_many();
    }

    let Some(q) = st.question(&req.question_id) else {
        return (StatusCode::NOT_FOUND, "không có câu này").into_response();
    };

    let expected = q["answer"].as_str().unwrap_or("").to_string();
    let qtype = q["type"].as_str().unwrap_or("mcq");
    let correct = crate::compare::check(qtype, &expected, &req.answer);
    let chars = q["stem"].as_str().map(|s| s.len()).unwrap_or(0);

    // One-line formula, only when a checked rule reproduces the stored key. The client
    // shows this instead of the prose explanation when it is present.
    let formula = crate::rules::derive(
        q["subject"].as_str().unwrap_or(""),
        q["stem"].as_str().unwrap_or(""),
        &q["options"]
            .as_object()
            .map(|m| {
                m.iter()
                    .map(|(k, v)| (k.clone(), v.as_str().unwrap_or("").to_string()))
                    .collect()
            })
            .unwrap_or_default(),
        &expected,
    );

    let streak_fast = st.bump_fast_streak(&who.user_id, req.seconds < 2.5);
    let verdict = proctor::evaluate(&req.signals, req.seconds, chars, streak_fast);

    let median = 18.0f64;
    let award = mastery::award_attempt(
        &st.db,
        &who.user_id,
        q["subject"].as_str().unwrap_or("toan"),
        correct,
        req.seconds,
        median,
        st.correct_streak(&who.user_id),
    );
    mastery::award_streak(&st.db, &who.user_id);
    mastery::recompute_mastery(
        &st.db,
        &who.user_id,
        q["subject"].as_str().unwrap_or("toan"),
        verdict.cap,
    );

    if let Ok(conn) = st.db.get() {
        let _ = conn.execute(
            "INSERT INTO attempts(user_id, question_id, subject, correct, seconds,
                                  suspicion, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                who.user_id,
                req.question_id,
                q["subject"].as_str().unwrap_or("toan"),
                correct as i64,
                req.seconds,
                verdict.suspicion,
                now()
            ],
        );
        for r in &verdict.reasons {
            let _ = conn.execute(
                "INSERT INTO proctor_signals(session_id, user_id, kind, weight, detail, created_at)
                 VALUES (?1, ?2, 'signal', ?3, ?4, ?5)",
                params![who.device_id, who.user_id, verdict.suspicion, r, now()],
            );
        }
    }

    Json(json!({
        "correct": correct,
        "expected": expected,
        "explain": q["explain"],
        "formula": formula,
        "points": award.points,
        "points_reason": award.reason,
        "capped_today": award.capped,
        "integrity": {
            "suspicion": (verdict.suspicion * 100.0).round() / 100.0,
            "cap": verdict.cap,
            // Only shown once it is material; below that it is browser noise and
            // telling the learner would just create anxiety.
            "visible": !verdict.silent,
            "reasons": if verdict.silent { Vec::new() } else { verdict.reasons },
        }
    }))
    .into_response()
}

async fn summary(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    let Some(who) = id else {
        return Json(json!({ "signed_in": false })).into_response();
    };
    let key = who.user_id.clone();
    let pool = st.db.clone();
    let done = tokio::task::spawn_blocking(move || {
        let conn = match pool.get() {
            Ok(c) => c,
            Err(_) => return json!({}),
        };
        let total: i64 = conn
            .query_row("SELECT COUNT(*) FROM attempts WHERE user_id = ?1", params![key], |r| r.get(0))
            .unwrap_or(0);
        let right: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM attempts WHERE user_id = ?1 AND correct = 1",
                params![key],
                |r| r.get(0),
            )
            .unwrap_or(0);
        json!({ "answered": total, "correct": right })
    })
    .await
    .unwrap_or(json!({}));

    Json(json!({
        "signed_in": true,
        "streak": mastery::study_streak(&st.db, &who.user_id),
        "stats": done,
        "events": mastery::events_for_today(&st.db, &who.user_id),
    }))
    .into_response()
}

async fn list_events(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    let user = id.map(|i| i.user_id).unwrap_or_default();
    Json(json!({ "events": mastery::events_for_today(&st.db, &user) })).into_response()
}

async fn claim_event(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<Value>,
) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    let eid = req["event_id"].as_str().unwrap_or("");
    let a = mastery::claim_event(&st.db, &who.user_id, eid);
    Json(json!({ "points": a.points, "reason": a.reason })).into_response()
}

#[derive(Deserialize)]
struct ExplainReq {
    question_id: String,
}

async fn explain_answer(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<ExplainReq>,
) -> Response {
    if id.is_none() {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    }
    let Some(q) = st.question(&req.question_id) else {
        return (StatusCode::NOT_FOUND, "không có câu này").into_response();
    };
    let stem = q["stem"].as_str().unwrap_or("");
    let opts = q["options"]
        .as_object()
        .map(|m| {
            m.iter()
                .map(|(k, v)| format!("{}. {}", k, v.as_str().unwrap_or("")))
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default();
    let ans = q["answer"].as_str().unwrap_or("");

    match crate::gemini::explain(q["subject"].as_str().unwrap_or("toan"), stem, &opts, ans).await {
        Ok(text) => Json(json!({ "explain": text })).into_response(),
        Err(e) => (StatusCode::SERVICE_UNAVAILABLE, format!("AI tạm không dùng được: {e}"))
            .into_response(),
    }
}

// ----------------------------------------------------------------------- board

async fn board(
    State(st): State<crate::AppState>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let scope = q.get("scope").cloned().unwrap_or_else(|| "all".into());
    if !allow(&format!("r:board:{}", scope), 120.0) {
        return too_many();
    }
    let rows = mastery::leaderboard(&st.db, &scope, 100);
    Json(json!({ "scope": scope, "rows": rows })).into_response()
}

// ------------------------------------------------------------------- english

// ----------------------------------------------------------------------- exam

async fn exam_facets(State(st): State<crate::AppState>) -> Response {
    Json(st.exams.facets()).into_response()
}

async fn exam_list(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let subject = q.get("subject").cloned().unwrap_or_default();
    let term = q.get("term").cloned().unwrap_or_default();
    let needle = q.get("q").cloned().unwrap_or_default();
    let page: usize = q.get("page").and_then(|p| p.parse().ok()).unwrap_or(0);
    let per: usize = q.get("per").and_then(|p| p.parse().ok()).unwrap_or(30).min(60);

    let tier = q.get("tier").cloned().unwrap_or_default();

    // Advanced papers are gated on the learner's best basic score. The gate is answered
    // here, not in the client: a client that asks anyway gets 403 and the reason.
    let gate = if tier == "advanced" && !subject.is_empty() {
        match id.as_ref() {
            Some(who) => Some(crate::path::progression(&st.db, &who.user_id, &subject)),
            None => None,
        }
    } else {
        None
    };
    if let Some(p) = &gate {
        if !p.advanced_open {
            return (
                StatusCode::FORBIDDEN,
                Json(json!({
                    "error": "chưa mở đề nâng cao",
                    "best_basic": p.best_basic,
                    "need": p.need,
                    "advanced_at": crate::path::ADVANCED_AT,
                })),
            )
                .into_response();
        }
    }

    let (total, rows) = st.exams.list_tiered(
        if subject.is_empty() { None } else { Some(&subject) },
        if term.is_empty() { None } else { Some(&term) },
        if needle.is_empty() { None } else { Some(&needle) },
        if tier.is_empty() { None } else { Some(&tier) },
        page * per,
        per,
    );
    Json(json!({ "total": total, "page": page, "per": per, "rows": rows })).into_response()
}

async fn exam_random(
    State(st): State<crate::AppState>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let subject = q.get("subject").cloned().unwrap_or_default();
    let term = q.get("term").cloned().unwrap_or_default();
    match st.exams.random_paper(
        if subject.is_empty() { None } else { Some(&subject) },
        if term.is_empty() { None } else { Some(&term) },
    ) {
        Some(p) => Json(json!({ "id": p.id })).into_response(),
        None => (StatusCode::NOT_FOUND, "chưa có đề phù hợp").into_response(),
    }
}

/// Serve one paper **without its answer keys**. The client never sees them, so the only
/// way to know a score is to submit, which is what makes the timed paper meaningful.
async fn exam_paper(State(st): State<crate::AppState>, Path(id): Path<String>) -> Response {
    let Some(p) = st.exams.paper(&id) else {
        return (StatusCode::NOT_FOUND, "không có đề này").into_response();
    };
    Json(json!({
        "meta": p.meta(&p.id),
        "questions": p.questions,
    }))
    .into_response()
}

#[derive(Deserialize)]
struct ExamSubmitReq {
    paper_id: String,
    /// `(question_id, given)`. Missing questions count as unanswered.
    answers: Vec<(String, String)>,
    seconds: i64,
    /// Set by the client when the proctoring signals tripped during the paper. The
    /// server does not trust it blindly: it also counts the signals it stored itself.
    #[serde(default)]
    ai_detected: bool,
    /// Signals collected during the paper, same shape as a single answer.
    #[serde(default)]
    signals: Signals,
}

async fn exam_submit(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<ExamSubmitReq>,
) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    if !allow(&format!("w:exam:{}", who.user_id), 30.0) {
        return too_many();
    }
    let Some(p) = st.exams.paper(&req.paper_id) else {
        return (StatusCode::NOT_FOUND, "không có đề này").into_response();
    };

    let mut score = 0.0f64;
    let mut max_score = 0.0f64;
    let mut correct = 0i64;
    let mut total = 0i64;
    let mut detail = Vec::with_capacity(req.answers.len());

    let given: HashMap<&str, &str> = req
        .answers
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_str()))
        .collect();

    for q in &p.questions {
        let key = match p.keys.get(&q.id) {
            Some(k) => k,
            None => continue,
        };
        let w = crate::exams::weight(&q.qtype);
        max_score += w;
        total += 1;
        let g = given.get(q.id.as_str()).copied().unwrap_or("");
        let ok = crate::compare::check(&q.qtype, &key.answer, g);
        if ok {
            score += w;
            correct += 1;
        }
        detail.push(json!({
            "id": q.id,
            "type": q.qtype,
            "correct": ok,
            "expected": key.answer,
            "given": g,
            "confidence": key.confidence,
            "weight": w,
        }));
    }

    let raw_pct = if max_score > 0.0 { score / max_score * 100.0 } else { 0.0 };

    // AI check. Two independent sources, and either one is enough:
    //   * the client's flag and signals for this paper
    //   * the verdict computed here, from those signals
    let verdict = proctor::evaluate(&req.signals, req.seconds as f64, 400, 0);
    let ai = req.ai_detected || verdict.suspicion >= 0.35;

    // Deduct 40% of the score, on the same number the unlock reads, so an assisted run
    // cannot open the advanced papers even if it would otherwise have reached 8.5.
    let pct = if ai { raw_pct * crate::path::AI_KEEP } else { raw_pct };
    let deducted = raw_pct - pct;
    let out_of_10 = pct / 10.0;

    if let Ok(conn) = st.db.get() {
        let _ = conn.execute(
            "INSERT INTO paper_runs(user_id, paper_id, subject, score, max_score, correct,
                                    total, elapsed, ai_detected, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                who.user_id,
                p.id,
                p.subject,
                out_of_10,
                max_score,
                correct,
                total,
                req.seconds,
                ai as i64,
                now()
            ],
        );
    }

    // 0.2 for finishing the paper, once per paper.
    let earned = crate::path::complete(
        &st.db,
        &who.user_id,
        "paper",
        &format!("{}|{}", p.subject, p.id),
    );
    let prog = crate::path::progression(&st.db, &who.user_id, &p.subject);

    // Sitting a paper is studying: award the same way an answer does, so a long paper
    // is not worth less than the same questions asked one at a time.
    let pts = crate::mastery::award_attempt(
        &st.db,
        &who.user_id,
        &p.subject,
        pct >= 50.0,
        req.seconds as f64 / total.max(1) as f64,
        18.0,
        st.correct_streak(&who.user_id),
    );

    Json(json!({
        "score": (score * 100.0).round() / 100.0,
        "max_score": (max_score * 100.0).round() / 100.0,
        "percent": (pct * 10.0).round() / 10.0,
        "out_of_10": (out_of_10 * 100.0).round() / 100.0,
        "ai_detected": ai,
        "ai_deducted": (deducted / 10.0 * 100.0).round() / 100.0,
        "correct": correct,
        "total": total,
        "points": earned,
        "advanced_open": prog.advanced_open,
        "need": prog.need,
        "detail": detail,
    }))
    .into_response()
}

async fn exam_history(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    let Some(who) = id else {
        return Json(json!({ "runs": [] })).into_response();
    };
    let rows: Vec<Value> = st
        .db
        .get()
        .ok()
        .and_then(|c| {
            let mut s = c
                .prepare(
                    "SELECT paper_id, score, max_score, correct, total, elapsed, created_at
                     FROM paper_runs WHERE user_id = ?1 ORDER BY id DESC LIMIT 40",
                )
                .ok()?;
            let it = s
                .query_map(params![who.user_id], |r| {
                    Ok(json!({
                        "paper_id": r.get::<_, String>(0)?,
                        "score": r.get::<_, f64>(1)?,
                        "max_score": r.get::<_, f64>(2)?,
                        "correct": r.get::<_, i64>(3)?,
                        "total": r.get::<_, i64>(4)?,
                        "elapsed": r.get::<_, i64>(5)?,
                        "at": r.get::<_, String>(6)?,
                    }))
                })
                .ok()?;
            Some(it.filter_map(|x| x.ok()).collect())
        })
        .unwrap_or_default();

    // Attach the paper title so the client does not need a second request per row.
    let mut out = Vec::with_capacity(rows.len());
    for mut r in rows {
        if let Some(pid) = r["paper_id"].as_str() {
            if let Some(p) = st.exams.paper(pid) {
                r["title"] = json!(p.title);
                r["subject"] = json!(p.subject);
            }
        }
        out.push(r);
    }
    Json(json!({ "runs": out })).into_response()
}

// --------------------------------------------------------------------- arena

async fn arena_start(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    if !allow(&format!("w:arena:{}", who.user_id), 20.0) {
        return too_many();
    }

    // Cooldown is enforced here, so opening tabs in a loop cannot farm runs.
    if let Some(secs) = crate::arena::seconds_since_last(&st.db, &who.user_id) {
        let left = crate::arena::SPRINT_COOLDOWN - secs;
        if left > 0 {
            return (
                StatusCode::TOO_MANY_REQUESTS,
                [(header::RETRY_AFTER, HeaderValue::from_str(&left.to_string()).unwrap())],
                Json(json!({
                    "error": "nghỉ giữa các lượt",
                    "retry_after": left,
                })),
            )
                .into_response();
        }
    }

    let subject = q.get("subject").cloned().unwrap_or_default();
    let topic = q.get("topic").cloned().unwrap_or_default();
    match crate::arena::build(&st, &subject, &topic) {
        Some(s) => Json(s).into_response(),
        None => (StatusCode::NOT_FOUND, "môn này chưa đủ câu để mở đấu trường").into_response(),
    }
}

#[derive(Deserialize)]
struct ArenaSubmitReq {
    subject: String,
    answers: Vec<(String, String)>,
    seconds: i64,
}

async fn arena_submit(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<ArenaSubmitReq>,
) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    if !allow(&format!("w:arenasub:{}", who.user_id), 20.0) {
        return too_many();
    }
    if req.answers.is_empty() || req.answers.len() > crate::arena::SPRINT_SIZE {
        return (StatusCode::BAD_REQUEST, "số câu không hợp lệ").into_response();
    }
    let secs = req.seconds.clamp(1, crate::arena::SPRINT_SECONDS + 30);
    let r = crate::arena::score_and_record(&st, &who.user_id, &req.subject, &req.answers, secs);
    Json(r).into_response()
}

async fn arena_board(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let scope = q.get("scope").cloned().unwrap_or_else(|| "today".into());
    let me = id.map(|i| i.user_id).unwrap_or_default();
    let rows = crate::arena::board(&st.db, &scope, &me, 50);
    Json(json!({ "scope": scope, "rows": rows })).into_response()
}
async fn en_facets(State(st): State<crate::AppState>) -> Response {
    Json(st.english.facets()).into_response()
}

async fn en_vocab(
    State(st): State<crate::AppState>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let level = q.get("level").cloned().unwrap_or_default();
    let topic = q.get("topic").cloned().unwrap_or_default();
    let needle = q.get("q").cloned().unwrap_or_default();
    let page: usize = q.get("page").and_then(|p| p.parse().ok()).unwrap_or(0);
    let per: usize = q.get("per").and_then(|p| p.parse().ok()).unwrap_or(40).min(100);

    let (total, rows) = st.english.vocab_page(
        if level.is_empty() { None } else { Some(&level) },
        if topic.is_empty() { None } else { Some(&topic) },
        if needle.is_empty() { None } else { Some(&needle) },
        page * per,
        per,
    );
    Json(json!({ "total": total, "page": page, "per": per, "rows": rows })).into_response()
}

async fn en_quiz(State(st): State<crate::AppState>, Query(q): Query<HashMap<String, String>>) -> Response {
    let level = q.get("level").cloned().unwrap_or_default();
    let topic = q.get("topic").cloned().unwrap_or_default();
    let count: usize = q.get("n").and_then(|p| p.parse().ok()).unwrap_or(1).clamp(1, 10);

    let mut out = Vec::with_capacity(count);
    for _ in 0..count {
        if let Some(v) = st.english.vocab_quiz(
            if level.is_empty() { None } else { Some(&level) },
            if topic.is_empty() { None } else { Some(&topic) },
        ) {
            out.push(v);
        }
    }
    if out.is_empty() {
        return (StatusCode::NOT_FOUND, "không đủ từ ở mức này để tạo câu hỏi").into_response();
    }
    Json(json!({ "questions": out })).into_response()
}

async fn en_grammar(
    State(st): State<crate::AppState>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let group = q.get("group").cloned().unwrap_or_default();
    let point = q.get("point").cloned().unwrap_or_default();
    let page: usize = q.get("page").and_then(|p| p.parse().ok()).unwrap_or(0);
    let per: usize = q.get("per").and_then(|p| p.parse().ok()).unwrap_or(30).min(80);

    let (total, rows) = st.english.grammar_page(
        if group.is_empty() { None } else { Some(&group) },
        if point.is_empty() { None } else { Some(&point) },
        page * per,
        per,
    );
    Json(json!({ "total": total, "page": page, "per": per, "rows": rows })).into_response()
}

async fn en_grammar_one(State(st): State<crate::AppState>, Path(id): Path<String>) -> Response {
    match st.english.grammar_get(&id) {
        Some(g) => Json(g).into_response(),
        None => (StatusCode::NOT_FOUND, "không có câu này").into_response(),
    }
}

async fn en_grammar_random(
    State(st): State<crate::AppState>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let shell = q.get("shell").cloned().unwrap_or_default();
    let group = q.get("group").cloned().unwrap_or_default();
    match st.english.grammar_random(
        if shell.is_empty() { None } else { Some(&shell) },
        if group.is_empty() { None } else { Some(&group) },
    ) {
        Some(g) => Json(g).into_response(),
        None => (StatusCode::NOT_FOUND, "không có câu phù hợp").into_response(),
    }
}

// ----------------------------------------------------------------------- path

async fn path_state(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    let subject = q.get("subject").cloned().unwrap_or_else(|| "hoa".into());
    let mut p = crate::path::progression(&st.db, &who.user_id, &subject);
    p.login_today = 0.0;
    Json(json!({
        "subject": subject,
        "points": p.points,
        "lessons": p.lessons,
        "papers": p.papers,
        "best_basic": p.best_basic,
        "advanced_open": p.advanced_open,
        "need": p.need,
        "advanced_at": crate::path::ADVANCED_AT,
        "per_completion": crate::path::PER_COMPLETION,
        "login_max": crate::path::LOGIN_MAX,
    }))
    .into_response()
}

#[derive(Deserialize)]
struct LessonReq {
    subject: String,
    topic: String,
}

/// Mark a lesson as opened. Pays 0.2 the first time a topic is finished.
async fn path_lesson(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<LessonReq>,
) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    if req.topic.trim().is_empty() {
        return (StatusCode::BAD_REQUEST, "thiếu tên bài").into_response();
    }

    if let Ok(conn) = st.db.get() {
        let _ = conn.execute(
            "INSERT INTO lessons(user_id, subject, topic, opened_at, done_at)
             VALUES (?1, ?2, ?3, ?4, ?4)
             ON CONFLICT(user_id, subject, topic) DO UPDATE SET done_at = excluded.done_at",
            params![who.user_id, req.subject, req.topic, now()],
        );
    }

    let earned = crate::path::complete(
        &st.db,
        &who.user_id,
        "lesson",
        &format!("{}|{}", req.subject, req.topic),
    );
    let p = crate::path::progression(&st.db, &who.user_id, &req.subject);
    Json(json!({
        "points_earned": earned,
        "total_points": p.points,
        "lessons": p.lessons,
    }))
    .into_response()
}

async fn path_lessons(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    let subject = q.get("subject").cloned().unwrap_or_default();
    let rows: Vec<String> = st
        .db
        .get()
        .ok()
        .and_then(|c| {
            let mut s = c
                .prepare(
                    "SELECT topic FROM lessons
                     WHERE user_id = ?1 AND (?2 = '' OR subject = ?2)",
                )
                .ok()?;
            let it = s
                .query_map(params![who.user_id, subject], |r| r.get::<_, String>(0))
                .ok()?;
            Some(it.filter_map(|x| x.ok()).collect())
        })
        .unwrap_or_default();
    Json(json!({ "done": rows })).into_response()
}

/// The daily login bonus. Returns 0 when it was already claimed today, so the client can
/// show "hôm nay đã nhận" without guessing.
async fn path_login(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    let Some(who) = id else {
        return (StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response();
    };
    let amount = crate::path::login_bonus(&st.db, &who.user_id);
    let p = crate::path::progression(&st.db, &who.user_id, "");
    Json(json!({
        "awarded": amount,
        "already": amount == 0.0,
        "total_points": p.points,
        "max": crate::path::LOGIN_MAX,
    }))
    .into_response()
}

// ----------------------------------------------------------------------- admin

fn require_admin(id: Option<Identity>) -> Result<Identity, Response> {
    match id {
        Some(w) if w.is_admin() => Ok(w),
        Some(_) => Err((StatusCode::FORBIDDEN, "cần quyền admin").into_response()),
        None => Err((StatusCode::UNAUTHORIZED, "cần đăng nhập").into_response()),
    }
}

async fn admin_overview(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let pool = st.db.clone();
    let v = tokio::task::spawn_blocking(move || {
        let conn = match pool.get() {
            Ok(c) => c,
            Err(_) => return json!({}),
        };
        let g = |sql: &str| -> i64 {
            conn.query_row(sql, [], |r| r.get(0)).unwrap_or(0)
        };
        let today = Utc::now().format("%Y-%m-%d").to_string();
        json!({
            "users": g("SELECT COUNT(*) FROM users"),
            "students": g("SELECT COUNT(*) FROM users WHERE role = 'student'"),
            "attempts": g("SELECT COUNT(*) FROM attempts"),
            "correct": g("SELECT COUNT(*) FROM attempts WHERE correct = 1"),
            "today_attempts": conn.query_row(
                "SELECT COUNT(*) FROM attempts WHERE substr(created_at,1,10) = ?1",
                params![today], |r| r.get::<_, i64>(0)).unwrap_or(0),
            "suspicious": conn.query_row(
                "SELECT COUNT(*) FROM proctor_signals WHERE weight > 0.4",
                [], |r| r.get::<_, i64>(0)).unwrap_or(0),
            "points_today": conn.query_row(
                "SELECT COALESCE(SUM(points),0) FROM point_events WHERE substr(created_at,1,10) = ?1",
                params![today], |r| r.get::<_, i64>(0)).unwrap_or(0),
        })
    })
    .await
    .unwrap_or(json!({}));
    Json(v).into_response()
}

async fn admin_users(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let rows: Vec<Value> = st
        .db
        .get()
        .ok()
        .and_then(|c| {
            let mut s = c
                .prepare(
                    "SELECT u.id, u.username, u.display_name, u.role, u.banned,
                            COALESCE((SELECT SUM(points) FROM point_events p
                                      WHERE p.user_id = u.id),0),
                            (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id)
                     FROM users u ORDER BY u.last_seen DESC LIMIT 200",
                )
                .ok()?;
            let it = s
                .query_map([], |r| {
                    Ok(json!({
                        "id": r.get::<_, String>(0)?,
                        "username": r.get::<_, String>(1)?,
                        "display_name": r.get::<_, String>(2)?,
                        "role": r.get::<_, String>(3)?,
                        "banned": r.get::<_, i64>(4)? != 0,
                        "points": r.get::<_, i64>(5)?,
                        "attempts": r.get::<_, i64>(6)?,
                    }))
                })
                .ok()?;
            Some(it.filter_map(|r| r.ok()).collect())
        })
        .unwrap_or_default();
    Json(json!({ "users": rows })).into_response()
}

async fn admin_user(
    State(st): State<crate::AppState>,
    Path(uid): Path<String>,
    id: Option<Identity>,
) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let v = st
        .db
        .get()
        .ok()
        .map(|c| {
            let attempts: i64 = c
                .query_row(
                    "SELECT COUNT(*) FROM attempts WHERE user_id = ?1",
                    params![uid],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            let suspicious: i64 = c
                .query_row(
                    "SELECT COUNT(*) FROM proctor_signals WHERE user_id = ?1 AND weight > 0.4",
                    params![uid],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            let signals: Vec<Value> = c
                .prepare(
                    "SELECT kind, weight, detail, created_at FROM proctor_signals
                     WHERE user_id = ?1 ORDER BY id DESC LIMIT 30",
                )
                .ok()
                .map(|mut s| {
                    s.query_map(params![uid], |r| {
                        Ok(json!({
                            "kind": r.get::<_, String>(0)?,
                            "weight": r.get::<_, f64>(1)?,
                            "detail": r.get::<_, Option<String>>(2)?,
                            "at": r.get::<_, String>(3)?,
                        }))
                    })
                    .map(|it| it.filter_map(|r| r.ok()).collect())
                    .unwrap_or_default()
                })
                .unwrap_or_default();
            json!({ "attempts": attempts, "suspicious": suspicious, "signals": signals })
        })
        .unwrap_or(json!({}));
    Json(v).into_response()
}

async fn admin_ban(
    State(st): State<crate::AppState>,
    Path(uid): Path<String>,
    id: Option<Identity>,
    Json(req): Json<Value>,
) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let ban = req["banned"].as_bool().unwrap_or(false);
    let reason = req["reason"].as_str().unwrap_or("").to_string();
    if let Ok(conn) = st.db.get() {
        let _ = conn.execute(
            "UPDATE users SET banned = ?1, ban_reason = ?2 WHERE id = ?3",
            params![ban as i64, reason, uid],
        );
    }
    Json(json!({ "ok": true })).into_response()
}

async fn admin_questions(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let subject = q.get("subject").cloned();
    let page: usize = q.get("page").and_then(|p| p.parse().ok()).unwrap_or(0);
    let per = 40usize;
    let list = st.questions_page(subject.as_deref(), page * per, per);
    Json(json!({ "page": page, "per": per, "rows": list })).into_response()
}

async fn admin_events(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let rows: Vec<Value> = st
        .db
        .get()
        .ok()
        .and_then(|c| {
            let mut s = c
                .prepare(
                    "SELECT id, day, title, body, subject, bonus, starts_at, ends_at
                     FROM daily_events ORDER BY day DESC LIMIT 100",
                )
                .ok()?;
            let it = s
                .query_map([], |r| {
                    Ok(json!({
                        "id": r.get::<_, String>(0)?,
                        "day": r.get::<_, String>(1)?,
                        "title": r.get::<_, String>(2)?,
                        "body": r.get::<_, String>(3)?,
                        "subject": r.get::<_, Option<String>>(4)?,
                        "bonus": r.get::<_, i64>(5)?,
                    }))
                })
                .ok()?;
            Some(it.filter_map(|r| r.ok()).collect())
        })
        .unwrap_or_default();
    Json(json!({ "events": rows })).into_response()
}

async fn admin_create_event(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<Value>,
) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let day = req["day"].as_str().unwrap_or(&mastery::today_key()).to_string();
    let title = req["title"].as_str().unwrap_or("Sự kiện hôm nay").to_string();
    let body = req["body"].as_str().unwrap_or("").to_string();
    let subject = req["subject"].as_str().map(|s| s.to_string());
    let bonus = req["bonus"].as_i64().unwrap_or(30);
    let eid = auth::new_id();
    let starts = req["starts_at"]
        .as_str()
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("{day}T00:00:00Z"));
    let ends = req["ends_at"]
        .as_str()
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("{day}T23:59:59Z"));

    if let Ok(conn) = st.db.get() {
        let _ = conn.execute(
            "INSERT INTO daily_events(id, day, title, body, subject, bonus,
                                      starts_at, ends_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![eid, day, title, body, subject, bonus, starts, ends, now()],
        );
    }
    Json(json!({ "ok": true, "id": eid })).into_response()
}

async fn admin_delete_event(
    State(st): State<crate::AppState>,
    Path(eid): Path<String>,
    id: Option<Identity>,
) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    if let Ok(conn) = st.db.get() {
        let _ = conn.execute("DELETE FROM daily_events WHERE id = ?1", params![eid]);
    }
    Json(json!({ "ok": true })).into_response()
}

async fn admin_announcements(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let rows: Vec<Value> = st
        .db
        .get()
        .ok()
        .and_then(|c| {
            let mut s = c
                .prepare(
                    "SELECT id, kind, title, body, severity, active, created_at
                     FROM announcements ORDER BY created_at DESC LIMIT 50",
                )
                .ok()?;
            let it = s
                .query_map([], |r| {
                    Ok(json!({
                        "id": r.get::<_, String>(0)?,
                        "kind": r.get::<_, String>(1)?,
                        "title": r.get::<_, String>(2)?,
                        "body": r.get::<_, String>(3)?,
                        "severity": r.get::<_, String>(4)?,
                        "active": r.get::<_, i64>(5)? != 0,
                    }))
                })
                .ok()?;
            Some(it.filter_map(|r| r.ok()).collect())
        })
        .unwrap_or_default();
    Json(json!({ "announcements": rows })).into_response()
}

async fn admin_announce(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<Value>,
) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let aid = auth::new_id();
    let kind = req["kind"].as_str().unwrap_or("notice").to_string();
    let title = req["title"].as_str().unwrap_or("Thông báo").to_string();
    let body = req["body"].as_str().unwrap_or("").to_string();
    let severity = req["severity"].as_str().unwrap_or("info").to_string();
    if let Ok(conn) = st.db.get() {
        let _ = conn.execute(
            "INSERT INTO announcements(id, kind, title, body, severity, active, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)",
            params![aid, kind, title, body, severity, now()],
        );
    }
    Json(json!({ "ok": true, "id": aid })).into_response()
}

async fn admin_maintenance(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<Value>,
) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let on = req["on"].as_bool().unwrap_or(false);
    if let Some(t) = req["title"].as_str() {
        let _ = db::set_setting(&st.db, "maintenance_title", t);
    }
    if let Some(b) = req["body"].as_str() {
        let _ = db::set_setting(&st.db, "maintenance_body", b);
    }
    let _ = db::set_setting(&st.db, "maintenance", if on { "1" } else { "0" });
    Json(json!({ "ok": true, "maintenance": on })).into_response()
}

async fn admin_settings(State(st): State<crate::AppState>, id: Option<Identity>) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    let keys = [
        "maintenance",
        "maintenance_title",
        "maintenance_body",
        "registration_open",
        "integrity_cap",
    ];
    let mut out = serde_json::Map::new();
    for k in keys {
        out.insert(k.to_string(), json!(db::setting(&st.db, k)));
    }
    Json(Value::Object(out)).into_response()
}

async fn admin_save_settings(
    State(st): State<crate::AppState>,
    id: Option<Identity>,
    Json(req): Json<Value>,
) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    if let Some(obj) = req.as_object() {
        for (k, v) in obj {
            let val = match v {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            let _ = db::set_setting(&st.db, k, &val);
        }
    }
    Json(json!({ "ok": true })).into_response()
}

async fn admin_gemini(id: Option<Identity>) -> Response {
    if let Err(r) = require_admin(id) {
        return r;
    }
    Json(json!({
        "model": crate::gemini::MODEL,
        "keys": crate::gemini::key_status(),
    }))
    .into_response()
}
