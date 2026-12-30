/**
 * Kiểm giao diện thật bằng engine thật của từng máy:
 *   iPhone / iPad  -> WebKit  (engine của Safari, cùng engine iOS)
 *   Android        -> Chromium (engine của Chrome Android)
 *
 * Khác với thu nhỏ cửa sổ trình duyệt: đây nạp device descriptor thật — viewport CSS,
 * devicePixelRatio, user agent, touch, isMobile, và engine khác hẳn cho iOS.
 *
 * Chạy: node test-devices.mjs [url]
 */
// `playwright` không cài cục bộ; dùng `playwright-core` bản toàn cục (đã có sẵn browser).
const GLOBAL_NM = process.env.PLAYWRIGHT_CORE
  || `${process.env.APPDATA}\\npm\\node_modules\\playwright-core\\index.mjs`;
const { webkit, chromium, devices } = await import(`file:///${GLOBAL_NM.replace(/\\/g, '/')}`);
import fs from 'node:fs';
import path from 'node:path';

const URL = process.argv[2] || 'http://127.0.0.1:8899/index.html';
const OUT = path.resolve('.playwright-mcp/device-audit');
fs.mkdirSync(OUT, { recursive: true });

// thiết bị cần thử; tên theo registry của Playwright, thiếu thì dùng viewport tự khai
const TARGETS = [
  { name: 'iPhone SE (nhỏ nhất)', engine: 'webkit', device: 'iPhone SE' },
  { name: 'iPhone 12', engine: 'webkit', device: 'iPhone 12' },
  { name: 'iPhone 15', engine: 'webkit', device: 'iPhone 15' },
  { name: 'iPhone 16 Pro Max', engine: 'webkit', device: 'iPhone 16 Pro Max', fallback: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
  { name: 'Pixel 5', engine: 'chromium', device: 'Pixel 5' },
  { name: 'Pixel 7', engine: 'chromium', device: 'Pixel 7' },
  { name: 'Galaxy S24', engine: 'chromium', device: 'Galaxy S24', fallback: { viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
  { name: 'iPad Mini', engine: 'webkit', device: 'iPad Mini' },
  { name: 'Android tablet', engine: 'chromium', device: 'Galaxy Tab S4', fallback: { viewport: { width: 800, height: 1280 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  { name: 'Desktop 1440', engine: 'chromium', device: 'Desktop Chrome', fallback: { viewport: { width: 1440, height: 900 } } },
];

const PAGES = [
  { id: 'subjects', nav: "go('hk1','','')" },
  { id: 'stages', nav: "go('hk1','toan','lesson')" },
  { id: 'question', nav: "go('hk1','toan','lesson'); if(typeof openLesson==='function') openLesson('toan', Data.topicsOf('toan')[0].topic)" },
];

const PROBE = () => {
  const de = document.documentElement;
  const px = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const c = getComputedStyle(e), r = e.getBoundingClientRect();
    return { fs: parseFloat(c.fontSize), anim: c.animationName !== 'none',
             w: Math.round(r.width), h: Math.round(r.height),
             op: parseFloat(c.opacity), vis: c.visibility };
  };
  // vùng chạm dưới 44px (iOS) / 48px (Android)
  const small = [];
  document.querySelectorAll('button, a, .tab, .subj, .stage, .topic-row, .opt, .paper, .pick, .chip-btn')
    .forEach((e) => {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (r.height < 44 || r.width < 44) {
        small.push({ cls: e.className.toString().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) });
      }
    });
  // phần tử tràn ra ngoài khung nhìn — bỏ qua phần tử nằm trong một khung cuộn được
  const vw = de.clientWidth;
  const inScroller = (e) => {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden') return true;
    }
    return false;
  };
  const over = [];
  document.querySelectorAll('#view *').forEach((e) => {
    const r = e.getBoundingClientRect();
    if (r.width > 0 && (r.right > vw + 1 || r.left < -1) && !inScroller(e)) {
      over.push({ tag: e.tagName.toLowerCase(),
                  cls: (typeof e.className === 'string' ? e.className : '').slice(0, 34),
                  left: Math.round(r.left), right: Math.round(r.right) });
    }
  });
  return {
    vw, vh: de.clientHeight,
    scrollW: de.scrollWidth, overflowX: de.scrollWidth - de.clientWidth,
    rootFont: parseFloat(getComputedStyle(de).fontSize),
    bodyFont: parseFloat(getComputedStyle(document.body).fontSize),
    dpr: window.devicePixelRatio,
    touch: 'ontouchstart' in window,
    safeTop: getComputedStyle(de).getPropertyValue('--sat').trim(),
    nodes: {
      sectTitle: px('.sect-title h2'), subj: px('.subj'), subjName: px('.subj-name'),
      subjMeta: px('.subj-meta'), stage: px('.stage'), stageNote: px('.stage span'),
      card: px('.card'), topicRow: px('.topic-row'), topicTitle: px('.topic-row .txt b'),
      tiny: px('.tiny'), btn: px('.btn'), badge: px('.badge'), stem: px('.stem'),
      opt: px('.opt'), chip: px('.chip'), tab: px('.tab'),
    },
    smallTargets: small.slice(0, 8), smallCount: small.length,
    overflowEls: over.slice(0, 6), overflowCount: over.length,
    animCount: document.getAnimations ? document.getAnimations().length : -1,
  };
};

const results = [];

for (const t of TARGETS) {
  const reg = devices[t.device];
  const opts = reg || t.fallback;
  if (!opts) {
    console.log(`bỏ qua ${t.name}: không có descriptor "${t.device}"`);
    continue;
  }
  const browserType = t.engine === 'webkit' ? webkit : chromium;
  const browser = await browserType.launch();
  const ctx = await browser.newContext({ ...opts, locale: 'vi-VN', colorScheme: 'dark' });
  const page = await ctx.newPage();

  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 160)));

  await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(700);

  // mở cổng đăng nhập để đo phần nội dung
  await page.evaluate(() => { const g = document.getElementById('gate'); if (g) g.hidden = true; document.body.classList.remove('gated'); });

  for (const p of PAGES) {
    try {
      await page.evaluate((code) => { try { eval(code); } catch (e) { console.warn('nav fail', e.message); } }, p.nav);
      await page.waitForTimeout(600);
      // kết thúc animation trước khi đo — nếu không, `popIn` scale(.9) làm nút 46px đo ra 41px
      await page.evaluate(() => {
        document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* animation vô hạn */ } });
      });
      const data = await page.evaluate(PROBE);
      await page.screenshot({ path: path.join(OUT, `${t.name.replace(/[^\w]+/g, '-')}__${p.id}.png`), fullPage: false });
      results.push({ device: t.name, engine: t.engine, page: p.id, ...data, consoleErrors: consoleErrors.slice(0, 4) });
      console.log(`${t.name.padEnd(20)} ${p.id.padEnd(9)} overflowX=${String(data.overflowX).padStart(3)} root=${data.rootFont}px small=${String(data.smallCount).padStart(2)} over=${String(data.overflowCount).padStart(2)} anim=${data.animCount}`);
    } catch (e) {
      console.log(`${t.name} ${p.id} LỖI: ${e.message}`);
    }
  }

  await browser.close();
}

