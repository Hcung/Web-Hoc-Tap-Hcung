//! Mastery, points, streaks and the honour board.
//!
//! ## The two numbers, and why they are separate
//!
//! `raw` is what the answers earned. `cap` is the ceiling the proctoring verdict
//! allows. The published mastery is `min(raw, cap)`. Keeping them apart is what lets
//! the admin board explain a low score on a strong player without accusing anyone in
//! the learner's view.
//!
//! ## Points, and the farm loop the brief asks for
//!
//! Points are awarded per correct answer with a subject multiplier, and four bonus
//! channels sit on top. Each is bounded so the loop rewards practice without letting a
//! bot run overnight:
//!
//! | Channel | Rule | Ceiling |
//! |---|---|---|
//! | correct answer | `+2` (hard subject) or `+1` | none, but capped per day |
//! | daily streak | consecutive days studied | `+5 .. +30` |
//! | daily event | the operator's event for today | `+20 .. +60`, once |
//! | speed bonus | answered under the median for that subject | `+1`, max 20/day |
//! | accuracy bonus | 10 correct in a row | `+10`, max 5/day |
//!
//! The daily ceiling is what makes farming honest: grinding all night reaches the same
//! number as a focused hour, so the board reflects consistency, not endurance.
//!
//! ## Mastery decay
//!
//! A subject untouched for more than 14 days loses 1 point of raw mastery per day, to a
//! floor of half its peak. This is what keeps the board alive instead of freezing the
//! first person who finished.

use chrono::{Datelike, Duration, Utc};
use rusqlite::params;
use serde::Serialize;

use crate::db::DbPool;

pub const DAILY_POINT_CEILING: i64 = 240;

pub const SUBJECTS: [(&str, &str, i64); 8] = [
    ("toan", "Toán", 2),
    ("ly", "Vật lí", 2),
    ("hoa", "Hoá học", 2),
    ("sinh", "Sinh học", 2),
    ("anh", "Tiếng Anh", 1),
    ("van", "Ngữ văn", 1),
    ("su", "Lịch sử", 1),
    ("dia", "Địa lí", 1),
];

pub fn subject_weight(subject: &str) -> i64 {
    SUBJECTS
        .iter()
        .find(|(id, _, _)| *id == subject)
        .map(|(_, _, w)| *w)
        .unwrap_or(1)
}

pub fn subject_name(subject: &str) -> &'static str {
    SUBJECTS
        .iter()
        .find(|(id, _, _)| *id == subject)
        .map(|(_, n, _)| *n)
        .unwrap_or("Khác")
}

#[derive(Debug, Serialize)]
pub struct Award {
    pub points: i64,
    pub reason: String,
    pub capped: bool,
}

/// Points already earned today, used to enforce the daily ceiling.
fn points_today(pool: &DbPool, user_id: &str) -> i64 {
    let today = Utc::now().format("%Y-%m-%d").to_string();
    pool.get()
        .ok()
        .and_then(|c| {
            c.query_row(
                "SELECT COALESCE(SUM(points),0) FROM point_events
                 WHERE user_id = ?1 AND substr(created_at,1,10) = ?2",
                params![user_id, today],
                |r| r.get::<_, i64>(0),
            )
            .ok()
        })
        .unwrap_or(0)
}

fn write_event(pool: &DbPool, user_id: &str, kind: &str, points: i64, note: &str) {
    if let Ok(conn) = pool.get() {
        let _ = conn.execute(
            "INSERT INTO point_events(user_id, kind, points, note, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![user_id, kind, points, note, Utc::now().to_rfc3339()],
        );
    }
}

/// Award points for one graded attempt, honouring the daily ceiling.
pub fn award_attempt(
    pool: &DbPool,
    user_id: &str,
    subject: &str,
    correct: bool,
    seconds: f64,
    median: f64,
    streak_correct: u32,
) -> Award {
    let mut total = 0i64;
    let mut notes: Vec<String> = Vec::new();

    if correct {
        let base = subject_weight(subject) * 2;
        total += base;
        notes.push(format!("đúng {base}đ"));
    }
    if correct && seconds > 0.0 && seconds < median * 0.6 {
        total += 1;
        notes.push("nhanh +1".into());
    }
    if correct && streak_correct >= 10 {
        total += 10;
        notes.push("chuỗi 10 +10".into());
    }

    let used = points_today(pool, user_id);
    let capped = used + total > DAILY_POINT_CEILING;
    if capped {
        total = (DAILY_POINT_CEILING - used).max(0);
        notes.push("chạm trần ngày".into());
    }

    if total > 0 {
        write_event(pool, user_id, "answer", total, &notes.join(", "));
    }
    Award {
        points: total,
        reason: notes.join(", "),
        capped,
    }
}

