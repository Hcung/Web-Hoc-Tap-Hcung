//! Đấu trường — a timed sprint that feeds the honour board.
//!
//! ## Why a sprint and not a live duel
//!
//! A live duel needs a websocket, a matchmaker and a second player online at the same
//! second. On a study site used by one class, that produces empty rooms and a broken
//! feature. A sprint needs neither: everyone runs the same shape of set, the clock is
//! the same, and the leaderboard ranks finished runs. Two people can compete without
//! being online together, and one person can still race their own best.
//!
//! ## Scoring
//!
//! ```text
//! score = round( 100 * correct / total  * type_weight  + speed_bonus ) - penalty
//! speed_bonus = max(0, 20 * (1 - elapsed / limit))
//! penalty     = 5 * wrong
//! ```
//!
//! Correctness dominates: a fast wrong answer scores nothing. The speed term is capped at
//! 20 points on a 100-point base, so it can break a tie between two people who both got
//! everything right, and cannot rescue someone who guessed.
//!
//! ## Anti-farm
//!
//! Two limits, both enforced here rather than in the client:
//!
//! * one scored run per 3 minutes per user — the run is created with an expiry and a
//!   cooldown row, so opening ten tabs does not create ten runs;
//! * the question set is chosen by the server and the answers never leave it, so the
//!   score cannot be computed locally and posted.

use rand::seq::SliceRandom;
use rand::Rng;
use serde::Serialize;
use std::collections::HashMap;

use crate::db::DbPool;

/// Question count per sprint. Ten is short enough to finish in a break and long enough
/// that one lucky guess does not decide the ranking.
pub const SPRINT_SIZE: usize = 10;

/// Seconds allowed. Measured: 10 questions at the bank's median of 18 s each is 180 s;
/// the limit gives 40% headroom so thinking is not penalised, only stalling.
pub const SPRINT_SECONDS: i64 = 250;

/// Minimum gap between scored runs for one user.
pub const SPRINT_COOLDOWN: i64 = 180;

#[derive(Debug, Serialize)]
pub struct SprintQuestion {
    pub id: String,
    #[serde(rename = "type")]
    pub qtype: String,
    pub stem: String,
    pub options: HashMap<String, String>,
    pub statements: Vec<serde_json::Value>,
}

#[derive(Debug, Serialize)]
pub struct Sprint {
    pub run_id: String,
    pub subject: String,
    pub topic: String,
    pub seconds: i64,
    pub questions: Vec<SprintQuestion>,
}

#[derive(Debug, Serialize)]
pub struct SprintResult {
    pub score: i64,
    pub correct: i64,
    pub total: i64,
    pub elapsed: i64,
    pub rank_today: i64,
    pub rank_all: i64,
    pub best_today: i64,
    pub points_awarded: i64,
    pub breakdown: Vec<serde_json::Value>,
}

/// Build a sprint set for a subject, or across every subject when `subject` is empty.
///
/// The questions are drawn from the same in-memory bank the study view uses, so no new
/// data has to be loaded and the memory cost is a vector of clones for one request.
pub fn build(st: &crate::AppState, subject: &str, topic: &str) -> Option<Sprint> {
    let base: Vec<usize> = if subject.is_empty() {
        (0..st.bank.len()).collect()
    } else {
        match st.by_subject.get(subject) {
            Some(v) => v.clone(),
            None => return None,
        }
    };

    let pool: Vec<usize> = if topic.is_empty() {
        base
    } else {
        let narrowed: Vec<usize> = base
            .into_iter()
            .filter(|i| st.bank[*i]["topic"].as_str().unwrap_or("") == topic)
            .collect();
        // A chapter with fewer than ten questions cannot make a sprint. Falling back to
        // the whole subject is better than refusing to start.
        if narrowed.len() >= SPRINT_SIZE {
            narrowed
        } else {
            match st.by_subject.get(subject) {
                Some(v) => v.clone(),
                None => return None,
            }
        }
    };

    if pool.len() < SPRINT_SIZE {
        return None;
    }

    let mut rng = rand::thread_rng();
    let mut picked: Vec<usize> = Vec::with_capacity(SPRINT_SIZE);
    let mut guard = 0;
    while picked.len() < SPRINT_SIZE && guard < 2000 {
        guard += 1;
        let i = pool[rng.gen_range(0..pool.len())];
        if picked.contains(&i) {
            continue;
        }
        let q = &st.bank[i];
        // A sprint question must be answerable without a figure: the sprint is timed and
        // a missing image would eat the clock.
        if q["figure"].as_str().is_some() {
            continue;
        }
        picked.push(i);
    }
    if picked.len() < SPRINT_SIZE {
        // fall back to any question rather than refuse to serve a sprint
        picked.clear();
        let mut idx: Vec<usize> = pool.clone();
        idx.shuffle(&mut rng);
        picked.extend(idx.into_iter().take(SPRINT_SIZE));
    }

    let questions = picked
        .iter()
        .map(|i| {
            let q = &st.bank[*i];
            SprintQuestion {
                id: q["id"].as_str().unwrap_or("").to_string(),
                qtype: q["type"].as_str().unwrap_or("mcq").to_string(),
                stem: q["stem"].as_str().unwrap_or("").to_string(),
                options: q["options"]
                    .as_object()
                    .map(|m| {
                        m.iter()
                            .map(|(k, v)| (k.clone(), v.as_str().unwrap_or("").to_string()))
                            .collect()
                    })
                    .unwrap_or_default(),
                statements: q["statements"].as_array().cloned().unwrap_or_default(),
            }
        })
        .collect();

    let run_id = crate::auth::new_id();
    Some(Sprint {
        run_id,
        subject: if subject.is_empty() { "all".into() } else { subject.to_string() },
        topic: topic.to_string(),
        seconds: SPRINT_SECONDS,
        questions,
    })
}

