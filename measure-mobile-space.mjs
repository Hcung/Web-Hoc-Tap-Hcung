/**
 * Đo chính xác cái gì đang chiếm chỗ trên màn hình điện thoại khi làm đề.
 *
 * Câu hỏi cần trả lời bằng số: thanh "bỏ lượt / nộp bài" chiếm bao nhiêu phần trăm
 * chiều cao khung nhìn, và còn bao nhiêu chỗ thật cho câu hỏi.
 */
import fs from 'node:fs';
import path from 'node:path';

const GLOBAL_NM = `${process.env.APPDATA}\\npm\\node_modules\\playwright-core\\index.mjs`;
const { webkit, chromium } = await import(`file:///${GLOBAL_NM.replace(/\\/g, '/')}`);

const BASE = process.argv[2] || 'http://127.0.0.1:8899/index.html';
const OUT = path.resolve('.playwright-mcp/mobile-space');
fs.mkdirSync(OUT, { recursive: true });

const DEVICES = [
  { engine: 'webkit', name: 'iPhone SE', w: 320, h: 568, dpr: 2 },
  { engine: 'webkit', name: 'iPhone 12', w: 390, h: 664, dpr: 3 },   // trừ thanh địa chỉ Safari
  { engine: 'webkit', name: 'iPhone 15', w: 393, h: 659, dpr: 3 },
  { engine: 'chromium', name: 'Galaxy S24', w: 360, h: 620, dpr: 3 }, // trừ thanh Chrome
  { engine: 'chromium', name: 'Pixel 7', w: 412, h: 660, dpr: 2.6 },
];

const PROBE = () => {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const pct = (n) => +((n / vh) * 100).toFixed(1);

  const pick = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const c = getComputedStyle(e);
    return {
      sel,
      h: Math.round(r.height), w: Math.round(r.width),
      top: Math.round(r.top), bottom: Math.round(r.bottom),
      pos: c.position,
      pctH: pct(r.height),
      visible: r.height > 0 && c.display !== 'none' && c.visibility !== 'hidden',
    };
  };

  // mọi thứ có position: sticky hoặc fixed đang chiếm chỗ
  const sticky = [];
  document.querySelectorAll('*').forEach((e) => {
    const c = getComputedStyle(e);
    if (c.position !== 'sticky' && c.position !== 'fixed') return;
    const r = e.getBoundingClientRect();
    if (r.height < 8 || r.width < 8) return;
    if (c.visibility === 'hidden' || c.display === 'none' || +c.opacity === 0) return;
    sticky.push({
      cls: (typeof e.className === 'string' ? e.className : e.tagName).slice(0, 30),
      h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom),
      pos: c.position, pct: pct(r.height),
    });
  });

  return {
    vw, vh,
    // các khối lớn của màn làm đề
    topbar: pick('.topbar'),
    paperHead: pick('.paper-head'),
    paperSubmit: pick('.paper-submit'),
    card: pick('.card'),
    pq: pick('.pq'),
    stem: pick('.stem'),
    opts: pick('.opts'),
    stickyBlocks: sticky,
    // tổng chiều cao các khối dính
    stickyTotal: sticky.reduce((a, s) => a + s.h, 0),
    stickyPct: pct(sticky.reduce((a, s) => a + s.h, 0)),
  };
};

const rows = [];

for (const d of DEVICES) {
  const bt = d.engine === 'webkit' ? webkit : chromium;
  const browser = await bt.launch();
  const ctx = await browser.newContext({
    viewport: { width: d.w, height: d.h }, deviceScaleFactor: d.dpr,
    isMobile: true, hasTouch: true, locale: 'vi-VN', colorScheme: 'dark',
  });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'load', timeout: 45000 });
  await page.evaluate(() => {
    const g = document.getElementById('gate'); if (g) g.hidden = true;
    document.body.classList.remove('gated');
  });

  for (const [label, nav] of [
    ['subject', "go('hk1','toan','lesson')"],
    ['exam-list', "go('hk1','toan','basic')"],
    ['exam-paper', "go('hk1','toan','basic'); setTimeout(function(){var p=document.querySelector('.paper'); if(p) p.click();},50)"],
    ['question', "go('hk1','toan','lesson'); setTimeout(function(){var t=Data.topicsOf('toan')[0]; if(t) openLesson('toan',t.topic);},50)"],
  ]) {
    try {
      await page.evaluate((s) => { try { eval(s); } catch (e) {} }, nav);
      await page.waitForTimeout(1000);
      const m = await page.evaluate(PROBE);
      await page.screenshot({ path: path.join(OUT, `${d.name.replace(/\W+/g, '-')}__${label}.png`) });
      rows.push({ device: d.name, screen: label, ...m });
      console.log(`\n=== ${d.name} / ${label} (${m.vw}x${m.vh}) ===`);
      console.log(`thanh dưới .paper-submit: ${m.paperSubmit ? m.paperSubmit.h + 'px = ' + m.paperSubmit.pctH + '%' : 'không có'}`);
      console.log(`topbar: ${m.topbar ? m.topbar.h + 'px = ' + m.topbar.pctH + '%' : '—'}`);
      console.log(`paper-head: ${m.paperHead ? m.paperHead.h + 'px = ' + m.paperHead.pctH + '%' : '—'}`);
      console.log(`tổng khối dính: ${m.stickyTotal}px = ${m.stickyPct}%`);
      if (m.stickyBlocks.length) {
        m.stickyBlocks.forEach((s) => console.log(`   ${s.pos} ${s.cls} ${s.h}px (${s.pct}%)`));
      }
      console.log(`chỗ cho câu hỏi: ${m.vh - m.stickyTotal}px còn lại`);
    } catch (e) {
      console.log(`${d.name}/${label} LỖI: ${e.message.slice(0, 60)}`);
    }
  }
  await browser.close();
}

fs.writeFileSync(path.join(OUT, 'space.json'), JSON.stringify(rows, null, 1), 'utf-8');
console.log('\nảnh + json:', OUT);

// tổng hợp
console.log('\n=== BẢNG TỔNG HỢP ===');
console.log('thiết bị        màn         viewport  thanh dưới  dính tổng');
rows.forEach((r) => {
  const ps = r.paperSubmit ? `${r.paperSubmit.h}px/${r.paperSubmit.pctH}%` : '—';
  console.log(`${r.device.padEnd(15)} ${r.screen.padEnd(11)} ${String(r.vh).padStart(4)}px   ${ps.padEnd(12)} ${r.stickyTotal}px/${r.stickyPct}%`);
});
