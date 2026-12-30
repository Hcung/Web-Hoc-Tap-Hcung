/**
 * Xuất đề A4 ra PDF thật bằng Chromium — đúng đường mà hộp thoại in dùng.
 *
 * Đây không phải mô phỏng: `page.pdf()` gọi engine in của Chromium, chạy `@media print`,
 * áp `@page`, và sinh tệp PDF có kích thước trang thật. Đọc lại số trang và kích thước
 * trong PDF là bằng chứng khách quan về lề và số tờ.
 *
 * Chạy: node export-a4-pdf.mjs [baseUrl]
 */
import fs from 'node:fs';
import path from 'node:path';

const GLOBAL_NM = `${process.env.APPDATA}\\npm\\node_modules\\playwright-core\\index.mjs`;
const { chromium } = await import(`file:///${GLOBAL_NM.replace(/\\/g, '/')}`);

const BASE = process.argv[2] || 'http://127.0.0.1:8899/index.html';
const OUT = path.resolve('.playwright-mcp/a4-pdf');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'vi-VN', colorScheme: 'dark' });
const page = await ctx.newPage();

await page.goto(BASE, { waitUntil: 'load', timeout: 45000 });
await page.evaluate(() => {
  const g = document.getElementById('gate');
  if (g) g.hidden = true;
  document.body.classList.remove('gated');
});

// mở một đề có sẵn rồi dựng bản A4
const info = await page.evaluate(() => {
  go('hk1', 'toan', 'basic');
  return new Promise((res) => setTimeout(() => {
    const p = document.querySelector('.paper');
    if (p) p.click();
    setTimeout(() => {
      if (!State.exam || !State.exam.paper) { res({ err: 'không có đề' }); return; }
      let area = document.getElementById('paper-print-area');
      if (!area) { area = document.createElement('div'); area.id = 'paper-print-area'; document.body.appendChild(area); }
      area.innerHTML = PaperA4.render(State.exam.paper, { subject: 'Toán', title: State.exam.paper.title });
      document.body.classList.add('printing-a4');

      const sheets = [...area.querySelectorAll('.a4-sheet')];
      const layout = sheets.map((s, i) => {
        const r = s.getBoundingClientRect();
        const c = getComputedStyle(s);
        const body = s.querySelector('.a4-body');
        const br = body ? body.getBoundingClientRect() : null;
        return {
          page: i + 1,
          w: +r.width.toFixed(1), h: +r.height.toFixed(1),
          pad: c.padding,
          bg: c.backgroundColor, color: c.color,
          qs: s.querySelectorAll('.a4-q').length,
          bodyH: br ? +br.height.toFixed(1) : 0,
          // chỗ trống còn lại trên trang (px) — lề dưới thực tế
          freeH: br ? +(br.height - [...body.children].reduce((a, e) => a + e.getBoundingClientRect().height, 0)).toFixed(1) : 0,
        };
      });

      // đo lề thật: khoảng cách từ mép giấy tới phần tử đầu tiên
      const first = sheets[0];
      const head = first.querySelector('.a4-head');
      const hr = head.getBoundingClientRect();
      const sr = first.getBoundingClientRect();
      const margins = {
        top: +(hr.top - sr.top).toFixed(1),
        left: +(hr.left - sr.left).toFixed(1),
        right: +(sr.right - hr.right).toFixed(1),
      };

      res({ sheets: layout, margins, totalQ: (State.exam.paper.questions || []).length });
    }, 800);
  }, 600));
});

console.log('=== BỐ CỤC TRÊN MÀN HÌNH ===');
console.log(JSON.stringify(info, null, 1));
if (info.err) { await browser.close(); process.exit(1); }

// ── xuất PDF thật ───────────────────────────────────────────────────────────
const pdfPath = path.join(OUT, 'de-toan-a4.pdf');
await page.pdf({
  path: pdfPath,
  format: 'A4',
  printBackground: true,
  preferCSSPageSize: true,   // để @page { size: A4 } của CSS quyết định
  margin: { top: 0, right: 0, bottom: 0, left: 0 },
});
const size = fs.statSync(pdfPath).size;
console.log(`\nPDF: ${pdfPath} (${(size / 1024).toFixed(1)} KB)`);

// ── đọc lại PDF: số trang + kích thước trang ────────────────────────────────
const buf = fs.readFileSync(pdfPath);
const text = buf.toString('latin1');
const pageCount = (text.match(/\/Type\s*\/Page[^s]/g) || []).length;
const boxes = [...text.matchAll(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)]
  .map((m) => m.slice(1, 5).map(Number));

const ptToMm = (pt) => +(pt * 25.4 / 72).toFixed(1);
console.log(`\n=== ĐỌC LẠI PDF ===`);
console.log(`số trang: ${pageCount}`);
if (boxes.length) {
  const [x0, y0, x1, y1] = boxes[0];
  console.log(`trang 1: ${ptToMm(x1 - x0)} × ${ptToMm(y1 - y0)} mm  (A4 chuẩn = 210 × 297)`);
  const wOk = Math.abs(ptToMm(x1 - x0) - 210) < 1;
  const hOk = Math.abs(ptToMm(y1 - y0) - 297) < 1;
  console.log(`đúng khổ A4: ${wOk && hOk ? 'CÓ' : 'KHÔNG'}`);
}
const expected = info.sheets.length;
console.log(`số trang PDF (${pageCount}) so với số tờ dựng (${expected}): ${pageCount === expected ? 'khớp' : 'LỆCH'}`);

// ── cảnh báo tràn trang ─────────────────────────────────────────────────────
console.log(`\n=== LỀ (mm) ===`);
console.log(`trên ${(info.margins.top * 25.4 / 96).toFixed(1)} · trái ${(info.margins.left * 25.4 / 96).toFixed(1)} · phải ${(info.margins.right * 25.4 / 96).toFixed(1)}`);

const tooFull = info.sheets.filter((s) => s.freeH < 20);
if (tooFull.length) console.log(`\nCẢNH BÁO: trang ${tooFull.map((s) => s.page).join(',')} gần đầy (còn < 20px) — dễ tràn khi in`);
else console.log('\nkhông trang nào gần đầy — không có nguy cơ tràn');

await browser.close();
