/* Chỉ hồ sơ của chính người học có mục tiêu, lịch sử và các tuỳ chọn cá nhân.
   Bảng công khai dùng duy nhất các trường công khai trong kết quả xếp hạng. */
'use strict';
const Profile = {
  colors: ['#ffbf69', '#81dbc6', '#92beff', '#cea5fb', '#ffaba8'],
  key(me) { return `hcung.profile.v1:${me.server ? Accounts.api : 'local'}:${me.username}`; },
  preferences(me) {
    let raw;
    try { raw = JSON.parse(localStorage.getItem(this.key(me))); } catch { /* dùng mặc định */ }
    return {
      color: this.colors.includes(raw?.color) ? raw.color : this.colors[0],
      bio: String(raw?.bio || '').slice(0, 140),
      goal: Number.isInteger(raw?.goal) && raw.goal > 0 && raw.goal <= 10000 ? raw.goal : null,
    };
  },
  save(me, preferences) {
    const current = Accounts.current();
    if (!current || this.key(current) !== this.key(me)) throw new Error('Phiên đã thay đổi. Tải lại hồ sơ.');
    const { color, bio, goal } = preferences;
    if (!this.colors.includes(color)) throw new Error('Chọn màu ảnh đại diện.');
    if (goal !== null && (!Number.isInteger(goal) || goal < 1 || goal > 10000)) throw new Error('Mục tiêu từ 1 đến 10.000 điểm.');
    try { localStorage.setItem(this.key(me), JSON.stringify({ color, bio: String(bio).trim().slice(0, 140), goal })); }
    catch { throw new Error('Không lưu được hồ sơ. Hãy kiểm tra dung lượng trình duyệt.'); }
  },
  initials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    return [...new Set([0, parts.length - 1])].map(i => Array.from(parts[i])[0]).join('').toLocaleUpperCase('vi');
  },
  activity(p) {
    const papers = Object.entries(p.papers).map(([id, row]) => ({
      title: row.title || Data.index().find(item => item.id === id)?.title || `Đề ${sname(row.subject || '')}`,
      at: row.at, result: Rankings.format(row.score) + '/10', type: row.ai ? 'Đề · Đã trừ điểm' : 'Làm đề',
    }));
    const sprints = p.sprints.filter(Boolean).map(row => ({ title: sname(row.subject), at: row.at,
      result: `${Number(row.correct) || 0}/${Number(row.total) || 0} đúng`, type: 'Đấu trường' }));
    const lessons = Object.entries(p.lessons).map(([key, at]) => ({ title: key.slice(key.indexOf('|') + 1),
      at, result: 'Đã học', type: sname(key.split('|')[0]) }));
    return [...papers, ...sprints, ...lessons].filter(r => Number.isFinite(Date.parse(r.at)))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  },
};

function paintPortrait(node, row) {
  if (!node) return;
  const me = Accounts.current();
  const own = me && row.username === me.username;
  const n = String(row.username || row.code || '?').codePointAt(0);
  node.style.setProperty('--portrait', own ? Profile.preferences(me).color : Profile.colors[n % Profile.colors.length]);
  node.textContent = row.code ? String(row.code).replace(/^12/, '').slice(0, 3) : Profile.initials(row.display);
}
function portraitHTML(row) {
  const icon = el('span', 'portrait');
  icon.setAttribute('aria-hidden', 'true');
  paintPortrait(icon, row);
  return icon.outerHTML;
}
function showPublicProfile(row, scope) {
  const dialog = el('dialog', 'public-dialog');
  dialog.id = 'public-profile';
  dialog.setAttribute('aria-labelledby', 'public-name');
  dialog.innerHTML = `<button class="sheet-x" aria-label="Đóng hồ sơ" autofocus>×</button>
    ${portraitHTML(row)}<h2 id="public-name">${esc(row.display)}</h2>
    <p>@${esc(row.username)}${row.cls ? ` · Lớp ${esc(row.cls)}` : ''}</p>
    <p>Hạng ${Number(row.rank)} · ${esc(scope)}</p>
    <dl class="rank-summary"><div><dt>Điểm</dt><dd>${Rankings.format(row.points)}</dd></div>
    <div><dt>Bài đã học</dt><dd>${row.lessons}</dd></div>
    <div><dt>Cao nhất</dt><dd>${Rankings.format(row.best)}/10</dd></div></dl>`;
  document.body.appendChild(dialog);
  $('.sheet-x', dialog).addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}

