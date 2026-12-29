//! Answer comparison, per question type.
//!
//! Each type needs different normalisation, and getting it wrong produces false
//! negatives that look like the learner is wrong:
//!
//! * **mcq** — the model may answer `B.` or `B)`. Compare the first ASCII letter.
//! * **true_false** — `Đ-S-Đ-S` and `ĐSĐS` are the same answer; `S` and `Đ` are the
//!   only symbols that matter.
//! * **short_answer** — the bank uses Vietnamese decimal commas (`4,48`), and learners
//!   type dots. Converting both to one form before comparing is the difference between
//!   a correct answer being marked wrong and not.

/// Normalise an mcq answer to a single uppercase letter, or empty.
pub fn letter(s: &str) -> String {
    let t = s.trim().trim_matches(|c: char| !c.is_alphanumeric());
    if let Some(c) = t.chars().next() {
        let u = c.to_ascii_uppercase();
        if ('A'..='D').contains(&u) {
            return u.to_string();
        }
    }
    String::new()
}

/// True/false answers carry exactly four Đ/S marks in order.
pub fn tf_marks(s: &str) -> String {
    s.chars()
        .filter_map(|c| match c {
            'Đ' | 'đ' | 'D' | 'd' => Some('Đ'),
            'S' | 's' => Some('S'),
            _ => None,
        })
        .take(4)
        .collect()
}

/// Short answers: case, spacing, and the decimal separator are all noise.
pub fn short_norm(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_space = false;
    for c in s.trim().chars() {
        if c.is_whitespace() {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
            continue;
        }
        prev_space = false;
        match c {
            ',' => out.push('.'),
            _ => out.push(c.to_lowercase().next().unwrap_or(c)),
        }
    }
    out.trim_end_matches('.').to_string()
}

/// Does the learner's answer match the key?
pub fn check(qtype: &str, expected: &str, given: &str) -> bool {
    match qtype {
        "mcq" => !letter(given).is_empty() && letter(given) == letter(expected),
        "true_false" => {
            let a = tf_marks(given);
            let b = tf_marks(expected);
            // chars().count(), not len(): 'Đ' is two bytes in UTF-8, so len() would
            // read "ĐSĐS" as 6 and reject a correct answer every time.
            a.chars().count() == 4 && a == b
        }
        _ => {
            let a = short_norm(given);
            let b = short_norm(expected);
            if a == b {
                return true;
            }
            // numeric answers tolerate a different rounding of the same value
            if let (Ok(x), Ok(y)) = (a.parse::<f64>(), b.parse::<f64>()) {
                let diff = (x - y).abs();
                let scale = x.abs().max(y.abs()).max(1.0);
                return diff / scale < 0.005;
            }
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mcq_accepts_trailing_punctuation() {
        assert!(check("mcq", "B", "B."));
        assert!(check("mcq", "B", "b"));
        assert!(!check("mcq", "B", "C"));
    }

    #[test]
    fn tf_ignores_separators() {
        assert!(check("true_false", "Đ-S-Đ-S", "ĐSĐS"));
        assert!(check("true_false", "Đ-S-Đ-S", "đ-s-đ-s"));
        assert!(!check("true_false", "Đ-S-Đ-S", "Đ-S-S-Đ"));
    }

    #[test]
    fn tf_counts_four_marks_not_four_bytes() {
        // 'Đ' is 2 bytes; a byte-length check would make every true/false answer wrong.
        assert_eq!(tf_marks("ĐSĐS").chars().count(), 4);
        assert!(check("true_false", "ĐĐSS", "Đ-Đ-S-S"));
        assert!(!check("true_false", "ĐĐSS", "Đ-Đ-S"));
    }

    #[test]
    fn short_accepts_comma_or_dot() {
        assert!(check("short_answer", "4,48", "4.48"));
        assert!(check("short_answer", "4,48", "4,48"));
        assert!(check("short_answer", "1840", "1840"));
    }

    #[test]
    fn short_numeric_tolerance() {
        // 12,67 vs 12,7 is a rounding difference, not a wrong answer
        assert!(check("short_answer", "12,7", "12,67"));
        assert!(!check("short_answer", "12,7", "13,9"));
    }

    #[test]
    fn short_text_case_insensitive() {
        assert!(check("short_answer", "Phenol", "phenol"));
    }
}