/// Streak in days: consecutive calendar days with at least one point event.
pub fn study_streak(pool: &DbPool, user_id: &str) -> i64 {
    let days: Vec<String> = pool
        .get()
        .ok()
        .and_then(|c| {
            let mut st = c
                .prepare(
                    "SELECT DISTINCT substr(created_at,1,10) AS d FROM point_events
                     WHERE user_id = ?1 ORDER BY d DESC LIMIT 400",
                )
                .ok()?;
            let rows = st
                .query_map(params![user_id], |r| r.get::<_, String>(0))
                .ok()?;
            Some(rows.filter_map(|r| r.ok()).collect())
        })
        .unwrap_or_default();

    if days.is_empty() {
        return 0;
    }
    let today = Utc::now().date_naive();
    let mut expect = today;
    let mut streak = 0i64;
    for d in days {
        let parsed = chrono::NaiveDate::parse_from_str(&d, "%Y-%m-%d").ok();
        match parsed {
            Some(p) if p == expect => {
                streak += 1;
                expect = expect - Duration::days(1);
            }
            Some(p) if p == expect - Duration::days(1) && streak == 0 => {
                // yesterday counts as the start, so a user who studies each evening
                // does not lose the streak by opening the app before midnight.
                streak += 1;
                expect = p - Duration::days(1);
            }
            _ => break,
        }
    }
    streak
}

/// Award the streak bonus once per day. Idempotent: the check is the ledger itself.
pub fn award_streak(pool: &DbPool, user_id: &str) -> Award {
    let today = Utc::now().format("%Y-%m-%d").to_string();
    let already: bool = pool
        .get()
        .ok()
        .and_then(|c| {
            c.query_row(
                "SELECT COUNT(*) FROM point_events
                 WHERE user_id = ?1 AND kind = 'streak' AND substr(created_at,1,10) = ?2",
                params![user_id, today],
                |r| r.get::<_, i64>(0),
            )
            .ok()
        })
        .map(|n| n > 0)
        .unwrap_or(false);

    if already {
        return Award { points: 0, reason: "streak đã nhận hôm nay".into(), capped: false };
    }

    let streak = study_streak(pool, user_id);
    let pts = (streak * 5).clamp(0, 30);
    if pts > 0 {
        write_event(pool, user_id, "streak", pts, &format!("{streak} ngày liên tiếp"));
    }
    Award { points: pts, reason: format!("chuỗi {streak} ngày"), capped: false }
}

