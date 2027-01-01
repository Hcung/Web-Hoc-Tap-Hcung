import fsp from "node:fs/promises";
import path from "node:path";

/** Chỉ đọc JSON do bộ xuất sinh ra, không chạy JavaScript trong docs/data. */
async function readRows(dir, file, variable, problems) {
  try {
    const raw = await fsp.readFile(path.join(dir, file), "utf8");
    const assignment = new RegExp(`^\\s*window\\.${variable}\\s*=\\s*`, "m").exec(raw);
    if (!assignment) throw new SyntaxError();
    const rows = JSON.parse(raw.slice(assignment.index + assignment[0].length).trim().replace(/;$/, ""));
    if (!Array.isArray(rows) || !rows.length || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
      throw new SyntaxError();
    }
    return rows;
  } catch {
    problems.push(`${file} thiếu, rỗng hoặc sai định dạng window.${variable}`);
    return [];
  }
}

const text = (s) => typeof s === "string" && !!s.trim();

function validQuestion(q) {
  if (!text(q?.id) || !text(q.stem) || !text(q.answer)) return false;
  if (q.type === "mcq") {
    // Một số đề ghi "B." và có cả phương án E.
    const key = q.answer.trim().toUpperCase().replace(/\.$/, "");
    return /^[A-E]$/.test(key) && text(q.options?.[key]) &&
      Object.keys(q.options).length >= 2 && Object.values(q.options).every(text);
  }
  if (q.type === "true_false") {
    return Array.isArray(q.statements) && q.statements.length === 4 && q.statements.every((s) => text(s?.text)) &&
      /^[ĐDS]{4}$/i.test(q.answer.replace(/[-\s]/g, ""));
  }
  return q.type === "short_answer";
}

function countInvalidQuestions(rows) {
  const seen = new Set();
  let invalid = 0;
  for (const question of rows) {
    if (!validQuestion(question) || seen.has(question.id)) invalid++;
    else seen.add(question.id);
  }
  return invalid;
}

/** Kiểm tra sâu theo yêu cầu; trang Tổng quan không phải đọc toàn bộ các đề. */
async function checkPapers(dir, index, files, problems) {
  const expected = new Map(index.map((p) => [p.id, p]));
  if (expected.size !== index.length) problems.push("exam-index.js có mã đề trùng");
  const found = new Set();
  const subjects = new Set(index.map((p) => p.subject));
  for (const name of files) {
    const match = /^exam-([a-z0-9_-]+)\.js$/.exec(name);
    if (match && match[1] !== "index") subjects.add(match[1]);
  }
  for (const subject of subjects) {
    if (!text(subject) || !/^[a-z0-9_-]+$/.test(subject) || subject === "index") {
      problems.push("exam-index.js có mã môn không hợp lệ");
      continue;
    }
    const file = `exam-${subject}.js`;
    const papers = await readRows(dir, file, "EXAM_PART", problems);
    let invalidPapers = 0;
    let invalidQuestions = 0;
    for (const p of papers) {
      const meta = expected.get(p.id);
      if (!text(p.id) || !meta || found.has(p.id) || p.subject !== subject || meta.subject !== subject ||
          meta.tier !== p.tier || meta.term !== p.term || !Array.isArray(p.questions) || p.questions.length !== meta.count) {
        invalidPapers++;
      }
      found.add(p.id);
      if (Array.isArray(p.questions)) invalidQuestions += countInvalidQuestions(p.questions);
    }
    if (invalidPapers) problems.push(`${file}: ${invalidPapers} đề trùng hoặc không khớp chỉ mục`);
    if (invalidQuestions) problems.push(`${file}: ${invalidQuestions} câu trùng mã, thiếu nội dung hoặc đáp án không hợp lệ`);
  }
  const missing = index.filter((p) => !found.has(p.id));
  if (missing.length) problems.push(`${missing.length} đề có trong chỉ mục nhưng không có nội dung`);
}

async function collect(docsDir, verify) {
  const dir = path.join(docsDir, "data");
  const problems = [];
  const [bank, index, vocab, grammar] = await Promise.all([
    readRows(dir, "bank.js", "BANK", problems),
    readRows(dir, "exam-index.js", "EXAM_INDEX", problems),
    readRows(dir, "vocab.js", "VOCAB", problems),
    readRows(dir, "grammar.js", "GRAMMAR", problems),
  ]);
  const basic = index.filter((p) => p.tier === "basic").length;
  const advanced = index.filter((p) => p.tier === "advanced").length;
  const counts = index.map((p) => p.count).filter((n) => Number.isSafeInteger(n) && n > 0);
  if (basic + advanced !== index.length || counts.length !== index.length) {
    problems.push("exam-index.js có mức đề hoặc số câu không hợp lệ");
  }

  const files = [];
  const dataFiles = [];
  let total = 0;
  for (const folder of [dir, docsDir]) {
    const names = await fsp.readdir(folder).catch(() => []);
    for (const name of names) {
      if (!/\.(js|css|html)$/.test(name)) continue;
      if (folder === dir) dataFiles.push(name);
      const info = await fsp.stat(path.join(folder, name)).catch(() => null);
      const size = info?.isFile() ? info.size : 0;
      total += size;
      files.push({ name: path.basename(folder) + "/" + name, kb: Math.round(size / 1024), ok: size > 0 });
    }
  }
  if (verify) {
    const bad = countInvalidQuestions(bank);
    if (bad) problems.push(`bank.js: ${bad} câu trùng mã, thiếu nội dung hoặc đáp án không hợp lệ`);
    if (vocab.some((r) => !text(r.word) || !text(r.meaning))) problems.push("vocab.js thiếu từ hoặc nghĩa");
    if (grammar.some((r) => !text(r.stem) || !text(r.answer))) problems.push("grammar.js thiếu câu hoặc đáp án");
    await checkPapers(dir, index, dataFiles, problems);
  }
  return {
    bank: bank.length, papers: index.length, examQuestions: counts.reduce((sum, n) => sum + n, 0),
    vocab: vocab.length, grammar: grammar.length, basic, advanced,
    sizeMB: (total / 1024 / 1024).toFixed(1),
    files: files.sort((a, b) => a.name.localeCompare(b.name)), problems,
  };
}

/** Chỉ cache số liệu, không giữ cả ngân hàng đề. Nút kiểm tra luôn đọc lại từ đĩa. */
export function createStatsReader({ docsDir, ttlMs = 15_000 }) {
  const pending = new Map();
  let summary;
  let expires = 0;
  return function stats({ verify = false } = {}) {
    if (!verify && summary && Date.now() < expires) return Promise.resolve(summary);
    if (!pending.has(verify)) {
      const work = collect(docsDir, verify).then((value) => {
        summary = value;
        expires = Date.now() + ttlMs;
        return value;
      });
      pending.set(verify, work.finally(() => pending.delete(verify)));
    }
    return pending.get(verify);
  };
}
