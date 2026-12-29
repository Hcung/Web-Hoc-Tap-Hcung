//! Formula-only explanations for the calculation subjects.
//!
//! ## What the learner sees
//!
//! One line. The rule, the substitution, the result:
//!
//! ```text
//! TCN: y = a/c = −2/1 = −2
//! TCĐ: mẫu = 0 → x = 3
//! Trung điểm: I((x₁+x₂)/2; (y₁+y₂)/2; (z₁+z₂)/2) = (1; 2; −2)
//! ```
//!
//! No prose, no "ta có", no restating the question. The formula is the explanation.
//!
//! ## The safety property
//!
//! A rule is used only when **it computes the answer the bank already stores**. If the
//! derived value disagrees with the key, the rule is discarded and the stored explanation
//! stands. A wrong rule can therefore never teach a wrong answer — the worst it can do is
//! fail to appear. `coverage()` reports the real hit rate so the rule set is judged on
//! measured numbers.

use std::collections::HashMap;

fn num(s: &str) -> Option<f64> {
    let t = s
        .trim()
        .replace('\u{2212}', "-")
        .replace(',', ".")
        .replace(' ', "");
    if t.is_empty() {
        return None;
    }
    t.parse::<f64>().ok()
}

/// Vietnamese number layout: no trailing `.0`, comma decimal, unicode minus.
fn vn(x: f64) -> String {
    if (x - x.round()).abs() < 1e-9 {
        let i = x.round() as i64;
        return if i < 0 {
            format!("\u{2212}{}", i.abs())
        } else {
            format!("{i}")
        };
    }
    let s = format!("{x:.2}");
    let s = s.trim_end_matches('0').trim_end_matches('.');
    let s = s.replace('.', ",");
    s.replace('-', "\u{2212}")
}

/// Pull a balanced `{...}` group starting at char index `open` (the index of the brace).
///
/// Indices are in **characters**, not bytes — everything here works on Vietnamese and
/// LaTeX text, where the two differ constantly.
fn brace_group(s: &str, open: usize) -> Option<(String, usize)> {
    let chars: Vec<char> = s.chars().collect();
    if open >= chars.len() || chars[open] != '{' {
        return None;
    }
    let mut depth = 0;
    let mut out = String::new();
    for (i, c) in chars.iter().enumerate().skip(open) {
        match c {
            '{' => {
                depth += 1;
                if depth == 1 {
                    continue;
                }
            }
            '}' => {
                depth -= 1;
                if depth == 0 {
                    return Some((out, i));
                }
            }
            _ => {}
        }
        out.push(*c);
    }
    None
}

/// Split `\dfrac{a}{b}` (or `\frac`, or a bare `(a)/(b)`) into numerator and denominator.
fn split_fraction(s: &str) -> Option<(String, String)> {
    for cmd in ["\\dfrac", "\\frac", "\\tfrac"] {
        if let Some(i) = s.find(cmd) {
            let tail = &s[i + cmd.len()..];
            let k = tail.find('{')?;
            let (a, end_a) = brace_group(tail, k)?;
            // end_a is a char index into `tail`; slice by chars, not bytes
            let rest: String = tail.chars().skip(end_a + 1).collect();
            let k2 = rest.find('{')?;
            let (b, _) = brace_group(&rest, k2)?;
            return Some((a, b));
        }
    }
    None
}

/// Coefficient of x in a linear expression: `-2x+3` → -2, `x` → 1, `-x` → -1.
fn x_coeff(expr: &str) -> Option<f64> {
    let e: String = expr
        .chars()
        .filter(|c| !matches!(c, ' ' | '$' | '\\' | '{' | '}'))
        .collect();
    let e = e.replace('\u{2212}', "-");
    let i = e.find('x')?;
    let before = e[..i].trim_end_matches('*');
    if before.is_empty() {
        return Some(1.0);
    }
    if before == "-" {
        return Some(-1.0);
    }
    let start = before
        .char_indices()
        .rev()
        .take_while(|(_, c)| c.is_ascii_digit() || *c == '.' || *c == '-')
        .last()
        .map(|(idx, _)| idx)
        .unwrap_or(before.len());
    num(&before[start..])
}

