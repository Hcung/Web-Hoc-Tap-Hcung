//! The learning path: lessons → basic papers → advanced papers, plus the two small
//! point sources the operator specified.
//!
//! ## The numbers, exactly as specified
//!
//! ```text
//! finish a lesson            +0.2
//! finish a practice paper    +0.2
//! daily login                + random in [0, 0.5]
//! advanced paper unlocks at  score >= 8.5 / 10
//! AI detected on submit      score * 0.6   (deduct 40%)
//! ```
//!
//! ## Why this replaces the old point table
//!
//! The previous scheme gave `+2` or `+4` per correct answer, so a single question paid as
//! much as ten completed lessons. That made the leaderboard measure endurance and made
//! the progression meaningless. With 0.2 per completion, the counter tracks *how much of
//! the course you have worked through*, which is what a learning path needs to gate on.
//!
//! The daily ceiling is gone with it: at 0.2 a lesson, a day's honest work is 1–3 points
//! and hitting a ceiling would only punish the people doing the most.
//!
//! ## Where the unlock is decided
//!
//! Not in the client. `unlock_state()` reads the best score the learner has earned on a
//! basic paper of that subject, applies the AI penalty that was already recorded, and
//! answers whether an advanced paper may be opened. A client that asks for one anyway
//! gets a 403 with the reason.

use chrono::Utc;
use rusqlite::params;
use serde::Serialize;

use crate::db::DbPool;

/// Points for finishing one unit of work.
pub const PER_COMPLETION: f64 = 0.2;

/// Highest a daily login can pay.
pub const LOGIN_MAX: f64 = 0.5;

/// Score, out of 10, needed to open the advanced papers of a subject.
pub const ADVANCED_AT: f64 = 8.5;

/// What an AI-assisted submission keeps.
pub const AI_KEEP: f64 = 0.6;

#[derive(Debug, Serialize, Clone)]
pub struct Progression {
    /// Points accumulated from completions and logins.
    pub points: f64,
    /// Lessons finished (distinct topics).
    pub lessons: i64,
    /// Papers sat to completion.
    pub papers: i64,
    /// Best score out of 10 on a basic paper, after any AI deduction.
    pub best_basic: f64,
    /// True once `best_basic >= ADVANCED_AT`.
    pub advanced_open: bool,
    /// How much more is needed, 0 when already open.
    pub need: f64,
    /// The login award granted today, 0 if it was already granted.
    pub login_today: f64,
}

fn points_of(pool: &DbPool, user_id: &str) -> f64 {
    pool.get()
        .ok()
        .and_then(|c| {
            c.query_row(
                "SELECT COALESCE(SUM(points), 0) FROM point_events WHERE user_id = ?1",
                params![user_id],
                |r| r.get::<_, f64>(0),
            )
            .ok()
        })
        .unwrap_or(0.0)
}

fn count_kind(pool: &DbPool, user_id: &str, kind: &str) -> i64 {
    pool.get()
        .ok()
        .and_then(|c| {
            c.query_row(
                "SELECT COUNT(*) FROM point_events WHERE user_id = ?1 AND kind = ?2",
                params![user_id, kind],
                |r| r.get::<_, i64>(0),
            )
            .ok()
        })
        .unwrap_or(0)
}

/// Best score out of 10 on a **basic** paper of a subject, using the value stored at
/// submit time (already reduced when AI assistance was detected).
pub fn best_basic(pool: &DbPool, user_id: &str, subject: &str) -> f64 {
    pool.get()
        .ok()
        .and_then(|c| {
            c.query_row(
                "SELECT COALESCE(MAX(r.score), 0) FROM paper_runs r
                 JOIN paper_tiers t ON t.paper_id = r.paper_id
                 WHERE r.user_id = ?1 AND r.subject = ?2 AND t.tier = 'basic'",
                params![user_id, subject],
                |r| r.get::<_, f64>(0),
            )
            .ok()
        })
        .unwrap_or(0.0)
}

pub fn progression(pool: &DbPool, user_id: &str, subject: &str) -> Progression {
    let points = points_of(pool, user_id);
    let lessons = count_kind(pool, user_id, "lesson");
    let papers = count_kind(pool, user_id, "paper");
    let best = best_basic(pool, user_id, subject);
    let open = best >= ADVANCED_AT;

    Progression {
        points: (points * 100.0).round() / 100.0,
        lessons,
        papers,
        best_basic: (best * 100.0).round() / 100.0,
        advanced_open: open,
        need: if open {
            0.0
        } else {
            ((ADVANCED_AT - best) * 100.0).round() / 100.0
        },
        login_today: 0.0,
    }
}

