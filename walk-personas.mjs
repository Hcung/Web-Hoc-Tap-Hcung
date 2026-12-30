/**
 * Đi hết mọi màn hình bằng trình duyệt thật, chụp ảnh + ghi lại đúng những gì người dùng
 * nhìn thấy. Kết quả dùng làm đầu vào cho ba người đánh giá độc lập.
 *
 * Chạy trên iPhone 12 (WebKit) vì phần lớn học sinh dùng điện thoại.
 */
import fs from 'node:fs';
import path from 'node:path';

const GLOBAL_NM = `${process.env.APPDATA}\\npm\\node_modules\\playwright-core\\index.mjs`;
const { webkit } = await import(`file:///${GLOBAL_NM.replace(/\\/g, '/')}`);

const BASE = process.argv[2] || 'http://127.0.0.1:8899/index.html';
const OUT = path.resolve('.playwright-mcp/persona-audit');
fs.mkdirSync(OUT, { recursive: true });

const browser = await webkit.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
  isMobile: true, hasTouch: true, locale: 'vi-VN', colorScheme: 'dark',
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 120)); });

await page.goto(BASE, { waitUntil: 'load', timeout: 45000 });
await page.waitForTimeout(800);

// mở cổng để vào được nội dung (không đăng nhập thật — chỉ xem giao diện)
await page.evaluate(() => {
  const g = document.getElementById('gate');
  if (g) g.hidden = true;
  document.body.classList.remove('gated');
});

const STEPS = [
  ['01-home', "go('','','')", 'Trang chủ — chọn khối'],
  ['02-subjects', "go('hk1','','')", 'Danh sách môn HK1'],
  ['03-subject-stages', "go('hk1','toan','lesson')", 'Bốn bước của môn Toán'],
  ['04-lesson-list', "go('hk1','toan','chapter')", 'Danh sách chương'],
  ['05-question', "go('hk1','toan','lesson'); (function(){var t=Data.topicsOf('toan')[0]; if(t) openLesson('toan',t.topic);})()", 'Một câu hỏi'],
  ['06-exam-papers', "go('hk1','toan','basic')", 'Danh sách đề cơ bản'],
  ['07-exam-paper', "go('hk1','toan','basic'); setTimeout(function(){var p=document.querySelector('.paper'); if(p) p.click();}, 50)", 'Đang làm đề'],
  ['08-generator', "go('tn','toan','basic')", 'Tạo đề ngẫu nhiên'],
  ['09-english', "goTab('english')", 'Tab Tiếng Anh'],
  ['10-board', "goTab('board')", 'Bảng vinh danh'],
  ['11-arena', "goTab('arena')", 'Đấu trường'],
  ['12-progress', "goTab('progress')", 'Tiến độ'],
  ['13-feedback', "goTab('gopy')", 'Góp ý'],
];

const dump = async () => page.evaluate(() => {
  const view = document.getElementById('view');
  // lấy chữ người dùng đọc được, giữ thứ tự và phân cấp
  const lines = [];
  const walk = (node, depth) => {
    if (depth > 14) return;
    const el = node;
    if (el.nodeType === 3) {
      const t = el.textContent.replace(/\s+/g, ' ').trim();
      if (t) lines.push('  '.repeat(depth) + t);
      return;
    }
    if (el.nodeType !== 1) return;
    const tag = el.tagName.toLowerCase();
    if (['script', 'style', 'svg', 'path'].includes(tag)) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    if (tag === 'button' || tag === 'a') {
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t) lines.push('  '.repeat(depth) + '[' + t + ']');
      return;
    }
    for (const c of el.childNodes) walk(c, depth + 1);
  };
  walk(view, 0);

  // số đo bố cục để người đánh giá có cơ sở
  const de = document.documentElement;
  const firstText = [...view.querySelectorAll('p, .stem, .opt-txt, .tiny')]
    .map((e) => ({ t: (e.textContent || '').trim(), w: Math.round(e.getBoundingClientRect().width) }))
    .filter((x) => x.t.length > 30).slice(0, 3);

  return {
    text: lines.join('\n').slice(0, 7000),
    nodeCount: view.querySelectorAll('*').length,
    vw: de.clientWidth,
    scrollH: de.scrollHeight,
    overflowX: de.scrollWidth - de.clientWidth,
    firstText,
    buttons: [...view.querySelectorAll('button')].map((b) => (b.textContent || '').trim().slice(0, 30)).filter(Boolean).slice(0, 20),
  };
});

const shots = [];
for (const [id, nav, label] of STEPS) {
  try {
    await page.evaluate((src) => { try { eval(src); } catch (e) { /* màn không tồn tại */ } }, nav);
    await page.waitForTimeout(950);
    const d = await dump();
    const file = path.join(OUT, `${id}.png`);
    await page.screenshot({ path: file, fullPage: false });
    shots.push({ id, label, ...d, file });
    console.log(`${id.padEnd(20)} ${label.padEnd(28)} nodes=${String(d.nodeCount).padStart(4)} ovf=${d.overflowX}`);
  } catch (e) {
    console.log(`${id} LỖI: ${e.message.slice(0, 70)}`);
  }
}

fs.writeFileSync(path.join(OUT, 'walk.json'), JSON.stringify({ shots, errors }, null, 1), 'utf-8');
console.log(`\n${shots.length} màn, ${errors.length} lỗi JS`);
if (errors.length) console.log([...new Set(errors)].slice(0, 5).join('\n'));
console.log('ảnh:', OUT);
await browser.close();