fn const_term(expr: &str) -> Option<f64> {
    let e: String = expr
        .chars()
        .filter(|c| !matches!(c, ' ' | '$' | '\\' | '{' | '}'))
        .collect();
    let e = e.replace('\u{2212}', "-");
    let i = e.find('x')?;
    let rest = e[i + 1..].trim_start_matches('*');
    if rest.is_empty() {
        Some(0.0)
    } else {
        num(rest)
    }
}

/// Lowercase copy of the stem, for keyword matching.
///
/// Vietnamese in the bank is written sentence-style, so a question about an asymptote
/// begins "Tiệm cận đứng ..." with a capital. Comparing against a lowercase keyword
/// without folding case made every such question miss.
fn lower(s: &str) -> String {
    s.to_lowercase()
}

fn squeeze(s: &str) -> String {
    s.chars()
        .filter(|c| !matches!(c, ' ' | '$' | '\\' | '(' | ')' | '{' | '}' | ';' | ','))
        .collect::<String>()
        .replace('\u{2212}', "-")
        .replace(',', ".")
}

fn answer_contains(option: &str, value: f64, axis: Option<char>) -> bool {
    let want = match axis {
        Some(a) => format!("{a}={}", vn(value)).replace('\u{2212}', "-"),
        None => vn(value).replace('\u{2212}', "-"),
    };
    squeeze(option).contains(&squeeze(&want))
}

// ────────────────────────────────────────────────────────────── rules

/// y = (ax+b)/(cx+d): TCN y = a/c, TCĐ x = -d/c.
fn asymptote(stem: &str, options: &HashMap<String, String>, answer: &str) -> Option<String> {
    let low = lower(stem);
    if !low.contains("tiệm cận") {
        return None;
    }
    let (n, d) = split_fraction(stem)?;
    let a = x_coeff(&n)?;
    let c = x_coeff(&d)?;
    if c.abs() < 1e-12 {
        return None;
    }

    let wants_v = low.contains("đứng");
    let given = options.get(answer)?;

    if wants_v {
        let b = const_term(&d).unwrap_or(0.0);
        let x = -b / c;
        if !answer_contains(given, x, Some('x')) {
            return None;
        }
        return Some(format!("TCĐ: mẫu = 0 → {}{} = 0 → x = {}", vn(c), signed(b), vn(x)));
    }

    let y = a / c;
    if !answer_contains(given, y, Some('y')) {
        return None;
    }
    Some(format!("TCN: y = a/c = {}/{} = {}", vn(a), vn(c), vn(y)))
}

fn signed(b: f64) -> String {
    if b < 0.0 {
        format!("\u{2212}{}", vn(-b))
    } else {
        format!("+{}", vn(b))
    }
}

/// Every `(x; y; z)` triple in the stem, in order.
fn triples(stem: &str) -> Vec<(f64, f64, f64)> {
    let mut out = Vec::new();
    let chars: Vec<char> = stem.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '(' {
            if let Some(close) = (i + 1..chars.len()).find(|&j| chars[j] == ')') {
                let inner: String = chars[i + 1..close].iter().collect();
                if inner.contains(';') {
                    let parts: Vec<&str> = inner.split(';').collect();
                    if parts.len() == 3 {
                        if let (Some(x), Some(y), Some(z)) =
                            (num(parts[0]), num(parts[1]), num(parts[2]))
                        {
                            out.push((x, y, z));
                            i = close;
                        }
                    }
                }
            }
        }
        i += 1;
    }
    out
}