fs.writeFileSync(path.join(OUT, 'audit.json'), JSON.stringify(results, null, 2), 'utf-8');

// ── tổng hợp lỗi thật ────────────────────────────────────────────────────────
const problems = [];
for (const r of results) {
  if (r.overflowX > 1) problems.push(`${r.device} / ${r.page}: tràn ngang ${r.overflowX}px`);
  if (r.overflowCount > 0) problems.push(`${r.device} / ${r.page}: ${r.overflowCount} phần tử tràn khung (${r.overflowEls.map(e => e.cls || e.tag).join(', ')})`);
  if (r.smallCount > 0) problems.push(`${r.device} / ${r.page}: ${r.smallCount} vùng chạm < 44px (${r.smallTargets.map(s => `${s.cls || '?'} ${s.w}x${s.h}`).slice(0, 4).join(', ')})`);
  const n = r.nodes || {};
  for (const [k, v] of Object.entries(n)) {
    if (v && v.fs < 13) problems.push(`${r.device} / ${r.page}: ${k} chỉ ${v.fs}px`);
    if (v && !v.anim) problems.push(`${r.device} / ${r.page}: ${k} không có animation`);
  }
  if (r.consoleErrors.length) problems.push(`${r.device} / ${r.page}: console — ${r.consoleErrors.join(' | ')}`);
}

console.log('\n=== VẤN ĐỀ (gộp theo loại) ===');
if (!problems.length) {
  console.log('không có');
} else {
  // gộp theo mẫu lỗi, đếm số lần, liệt kê thiết bị — tránh in 10 lần cùng một câu
  const byKind = new Map();
  for (const p of problems) {
    const m = p.match(/^(.+?) \/ (.+?): ([\s\S]+)$/);
    if (!m) continue;
    const key = m[3].replace(/\d+/g, 'N').slice(0, 100);
    if (!byKind.has(key)) byKind.set(key, { n: 0, where: new Set() });
    const e = byKind.get(key);
    e.n++;
    e.where.add(m[1].replace(/ \(.*\)$/, '').trim());
  }
  [...byKind.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .forEach(([k, v]) => {
      const w = [...v.where];
      console.log(` - [${v.n}×] ${k}`);
      console.log(`     ${w.slice(0, 6).join(', ')}${w.length > 6 ? ` … +${w.length - 6}` : ''}`);
    });
}
console.log(`\nảnh + audit.json: ${OUT}`);
