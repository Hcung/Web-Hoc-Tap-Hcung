// Kiểm mobile: chữ, chuyển động, tràn ngang, và màu ba bục vinh danh.
const GLOBAL_NM = `${process.env.APPDATA}\\npm\\node_modules\\playwright-core\\index.mjs`;
const { webkit, chromium, devices } = await import(`file:///${GLOBAL_NM.replace(/\\/g, '/')}`);

const CASES = [['webkit', 'iPhone 12'], ['webkit', 'iPad Mini'], ['chromium', 'Pixel 7'], ['chromium', 'Galaxy S24']];

for (const [engine, dev] of CASES) {
  const bt = engine === 'webkit' ? webkit : chromium;
  const b = await bt.launch();
  const ctx = await b.newContext({ ...devices[dev], locale: 'vi-VN', colorScheme: 'dark' });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8899/index.html', { waitUntil: 'load' });
  await p.evaluate(() => { const g = document.getElementById('gate'); if (g) g.hidden = true; document.body.classList.remove('gated'); });

  const rows = [];
  for (const [name, nav] of [
    ['subjects', () => go('hk1', '', '')],
    ['stages', () => go('hk1', 'toan', 'lesson')],
    ['english', () => goTab('english')],
    ['board', () => goTab('board')],
  ]) {
    await p.evaluate((src) => { try { eval(src); } catch (e) {} }, nav.toString().replace(/^\(\) => /, '').replace(/;$/, ''));
    await p.waitForTimeout(1000);
    const d = await p.evaluate(() => {
      const de = document.documentElement;
      const inf = document.getAnimations().filter(a => a.effect && a.effect.getTiming().iterations === Infinity);
      let lo = 999;
      document.querySelectorAll('#view *').forEach((e) => {
        const r = e.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || e.children.length || !(e.textContent || '').trim()) return;
        lo = Math.min(lo, parseFloat(getComputedStyle(e).fontSize));
      });
      const pods = [...document.querySelectorAll('.pod')].map(x => {
        const base = x.querySelector('.pod-base');
        const c = base ? getComputedStyle(base) : null;
        const m = c && c.backgroundImage.match(/oklab\(([\d.]+)\s+([-\d.]+)\s+([-\d.]+)/);
        return { cls: x.className.replace('pod ', ''), h: base ? Math.round(base.getBoundingClientRect().height) : 0,
                 light: m ? +(+m[1]).toFixed(3) : null };
      });
      // thanh tỷ lệ
      const bars = [...document.querySelectorAll('.row-bar')].map(b => Math.round(b.getBoundingClientRect().width));
      return { overflowX: de.scrollWidth - de.clientWidth, inf: inf.length, lo: +lo.toFixed(1), pods, bars,
               scrollW: de.scrollWidth, clientW: de.clientWidth };
    });
    rows.push({ name, ...d });
  }
  console.log(`\n=== ${dev} ===`);
  rows.forEach(r => {
    const flag = r.overflowX > 1 ? ' ← TRÀN' : r.lo < 16 ? ' ← NHỎ' : '';
    const podStr = r.pods.length ? ` bục=[${r.pods.map(x => `${x.cls}:${x.h}px/L${x.light}`).join(' ')}]` : '';
    const barStr = r.bars.length ? ` thanh=[${r.bars.join(',')}]` : '';
    console.log(`${r.name.padEnd(10)} inf=${String(r.inf).padStart(3)} lo=${String(r.lo).padStart(5)}px ovf=${r.overflowX}${podStr}${barStr}${flag}`);
  });
  await b.close();
}