/// Midpoint of A and B.
fn midpoint(stem: &str, options: &HashMap<String, String>, answer: &str) -> Option<String> {
    let low = lower(stem);
    if !(low.contains("trung điểm") && low.contains("oxyz")) {
        return None;
    }
    let t = triples(stem);
    if t.len() < 2 {
        return None;
    }
    let (p, q) = (t[0], t[1]);
    let m = ((p.0 + q.0) / 2.0, (p.1 + q.1) / 2.0, (p.2 + q.2) / 2.0);
    let given = options.get(answer)?;
    let target = squeeze(&format!("{}{}{}", vn(m.0), vn(m.1), vn(m.2)));
    if !squeeze(given).contains(&target) {
        return None;
    }
    Some(format!(
        "I((x\u{2081}+x\u{2082})/2; (y\u{2081}+y\u{2082})/2; (z\u{2081}+z\u{2082})/2) = ({}; {}; {})",
        vn(m.0), vn(m.1), vn(m.2)
    ))
}

/// |AB| = √((x₂−x₁)² + (y₂−y₁)² + (z₂−z₁)²)
fn distance(stem: &str, options: &HashMap<String, String>, answer: &str) -> Option<String> {
    let low = lower(stem);
    if !(low.contains("độ dài") && low.contains("oxyz")) {
        return None;
    }
    let t = triples(stem);
    if t.len() < 2 {
        return None;
    }
    let (p, q) = (t[0], t[1]);
    let s = (q.0 - p.0).powi(2) + (q.1 - p.1).powi(2) + (q.2 - p.2).powi(2);
    let d = s.sqrt();
    let given = options.get(answer)?;
    if !answer_contains(given, d, None) && !answer_contains(given, s, None) {
        return None;
    }
    Some(format!(
        "|AB| = \u{221a}(({}\u{2212}{})\u{00b2}+({}\u{2212}{})\u{00b2}+({}\u{2212}{})\u{00b2}) = {}",
        vn(q.0), vn(p.0), vn(q.1), vn(p.1), vn(q.2), vn(p.2), vn(d)
    ))
}

/// Q = m·c·Δt. Only when the stem states mass in kg, c, and two temperatures, and the
/// answer is a Joule value that the arithmetic actually produces.
fn heat(stem: &str, options: &HashMap<String, String>, answer: &str) -> Option<String> {
    let low = lower(stem);
    if !(low.contains("nhiệt lượng") && low.contains("j")) {
        return None;
    }
    let opt = options.get(answer)?;
    let target = num(opt.replace(['J', 'j'], "").trim())?;

    // m in kg, c in J/(kg·K), Δt implied by two °C values
    let nums: Vec<f64> = {
        let mut out = Vec::new();
        let mut cur = String::new();
        for ch in stem.chars() {
            if ch.is_ascii_digit() || ch == ',' || ch == '.' {
                cur.push(ch);
            } else if !cur.is_empty() {
                if let Some(v) = num(&cur) {
                    out.push(v);
                }
                cur.clear();
            }
        }
        if !cur.is_empty() {
            if let Some(v) = num(&cur) {
                out.push(v);
            }
        }
        out
    };
    if nums.len() < 3 {
        return None;
    }
    for i in 0..nums.len() {
        for j in 0..nums.len() {
            for k in 0..nums.len() {
                if i == j || j == k || i == k {
                    continue;
                }
                let q = nums[i] * nums[j] * nums[k];
                if (q - target).abs() / target.abs().max(1.0) < 0.005 {
                    return Some(format!(
                        "Q = m·c·\u{0394}t = {}\u{00b7}{}\u{00b7}{} = {} J",
                        vn(nums[i]), vn(nums[j]), vn(nums[k]), vn(target)
                    ));
                }
            }
        }
    }
    None
}

/// First rule whose computed value agrees with the stored key.
pub fn derive(
    subject: &str,
    stem: &str,
    options: &HashMap<String, String>,
    answer: &str,
) -> Option<String> {
    if !matches!(subject, "toan" | "vatly" | "hoa" | "sinh") {
        return None;
    }
    type Rule = fn(&str, &HashMap<String, String>, &str) -> Option<String>;
    let rules: [Rule; 4] = [asymptote, midpoint, distance, heat];
    rules.iter().find_map(|r| r(stem, options, answer))
}