function profileEditor(me, prefs, trigger) {
  const form = el('form', 'card profile-edit');
  form.hidden = true;
  form.id = 'profile-edit';
  form.innerHTML = `<h2>Tuỳ chỉnh hồ sơ</h2>
    <p class="tiny">Các tuỳ chỉnh chỉ lưu trên máy này. Tên và lớp lấy từ tài khoản.</p>
    <fieldset><legend>Màu ảnh đại diện</legend>
      ${Profile.colors.map((color, i) => `<label style="--swatch:${color}"><input type="radio" name="color" value="${color}" aria-label="${['Cam', 'Xanh ngọc', 'Xanh lam', 'Tím', 'Hồng'][i]}" ${prefs.color === color ? 'checked' : ''}></label>`).join('')}
    </fieldset>
    <label class="fld"><span>Giới thiệu</span><textarea name="bio" rows="2" maxlength="140" placeholder="Mình đang ôn môn…">${esc(prefs.bio)}</textarea></label>
    <label class="fld"><span>Mục tiêu điểm tích luỹ</span><input type="number" name="goal" min="1" max="10000" step="1" inputmode="numeric" value="${prefs.goal ?? ''}" placeholder="Để trống nếu chưa đặt mục tiêu"></label>
    <p role="alert" hidden></p><div class="q-actions"><button type="submit" class="btn primary">Lưu hồ sơ</button>
    <button type="button" class="btn ghost">Huỷ</button></div>`;
  trigger.setAttribute('aria-controls', form.id);
  trigger.setAttribute('aria-expanded', 'false');
  function toggle() {
    form.reset();
    form.hidden = !form.hidden;
    trigger.setAttribute('aria-expanded', String(!form.hidden));
    $('[role="alert"]', form).hidden = true;
    if (!form.hidden) $('input:checked', form).focus();
    else trigger.focus();
  }
  trigger.addEventListener('click', toggle);
  $('.ghost', form).addEventListener('click', toggle);
  form.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const values = new FormData(form);
    try {
      Profile.save(me, { color: values.get('color'), bio: values.get('bio'), goal: values.get('goal') ? Number(values.get('goal')) : null });
    } catch (err) {
      const message = $('[role="alert"]', form);
      message.textContent = err.message; message.hidden = false;
      return;
    }
    paint(false);
    $('#edit-profile').focus({ preventScroll: true });
    toast('Đã lưu hồ sơ trên máy này', 'ok');
  });
  return form;
}