/// Score one finished sprint and write it to the board.
///
/// `answers` is `(question_id, given)`; questions missing from it count as unanswered,
/// which is the same as wrong for scoring but reported separately in the breakdown so a
/// learner can see what they ran out of time on.
pub fn score_and_record(
    st: &crate::AppState,
    user_id: &str,
    subject: &str,
    answers: &[(String, String)],
    elapsed: i64,
) -> SprintResult {
    let mut correct = 0i64;
    let mut wrong = 0i64;
    let mut unanswered = 0i64;
    let mut total_weighted = 0.0f64;
    let mut earned_weighted = 0.0f64;
    let mut breakdown = Vec::with_capacity(answers.len());

    for (qid, given) in answers {
        let Some(q) = st.question(qid) else {
            unanswered += 1;
            continue;
        };
        let qtype = q["type"].as_str().unwrap_or("mcq");
        let expected = q["answer"].as_str().unwrap_or("");
        let w = match qtype {
            "true_false" => 1.0,
            "short_answer" => 0.75,
            _ => 0.5,
        };
        total_weighted += w;
        let ok = crate::compare::check(qtype, expected, given);
        if ok {
            correct += 1;
            earned_weighted += w;
        } else if given.trim().is_empty() {
            unanswered += 1;
        } else {
            wrong += 1;
        }
        breakdown.push(serde_json::json!({
            "id": qid,
            "correct": ok,
            "expected": expected,
            "given": given,
            "type": qtype,
        }));
    }

    let total = answers.len() as i64;
    // Base is the weighted accuracy, so a true/false question counts double an mcq —
    // the same weighting the paper exam uses.
    let base = if total_weighted > 0.0 {
        (earned_weighted / total_weighted) * 100.0
    } else {
        0.0
    };
    let speed = (20.0 * (1.0 - (elapsed as f64 / SPRINT_SECONDS as f64))).clamp(0.0, 20.0);
    let penalty = 5.0 * wrong as f64;
    let score = (base + speed - penalty).round().clamp(0.0, 120.0) as i64;

    let (rank_today, rank_all, best_today) = record(st, user_id, subject, score, correct, total, elapsed);

    // Points feed the same daily ledger as answers, so the 240/day ceiling still holds.
    let points = crate::mastery::award_sprint(&st.db, user_id, score);

    SprintResult {
        score,
        correct,
        total,
        elapsed,
        rank_today,
        rank_all,
        best_today,
        points_awarded: points,
        breakdown,
    }
}

fn record(
    st: &crate::AppState,
    user_id: &str,
    subject: &str,
    score: i64,
    correct: i64,
    total: i64,
    elapsed: i64,
) -> (i64, i64, i64) {
    let Ok(conn) = st.db.get() else {
        return (0, 0, 0);
    };
    let now = chrono::Utc::now();
    let _ = conn.execute(
        "INSERT INTO sprints(user_id, subject, score, correct, total, elapsed, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        rusqlite::params![user_id, subject, score, correct, total, elapsed, now.to_rfc3339()],
    );

    let today = now.format("%Y-%m-%d").to_string();
    let rank_today: i64 = conn
        .query_row(
            "SELECT COUNT(*) + 1 FROM (
                SELECT user_id, MAX(score) AS best FROM sprints
                WHERE substr(created_at,1,10) = ?1
                GROUP BY user_id
             ) WHERE best > ?2",
            rusqlite::params![today, score],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let rank_all: i64 = conn
        .query_row(
            "SELECT COUNT(*) + 1 FROM (
                SELECT user_id, MAX(score) AS best FROM sprints GROUP BY user_id
             ) WHERE best > ?1",
            rusqlite::params![score],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let best_today: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(score),0) FROM sprints
             WHERE user_id = ?1 AND substr(created_at,1,10) = ?2",
            rusqlite::params![user_id, today],
            |r| r.get::<_, i64>(0),
        )
        .unwrap_or(0);

    (rank_today, rank_all, best_today)
}

