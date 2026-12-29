//! Shared application state: the question bank in memory, the database pool, and the
//! small per-user counters the proctoring needs between requests.
//!
//! ## Why the bank is in memory
//!
//! 786 questions with explanations is 541 KB of JSON. Loading it once at startup and
//! handing out references means a question request never touches the database — which
//! is what keeps the answer path fast under concurrent load.

use parking_lot::{Mutex, RwLock};
use rusqlite::params;
use serde_json::Value;
use std::collections::HashMap;

use crate::db::DbPool;

#[derive(Clone)]
pub struct AppState {
    pub db: DbPool,
    pub bank: std::sync::Arc<Vec<Value>>,
    pub by_id: std::sync::Arc<HashMap<String, Value>>,
    pub by_subject: std::sync::Arc<HashMap<String, Vec<usize>>>,
    /// Consecutive very-fast answers per user, used by the rhythm signal.
    pub fast_streak: std::sync::Arc<Mutex<HashMap<String, u32>>>,
    /// Consecutive correct answers per user, used by the accuracy bonus.
    pub correct_streak: std::sync::Arc<Mutex<HashMap<String, u32>>>,
    /// Round-robin cursor per subject so the same question is not served twice in a row.
    pub cursor: std::sync::Arc<RwLock<HashMap<String, usize>>>,
    /// English vocabulary and grammar. Empty when the data files are absent, which is a
    /// valid deployment: a server with only the exam bank still serves the exam views.
    pub english: std::sync::Arc<crate::english::English>,
    /// Real exam papers, graded server-side. Empty when `exam.json` is absent.
    pub exams: std::sync::Arc<crate::exams::Exams>,
}

impl AppState {
    pub fn load(db: DbPool, bank_path: &std::path::Path) -> anyhow::Result<Self> {
        let raw = std::fs::read_to_string(bank_path)?;
        let bank: Vec<Value> = serde_json::from_str(&raw)?;

        let mut by_id = HashMap::with_capacity(bank.len());
        let mut by_subject: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, q) in bank.iter().enumerate() {
            if let Some(id) = q["id"].as_str() {
                by_id.insert(id.to_string(), q.clone());
            }
            let s = q["subject"].as_str().unwrap_or("toan").to_string();
            by_subject.entry(s).or_default().push(i);
        }

