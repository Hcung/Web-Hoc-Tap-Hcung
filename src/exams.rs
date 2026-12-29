//! Exam papers: the real corpus, graded server-side.
//!
//! ## What this adds over `state.rs`
//!
//! `state.rs` serves the 1.095 practice questions one at a time, drawn without
//! replacement. That is right for drilling a topic and wrong for sitting a paper: a
//! paper has a fixed set of questions in a fixed order, a time limit, and one score at
//! the end.
//!
//! ## Measured contents (`build_exam_corpus.py`, 2026-12-29)
//!
//! ```text
//! 252 papers, 11.799 gradable questions, 7.0 MB
//!   by subject  hoa 7231 / sinh 2429 / vatly 1597 / toan 542
//!   by type     mcq 7106 / short_answer 3334 / true_false 1359
//!   by term     tn 5378 / hk2 4150 / khac 2254 / hk1 17
//!   sizes       40+ 97 papers, 20-39 86, 10-19 47, 5-9 22
//! ```
//!
//! Only questions with an answer are in here. A paper that cannot be graded is worse
//! than no paper: it marks a correct answer wrong and teaches the learner to distrust
//! the whole site.
//!
//! ## Why the answer is not sent with the paper
//!
//! `paper()` strips `answer` and `confidence` before serialising. The client grades
//! nothing; it posts the answers back and the server scores them. A learner who opens
//! devtools finds the questions and no keys, which is the only property that makes a
//! timed paper meaningful.

use rand::Rng;
use serde::Serialize;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize)]
pub struct PaperQuestion {
    pub id: String,
    #[serde(rename = "type")]
    pub qtype: String,
    pub stem: String,
    pub options: HashMap<String, String>,
    pub statements: Vec<Stmt>,
    pub figure: bool,
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct Stmt {
    pub key: String,
    pub text: String,
}

#[derive(Debug, Clone)]
pub struct AnswerKey {
    pub answer: String,
    pub confidence: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct PaperMeta {
    pub id: String,
    pub title: String,
    pub subject: String,
    pub term: String,
    pub topic: String,
    /// Teacher or centre that produced the paper, empty when unknown.
    pub author: String,
    /// `basic` or `advanced`.
    pub tier: String,
    pub count: usize,
    /// Sum of the per-type weights, so the client can show "tối đa N điểm".
    pub max_score: f64,
}

#[derive(Debug, Clone)]
pub struct Paper {
    pub id: String,
    pub title: String,
    pub subject: String,
    pub term: String,
    pub topic: String,
    pub author: String,
    pub tier: String,
    pub questions: Vec<PaperQuestion>,
    pub keys: HashMap<String, AnswerKey>,
}

impl Paper {
    pub fn meta(&self, id: &str) -> PaperMeta {
        PaperMeta {
            id: id.to_string(),
            title: self.title.clone(),
            subject: self.subject.clone(),
            term: self.term.clone(),
            topic: self.topic.clone(),
            author: self.author.clone(),
            tier: self.tier.clone(),
            count: self.questions.len(),
            max_score: self
                .questions
                .iter()
                .map(|q| weight(&q.qtype))
                .sum::<f64>(),
        }
    }
}

/// Weight per question type, matching the graduation exam structure: a true/false
/// question carries four statements and is worth more thought than a single-choice one,
/// and a short answer has to be produced rather than recognised.
pub fn weight(qtype: &str) -> f64 {
    match qtype {
        "true_false" => 1.0,
        "short_answer" => 0.75,
        _ => 0.5,
    }
}

pub struct Exams {
    papers: Vec<Paper>,
    by_id: HashMap<String, usize>,
    /// Paper ids grouped by subject, for the browse list.
    by_subject: HashMap<String, Vec<usize>>,
    by_term: HashMap<String, Vec<usize>>,
}

impl Default for Exams {
    fn default() -> Self {
        Self {
            papers: Vec::new(),
            by_id: HashMap::new(),
            by_subject: HashMap::new(),
            by_term: HashMap::new(),
        }
    }
}

fn basic_tier() -> String {
    "basic".to_string()
}

#[derive(serde::Deserialize)]
struct RawPaper {
    id: String,
    title: String,
    subject: String,
    term: String,
    #[serde(default)]
    topic: String,
    #[serde(default)]
    author: String,
    #[serde(default = "basic_tier")]
    tier: String,
    questions: Vec<RawQuestion>,
}

#[derive(serde::Deserialize)]
struct RawQuestion {
    id: String,
    #[serde(rename = "type")]
    qtype: String,
    stem: String,
    #[serde(default)]
    options: HashMap<String, String>,
    #[serde(default)]
    statements: Vec<Stmt>,
    answer: String,
    #[serde(default)]
    confidence: String,
    #[serde(default)]
    figure: bool,
}

impl Exams {
    pub fn load(path: &std::path::Path) -> anyhow::Result<Self> {
        if !path.is_file() {
            return Ok(Self::default());
        }
        let raw: Vec<RawPaper> = serde_json::from_str(&std::fs::read_to_string(path)?)?;

        let mut papers = Vec::with_capacity(raw.len());
        let mut by_id = HashMap::new();
        let mut by_subject: HashMap<String, Vec<usize>> = HashMap::new();
        let mut by_term: HashMap<String, Vec<usize>> = HashMap::new();

        for (i, r) in raw.into_iter().enumerate() {
            let mut keys = HashMap::new();
            let mut questions = Vec::with_capacity(r.questions.len());
            for q in r.questions {
                keys.insert(
                    q.id.clone(),
                    AnswerKey { answer: q.answer, confidence: q.confidence },
                );
                questions.push(PaperQuestion {
                    id: q.id,
                    qtype: q.qtype,
                    stem: q.stem,
                    options: q.options,
                    statements: q.statements,
                    figure: q.figure,
                });
            }
            let p = Paper {
                id: r.id.clone(),
                title: r.title,
                subject: r.subject.clone(),
                term: r.term.clone(),
                topic: r.topic,
                author: r.author,
                tier: r.tier,
                questions,
                keys,
            };
            by_id.insert(r.id, i);
            by_subject.entry(p.subject.clone()).or_default().push(i);
            by_term.entry(p.term.clone()).or_default().push(i);
            papers.push(p);
        }

        Ok(Self { papers, by_id, by_subject, by_term })
    }