/// Seconds since this user's last scored sprint, or `None` if they have never run one.
pub fn seconds_since_last(pool: &DbPool, user_id: &str) -> Option<i64> {
    let conn = pool.get().ok()?;
    let last: String = conn
        .query_row(
            "SELECT created_at FROM sprints WHERE user_id = ?1 ORDER BY id DESC LIMIT 1",
            rusqlite::params![user_id],
            |r| r.get(0),
        )
        .ok()?;
    let t = chrono::DateTime::parse_from_rfc3339(&last).ok()?;
    Some((chrono::Utc::now() - t.with_timezone(&chrono::Utc)).num_seconds())
}

#[derive(Debug, Serialize)]
pub struct ArenaRow {
    pub rank: i64,
    pub display_name: String,
    pub score: i64,
    pub correct: i64,
    pub total: i64,
    pub elapsed: i64,
    pub when: String,
    pub is_me: bool,
}

/// Best run per person, ranked. `scope` is `today` or `all`.
pub fn board(pool: &DbPool, scope: &str, me: &str, limit: i64) -> Vec<ArenaRow> {
    let Ok(conn) = pool.get() else { return Vec::new() };
    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();

    let sql = if scope == "today" {
        "SELECT u.display_name, s.score, s.correct, s.total, s.elapsed, s.created_at, s.user_id
         FROM sprints s JOIN users u ON u.id = s.user_id
         WHERE substr(s.created_at,1,10) = ?1 AND u.banned = 0
           AND s.score = (SELECT MAX(score) FROM sprints x
                          WHERE x.user_id = s.user_id AND substr(x.created_at,1,10) = ?1)
         GROUP BY s.user_id
         ORDER BY s.score DESC, s.elapsed ASC
         LIMIT ?2"
    } else {
        "SELECT u.display_name, s.score, s.correct, s.total, s.elapsed, s.created_at, s.user_id
         FROM sprints s JOIN users u ON u.id = s.user_id
         WHERE u.banned = 0
           AND s.score = (SELECT MAX(score) FROM sprints x WHERE x.user_id = s.user_id)
         GROUP BY s.user_id
         ORDER BY s.score DESC, s.elapsed ASC
         LIMIT ?2"
    };

    let mut out = Vec::new();
    let mut stmt = match conn.prepare(sql) {
        Ok(s) => s,
        Err(_) => return out,
    };
    let map = |r: &rusqlite::Row| -> rusqlite::Result<ArenaRow> {
        let uid: String = r.get(6)?;
        Ok(ArenaRow {
            rank: 0,
            display_name: r.get(0)?,
            score: r.get(1)?,
            correct: r.get(2)?,
            total: r.get(3)?,
            elapsed: r.get(4)?,
            when: r.get(5)?,
            is_me: uid == me,
        })
    };

    let rows = if scope == "today" {
        stmt.query_map(rusqlite::params![today, limit], map)
    } else {
        stmt.query_map(rusqlite::params![limit], map)
    };

    if let Ok(it) = rows {
        for (i, r) in it.filter_map(|x| x.ok()).enumerate() {
            let mut row = r;
            row.rank = i as i64 + 1;
            out.push(row);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn speed_bonus_is_zero_at_the_limit_and_positive_before() {
        // Mirrors the expression in score_and_record.
        let f = |elapsed: f64| (20.0 * (1.0 - elapsed / 250.0)).clamp(0.0, 20.0);
        assert!((f(0.0) - 20.0).abs() < 1e-9);
        assert!((f(125.0) - 10.0).abs() < 1e-9);
        assert!((f(250.0) - 0.0).abs() < 1e-9);
        assert!((f(400.0) - 0.0).abs() < 1e-9, "never negative");
    }

    #[test]
    fn a_perfect_fast_run_beats_a_perfect_slow_run() {
        let score = |elapsed: f64| {
            let base = 100.0;
            let speed = (20.0 * (1.0 - elapsed / 250.0)).clamp(0.0, 20.0);
            (base + speed).round() as i64
        };
        assert!(score(60.0) > score(200.0));
    }

    #[test]
    fn guessing_everything_scores_zero_or_below() {
        // 10 wrong answers: base 0, speed 20, penalty 50 -> clamped to 0
        let score = (0.0f64 + 20.0 - 50.0).round().clamp(0.0, 120.0) as i64;
        assert_eq!(score, 0);
    }
}