        Ok(Self {
            db,
            bank: std::sync::Arc::new(bank),
            by_id: std::sync::Arc::new(by_id),
            by_subject: std::sync::Arc::new(by_subject),
            fast_streak: Default::default(),
            correct_streak: Default::default(),
            cursor: Default::default(),
            english: Default::default(),
            exams: Default::default(),
        })
    }

    /// Attach the English library. Separate from `load` because the two data sets are
    /// independent: a deployment that has `bank.json` but not `vocab.json` must still
    /// start rather than fail on a missing optional file.
    pub fn with_english(mut self, english: std::sync::Arc<crate::english::English>) -> Self {
        self.english = english;
        self
    }

    /// Attach the exam corpus. Also optional: the study views work without it.
    pub fn with_exams(mut self, exams: std::sync::Arc<crate::exams::Exams>) -> Self {
        self.exams = exams;
        self
    }

    pub fn question(&self, id: &str) -> Option<Value> {
        self.by_id.get(id).cloned()
    }

    /// Distinct topics for one subject, in bank order, with a count each.
    ///
    /// This is what makes "vừa học xong một bài thì ôn ngay bài đó" possible: the
    /// learner picks a topic and gets only questions from it, instead of the whole
    /// subject mixed together.
    pub fn topics_of(&self, subject: &str) -> Vec<(String, usize)> {
        let Some(idxs) = self.by_subject.get(subject) else {
            return Vec::new();
        };
        let mut order: Vec<String> = Vec::new();
        let mut counts: HashMap<String, usize> = HashMap::new();
        for i in idxs {
            let t = self.bank[*i]["topic"].as_str().unwrap_or("").trim().to_string();
            if t.is_empty() {
                continue;
            }
            if !counts.contains_key(&t) {
                order.push(t.clone());
            }
            *counts.entry(t).or_insert(0) += 1;
        }
        order
            .into_iter()
            .map(|t| {
                let n = counts[&t];
                (t, n)
            })
            .collect()
    }

    /// Next question from one topic only. Falls back to the whole subject when the
    /// topic name no longer matches, so a stale link serves a question rather than an
    /// error.
    pub fn pick_from_topic(&self, subject: &str, topic: &str, user: Option<&str>) -> Option<Value> {
        let idxs = self.by_subject.get(subject)?;
        let matching: Vec<usize> = idxs
            .iter()
            .copied()
            .filter(|i| self.bank[*i]["topic"].as_str().unwrap_or("") == topic)
            .collect();
        if matching.is_empty() {
            return self.pick_question(subject, user);
        }

        let seen: std::collections::HashSet<String> = user
            .and_then(|u| {
                self.db.get().ok().and_then(|c| {
                    let mut st = c
                        .prepare(
                            "SELECT question_id FROM attempts WHERE user_id = ?1
                             ORDER BY id DESC LIMIT 200",
                        )
                        .ok()?;
                    let rows = st.query_map(params![u], |r| r.get::<_, String>(0)).ok()?;
                    Some(rows.filter_map(|r| r.ok()).collect())
                })
            })
            .unwrap_or_default();

        for i in &matching {
            let q = &self.bank[*i];
            if !seen.contains(q["id"].as_str().unwrap_or("")) {
                return Some(q.clone());
            }
        }
        Some(self.bank[matching[0]].clone())
    }

    /// Next question for a subject, avoiding ones the user answered in the last 200
    /// attempts. The bank is drawn without replacement per session where possible; when
    /// the user has seen everything, it falls back to cycling.
    pub fn pick_question(&self, subject: &str, user: Option<&str>) -> Option<Value> {
        let idxs = self.by_subject.get(subject)?;
        if idxs.is_empty() {
            return None;
        }

        let seen: std::collections::HashSet<String> = user
            .and_then(|u| {
                self.db.get().ok().and_then(|c| {
                    let mut st = c
                        .prepare(
                            "SELECT question_id FROM attempts WHERE user_id = ?1
                             ORDER BY id DESC LIMIT 200",
                        )
                        .ok()?;
                    let rows = st.query_map(params![u], |r| r.get::<_, String>(0)).ok()?;
                    Some(rows.filter_map(|r| r.ok()).collect())
                })
            })
            .unwrap_or_default();

        let start = {
            let mut cur = self.cursor.write();
            let e = cur.entry(subject.to_string()).or_insert(0);
            let s = *e;
            *e = e.wrapping_add(1);
            s
        };

        let n = idxs.len();
        // Two passes: first look for an unseen question, then accept a repeat rather
        // than refuse to serve anything.
        for pass in 0..2 {
            for k in 0..n {
                let i = idxs[(start + k) % n];
                let q = &self.bank[i];
                let id = q["id"].as_str().unwrap_or("");
                if pass == 0 && seen.contains(id) {
                    continue;
                }
                return Some(q.clone());
            }
        }
        None
    }

    pub fn questions_page(&self, subject: Option<&str>, offset: usize, per: usize) -> Vec<Value> {
        let mut out = Vec::with_capacity(per);
        match subject {
            Some(s) => {
                if let Some(idxs) = self.by_subject.get(s) {
                    for i in idxs.iter().skip(offset).take(per) {
                        out.push(self.bank[*i].clone());
                    }
                }
            }
            None => {
                for q in self.bank.iter().skip(offset).take(per) {
                    out.push(q.clone());
                }
            }
        }
        out
    }

    /// Returns the new consecutive-fast count.
    pub fn bump_fast_streak(&self, user: &str, fast: bool) -> u32 {
        let mut m = self.fast_streak.lock();
        let e = m.entry(user.to_string()).or_insert(0);
        if fast {
            *e = e.saturating_add(1);
        } else {
            *e = 0;
        }
        *e
    }

    pub fn correct_streak(&self, user: &str) -> u32 {
        *self.correct_streak.lock().get(user).unwrap_or(&0)
    }

    pub fn set_correct_streak(&self, user: &str, v: u32) {
        self.correct_streak.lock().insert(user.to_string(), v);
    }

    pub fn bank_size(&self) -> usize {
        self.bank.len()
    }
}
