/**
 * Kiểm giao diện thật trên iPhone (WebKit) và Android (Chromium).
 *
 * Khác lần trước: lần này chụp ảnh từng màn ở ĐÚNG kích thước thiết bị, đo bố cục
 * (khoảng cách, căn lề, chiều rộng dòng chữ), và so với hệ bố cục của bản lưu trữ
 * `vatly12-quiz` — nơi có `.container` 1380px, thẻ padding 1.75rem 2rem.
 *
 * Chạy: node test-mobile-ui.mjs [baseUrl]
 */
import fs from 'node:fs';
import path from 'node:path';

const GLOBAL_NM = `${process.env.APPDATA}\\npm\\node_modules\\playwright-core\\index.mjs`;
const { webkit, chromium, devices } = await import(`file:///${GLOBAL_NM.replace(/\\/g, '/')}`);

const BASE = process.argv[2] || 'http://127.0.0.1:8899/index.html';
const OUT = path.resolve('.playwright-mcp/mobile-ui');
fs.mkdirSync(OUT, { recursive: true });

const DEVICES = [
  ['webkit', 'iPhone SE', 'iPhone SE'],
  ['webkit', 'iPhone 12', 'iPhone 12'],
  ['webkit', 'iPhone 15', 'iPhone 15'],
  ['webkit', 'iPhone 16 Pro Max', 'iPhone 16 Pro Max'],
  ['webkit', 'iPad Mini', 'iPad Mini'],
  ['chromium', 'Pixel 5', 'Pixel 5'],
  ['chromium', 'Pixel 7', 'Pixel 7'],
  ['chromium', 'Galaxy S24', 'Galaxy S24'],
];

const SCREENS = [
  ['home', "go('', '', '')"],
  ['subjects', "go('hk1', '', '')"],
  ['stages', "go('hk1', 'toan', 'lesson')"],
  ['question', "go('hk1','toan','lesson'); (function(){var t=Data.topicsOf('toan')[0]; if(t) openLesson('toan', t.topic);})()"],
  ['english', "goTab('english')"],
  ['board', "goTab('board')"],
  ['arena', "goTab('arena')"],
  ['progress', "goTab('progress')"],
];

/**
 * Đo bố cục. Trả cả số đo lẫn cờ "trông lệch" để tổng hợp cuối.
 */
const PROBE = () => {
  const de = document.documentElement;
  const vw = de.clientWidth;

  const box = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const c = getComputedStyle(e);
    return {
      x: Math.round(r.x), y: Math.round(r.y),
      w: Math.round(r.width), h: Math.round(r.height),
      fs: parseFloat(c.fontSize), pad: c.padding, gap: c.gap,
      lh: parseFloat(c.lineHeight) || 0,
    };
  };

  // bề rộng dòng chữ thực tế của đoạn văn dài nhất
  const lineWidths = [];
  document.querySelectorAll('#view p, #view .stem, #view .opt-txt, #view .feedback p, #view .vocab-ex')
    .forEach((e) => {
      const t = (e.textContent || '').trim();
      if (t.length < 40) return;
      const r = e.getBoundingClientRect();
      if (r.width < 10) return;
      lineWidths.push({ w: Math.round(r.width), chars: t.length, cls: (e.className || '').slice(0, 20) });
    });

  // khoảng trắng hai bên: lề trái của khối nội dung so với mép màn
  const main = document.querySelector('.main');
  const mainPad = main ? getComputedStyle(main).paddingLeft : null;

  // phần tử tràn ngang, bỏ qua phần tử nằm trong khung cuộn
  const inScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden') return true;
    }
    return false;
  };
  const over = [];
  document.querySelectorAll('#view *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > vw + 1 || r.left < -1) && !inScroller(el)) {
      over.push({ tag: el.tagName.toLowerCase(), cls: (typeof el.className === 'string' ? el.className : '').slice(0, 24) });
    }
  });

  // nhịp dọc: các khối lớn phải cách nhau một khoảng đều
  const blocks = [...document.querySelectorAll('#view > *')].map((e) => {
    const r = e.getBoundingClientRect();
    return { cls: (typeof e.className === 'string' ? e.className : e.tagName).slice(0, 22), top: Math.round(r.top), h: Math.round(r.height) };
  });
  const gaps = [];
  for (let i = 1; i < blocks.length; i++) gaps.push(blocks[i].top - (blocks[i - 1].top + blocks[i - 1].h));

  return {
    vw, scrollW: de.scrollWidth,
    overflowX: de.scrollWidth - vw,
    rootFont: parseFloat(getComputedStyle(de).fontSize),
    mainPad,
    body: box('body'),
    sectTitle: box('.sect-title'),
    subj: box('.subj'),
    stage: box('.stage'),
    card: box('.card'),
    opt: box('.opt'),
    stem: box('.stem'),
    podium: box('.podium'),
    pod1Base: box('.pod-1 .pod-base'),
    lineWidths: lineWidths.slice(0, 5),
    overCount: over.length, overEls: over.slice(0, 4),
    vGaps: gaps.slice(0, 8),
    anims: document.getAnimations().length,
    // cỡ chữ nhỏ nhất trong vùng nội dung
    minFont: (() => {
      let lo = 999, sel = '';
      document.querySelectorAll('#view *').forEach((e) => {
        const r = e.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || e.children.length) return;
        const t = (e.textContent || '').trim();
        // bỏ phần tử rỗng và ký tự không nhìn thấy (KaTeX sinh span canh bảng 1px)
        if (!t || /^[\u200b\u200c\u200d\ufeff]+$/.test(t)) return;
        // bỏ phần tử bị ẩn hoặc không có hộp hiển thị
        const c = getComputedStyle(e);
        if (c.visibility === 'hidden' || c.display === 'none' || parseFloat(c.opacity) === 0) return;
        if (e.closest('.katex, .katex-display, .vlist, .vlist-s, mjx-container')) return;
        const f = parseFloat(c.fontSize);
        if (f < lo) { lo = f; sel = (typeof e.className === 'string' ? e.className : e.tagName).slice(0, 20); }
      });
      return { px: lo === 999 ? 0 : +lo.toFixed(1), sel };
    })(),
  };
};

