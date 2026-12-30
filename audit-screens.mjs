// Kiểm từng màn hình: mỗi màn có bao nhiêu chuyển động chạy mãi và cỡ chữ nhỏ nhất.
const GLOBAL_NM = `${process.env.APPDATA}\\npm\\node_modules\\playwright-core\\index.mjs`;
const { chromium } = await import(`file:///${GLOBAL_NM.replace(/\\/g, '/')}`);

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN', colorScheme: 'dark' });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8899/index.html', { waitUntil: 'load' });

const SCREENS = [
  ['tracks',      () => go('', '', '')],
  ['subjects-hk1',() => go('hk1', '', '')],
  ['stages',      () => go('hk1', 'toan', 'lesson')],
  ['lesson-list', () => go('hk1', 'toan', 'chapter')],
  ['exam-basic',  () => go('hk1', 'toan', 'basic')],
  ['english',     () => goTab('english')],
  ['arena',       () => goTab('arena')],
  ['board',       () => goTab('board')],
  ['progress',    () => goTab('progress')],
  ['feedback',    () => goTab('gopy')],
];

const PROBE = () => {
  const inf = document.getAnimations().filter(a => a.effect && a.effect.getTiming().iterations === Infinity);
  const names = {};
  inf.forEach(a => { names[a.animationName || '?'] = (names[a.animationName || '?'] || 0) + 1; });

  // cỡ chữ nhỏ nhất trong vùng nội dung (bỏ qua phần tử ẩn)
  let lo = 999, loSel = '';
  document.querySelectorAll('#view *').forEach((e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    if (e.children.length) return;              // chỉ đo phần tử lá
    const t = (e.textContent || '').trim();
    if (!t) return;
    const fs = parseFloat(getComputedStyle(e).fontSize);
    if (fs < lo) { lo = fs; loSel = (e.className || e.tagName).toString().slice(0, 26); }
  });

  // phần tử có animation vô hạn, nhóm theo loại
  const animEls = new Set(inf.map(a => a.effect.target.className || a.effect.target.tagName));
  return {
    infinite: inf.length,
    names,
    loFont: +lo.toFixed(1),
    loSel,
    animTargets: [...animEls].slice(0, 6),
    nodes: document.querySelectorAll('#view *').length,
  };
};

const rows = [];
for (const [name, nav] of SCREENS) {
  await p.evaluate((src) => { try { eval(src); } catch (e) { /* ignore */ } }, nav.toString().replace(/^\(\) => /, '').replace(/;$/, ''));
  await p.waitForTimeout(950);
  const data = await p.evaluate(PROBE);
  rows.push({ name, ...data });
  const flag = data.loFont < 15 ? '  ← NHỎ' : '';
  console.log(`${name.padEnd(14)} inf=${String(data.infinite).padStart(2)}  lo=${String(data.loFont).padStart(4)}px ${data.loSel.padEnd(22)} nodes=${data.nodes}${flag}`);
}

console.log('\n--- nhóm animation theo màn ---');
for (const r of rows) console.log(`${r.name.padEnd(14)} ${JSON.stringify(r.names)}`);

const bad = rows.filter(r => r.loFont < 15 || r.infinite === 0);
console.log('\n--- màn cần sửa ---');
if (!bad.length) console.log('không có');
else bad.forEach(r => console.log(` - ${r.name}: chữ nhỏ nhất ${r.loFont}px (${r.loSel}), vô hạn ${r.infinite}`));

await b.close();
