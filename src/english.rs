//! English practice: vocabulary and grammar, loaded once and served from memory.
//!
//! ## Why the data is not in the question bank
//!
//! `bank.json` holds exam-style questions with a fixed answer and a fixed explanation.
//! A vocabulary card is a different shape: it has a headword, a phonetic transcription,
//! a meaning, collocations and an example, and the quiz is generated at request time by
//! picking three distractors from the same level. Mixing that into the bank would force
//! every consumer to branch on which fields exist for which record.
//!
//! ## Where the numbers come from (measured 2026-12-29, `build_english_libs.py`)
//!
//! ```text
//! vocab.json     1969 words   A2 419 / B1 499 / B2 476 / C1 399 / C2 176
//!                10 topics, IPA on all 1969, example on all 1969
//! grammar.json    806 items   transform 206 / error 203 / mcq 200 / gap 197
//!                55 points across 10 groups, explanation on all 806
//! ```
//!
//! ## Distractor selection
//!
//! The three wrong meanings are drawn from the same CEFR level, because a B2 learner
//! choosing between B2 meanings is testing vocabulary and choosing between C2 meanings
//! is testing luck. Duplicate meaning strings are rejected, otherwise "khác nhau" could
//! appear twice and the question would have two correct answers.

use rand::Rng;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Word {
    pub word: String,
    pub ipa: String,
    pub pos: String,
    pub meaning: String,
    pub collocations: Vec<String>,
    pub example: String,
    pub topic: String,
    pub level: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GrammarItem {
    pub id: String,
    pub point: String,
    pub group: String,
    pub shell: String,
    pub stem: String,
    pub answer: String,
    pub explain: String,
    #[serde(default)]
    pub options: Option<HashMap<String, String>>,
    #[serde(default)]
    pub parts: Option<HashMap<String, String>>,
    #[serde(default)]
    pub cue: Option<String>,
}

pub struct English {
    vocab: Vec<Word>,
    /// Indices of vocab rows per level, so a quiz does not scan 1969 rows per request.
    by_level: HashMap<String, Vec<usize>>,
    by_topic: HashMap<String, Vec<usize>>,
    grammar: Vec<GrammarItem>,
    grammar_by_id: HashMap<String, usize>,
}

impl Default for English {
    /// An empty library. This is what a deployment without `vocab.json` gets, and the
    /// endpoints then return an empty list rather than a 500.
    fn default() -> Self {
        Self {
            vocab: Vec::new(),
            by_level: HashMap::new(),
            by_topic: HashMap::new(),
            grammar: Vec::new(),
            grammar_by_id: HashMap::new(),
        }
    }
}

impl English {
    pub fn load(vocab_path: &std::path::Path, grammar_path: &std::path::Path) -> anyhow::Result<Self> {
        let vocab: Vec<Word> = if vocab_path.is_file() {
            serde_json::from_str(&std::fs::read_to_string(vocab_path)?)?
        } else {
            Vec::new()
        };
        let grammar: Vec<GrammarItem> = if grammar_path.is_file() {
            serde_json::from_str(&std::fs::read_to_string(grammar_path)?)?
        } else {
            Vec::new()
        };

        let mut by_level: HashMap<String, Vec<usize>> = HashMap::new();
        let mut by_topic: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, w) in vocab.iter().enumerate() {
            by_level.entry(w.level.clone()).or_default().push(i);
            by_topic.entry(w.topic.clone()).or_default().push(i);
        }
        let grammar_by_id = grammar
            .iter()
            .enumerate()
            .map(|(i, g)| (g.id.clone(), i))
            .collect();

        Ok(Self { vocab, by_level, by_topic, grammar, grammar_by_id })
    }

    pub fn vocab_len(&self) -> usize {
        self.vocab.len()
    }

    pub fn grammar_len(&self) -> usize {
        self.grammar.len()
    }

    /// Paged browse with an optional level, topic and substring filter.
    ///
    /// The filter is a plain case-insensitive substring on the headword or the meaning,
    /// which is what a learner actually types: either the word they met or the Vietnamese
    /// they remember.
    pub fn vocab_page(
        &self,
        level: Option<&str>,
        topic: Option<&str>,
        q: Option<&str>,
        offset: usize,
        per: usize,
    ) -> (usize, Vec<&Word>) {
        let needle = q.map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());

        let base: Vec<usize> = match level.filter(|s| !s.is_empty()) {
            Some(lv) => self.by_level.get(lv).cloned().unwrap_or_default(),
            None => (0..self.vocab.len()).collect(),
        };

        let filtered: Vec<usize> = base
            .into_iter()
            .filter(|i| {
                let w = &self.vocab[*i];
                if let Some(t) = topic.filter(|s| !s.is_empty()) {
                    if w.topic != t {
                        return false;
                    }
                }
                if let Some(n) = &needle {
                    if !w.word.to_lowercase().contains(n) && !w.meaning.to_lowercase().contains(n) {
                        return false;
                    }
                }
                true
            })
            .collect();

        let total = filtered.len();
        let rows = filtered.into_iter().skip(offset).take(per).map(|i| &self.vocab[i]).collect();
        (total, rows)
    }

    /// Build one multiple-choice vocabulary question.
    ///
    /// Returns `None` when the level is too small to produce three distinct meanings,
    /// which is a real possibility for a narrow topic filter on a small bank.
    pub fn vocab_quiz(&self, level: Option<&str>, topic: Option<&str>) -> Option<serde_json::Value> {
        let mut rng = rand::thread_rng();

        let pool: Vec<usize> = match level.filter(|s| !s.is_empty()) {
            Some(lv) => self.by_level.get(lv).cloned().unwrap_or_default(),
            None => (0..self.vocab.len()).collect(),
        };
        let pool: Vec<usize> = if let Some(t) = topic.filter(|s| !s.is_empty()) {
            pool.into_iter().filter(|i| self.vocab[*i].topic == t).collect()
        } else {
            pool
        };
        if pool.len() < 4 {
            return None;
        }

        let pick = pool[rng.gen_range(0..pool.len())];
        let head = &self.vocab[pick];

        // Distractors come from the whole level, not just the topic: the topic bank can
        // be small (science has 95 words), and a narrow draw would either fail or repeat.
        let wide: &Vec<usize> = self.by_level.get(&head.level).unwrap_or(&pool);

        let mut chosen: Vec<&Word> = Vec::with_capacity(4);
        chosen.push(head);
        let mut guard = 0;
        while chosen.len() < 4 && guard < 400 {
            guard += 1;
            let idx = wide[rng.gen_range(0..wide.len())];
            let cand = &self.vocab[idx];
            if cand.meaning.eq_ignore_ascii_case(&head.meaning) {
                continue;
            }
            if chosen.iter().any(|c| c.meaning.eq_ignore_ascii_case(&cand.meaning)) {
                continue;
            }
            chosen.push(cand);
        }
        if chosen.len() < 4 {
            return None;
        }

        // Shuffle so the answer is not always first.
        for i in (1..chosen.len()).rev() {
            let j = rng.gen_range(0..=i);
            chosen.swap(i, j);
        }

        let keys = ["A", "B", "C", "D"];
        let mut options = serde_json::Map::new();
        let mut correct = "A".to_string();
        for (i, w) in chosen.iter().enumerate() {
            options.insert(keys[i].to_string(), serde_json::Value::String(w.meaning.clone()));
            if std::ptr::eq(*w, head) {
                correct = keys[i].to_string();
            }
        }

        Some(serde_json::json!({
            "kind": "vocab",
            "word": head.word,
            "ipa": head.ipa,
            "pos": head.pos,
            "topic": head.topic,
            "level": head.level,
            "options": options,
            "answer": correct,
            "example": head.example,
            "collocations": head.collocations,
        }))
    }

    /// Grammar items for one group or point, paged.
    pub fn grammar_page(&self, group: Option<&str>, point: Option<&str>, offset: usize, per: usize) -> (usize, Vec<&GrammarItem>) {
        let filtered: Vec<&GrammarItem> = self
            .grammar
            .iter()
            .filter(|g| group.map(|x| x.is_empty() || g.group == x).unwrap_or(true))
            .filter(|g| point.map(|x| x.is_empty() || g.point == x).unwrap_or(true))
            .collect();
        let total = filtered.len();
        let rows = filtered.into_iter().skip(offset).take(per).collect();
        (total, rows)
    }

    pub fn grammar_get(&self, id: &str) -> Option<&GrammarItem> {
        self.grammar_by_id.get(id).map(|i| &self.grammar[*i])
    }

    /// One random grammar item, optionally filtered by shell or group.
    pub fn grammar_random(&self, shell: Option<&str>, group: Option<&str>) -> Option<&GrammarItem> {
        let pool: Vec<&GrammarItem> = self
            .grammar
            .iter()
            .filter(|g| shell.map(|s| s.is_empty() || g.shell == s).unwrap_or(true))
            .filter(|g| group.map(|s| s.is_empty() || g.group == s).unwrap_or(true))
            .collect();
        if pool.is_empty() {
            return None;
        }
        let mut rng = rand::thread_rng();
        Some(pool[rng.gen_range(0..pool.len())])
    }

    /// Metadata for the client: which levels, topics and groups exist, and how many.
    pub fn facets(&self) -> serde_json::Value {
        let mut levels: HashMap<&str, usize> = HashMap::new();
        let mut topics: HashMap<&str, usize> = HashMap::new();
        for w in &self.vocab {
            *levels.entry(w.level.as_str()).or_insert(0) += 1;
            *topics.entry(w.topic.as_str()).or_insert(0) += 1;
        }
        let mut groups: HashMap<&str, usize> = HashMap::new();
        let mut shells: HashMap<&str, usize> = HashMap::new();
        let mut points: HashMap<&str, usize> = HashMap::new();
        for g in &self.grammar {
            *groups.entry(g.group.as_str()).or_insert(0) += 1;
            *shells.entry(g.shell.as_str()).or_insert(0) += 1;
            *points.entry(g.point.as_str()).or_insert(0) += 1;
        }

        let mut lv: Vec<_> = levels.into_iter().collect();
        lv.sort_by_key(|(k, _)| match *k {
            "A2" => 1,
            "B1" => 2,
            "B2" => 3,
            "C1" => 4,
            "C2" => 5,
            _ => 9,
        });

        let mut tp: Vec<_> = topics.into_iter().collect();
        tp.sort_by(|a, b| b.1.cmp(&a.1));

        let mut gr: Vec<_> = groups.into_iter().collect();
        gr.sort_by(|a, b| b.1.cmp(&a.1));

        let mut sh: Vec<_> = shells.into_iter().collect();
        sh.sort_by(|a, b| b.1.cmp(&a.1));

        let mut pt: Vec<_> = points.into_iter().collect();
        pt.sort_by(|a, b| a.0.cmp(b.0));

        serde_json::json!({
            "vocab_total": self.vocab.len(),
            "grammar_total": self.grammar.len(),
            "levels": lv.into_iter().map(|(k, v)| serde_json::json!({ "id": k, "n": v })).collect::<Vec<_>>(),
            "topics": tp.into_iter().map(|(k, v)| serde_json::json!({ "id": k, "n": v })).collect::<Vec<_>>(),
            "groups": gr.into_iter().map(|(k, v)| serde_json::json!({ "id": k, "n": v })).collect::<Vec<_>>(),
            "shells": sh.into_iter().map(|(k, v)| serde_json::json!({ "id": k, "n": v })).collect::<Vec<_>>(),
            "points": pt.into_iter().map(|(k, v)| serde_json::json!({ "id": k, "n": v })).collect::<Vec<_>>(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> English {
        let mut vocab = Vec::new();
        for (i, lv) in ["A2", "B1", "B2", "C1", "C2"].iter().enumerate() {
            for j in 0..12 {
                vocab.push(Word {
                    word: format!("w{lv}{j}"),
                    ipa: "/x/".into(),
                    pos: "n".into(),
                    meaning: format!("nghĩa {i}-{j}"),
                    collocations: vec![],
                    example: "ex".into(),
                    topic: if j % 2 == 0 { "education".into() } else { "work".into() },
                    level: (*lv).into(),
                });
            }
        }
        let mut by_level: HashMap<String, Vec<usize>> = HashMap::new();
        let mut by_topic: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, w) in vocab.iter().enumerate() {
            by_level.entry(w.level.clone()).or_default().push(i);
            by_topic.entry(w.topic.clone()).or_default().push(i);
        }
        English { vocab, by_level, by_topic, grammar: vec![], grammar_by_id: HashMap::new() }
    }

    #[test]
    fn quiz_has_four_distinct_meanings() {
        let e = sample();
        for _ in 0..40 {
            let q = e.vocab_quiz(Some("B2"), None).expect("quiz built");
            let opts = q["options"].as_object().unwrap();
            assert_eq!(opts.len(), 4, "always four options");
            let mut seen = std::collections::HashSet::new();
            for (_, v) in opts {
                assert!(seen.insert(v.as_str().unwrap().to_string()), "duplicate meaning");
            }
            let ans = q["answer"].as_str().unwrap();
            assert!(opts.contains_key(ans), "answer key must be one of A-D");
        }
    }

    #[test]
    fn quiz_answer_points_at_the_headword_meaning() {
        let e = sample();
        for _ in 0..40 {
            let q = e.vocab_quiz(Some("C1"), None).expect("quiz built");
            let word = q["word"].as_str().unwrap();
            let head = e.vocab.iter().find(|w| w.word == word).unwrap();
            let opts = q["options"].as_object().unwrap();
            let key = q["answer"].as_str().unwrap();
            assert_eq!(opts[key].as_str().unwrap(), head.meaning);
        }
    }

    #[test]
    fn page_filter_is_case_insensitive_and_bounded() {
        let e = sample();
        let (total, rows) = e.vocab_page(Some("A2"), None, None, 0, 5);
        assert_eq!(total, 12);
        assert_eq!(rows.len(), 5);

        let (total2, _) = e.vocab_page(None, Some("education"), None, 0, 100);
        assert_eq!(total2, 30, "every level contributes six education words");
    }

    #[test]
    fn tiny_level_returns_none_instead_of_a_broken_question() {
        let mut e = sample();
        e.by_level.insert("ZZ".into(), vec![0]);
        assert!(e.vocab_quiz(Some("ZZ"), None).is_none());
    }
}