const rows = [];

for (const [engine, devName, label] of DEVICES) {
  const desc = devices[devName];
  if (!desc) { console.log(`bỏ qua ${devName} (không có descriptor)`); continue; }
  const bt = engine === 'webkit' ? webkit : chromium;
  const browser = await bt.launch();
  const ctx = await browser.newContext({ ...desc, locale: 'vi-VN', colorScheme: 'dark' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 100)));

  await page.goto(BASE, { waitUntil: 'load', timeout: 45000 });
  await page.evaluate(() => { const g = document.getElementById('gate'); if (g) g.hidden = true; document.body.classList.remove('gated'); });
  await page.waitForTimeout(600);

  for (const [name, nav] of SCREENS) {
    try {
      await page.evaluate((src) => { try { eval(src); } catch (e) { /* màn không có */ } }, nav);
      await page.waitForTimeout(850);
      const d = await page.evaluate(PROBE);
      await page.screenshot({ path: path.join(OUT, `${label.replace(/[^\w]+/g, '-')}__${name}.png`) });
      rows.push({ device: label, engine, screen: name, ...d, errs: errs.slice(0, 2) });
      const flag = d.overflowX > 1 ? ' ←TRÀN' : d.minFont.px < 15 ? ' ←NHỎ' : '';
      console.log(`${label.padEnd(18)}${name.padEnd(10)} ovf=${String(d.overflowX).padStart(3)} fs=${String(d.minFont.px).padStart(5)} ovfEl=${d.overCount} anim=${String(d.anims).padStart(3)}${flag}`);
    } catch (e) {
      console.log(`${label} ${name} LỖI: ${e.message.slice(0, 80)}`);
    }
  }
  await browser.close();
}

fs.writeFileSync(path.join(OUT, 'mobile-audit.json'), JSON.stringify(rows, null, 1), 'utf-8');

// ── tổng hợp ────────────────────────────────────────────────────────────────
console.log('\n=== BỐ CỤC ===');
const problems = [];
for (const r of rows) {
  if (r.overflowX > 1) problems.push(`${r.device}/${r.screen}: tràn ngang ${r.overflowX}px`);
  if (r.overCount) problems.push(`${r.device}/${r.screen}: ${r.overCount} phần tử tràn (${r.overEls.map(e => e.cls).join(',')})`);
  if (r.minFont.px && r.minFont.px < 15) problems.push(`${r.device}/${r.screen}: chữ ${r.minFont.px}px (${r.minFont.sel})`);
  // dòng chữ quá dài trên máy rộng
  r.lineWidths.forEach((l) => {
    if (l.w > 90 * 8.5 && r.vw > 600) problems.push(`${r.device}/${r.screen}: dòng ${l.w}px quá dài (${l.cls})`);
  });
  // nhịp dọc lệch
  if (r.vGaps.length) {
    const big = r.vGaps.filter((g) => g > 60 || g < 0);
    if (big.length) problems.push(`${r.device}/${r.screen}: nhịp dọc lệch ${big.join(',')}`);
  }
  if (r.errs.length) problems.push(`${r.device}/${r.screen}: JS ${r.errs.join('|')}`);
}
if (!problems.length) console.log('không phát hiện lệch');
else [...new Set(problems)].slice(0, 40).forEach((p) => console.log(' - ' + p));

console.log('\n=== KÍCH THƯỚC CHÍNH (một mẫu mỗi thiết bị) ===');
const seen = new Set();
for (const r of rows) {
  if (seen.has(r.device) || r.screen !== 'subjects') continue;
  seen.add(r.device);
  const s = r.subj;
  console.log(`${r.device.padEnd(18)} vw=${r.vw} root=${r.rootFont}px mainPad=${r.mainPad} subj=${s ? s.w + 'x' + s.h : '—'} fs=${s ? s.fs : '—'} gap=${s ? s.gap : '—'}`);
}
console.log(`\nảnh + json: ${OUT}`);
