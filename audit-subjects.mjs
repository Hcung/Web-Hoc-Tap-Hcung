// Kiểm 6 môn × 5 bước: mỗi tổ hợp có chuyển động chạy mãi và chữ >= 16px không.
const GLOBAL_NM = `${process.env.APPDATA}\\npm\\node_modules\\playwright-core\\index.mjs`;
const { chromium } = await import(`file:///${GLOBAL_NM.replace(/\\/g, '/')}`);

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN', colorScheme: 'dark' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await p.goto('http://127.0.0.1:8899/index.html', { waitUntil: 'load' });
await p.evaluate(() => { const g = document.getElementById('gate'); if (g) g.hidden = true; document.body.classList.remove('gated'); });

const SUBJ = ['toan', 'hoa', 'sinh', 'vatly', 'anh', 'van'];
const STAGES = ['lesson', 'chapter', 'basic', 'advanced'];

const PROBE = () => {
  const inf = document.getAnimations().filter(a => a.effect && a.effect.getTiming().iterations === Infinity);
  let lo = 999, loSel = '';
  document.querySelectorAll('#view *').forEach((e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || e.children.length) return;
    if (!(e.textContent || '').trim()) return;
    const fs = parseFloat(getComputedStyle(e).fontSize);
    if (fs < lo) { lo = fs; loSel = (e.className || e.tagName).toString().slice(0, 20); }
  });
  return { inf: inf.length, lo: +lo.toFixed(1), loSel, nodes: document.querySelectorAll('#view *').length };
};

const rows = [];
for (const s of SUBJ) {
  for (const st of STAGES) {
    await p.evaluate(([sub, stage]) => {
      try { go('hk1', sub, stage); } catch (e) { /* môn không có trong lộ trình */ }
    }, [s, st]);
    await p.waitForTimeout(700);
    const d = await p.evaluate(PROBE);
    rows.push({ s, st, ...d });
  }
}

// in bảng gọn
console.log('môn   bước      inf   chữ nhỏ nhất');
for (const r of rows) {
  const flag = (r.lo < 16) ? ' ← NHỎ' : (r.inf === 0 ? ' ← TĨNH' : '');
  console.log(`${r.s.padEnd(6)}${r.st.padEnd(10)}${String(r.inf).padStart(3)}   ${String(r.lo).padStart(5)}px ${r.loSel.padEnd(18)}${flag}`);
}

const bad = rows.filter((r) => r.lo < 16 || r.inf === 0);
console.log(`\n${rows.length} tổ hợp · ${bad.length} cần sửa`);
bad.forEach((r) => console.log(` - ${r.s}/${r.st}: chữ ${r.lo}px (${r.loSel}), vô hạn ${r.inf}`));
if (errs.length) console.log('\nLỖI JS:', [...new Set(errs)].slice(0, 5));

await b.close();