function renderProfile(root) {
  const me = Accounts.current();
  if (!me) return;
  const data = Progress.load();
  const prefs = Profile.preferences(me);
  const created = me.created && new Date(me.created);
  const joined = created && Number.isFinite(created.getTime()) ? ' · Tham gia ' + created.toLocaleDateString('vi-VN') : '';
  const header = el('header', 'people-head', '<h1>Hồ sơ của tôi</h1>');
  const settings = el('button', 'btn', 'Tài khoản');
  settings.addEventListener('click', () => openAccount('login'));
  header.appendChild(settings);
  root.appendChild(header);
  const identity = el('section', 'identity', `${portraitHTML(me)}
    <div class="identity-copy"><h2>${esc(me.display)}</h2><p>@${esc(me.username)}${me.cls ? ` · Lớp ${esc(me.cls)}` : ''}${esc(joined)}</p>
    ${prefs.bio ? `<p class="bio">${esc(prefs.bio)}</p>` : ''}</div>
    <button class="btn" id="edit-profile">Chỉnh hồ sơ</button>`);
  root.append(identity, profileEditor(me, prefs, $('#edit-profile', identity)));
  const stats = el('section', 'profile-score');
  const best = Math.max(0, me.best, ...Object.values(data.best).map(n => Number(n) || 0));
  stats.innerHTML = `<dl class="rank-summary">
    <div><dt>Điểm tích luỹ</dt><dd data-current-points>${Rankings.format(currentPoints())}</dd></div>
    <div><dt>Bài đã học</dt><dd>${Math.max(me.lessons, Object.keys(data.lessons).length)}</dd></div>
    <div><dt>Đề đã làm</dt><dd>${Math.max(me.papers, Object.keys(data.papers).length)}</dd></div>
    <div><dt>Đề cơ bản tốt nhất</dt><dd>${Rankings.format(best)}/10</dd></div></dl>
    <div class="personal-ranks"><span role="status">Đang tải thứ hạng…</span><button class="btn ghost">Xem vinh danh</button></div>
    <p class="tiny sync-status" role="status"></p>`;
  $('.personal-ranks button', stats).addEventListener('click', () => goTab('board'));
  root.appendChild(stats);
  if (prefs.goal) {
    stats.appendChild(el('div', 'goal', `<label for="score-goal">Mục tiêu: ${prefs.goal} điểm</label>
      <progress id="score-goal" value="${currentPoints()}" max="${prefs.goal}"></progress><span></span>`));
  }
  paintSyncState();
  async function ranks() {
    stats.setAttribute('aria-busy', 'true');
    if (me.server) await ServerSync.flush();
    if (!stats.isConnected) return;
    const revision = Accounts._revision;
    const [all, group] = await Promise.all([Rankings.load('all'), me.cls && Rankings.load('class', me.cls)]);
    if (!stats.isConnected || Accounts.current()?.username !== me.username) return;
    const exact = [all, group].find(report => report && !report.stale && report.rows.some(row => row.username === me.username));
    Rankings.reconcile(me, exact, revision);
    const rank = report => {
      if (!report) return 'chưa tải được';
      const row = report.rows.find(r => r.username === me.username);
      const label = row ? `#${row.rank}` : report.capped ? `ngoài ${report.rows.length} hạng đầu` : 'chưa xếp hạng';
      return label + (report.stale ? ' (bản lưu)' : '');
    };
    $('.personal-ranks span', stats).textContent = `${me.cls ? 'Trong lớp: ' + rank(group) + ' · ' : ''}Toàn bộ: ${rank(all)}`;
    stats.setAttribute('aria-busy', 'false');
    paintSyncState();
  }
  stats.addEventListener('points-changed', ranks);
  ranks();
  const grid = el('div', 'profile-columns');
  const topics = el('section', 'card', '<h2>Tiến độ theo môn</h2><p class="tiny">Số chủ đề đã học trên máy này</p>');
  for (const subject of TRACKS.tonghop.subjects) {
    const list = Data.topicsOf(subject);
    const done = list.filter(t => Progress.lessonDone(subject, t.topic)).length;
    const b = el('button', 'course-progress', `<span>${esc(sname(subject))}</span><small>${done}/${list.length}</small>
      <progress value="${done}" max="${list.length || 1}" style="--subject:${shue(subject)}" aria-label="${esc(sname(subject))}"></progress>`);
    b.addEventListener('click', () => go('tonghop', subject, 'lesson'));
    topics.appendChild(b);
  }
  const history = el('section', 'card', '<h2>Hoạt động gần đây</h2><p class="tiny">Bài học, kết quả đề mới nhất và các lượt đấu trên máy</p>');
  const activity = Profile.activity(data);
  if (!activity.length) {
    history.appendChild(el('p', 'empty', 'Bạn chưa hoàn thành bài học, đề thi hoặc lượt đấu nào trên máy này.'));
    const goHome = el('button', 'btn primary', 'Chọn phần học');
    goHome.addEventListener('click', () => goTab('home'));
    history.appendChild(goHome);
  } else {
    let start = 0;
    const more = el('button', 'btn ghost', 'Xem thêm hoạt động');
    const append = () => {
      for (const item of activity.slice(start, start + 6)) {
        history.appendChild(el('div', 'activity-line', `<div><b>${esc(item.title)}</b>
          <small>${esc(item.type)} · ${esc(new Date(item.at).toLocaleDateString('vi-VN'))}</small></div><strong>${esc(item.result)}</strong>`));
      }
      start += 6;
      more.hidden = start >= activity.length;
      history.appendChild(more);
    };
    more.addEventListener('click', append);
    append();
  }
  grid.append(topics, history);
  root.appendChild(grid);
}

function paintSyncState() {
  const target = $('.sync-status');
  if (!target) return;
  const pending = ServerSync.queue();
  target.textContent = Accounts.offline ? 'Điểm của tài khoản này chỉ lưu trên máy.'
    : pending.length ? `${pending.length} lượt chờ gửi · ${Rankings.format(Rankings.total(pending.map(e => ({ points: e.value }))))} điểm tạm tính, chưa cộng vào điểm xếp hạng.`
    : 'Không có lượt nào chờ gửi.';
  if (pending.length) {
    const b = el('button', 'btn ghost', 'Đồng bộ ngay');
    b.addEventListener('click', async () => {
      b.disabled = true;
      await ServerSync.flush();
      if (target.isConnected) paintSyncState();
    });
    target.appendChild(b);
  }
  const goal = $('#score-goal');
  if (goal) {
    const score = currentPoints();
    goal.value = score;
    goal.nextElementSibling.textContent = score >= goal.max ? 'Đã đạt mục tiêu' : `Còn ${Rankings.format(goal.max - score)} điểm`;
  }
}