    pub fn len(&self) -> usize {
        self.papers.len()
    }

    pub fn is_empty(&self) -> bool {
        self.papers.is_empty()
    }

    pub fn question_total(&self) -> usize {
        self.papers.iter().map(|p| p.questions.len()).sum()
    }

    /// Browse list. `term` filters to `tn` (graduation revision), `hk2`, `hk1` or `khac`.
    pub fn list(
        &self,
        subject: Option<&str>,
        term: Option<&str>,
        q: Option<&str>,
        offset: usize,
        per: usize,
    ) -> (usize, Vec<PaperMeta>) {
        self.list_tiered(subject, term, q, None, offset, per)
    }

    /// Same as `list`, plus a tier filter applied **before** paging.
    ///
    /// Filtering after paging produces an empty page whenever the first `per` papers all
    /// belong to the other tier — which is the normal case here, since `hoa` alone has 119
    /// advanced and 88 basic.
    pub fn list_tiered(
        &self,
        subject: Option<&str>,
        term: Option<&str>,
        q: Option<&str>,
        tier: Option<&str>,
        offset: usize,
        per: usize,
    ) -> (usize, Vec<PaperMeta>) {
        let needle = q.map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());

        let filtered: Vec<&Paper> = self
            .papers
            .iter()
            .filter(|p| subject.map(|s| s.is_empty() || p.subject == s).unwrap_or(true))
            .filter(|p| term.map(|s| s.is_empty() || p.term == s).unwrap_or(true))
            .filter(|p| tier.map(|t| t.is_empty() || p.tier == t).unwrap_or(true))
            .filter(|p| {
                needle
                    .as_ref()
                    .map(|n| {
                        p.title.to_lowercase().contains(n)
                            || p.topic.to_lowercase().contains(n)
                    })
                    .unwrap_or(true)
            })
            .collect();

        let total = filtered.len();
        let rows = filtered
            .into_iter()
            .skip(offset)
            .take(per)
            .map(|p| p.meta(&p.id))
            .collect();
        (total, rows)
    }

    /// `(paper_id, tier)` at index `i`, for the startup seed. Returns `None` past the end.
    ///
    /// This exists instead of exposing `papers` so the only way to read the corpus stays
    /// through the same accessors the handlers use.
    pub fn meta_at(&self, i: usize) -> Option<(String, String)> {
        self.papers
            .get(i)
            .map(|p| (p.id.clone(), p.tier.clone()))
    }

    pub fn paper(&self, id: &str) -> Option<&Paper> {
        self.by_id.get(id).map(|i| &self.papers[*i])
    }