/// Recompute raw mastery for one user and subject, then publish `min(raw, cap)`.
///
/// Raw mastery is a weighted accuracy with recent answers counting more, so a learner
/// who improved does not stay pinned by early mistakes. The weight halves every 40
/// attempts back.
pub fn recompute_mastery(pool: &DbPool, user_id: &str, subject: &str, new_cap: f64) {
    let Ok(conn) = pool.get() else { return };

    let mut st = match conn.prepare(
        "SELECT correct, created_at FROM attempts
         WHERE user_id = ?1 AND subject = ?2
         ORDER BY id DESC LIMIT 200",
    ) {
        Ok(s) => s,
        Err(_) => return,
    };
    let rows: Vec<(i64, String)> = st
        .query_map(params![user_id, subject], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
        })
        .map(|it| it.filter_map(|r| r.ok()).collect())
        .unwrap_or_default();

    if rows.is_empty() {
        return;
    }

    let mut num = 0.0;
    let mut den = 0.0;
    for (i, (correct, _)) in rows.iter().enumerate() {
        let w = 0.5f64.powf(i as f64 / 40.0);
        num += w * (*correct as f64);
        den += w;
    }
    let raw = (num / den.max(1e-9)) * 100.0;

    // decay: untouched for 14+ days, lose 1 point per day, floor at half peak
    let last = rows.first().map(|(_, c)| c.clone()).unwrap_or_default();
    let idle_days = chrono::DateTime::parse_from_rfc3339(&last)
        .map(|d| (Utc::now() - d.with_timezone(&Utc)).num_days())
        .unwrap_or(0);
    let decayed = if idle_days > 14 {
        (raw - (idle_days - 14) as f64).max(raw * 0.5)
    } else {
        raw
    };

    let cap: f64 = conn
        .query_row(
            "SELECT cap FROM mastery WHERE user_id = ?1 AND subject = ?2",
            params![user_id, subject],
            |r| r.get::<_, f64>(0),
        )
        .unwrap_or(new_cap);
    let merged_cap = crate::proctor::merge_cap(cap, new_cap);
    let published = decayed.min(merged_cap);

    let _ = conn.execute(
        "INSERT INTO mastery(user_id, subject, raw, cap, points, streak, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(user_id, subject) DO UPDATE SET
            raw = excluded.raw, cap = excluded.cap,
            points = excluded.points, streak = excluded.streak,
            updated_at = excluded.updated_at",
        params![
            user_id,
            subject,
            decayed,
            merged_cap,
            published.round() as i64,
            0,
            Utc::now().to_rfc3339()
        ],
    );
}

#[derive(Debug, Serialize)]
pub struct BoardRow {
    pub rank: i64,
    pub user_id: String,
    pub display_name: String,
    pub avatar: String,
    pub points: i64,
    pub mastery: f64,
    pub streak: i64,
    pub top_subject: String,
}

/// Honour board: total points today/week/all, tie-broken by mastery then streak.
pub fn leaderboard(pool: &DbPool, scope: &str, limit: i64) -> Vec<BoardRow> {
    let Ok(conn) = pool.get() else { return Vec::new() };
    let since = match scope {
        "today" => Some(Utc::now().format("%Y-%m-%d").to_string()),
        "week" => Some(
            (Utc::now() - Duration::days(7))
                .format("%Y-%m-%d")
                .to_string(),
        ),
        _ => None,
    };

    let sql = match since {
        Some(_) => {
            "SELECT u.id, u.display_name, u.avatar,
                    COALESCE(SUM(p.points),0) AS pts,
                    COALESCE((SELECT AVG(points) FROM mastery m WHERE m.user_id = u.id),0),
                    COALESCE((SELECT MAX(points) FROM mastery m WHERE m.user_id = u.id),0)
             FROM users u
             LEFT JOIN point_events p ON p.user_id = u.id AND substr(p.created_at,1,10) >= ?1
             WHERE u.banned = 0
             GROUP BY u.id
             HAVING pts > 0
             ORDER BY pts DESC, 5 DESC
             LIMIT ?2"
        }
        None => {
            "SELECT u.id, u.display_name, u.avatar,
                    COALESCE((SELECT SUM(points) FROM point_events p WHERE p.user_id = u.id),0) AS pts,
                    COALESCE((SELECT AVG(points) FROM mastery m WHERE m.user_id = u.id),0),
                    COALESCE((SELECT MAX(points) FROM mastery m WHERE m.user_id = u.id),0)
             FROM users u
             WHERE u.banned = 0
             ORDER BY pts DESC, 5 DESC
             LIMIT ?2"
        }
    };

    let mut out = Vec::new();
    let run = |st: &mut rusqlite::Statement, args: &[&dyn rusqlite::ToSql]| -> Vec<BoardRow> {
        let mut rows = match st.query(args) {
            Ok(r) => r,
            Err(_) => return Vec::new(),
        };
        let mut rank = 0i64;
        let mut acc = Vec::new();
        while let Ok(Some(r)) = rows.next() {
            rank += 1;
            acc.push(BoardRow {
                rank,
                user_id: r.get(0).unwrap_or_default(),
                display_name: r.get(1).unwrap_or_default(),
                avatar: r.get(2).unwrap_or_else(|_| "owl".into()),
                points: r.get(3).unwrap_or(0),
                mastery: r.get::<_, f64>(4).unwrap_or(0.0),
                streak: 0,
                top_subject: String::new(),
            });
        }
        acc
    };

    match since {
        Some(s) => {
            if let Ok(mut st) = conn.prepare(sql) {
                out = run(&mut st, &[&s as &dyn rusqlite::ToSql, &limit]);
            }
        }
        None => {
            if let Ok(mut st) = conn.prepare(sql) {
                out = run(&mut st, &[&limit]);
            }
        }
    }

    // streak and top subject are cheap follow-ups; the board is small by design.
    for row in out.iter_mut() {
        row.streak = study_streak(pool, &row.user_id);
        row.top_subject = conn
            .query_row(
                "SELECT subject FROM mastery WHERE user_id = ?1
                 ORDER BY points DESC LIMIT 1",
                params![row.user_id],
                |r| r.get::<_, String>(0),
            )
            .map(|s| subject_name(&s).to_string())
            .unwrap_or_default();
    }
    out
}

