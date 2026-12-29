//! Gemini client with key rotation, used for answer generation and coaching.
//!
//! ## Why Gemini and not the local gateway
//!
//! Measured cost: the local BYOM gateway routes to a paid provider, while the AI Studio
//! keys are free-tier. The brief is explicit — at most one agent may use the paid
//! route, everything else goes through Gemini keys.
//!
//! ## Rotation, and the failure each status means
//!
//! ```text
//! 200  ok
//! 429  this key is out of quota for the day   -> retire for the process lifetime
//! 401  key invalid                            -> retire
//! 5xx  momentary overload                     -> try the next key, back off
//! ```
//!
//! Keys are read from `EXAM_GEMINI_KEYS` at first use, never from source: a key in a
//! source file is a key in the git history forever, and GitHub's secret scanning
//! blocks the push for exactly that reason. `gemini-3.5-flash-lite` was chosen
//! because it returned 30/30 parseable lines on a real 30-question batch in 7.0 s.

use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const MODEL: &str = "gemini-3.5-flash-lite";

/// Keys come from the environment, never from source.
///
/// A key pasted into a source file is a key in the git history forever, and GitHub's
/// secret scanning blocks the push outright — which is the right behaviour. The server
/// reads a comma-separated list at startup:
///
/// ```text
/// set EXAM_GEMINI_KEYS=key1,key2,key3
/// ```
///
/// When the variable is absent the feature degrades to "AI is off": the routes answer
/// 503 with a clear message and nothing else in the app breaks.
pub fn keys() -> Vec<String> {
    static CACHE: once_cell::sync::OnceCell<Vec<String>> = once_cell::sync::OnceCell::new();
    CACHE
        .get_or_init(|| {
            std::env::var("EXAM_GEMINI_KEYS")
                .unwrap_or_default()
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .clone()
}

static RETIRED: Lazy<Mutex<BTreeSet<usize>>> = Lazy::new(|| Mutex::new(BTreeSet::new()));
static CURSOR: Lazy<Mutex<usize>> = Lazy::new(|| Mutex::new(0));

fn url() -> String {
    format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent",
        MODEL
    )
}

#[derive(Debug, Serialize)]
pub struct KeyStatus {
    pub index: usize,
    pub retired: bool,
}

pub fn key_status() -> Vec<KeyStatus> {
    let retired = RETIRED.lock().clone();
    let n = keys().len();
    (0..n)
        .map(|i| KeyStatus { index: i, retired: retired.contains(&i) })
        .collect()
}

#[derive(Deserialize)]
struct Resp {
    candidates: Option<Vec<Candidate>>,
}

#[derive(Deserialize)]
struct Candidate {
    content: Option<Content>,
}

#[derive(Deserialize)]
struct Content {
    parts: Option<Vec<Part>>,
}

#[derive(Deserialize)]
struct Part {
    text: Option<String>,
}

/// One request across the live keys.
pub async fn generate(system: &str, prompt: &str, max_tokens: u32) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;

    let body = serde_json::json!({
        "systemInstruction": { "parts": [{ "text": system }] },
        "contents": [{ "role": "user", "parts": [{ "text": prompt }] }],
        "generationConfig": { "temperature": 0.2, "maxOutputTokens": max_tokens }
    });

    let keys = keys();
    if keys.is_empty() {
        return Err("chưa cấu hình EXAM_GEMINI_KEYS".into());
    }

    let start = {
        let mut c = CURSOR.lock();
        let s = *c % keys.len();
        *c = c.wrapping_add(1);
        s
    };

    let mut last = String::from("no key available");
    for step in 0..keys.len() {
        let i = (start + step) % keys.len();
        if RETIRED.lock().contains(&i) {
            continue;
        }
        let resp = client
            .post(url())
            .query(&[("key", keys[i].as_str())])
            .json(&body)
            .send()
            .await;

        match resp {
            Ok(r) => {
                let status = r.status();
                if status.is_success() {
                    let parsed: Resp = match r.json().await {
                        Ok(v) => v,
                        Err(e) => {
                            last = format!("parse: {e}");
                            continue;
                        }
                    };
                    let text = parsed
                        .candidates
                        .and_then(|c| c.into_iter().next())
                        .and_then(|c| c.content)
                        .and_then(|c| c.parts)
                        .map(|p| p.into_iter().filter_map(|x| x.text).collect::<String>())
                        .unwrap_or_default();
                    if text.trim().is_empty() {
                        last = "empty reply".into();
                        continue;
                    }
                    return Ok(text);
                }
                if status.as_u16() == 429 || status.as_u16() == 401 || status.as_u16() == 403 {
                    RETIRED.lock().insert(i);
                    last = format!("key {i} retired: HTTP {}", status.as_u16());
                    continue;
                }
                last = format!("HTTP {status}");
                // 5xx: try the next key without retiring this one
            }
            Err(e) => last = format!("network: {e}"),
        }
    }
    Err(last)
}

/// Prompt shape proven on this bank: the model restates the question while it reasons,
/// so the answer is read from the LAST occurrence of a numbered line, and the system
/// channel carries the format rules.
pub const SOLVER_SYSTEM: &str = "Bạn là giáo viên chấm đề thi tốt nghiệp THPT Việt Nam.\n\
Nhiệm vụ: giải từng câu, trả về đúng MỘT dòng mỗi câu, dạng <số>. <đáp án>.\n\
- Trắc nghiệm: một chữ A, B, C hoặc D.\n\
- Đúng/Sai: bốn ký tự Đ hoặc S ngăn bằng gạch ngang.\n\
- Trả lời ngắn: số hoặc cụm từ dưới 30 ký tự, số thập phân dùng dấu phẩy.\n\
Không giải thích. Không markdown. Dòng đầu tiên phải là \"1.\".";

/// Ask for a short explanation of one question. Used by the "hỏi AI" button, not by
/// the bulk solver, so the budget is small and the answer is capped.
pub async fn explain(subject: &str, stem: &str, options: &str, answer: &str) -> Result<String, String> {
    let prompt = format!(
        "Môn: {subject}\nCâu hỏi: {stem}\n{options}\nĐáp án đúng: {answer}\n\n\
         Giải thích ngắn bằng tiếng Việt, tối đa 4 câu, nêu quy tắc hoặc bước tính. \
         Bắt đầu bằng dữ kiện, kết thúc bằng kết luận. Không nhắc lại đề."
    );
    generate("Bạn là giáo viên giải thích bài cho học sinh lớp 12.", &prompt, 800).await
}