    /// A random paper, used by the "đề ngẫu nhiên" button so a learner who does not
    /// care which paper they sit still gets one in one click.
    pub fn random_paper(&self, subject: Option<&str>, term: Option<&str>) -> Option<&Paper> {
        let pool: Vec<&Paper> = self
            .papers
            .iter()
            .filter(|p| subject.map(|s| s.is_empty() || p.subject == s).unwrap_or(true))
            .filter(|p| term.map(|s| s.is_empty() || p.term == s).unwrap_or(true))
            .collect();
        if pool.is_empty() {
            return None;
        }
        let mut rng = rand::thread_rng();
        Some(pool[rng.gen_range(0..pool.len())])
    }

    /// Subject and term counts for the browse filters.
    pub fn facets(&self) -> serde_json::Value {
        let mut subj: HashMap<&str, (usize, usize)> = HashMap::new();
        let mut term: HashMap<&str, usize> = HashMap::new();
        for p in &self.papers {
            let e = subj.entry(p.subject.as_str()).or_insert((0, 0));
            e.0 += 1;
            e.1 += p.questions.len();
            *term.entry(p.term.as_str()).or_insert(0) += 1;
        }
        let mut s: Vec<_> = subj.into_iter().collect();
        s.sort_by(|a, b| b.1 .1.cmp(&a.1 .1));
        let mut t: Vec<_> = term.into_iter().collect();
        t.sort_by(|a, b| b.1.cmp(&a.1));

        serde_json::json!({
            "papers": self.papers.len(),
            "questions": self.question_total(),
            "subjects": s.into_iter()
                .map(|(k, (p, q))| serde_json::json!({ "id": k, "papers": p, "questions": q }))
                .collect::<Vec<_>>(),
            "terms": t.into_iter()
                .map(|(k, n)| serde_json::json!({ "id": k, "papers": n }))
                .collect::<Vec<_>>(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> Exams {
        let mut keys = HashMap::new();
        keys.insert(
            "q1".to_string(),
            AnswerKey { answer: "B".into(), confidence: "single-pass".into() },
        );
        keys.insert(
            "q2".to_string(),
            AnswerKey { answer: "ĐSSĐ".into(), confidence: "single-pass".into() },
        );
        let p = Paper {
            id: "p1".into(),
            title: "Đề thử".into(),
            subject: "hoa".into(),
            term: "hk2".into(),
            topic: "Chương 5".into(),
            author: "Thầy A".into(),
            tier: "basic".into(),
            questions: vec![
                PaperQuestion {
                    id: "q1".into(),
                    qtype: "mcq".into(),
                    stem: "Câu 1".into(),
                    options: HashMap::new(),
                    statements: vec![],
                    figure: false,
                },
                PaperQuestion {
                    id: "q2".into(),
                    qtype: "true_false".into(),
                    stem: "Câu 2".into(),
                    options: HashMap::new(),
                    statements: vec![],
                    figure: false,
                },
            ],
            keys,
        };
        let mut by_id = HashMap::new();
        by_id.insert("p1".to_string(), 0);
        let mut by_subject = HashMap::new();
        by_subject.insert("hoa".to_string(), vec![0]);
        let mut by_term = HashMap::new();
        by_term.insert("hk2".to_string(), vec![0]);
        Exams { papers: vec![p], by_id, by_subject, by_term }
    }

    #[test]
    fn max_score_weights_true_false_above_mcq() {
        let e = fixture();
        let m = e.paper("p1").unwrap().meta("p1");
        assert_eq!(m.count, 2);
        // mcq 0.5 + true_false 1.0
        assert!((m.max_score - 1.5).abs() < 1e-9);
    }

    #[test]
    fn list_filters_by_subject_and_term() {
        let e = fixture();
        assert_eq!(e.list(Some("hoa"), None, None, 0, 10).0, 1);
        assert_eq!(e.list(Some("toan"), None, None, 0, 10).0, 0);
        assert_eq!(e.list(None, Some("hk2"), None, 0, 10).0, 1);
        assert_eq!(e.list(None, Some("tn"), None, 0, 10).0, 0);
    }

    #[test]
    fn title_search_is_case_insensitive() {
        let e = fixture();
        assert_eq!(e.list(None, None, Some("ĐỀ THỬ"), 0, 10).0, 1);
        assert_eq!(e.list(None, None, Some("không có"), 0, 10).0, 0);
    }
}