fn write(pool: &DbPool, user_id: &str, kind: &str, points: f64, note: &str) -> bool {
    let Ok(conn) = pool.get() else { return false };
    conn.execute(
        "INSERT INTO point_events(user_id, kind, points, note, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![user_id, kind, points, note, Utc::now().to_rfc3339()],
    )
    .is_ok()
}

/// Award 0.2 for finishing a unit. Idempotent per (kind, ref): finishing the same lesson
/// twice pays once, which is what stops a reload loop from farming points.
pub fn complete(pool: &DbPool, user_id: &str, kind: &str, reference: &str) -> f64 {
    let Ok(conn) = pool.get() else { return 0.0 };
    let already: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM point_events
             WHERE user_id = ?1 AND kind = ?2 AND note = ?3",
            params![user_id, kind, reference],
            |r| r.get(0),
        )
        .unwrap_or(0);
    drop(conn);

    if already > 0 {
        return 0.0;
    }
    if write(pool, user_id, kind, PER_COMPLETION, reference) {
        PER_COMPLETION
    } else {
        0.0
    }
}

/// Award the daily login bonus, once per calendar day.
///
/// Random in `[0, LOGIN_MAX]`, rounded to 2 decimals. The randomness is deliberate: a
/// fixed amount is not a reason to come back, and a large one would dominate an economy
/// where a lesson is worth 0.2. The range is wide enough that the number is worth looking
/// at and small enough that it cannot replace studying.
pub fn login_bonus(pool: &DbPool, user_id: &str) -> f64 {
    let today = Utc::now().format("%Y-%m-%d").to_string();
    let Ok(conn) = pool.get() else { return 0.0 };

    let already: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM point_events
             WHERE user_id = ?1 AND kind = 'login' AND substr(created_at, 1, 10) = ?2",
            params![user_id, today],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if already > 0 {
        return 0.0;
    }
    drop(conn);

    use rand::Rng;
    let mut rng = rand::thread_rng();
    let amount = ((rng.gen::<f64>() * LOGIN_MAX) * 100.0).round() / 100.0;
    let amount = if amount < 0.01 { 0.01 } else { amount };

    if write(pool, user_id, "login", amount, &today) {
        amount
    } else {
        0.0
    }
}

/// What the learner actually earned after the AI check.
///
/// The deduction applies to the *score*, so the unlock and the displayed mark are the same
/// number. Applying it only to the points would let an assisted run still open the
/// advanced papers, which is the one outcome the rule exists to prevent.
pub fn apply_ai_penalty(score_out_of_10: f64, ai_detected: bool) -> (f64, f64) {
    if ai_detected {
        let after = (score_out_of_10 * AI_KEEP * 100.0).round() / 100.0;
        (after, ((1.0 - AI_KEEP) * score_out_of_10 * 100.0).round() / 100.0)
    } else {
        (score_out_of_10, 0.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_ai_flagged_score_keeps_sixty_percent() {
        let (after, lost) = apply_ai_penalty(9.0, true);
        assert!((after - 5.4).abs() < 1e-9);
        assert!((lost - 3.6).abs() < 1e-9);
    }

    #[test]
    fn a_clean_score_is_untouched() {
        let (after, lost) = apply_ai_penalty(9.0, false);
        assert!((after - 9.0).abs() < 1e-9);
        assert_eq!(lost, 0.0);
    }

    #[test]
    fn a_penalised_score_cannot_open_advanced() {
        // 9.0 would unlock, 5.4 must not
        assert!(9.0 >= ADVANCED_AT);
        let (after, _) = apply_ai_penalty(9.0, true);
        assert!(after < ADVANCED_AT);
    }

    #[test]
    fn the_threshold_is_eight_point_five() {
        assert!(8.5 >= ADVANCED_AT);
        assert!(8.49 < ADVANCED_AT);
    }

    #[test]
    fn login_range_is_bounded() {
        assert!(LOGIN_MAX <= 0.5);
        assert!(PER_COMPLETION == 0.2);
    }
}