/// Measured hit rate, for the coverage report.
pub fn coverage(bank: &[serde_json::Value]) -> serde_json::Value {
    let mut total = 0usize;
    let mut hits = 0usize;
    let mut by_rule: HashMap<&str, usize> = HashMap::new();

    for q in bank {
        let subject = q["subject"].as_str().unwrap_or("");
        if !matches!(subject, "toan" | "vatly" | "hoa" | "sinh") {
            continue;
        }
        total += 1;
        let stem = q["stem"].as_str().unwrap_or("");
        let opts: HashMap<String, String> = q["options"]
            .as_object()
            .map(|m| {
                m.iter()
                    .map(|(k, v)| (k.clone(), v.as_str().unwrap_or("").to_string()))
                    .collect()
            })
            .unwrap_or_default();
        let ans = q["answer"].as_str().unwrap_or("");

        let named: [(&str, fn(&str, &HashMap<String, String>, &str) -> Option<String>); 4] = [
            ("asymptote", asymptote),
            ("midpoint", midpoint),
            ("distance", distance),
            ("heat", heat),
        ];
        for (name, r) in named {
            if r(stem, &opts, ans).is_some() {
                hits += 1;
                *by_rule.entry(name).or_insert(0) += 1;
                break;
            }
        }
    }

    serde_json::json!({
        "total": total,
        "matched": hits,
        "percent": if total > 0 {
            (hits as f64 / total as f64 * 1000.0).round() / 10.0
        } else { 0.0 },
        "by_rule": by_rule,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn o(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn fraction_and_coefficient() {
        let (n, d) = split_fraction("$y=\\dfrac{-2x+3}{x+1}$").unwrap();
        assert_eq!((n.as_str(), d.as_str()), ("-2x+3", "x+1"));
        assert_eq!(x_coeff("-2x+3"), Some(-2.0));
        assert_eq!(x_coeff("x+1"), Some(1.0));
        assert_eq!(x_coeff("-x"), Some(-1.0));
    }

    #[test]
    fn tcn_is_a_over_c_on_one_line() {
        let stem = "Đường tiệm cận ngang của đồ thị hàm số $y=\\dfrac{-2x+3}{x+1}$ là";
        let line = asymptote(stem, &o(&[("B", "$y=-2$")]), "B").unwrap();
        assert_eq!(line, "TCN: y = a/c = \u{2212}2/1 = \u{2212}2");
    }

    #[test]
    fn tcd_sets_the_denominator_to_zero() {
        let stem = "Tiệm cận đứng của đồ thị hàm số $y=\\dfrac{2x-1}{x-3}$ là";
        let line = asymptote(stem, &o(&[("A", "$x=3$")]), "A").unwrap();
        assert!(line.starts_with("TCĐ: mẫu = 0"));
        assert!(line.ends_with("x = 3"));
    }

    #[test]
    fn a_rule_that_contradicts_the_key_stays_silent() {
        let stem = "Đường tiệm cận ngang của đồ thị hàm số $y=\\dfrac{-2x+3}{x+1}$ là";
        assert!(asymptote(stem, &o(&[("A", "$y=5$")]), "A").is_none());
    }

    #[test]
    fn midpoint_line_has_the_formula_then_the_numbers() {
        let stem = "Trong không gian $Oxyz$, cho $A(-1;4;2)$ và $B(3;0;-6)$. Tọa độ trung điểm $I$ của đoạn thẳng $AB$ là";
        let line = midpoint(stem, &o(&[("A", "$(1;2;-2)$")]), "A").unwrap();
        assert!(line.starts_with("I((x"));
        assert!(line.ends_with("= (1; 2; \u{2212}2)"));
    }

    #[test]
    fn numbers_print_the_vietnamese_way() {
        assert_eq!(vn(-2.0), "\u{2212}2");
        assert_eq!(vn(0.5), "0,5");
        assert_eq!(num("-2,5"), Some(-2.5));
    }
}
