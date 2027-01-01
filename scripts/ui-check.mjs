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
    const scene = locate('.scene-art');
    const toggle = locate('.scene-toggle');
    const sceneStates = () => scene.evaluate(svg => svg.getAnimations({subtree:true}).map(a => a.playState));
    assert.ok(await scene.evaluate(svg => {
      const frame = svg.parentElement.getBoundingClientRect();
      const art = svg.getBoundingClientRect();
      const cat = svg.querySelector('.cat-head').getBoundingClientRect();
      const x = cat.left + cat.width / 2, y = cat.top + cat.height / 2;
      return art.width + 1 >= frame.width && art.height + 1 >= frame.height && x > frame.left && x < frame.right && y > frame.top && y < frame.bottom;
    }), 'Minh họa phải phủ khung và giữ mèo trong ảnh');
    if (width === 375 || width === 1280) {
      assert.deepEqual(await sceneStates(), []);
      assert.equal(await toggle.isVisible(), false);
    } else {
      assert.ok((await sceneStates()).includes('running'));
      await toggle.click();
      assert.ok((await sceneStates()).every(state => state === 'paused'));
      assert.equal(await toggle.getAttribute('aria-label'), 'Tiếp tục chuyển động');
      await toggle.click();
      assert.ok((await sceneStates()).includes('running'));
    }
    await register('anh', '12A1', 'Nguyễn Trần Minh Anh');
    await check('home', true);
    const clock = await page.evaluate(() => {
      const now = new Date();
      const date = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Ho_Chi_Minh',weekday:'short'}).format(now);
      const day = new Intl.DateTimeFormat('vi-VN', {timeZone:'Asia/Ho_Chi_Minh',day:'numeric'}).format(now);
      const month = new Intl.DateTimeFormat('vi-VN', {timeZone:'Asia/Ho_Chi_Minh',month:'numeric'}).format(now);
      const timeParts = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now);
      const current = Object.fromEntries(timeParts.map(part => [part.type, part.value]));
      return {date:`${({Sun:'Chủ nhật',Mon:'Thứ 2',Tue:'Thứ 3',Wed:'Thứ 4',Thu:'Thứ 5',Fri:'Thứ 6',Sat:'Thứ 7'})[date]}, ngày ${day} tháng ${month}`,timeSeconds:Number(current.hour)*3600+Number(current.minute)*60+Number(current.second)};
    });
    assert.equal(await locate('[data-current-date]').textContent(), clock.date);
    const shownTime = (await locate('[data-current-clock]').textContent()).split(':').map(Number);
    const shownSeconds = shownTime[0]*3600+shownTime[1]*60+shownTime[2];
    const drift = Math.abs(shownSeconds-clock.timeSeconds);
    assert.ok(Math.min(drift,86400-drift)<=2, `Reloj difiere más de 2 segundos: ${shownTime.join(':')}`);
    assert.equal(await locate('[data-current-clock]').getAttribute('aria-label'), 'Giờ hiện tại');
    await locate('.week-plot').waitFor();
    await click('.journal-filter [data-view="subjects"]');
    assert.equal(await locate('.journal-filter [data-view="subjects"]').getAttribute('aria-pressed'),'true');
    await check('subjects-chart',full);
    await click('.journal-filter [data-view="week"]');
    if (full) {
      await page.fill('.quick-study input','vat li');
      assert.match(await locate('.quick-list .quick-item').textContent(),/Vật lí/);
      await page.fill('.quick-study input','');
    }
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
      // Đề ngẫu nhiên có thể bắt đầu bằng đúng/sai hoặc câu ngắn.
      const type = await locate('.pq').evaluate(q => q.querySelector('.opt') ? 'mcq' : q.querySelector('.tf-b') ? 'tf' : 'short');
      if (type === 'short') await page.fill('.pq .short-in','12');
      else await click(type === 'tf' ? '.pq .tf-b' : '.pq .opt');
      await click('#next-btn');
      await click('.paper-submit .ghost');
      await click('.exam-draft .primary');
      await locate('.paper-submit').waitFor();
      assert.match(await locate('.question-meter strong').textContent(), /^Câu 2 /);
      await click('#prev-btn');
      if (type === 'short') assert.equal(await locate('.pq .short-in').inputValue(), '12');
      else assert.ok(await page.locator('.pq [aria-pressed="true"]').count() >= 1);
      await click('#retry-one-btn');
      assert.equal(await page.locator('.pq [aria-pressed="true"]').count(),0);
      if (type === 'short') assert.equal(await locate('.pq .short-in').inputValue(),'');
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', {name:'Nộp bài', exact:true}).click();
      await locate('.result-score').waitFor();
      await locate('.practice-answer').waitFor();
      await check('results', true);
      await page.getByRole('button', {name:'Làm lại đề', exact:true}).click();
      await locate('.paper-submit').waitFor();
      assert.match(await locate('.question-meter strong').textContent(),/^Câu 1 /);
      assert.match(await locate('#live-count').textContent(),/^0\//);
      await click('.paper-submit .ghost');
      page.once('dialog', d => d.accept());
      await click('.exam-draft .ghost');
      await click('.tab[data-go="english"]');
      const pointsBeforeCards = await locate('#points-chip').textContent();
      await check('english', true);
      await locate('.word-levels [data-filter="A2"]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await locate('.word-levels [data-filter="B1"]').getAttribute('aria-pressed'),'true');
      await click('.word-clear');
      await page.fill('#word-search','claude');
      assert.equal(await page.locator('.word-row').count(),0);
      await page.fill('#word-search','can nhac');
      await locate('.word-row[data-word="consider"]').waitFor();
      await page.fill('#word-search','consider');
      await click('.word-row[data-word="consider"]');
      const detail = width <= 760 ? '.word-sheet[open]' : '.word-preview';
      assert.match(await locate(detail+' .word-usage').textContent(), /consider \+ V-ing/);
      await click(detail+' .word-save');
      assert.equal(await locate(detail+' .word-save').getAttribute('aria-pressed'),'true');
      await click(detail+' .word-sources summary');
      assert.match(await locate(detail+' .word-sources a').getAttribute('href'),/cefrj-vocabulary-profile-1\.5\.csv#L\d+/);
      await check('source-detail',true);
      if (width <= 760) await page.keyboard.press('Escape');
      await page.fill('#word-search','');
      await page.selectOption('[data-field="status"]','saved');
      assert.equal(await page.locator('.word-row').count(),1);
      await click('.word-start');
      assert.equal(await page.locator('.flash-word .word-meaning').count(),0);
      await click('.flash-actions .primary');
      await check('flashcard',true);
      if (width <= 760) {
        const flash = locate('.flash-word');
        await flash.dispatchEvent('pointerdown',{isPrimary:true,pointerId:3,pointerType:'touch',clientX:40,clientY:80});
        await flash.dispatchEvent('pointerup',{isPrimary:true,pointerId:3,pointerType:'touch',clientX:210,clientY:90});
      } else await click('.flash-actions .primary');
      await locate('.flash-word > h2').waitFor();
      assert.match(await locate('.word-meter span').textContent(),/^1 \/ /);
      await click('.flash-bar [data-undo]');
      assert.match(await locate('.flash-word .word-title').textContent(), /consider/);
      assert.match(await locate('.word-meter span').textContent(),/^0 \/ /);
      await click('.flash-actions .btn:not(.primary)');
      await click('.flash-bar [data-back]');
      await page.selectOption('[data-field="status"]','again');
      assert.equal(await page.locator('.word-row').count(),1);
      await click('.word-clear');
      await click('.dictionary [data-filter="C1"]');
      await page.fill('#word-search','comprise');
      await click('.word-row[data-word="comprise"]');
      await click(detail+' .word-sources summary');
      assert.match(await locate(detail+' .word-sources a').getAttribute('href'),/octanove-vocabulary-profile-c1c2-1\.0\.csv#L\d+/);
      if (width <= 760) await click('.word-close');
      await click('.word-clear');
      assert.equal(await locate('#points-chip').textContent(),pointsBeforeCards);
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
    await click('.tab[data-go="english"]');
    await click('[data-english="quiz"]');
    assert.equal(await page.locator('[data-filter="C2"]').count(),0);
    await click('[data-filter="A2"]');
    const word = await locate('.quiz-word').textContent();
    const choices = await page.locator('.english-card .opt').allTextContents();
    assert.ok(await locate('#prev-btn').isDisabled());
    await click('.english-card .opt');
    const afterFirst = await locate('#points-chip').textContent();
    const answer = await locate('.practice-key').textContent();
    await check('vocab-answer', true);
    if (height > 520) {
      const navRect = await locate('#next-btn').boundingBox();
      assert.ok(navRect && navRect.y >= 0 && navRect.y + navRect.height <= height + 1, `Câu sau ngoài màn hình: ${JSON.stringify(navRect)}`);
    }
    await click('#next-btn');
    assert.notEqual(await locate('.quiz-word').textContent(),word);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await locate('.quiz-word').textContent(),word);
    assert.equal(await locate('.practice-key').textContent(),answer);
    assert.deepEqual(await page.locator('.english-card .opt').allTextContents(), choices);
    await click('#retry-one-btn');
    assert.equal(await page.locator('.practice-answer').count(),0);
    assert.equal(await locate('.quiz-word').textContent(),word);
    assert.deepEqual(await page.locator('.english-card .opt').allTextContents(), choices);
    await click('.english-card .opt');
    assert.equal(await locate('#points-chip').textContent(),afterFirst);
    if (await locate('#nav-toggle-btn').isVisible()) await click('#nav-toggle-btn');
    await check('question-list', full);
    await page.locator('#q-grid button').nth(3).click();
    assert.match(await locate('.question-meter strong').textContent(),/^Câu 4 /);
    await page.keyboard.press('ArrowRight');
    assert.match(await locate('.question-meter strong').textContent(),/^Câu 5 /);
    if (full) {
      await page.reload();
      await locate('.quiz-word').waitFor();
      assert.match(await locate('.question-meter strong').textContent(),/^Câu 5 /);
      await click('[data-english="grammar"]');
      await locate('.english-card').waitFor();
      await page.keyboard.press('.');
      assert.match(await locate('.question-meter strong').textContent(),/^Câu 2 /);
      await page.keyboard.press(',');
      assert.match(await locate('.question-meter strong').textContent(),/^Câu 1 /);
      const stem = await locate('.english-card .stem').textContent();
      await click('#next-btn'); await click('#prev-btn');
      assert.equal(await locate('.english-card .stem').textContent(), stem);
      await check('grammar-nav', true);
      await click('.tab[data-go="home"]');
      await click('.tracks .track:nth-child(3)');
      await page.getByRole('button', { name:/Hoá học/ }).click();
      await page.locator('.topic-row').nth(1).click();
      await click('.tf-b');
      await click('#next-btn'); await click('#prev-btn');
      assert.equal(await page.locator('.tf-b[aria-pressed="true"]').count(),1);
      await check('lesson-nav',true);
      await click('#retry-one-btn');
      assert.equal(await page.locator('.tf-b[aria-pressed="true"]').count(),0);
      await click('.focus-head button');
      await page.locator('.topic-row').nth(0).click();
      await click('#q-card .opt');
      const correctKey = await locate('#q-card .opt.right .opt-key').textContent();
      await click('#retry-one-btn');
      const wrongIndex = correctKey === 'A' ? 1 : 0;
      await page.locator('#q-card .opt').nth(wrongIndex).click();
      if (await locate('#nav-toggle-btn').isVisible()) await click('#nav-toggle-btn');
      await click('#retry-wrong-btn');
      assert.equal(await page.locator('#q-card .practice-answer').count(),0);
      await page.locator('#q-card .opt').nth('ABCDE'.indexOf(correctKey)).click();
      const paid = await locate('#points-chip').textContent();
      await click('#next-btn'); await click('#prev-btn');
      await click('#retry-one-btn');
      await page.locator('#q-card .opt').nth('ABCDE'.indexOf(correctKey)).click();
      assert.equal(await locate('#points-chip').textContent(),paid);
      if (await locate('#nav-toggle-btn').isVisible()) await click('#nav-toggle-btn');
      page.once('dialog', d => d.accept());
      await click('#reset-btn');
      assert.equal(await locate('#points-chip').textContent(),paid);
      assert.equal(await page.locator('#q-card .practice-answer').count(),0);
      await click('.focus-head button');
      await page.locator('.topic-row').nth(2).click();
      await page.fill('.short-in','3.14');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowRight');
      assert.match(await locate('.question-meter strong').textContent(),/^Câu 1 /);
      await click('#next-btn'); await click('#prev-btn');
      assert.equal(await locate('.short-in').inputValue(),'3.14');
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
