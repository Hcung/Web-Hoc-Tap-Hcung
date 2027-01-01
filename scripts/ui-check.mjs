// Kiểm thử bản đóng gói ở chế độ ngoại tuyến, không gửi dữ liệu lên máy chủ lớp.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.env.UI_REPORT_DIR || join(root, '.playwright-mcp', 'integration'));
const site = pathToFileURL(join(root, 'dist', 'site', 'index.html')).href;
const { webkit, chromium } = await (async () => {
  try { return require('playwright-core'); } catch {
    const path = process.env.PLAYWRIGHT_CORE || join(process.env.APPDATA || '', 'npm', 'node_modules', 'playwright-core', 'index.mjs');
    return import(pathToFileURL(resolve(path)).href);
  }
})();
await mkdir(output, { recursive:true });
const sizes = {
  webkit:[[414,736], [390,844], [393,852], [375,667], [768,1024], [844,390]],
  chromium:[[360,800], [412,915], [1280,720], [1440,900], [1920,1080]],
};
const failed = [];
async function visit(browser, engine, [width, height]) {
  const name = `${engine}-${width}x${height}`;
  const isMobile = width <= 844;
  const full = [390,360,1440].includes(width);
  const context = await browser.newContext({ offline:true, viewport:{width,height}, isMobile,
    hasTouch:isMobile, locale:'vi-VN', colorScheme:[390,412,1440].includes(width) ? 'dark' : 'light',
    reducedMotion: width === 375 || width === 1280 ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const locate = s => page.locator(s).first();
  const click = async s => locate(s).click();
  const check = async (where, screenshot = false) => {
    const stats = await page.evaluate(async () => {
      await Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations === 1).map(a => a.finished.catch(() => {})));
      const de = document.documentElement;
      const small = Array.from(document.querySelectorAll('a,button,input:not([type="radio"]):not([type="checkbox"]),select,textarea, #gate-local')).filter(e => {
        const r = e.getBoundingClientRect();
        return r.width && r.height && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden' && (r.width < 47.8 || r.height < 47.8);
      }).map(e => `${e.id || e.className}:${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`);
      return { extra: de.scrollWidth - de.clientWidth, gate: document.getElementById('gate')?.scrollWidth > window.innerWidth,
        small: [...new Set(small)].slice(0, 5), formFont: Array.from(document.querySelectorAll('.gate input')).every(e => parseFloat(getComputedStyle(e).fontSize) >= 16) };
    });
    if (screenshot) await page.screenshot({path: join(output, `${name}-${where}.png`), animations:'disabled'});
    assert.ok(!stats.gate && stats.extra <= 1 && stats.formFont, `${where} ${JSON.stringify(stats)}`);
    if (isMobile && stats.small.length) errors.push(`${where}: ${stats.small.join(', ')}`);
  };
  const register = async (login, cls, display) => {
    await click('.gate-seg button');
    const local = locate('#gate-local input');
    if (await local.isVisible() && !await local.isChecked()) await local.check();
    await page.fill('#gr-u', login);
    await page.fill('#gr-p', 'classroom-demo');
    await page.fill('#gr-confirm', 'classroom-demo');
    await page.fill('#gr-d', display);
    await page.fill('#gr-c', cls);
    if (full && login === 'anh') {
      await page.fill('#gr-confirm', 'khong-trung');
      await click('#gr-go');
      await locate('#gate-msg').waitFor();
      assert.equal(await locate('#gr-confirm').getAttribute('aria-invalid'), 'true');
      assert.equal(await locate('#gr-d').inputValue(), display);
      await check('register', true);
      await page.fill('#gr-confirm', 'classroom-demo');
    }
    await click('#gr-go');
    await locate('.welcome').waitFor();
  };
  const selectPeriod = async key => {
    await click(`.revision-periods button[data-period="${key}"]`);
    assert.equal(await locate(`.revision-periods button[data-period="${key}"]`).getAttribute('aria-pressed'), 'true');
    assert.ok(page.url().endsWith('#library/' + key));
  };
  const logout = async () => {
    await click('#avatar-btn');
    await click('#auth-body .danger');
    await locate('#gate').waitFor();
    assert.equal(await page.locator('#view > *').count(), 0);
  };
  try {
    await page.goto(site);
    await locate('#gate-net.warn').waitFor();
    await check('gate', true);
    await register('anh', '12A1', 'Nguyễn Trần Minh Anh');
    await check('home', true);
    if (width === 375 || width === 1280) {
      assert.equal(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0);
    }
    if (full) {
      await click('#avatar-btn');
      await page.keyboard.press('Escape');
      assert.equal(await locate('#avatar-btn').evaluate(node => document.activeElement === node), true);
    }
    const score = await locate('#points-chip').textContent();
    await click('.home-profile');
    await locate('.profile-score').waitFor();
    assert.equal(await locate('[data-current-points]').textContent(), score);
    await check('profile', full);
    if (full) {
      await click('#edit-profile');
      await page.fill('[name="bio"]', 'Mình đang học Toán');
      await page.fill('[name="goal"]', '20');
      await click('.profile-edit [type="submit"]');
      await page.reload();
      await locate('.bio').waitFor();
      assert.equal(await locate('.bio').textContent(), 'Mình đang học Toán');
      assert.equal(await locate('#score-goal').getAttribute('max'), '20');
    }
    await click('[data-go="board"]');
    await locate('.honour').waitFor();
    assert.equal(await locate('.rank-summary dd').textContent(), score);
    assert.equal(await locate('.rank-line strong').textContent(), score);
    await check('board', true);
    await click('[data-scope="classes"]');
    await click('.rank-line');
    await locate('.honour').waitFor();
    if (full) {
      let total = Number(score);
      for (const [login, display] of [['hau','Võ Hậu'], ['chi','Bùi Linh Chi'], ['binh','Trần Bình']]) {
        await logout();
        await register(login, '12A2', display);
        total += Number(await locate('#points-chip').textContent());
      }
      await click('[data-go="board"]');
      await click('[data-scope="all"]');
      await page.locator('.rank-line').nth(3).waitFor();
      assert.equal(await locate('.rank-summary dd').textContent(), total.toFixed(2));
      assert.equal(await page.locator('.honour').count(), 3);
      await check('all', true);
      await click('.rank-line:not(.is-me)');
      await locate('#public-profile').waitFor();
      assert.ok(!(await locate('#public-profile').textContent()).includes('Mình đang học Toán'));
      await page.keyboard.press('Escape');
      await page.fill('.rank-tools input', 'nguyen');
      assert.equal(await page.locator('.rank-line').count(), 1);
      await click('.tab[data-go="home"]');
      await click('.revision-entry button');
      await locate('.revision-note').waitFor();
      await selectPeriod('ck2');
      await selectPeriod('gk2');
      await check('library', true);
      await click('.tab[data-go="home"]');
      await click('.tracks .track:nth-child(3)');
      await page.getByRole('button', { name:/Hoá học/ }).click();
      await page.getByRole('button', { name:/Đề cơ bản/ }).click();
      await locate('#paper-search').waitFor();
      await check('picker', true);
      await page.selectOption('#paper-term', 'hk2');
      await page.fill('#paper-search', 'polymer');
      await locate('.paper-grid .paper').waitFor();
      await click('.paper-grid .paper');
      await locate('.paper-submit').waitFor();
      await click('.paper-submit .ghost');
      page.once('dialog', d => d.accept());
      await click('.exam-draft .ghost');
      await click('.tab[data-go="home"]');
      await click('.tracks .track:last-child');
      await check('subjects');
      await click('.subj');
      await page.getByRole('button', {name:'Tạo đề', exact:true}).click();
      await locate('.paper-submit').waitFor();
      await check('exam', true);
      await click('.pq .opt');
      await click('.paper-submit .ghost');
      await click('.exam-draft .primary');
      await locate('.paper-submit').waitFor();
      assert.ok(await page.locator('.pq [aria-pressed="true"]').count() >= 1);
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', {name:'Nộp bài', exact:true}).click();
      await locate('.result-score').waitFor();
      await locate('.practice-answer').waitFor();
      await check('results', true);
      await click('.tab[data-go="english"]');
      await check('english');
      await click('.tab[data-go="gopy"]');
      await check('feedback');
      await logout();
      await page.fill('#gk-u','anh');
      if (await locate('#gate-local input').isVisible()) await locate('#gate-local input').check();
      await page.fill('#gk-p','classroom-demo');
      await click('.reveal-pass');
      assert.equal(await locate('#gk-p').getAttribute('type'), 'text');
      await click('#gk-go');
      await locate('.welcome').waitFor();
      assert.equal(await locate('#points-chip').textContent(), score);
      await click('.home-profile');
      await locate('.bio').waitFor();
      assert.equal(await locate('.bio').textContent(), 'Mình đang học Toán');
    }
    await logout();
    assert.equal(errors.length, 0, errors.join(' | '));
    console.log('PASS', name);
  } catch (e) {
    await page.screenshot({path:join(output, `${name}-failure.png`)}).catch(() => {});
    const message = `${name}: ${e.message.slice(0,320)} ${errors.slice(0,4).join('; ')}`;
    failed.push(message); console.error('FAIL', message);
  } finally { await context.close(); }
}
await Promise.all(Object.entries({webkit, chromium}).map(async ([engine, type]) => {
  const browser = await type.launch();
  try { for (const pair of sizes[engine]) await visit(browser,engine,pair); }
  finally { await browser.close(); }
}));
console.log(`UI: ${Object.values(sizes).flat().length - failed.length}/11. ${output}`);
if (failed.length) process.exitCode = 1;
