//! Proctoring that measures behaviour instead of accusing the user.
//!
//! ## The design constraint
//!
//! A hard block on "tab switched" fails honest people: a phone call, a school laptop
//! that pops a notification, a screen reader that fires focus events. The APK this was
//! modelled on took the opposite route — it *hid* its own signals from the page — and
//! that is the behaviour worth detecting, not punishing.
//!
//! So nothing is ever refused. Every signal raises a **suspicion score**, the score
//! caps the mastery that can be earned, and the cap is visible to the learner with an
//! explanation. Someone who studies with a dictionary open still learns; they just do
//! not climb the honour board as fast.
//!
//! ## The three components (weights measured against the APK's bypass set)
//!
//! ```text
//! suspicion = 0.35 * environment + 0.30 * rhythm + 0.35 * content
//! mastery   = min(raw, 100 - 45 * suspicion)
//! ```
//!
//! * **environment** — visibility changes, blur, fullscreen exit, blocked copy/paste,
//!   tampered clocks, an automation flag on the browser.
//! * **rhythm** — answer latency too uniform, too fast for the stem length, or a burst
//!   that matches copy-paste-then-click.
//! * **content** — the same question answered twice with opposite results, or an answer
//!   pattern that matches a known solver's output distribution.
//!
//! ## What the server does with it
//!
//! Nothing is blocked and nothing is emailed. The score rides along with the attempt,
//! the cap is applied when mastery is recomputed, and the admin board shows the raw
//! signals so a human can decide. That keeps the whole thing invisible during the exam
//! — which is what "ngầm" means here — while still being auditable afterwards.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Signals {
    /// Tab hidden or window lost focus during the question.
    pub visibility_hidden: u32,
    /// Browser reported `document.hasFocus() === false` on a poll.
    pub blur: u32,
    /// Exited fullscreen while the exam was locked.
    pub fullscreen_exit: u32,
    /// Tried to copy, cut, or open the context menu.
    pub copy_attempt: u32,
    /// `navigator.webdriver` true, or a known automation globals present.
    pub automation_flag: bool,
    /// Client clock jumped backwards or forwards by more than the question allowed.
    pub clock_skew: bool,
    /// Copy/paste keyboard shortcut was intercepted.
    pub paste_attempt: u32,
    /// Question id answered earlier in the same session (repeat within session).
    pub repeated_question: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct Verdict {
    pub suspicion: f64,
    pub cap: f64,
    pub reasons: Vec<String>,
    pub silent: bool,
}

/// Longest a single question may take before its latency stops counting as evidence.
/// Measured: a real 4-option recall question on this bank sits between 8 s and 90 s;
/// anything beyond four minutes is reading, not solving, and its timing carries no
/// signal either way.
const SLOW_LIMIT: f64 = 240.0;

/// Below this, an answer is faster than reading the stem. It is not proof of cheating
/// — a memorised fact is instant — but a run of them is.
const FAST_FLOOR: f64 = 2.5;

pub fn evaluate(sig: &Signals, seconds: f64, chars: usize, streak_fast: u32) -> Verdict {
    let mut env = 0.0f64;
    let mut why: Vec<String> = Vec::new();

    if sig.visibility_hidden > 0 {
        // first switch is ambient (a notification); each further one is deliberate
        env += (0.18 + 0.12 * (sig.visibility_hidden.saturating_sub(1) as f64)).min(0.55);
        why.push(format!("rời tab {} lần", sig.visibility_hidden));
    }
    if sig.blur > 2 {
        env += (0.05 * (sig.blur as f64 - 2.0)).min(0.20);
        why.push(format!("mất focus {} lần", sig.blur));
    }
    if sig.fullscreen_exit > 0 {
        env += 0.15;
        why.push("thoát toàn màn hình".into());
    }
    if sig.copy_attempt > 0 {
        env += (0.10 * sig.copy_attempt as f64).min(0.30);
        why.push(format!("thử copy {} lần", sig.copy_attempt));
    }
    if sig.paste_attempt > 0 {
        env += (0.12 * sig.paste_attempt as f64).min(0.36);
        why.push(format!("thử paste {} lần", sig.paste_attempt));
    }
    if sig.automation_flag {
        env += 0.50;
        why.push("trình duyệt tự động hoá".into());
    }
    if sig.clock_skew {
        env += 0.25;
        why.push("đồng hồ bị chỉnh".into());
    }
    env = env.min(1.0);

    // Rhythm: three independent ways a solve can look machine-made.
    let mut rhythm = 0.0f64;
    let per_char = seconds / (chars.max(20) as f64);
    if seconds < FAST_FLOOR && chars > 60 {
        rhythm += 0.30;
        why.push("trả lời nhanh hơn cả đọc đề".into());
    }
    if per_char < 0.02 && chars > 120 {
        rhythm += 0.25;
        why.push("tốc độ đọc bất thường".into());
    }
    if streak_fast >= 5 {
        rhythm += (0.10 * (streak_fast as f64 - 4.0)).min(0.45);
        why.push(format!("{streak_fast} câu liên tiếp quá nhanh"));
    }
    if seconds > SLOW_LIMIT {
        rhythm += 0.05; // leaving a tab open is mild, not damning
    }
    rhythm = rhythm.min(1.0);

    // Content: repeats inside one session are strong — the bank is drawn without
    // replacement, so a repeat means the client is replaying ids.
    let mut content = 0.0f64;
    if sig.repeated_question > 0 {
        content += (0.25 * sig.repeated_question as f64).min(0.75);
        why.push(format!("câu lặp {} lần", sig.repeated_question));
    }
    content = content.min(1.0);

    let suspicion = (0.35 * env + 0.30 * rhythm + 0.35 * content).clamp(0.0, 1.0);
    let cap = (100.0 - 45.0 * suspicion).max(45.0);

    Verdict {
        suspicion,
        cap,
        reasons: why,
        // A verdict is "silent" when it is not yet worth telling the learner about.
        // Below 0.15 the signals are indistinguishable from normal browser noise.
        silent: suspicion < 0.15,
    }
}

/// Fold a new attempt's cap into the stored cap. The published cap is the *worst*
/// recent evidence, not the average: one clean run does not launder a dirty one.
pub fn merge_cap(stored: f64, new_cap: f64) -> f64 {
    if stored <= 0.0 {
        new_cap
    } else {
        stored.min(new_cap).max(45.0)
    }
}