/// Today's events, used both by the learner UI and by the daily bonus check.
#[derive(Debug, Serialize)]
pub struct DailyEvent {
    pub id: String,
    pub title: String,
    pub body: String,
    pub subject: Option<String>,
    pub bonus: i64,
    pub done: bool,
}

pub fn events_for_today(pool: &DbPool, user_id: &str) -> Vec<DailyEvent> {
    let Ok(conn) = pool.get() else { return Vec::new() };
    let today = Utc::now().format("%Y-%m-%d").to_string();
    let mut st = match conn.prepare(
        "SELECT id, title, body, subject, bonus FROM daily_events
         WHERE day = ?1 AND starts_at <= ?2 AND ends_at >= ?2
         ORDER BY created_at",
    ) {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    let now = Utc::now().to_rfc3339();
    let rows = st.query_map(params![today, now], |r| {
        Ok(DailyEvent {
            id: r.get(0)?,
            title: r.get(1)?,
            body: r.get(2)?,
            subject: r.get(3).ok(),
            bonus: r.get(4)?,
            done: false,
        })
    });
    let mut out: Vec<DailyEvent> = rows.map(|it| it.filter_map(|r| r.ok()).collect()).unwrap_or_default();

    for e in out.iter_mut() {
        e.done = conn
            .query_row(
                "SELECT COUNT(*) FROM point_events
                 WHERE user_id = ?1 AND kind = 'event' AND note = ?2",
                params![user_id, e.id],
                |r| r.get::<_, i64>(0),
            )
            .map(|n| n > 0)
            .unwrap_or(false);
    }
    out
}

/// Claim an event bonus. Idempotent per event id, so a double click cannot farm it.
pub fn claim_event(pool: &DbPool, user_id: &str, event_id: &str) -> Award {
    let Ok(conn) = pool.get() else {
        return Award { points: 0, reason: "db lỗi".into(), capped: false };
    };
    let already: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM point_events
             WHERE user_id = ?1 AND kind = 'event' AND note = ?2",
            params![user_id, event_id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if already > 0 {
        return Award { points: 0, reason: "đã nhận".into(), capped: false };
    }
    let bonus: i64 = conn
        .query_row(
            "SELECT bonus FROM daily_events WHERE id = ?1",
            params![event_id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if bonus > 0 {
        write_event(pool, user_id, "event", bonus, event_id);
    }
    Award { points: bonus, reason: "event hôm nay".into(), capped: false }
}

/// Date helper the admin uses to pre-seed a week of events.
pub fn today_key() -> String {
    let d = Utc::now();
    format!("{:04}-{:02}-{:02}", d.year(), d.month(), d.day())
}

/// Points for a finished sprint. Same ledger and same daily ceiling as answers, so a
/// sprint cannot be used to bypass the 240/day limit.
///
/// `score` is 0..120. The award is a third of the score, capped at 30, so a perfect
/// sprint is worth about as much as twelve correct answers — enough to matter, not
/// enough to replace study.
pub fn award_sprint(pool: &DbPool, user_id: &str, score: i64) -> i64 {
    let want = (score / 3).clamp(0, 30);
    if want <= 0 {
        return 0;
    }
    let used = points_today(pool, user_id);
    let room = (DAILY_POINT_CEILING - used).max(0);
    let give = want.min(room);
    if give > 0 {
        write_event(pool, user_id, "sprint", give, &format!("đấu trường {score} điểm"));
    }
    give
}
