/* Trang học và các thành phần dùng chung. Không có bản sao của ngân hàng câu hỏi. */
'use strict';
const STUDY_ICONS = {
  audio: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',
  audioStop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  cards: '<path d="m6 6-3 1a2 2 0 0 0-1 2l3 11a2 2 0 0 0 2 1.5l10-2"/><rect x="7" y="3" width="14" height="13" rx="2"/><path d="M11 7h6m-6 4h3"/>',
  bookmark: '<path d="M6 4.5C6 3.7 6.7 3 7.5 3h9c.8 0 1.5.7 1.5 1.5V21l-6-4-6 4z"/>',
  saved: '<path d="m5 12 5 5L20 6"/>',
  external: '<path d="M14 4h6v6m0-6L10 14M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  hide: '<path d="M3 3l18 18M10 5q7-1 12 7l-3 4M6 6q-3 3-4 6 7 11 15 5m-7-7 4 4"/>',
  user: '<circle cx="12" cy="7.5" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2"/>',
  lock: '<rect x="4.5" y="10" width="15" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  file: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h5"/>',
  crown: '<path d="m3 6 5 5 4-7 4 7 5-5-2 12H5zM6 21h12"/>',
  book: '<path d="M2 5q5-2 10 1 5-3 10-1v14q-5-2-10 1-5-3-10-1zM12 6v14"/>',
  layers: '<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  school: '<path d="m2 9 10-5 10 5-10 5zM6 11v6q6 4 12 0v-6m4-2v7"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m9 13 2 2 5-5"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
};
function studyIcon(key) {
  return `<svg class="study-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${STUDY_ICONS[key]}</svg>`;
}

function searchTerm(value) {
  return String(value || '').trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

function renderTracks(root) {
  const me = Accounts.current();
  const state = Progress.load();
  const subjects = TRACKS.tonghop.subjects;
  const lessons = Math.max(me.lessons, Object.keys(state.lessons).length);
  const papers = Math.max(me.papers, Object.keys(state.papers).length);
  const wrong = Progress.wrongList();
  const date = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const welcome = el('header', 'welcome', `
    <div><p>${esc(date)}</p><h1>Chào ${esc(me.display)}!</h1></div>
    <dl><div><dt>Điểm tích luỹ</dt><dd data-current-points>${currentPoints().toFixed(2)}</dd></div>
    <div><dt>Bài đã học</dt><dd>${lessons}</dd></div><div><dt>Đề đã làm</dt><dd>${papers}</dd></div></dl>`);
  const openProfile = el('button', 'home-profile', `Xem hồ sơ ${studyIcon('next')}`);
  openProfile.addEventListener('click', () => goTab('profile'));
  welcome.firstElementChild.appendChild(openProfile);
  root.appendChild(welcome);
  if (typeof renderExamDraft === 'function') renderExamDraft(root);
  Revision.link(root);
  const grid = el('div', 'study-grid');
  const main = el('section', 'pathways', '<h2>Chọn phần để học</h2>');
  const box = el('div', 'tracks');
  const description = {
    hk1: ['book', 'Học theo từng chương và ôn lại kiến thức học kỳ 1.'],
    hk2: ['layers', 'Luyện từng chủ đề và làm đề cuối học kỳ 2.'],
    tonghop: ['school', 'Hệ thống kiến thức cả ba năm theo từng môn.'],
    tn: ['list', 'Tạo đề ngẫu nhiên, đảo đáp án và xem lời giải.'],
  };
  Object.entries(TRACKS).forEach(([id, track]) => {
    const [icon, desc] = description[id];
    const count = id === 'tn' ? track.subjects.reduce((n, subject) => n + examPool(subject).length, 0)
      : Data.bank().filter(q => track.subjects.includes(q.subject) && (!track.term || q.term === track.term)).length;
    const tile = el('button', 'track', `<span class="path-icon">${studyIcon(icon)}</span>
      <b>${esc(track.name)}</b><p>${desc}</p><span class="track-meta">${track.subjects.length} môn · ${count.toLocaleString('vi-VN')} câu</span>`);
    tile.style.setProperty('--tone', track.tone);
    tile.addEventListener('click', () => go(id, '', ''));
    box.appendChild(tile);
  });
  main.appendChild(box);
  grid.appendChild(main);
  const quick = el('section', 'quick-study', `<h2>Vào học nhanh</h2>
    <label class="study-search">${studyIcon('search')}<input type="search" autocomplete="off" placeholder="Tìm môn hoặc chủ đề" aria-label="Tìm môn hoặc chủ đề"></label>`);
  const results = el('div', 'quick-list');
  const input = $('input', quick);
  const items = subjects.flatMap(id => {
    const topics = Data.topicsOf(id);
    return [{ id, title: sname(id), meta: `${topics.filter(t => Progress.lessonDone(id, t.topic)).length}/${topics.length} bài` },
    ...topics.map(({ topic, n }) => ({ id, title: topic, topic, meta: `${sname(id)} · ${n} câu` }))];
  });
  function find() {
    const q = searchTerm(input.value);
    const matches = items.filter(row => q ? searchTerm(`${sname(row.id)} ${row.title}`).includes(q) : !row.topic);
    results.replaceChildren();
    if (!matches.length) results.appendChild(el('p', 'tiny', 'Không có kết quả. Thử tên môn hoặc từ khoá khác.'));
    for (const row of matches) {
      const b = el('button', 'quick-item', `<i style="--tone:${shue(row.id)}"></i><b>${esc(row.title)}</b><small>${esc(row.meta)}</small>${studyIcon('next')}`);
      b.addEventListener('click', () => {
        go('tonghop', row.id, 'lesson');
        if (row.topic) openLesson(row.id, row.topic);
      });
      results.appendChild(b);
    }
  }
  input.addEventListener('input', find);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') results.querySelector('button')?.click(); });
  find();
  quick.appendChild(results);
  grid.appendChild(quick);
  root.appendChild(grid);
  if (wrong.length) {
    const review = el('section', 'review-shortcuts', '<h2>Câu cần ôn lại</h2>');
    for (const id of subjects) {
      const n = wrong.filter(w => w.subject === id).length;
      if (!n) continue;
      const b = el('button', 'btn', `${esc(sname(id))} · ${n} câu`);
      b.addEventListener('click', () => { go('tonghop', id, 'lesson'); openWrongReview(id); });
      review.appendChild(b);
    }
    root.appendChild(review);
  }
}

function gateConnection() {
  const net = $('#gate-net');
  if (!net) return;
  const checking = !!Accounts._checking;
  const form = $('#gate-body form');
  const reg = !!$('#gr-u');
  const noClass = Accounts.offline && !!Accounts.api;
  const localChoice = $('#gate-local');
  localChoice.hidden = checking || !noClass;
  const locked = checking || (noClass && !localChoice.querySelector('input').checked);
  if (form) form.setAttribute('aria-busy', String(checking));
  net.className = checking ? '' : Accounts.offline ? 'warn' : 'ok';
  net.textContent = checking ? 'Đang kết nối với lớp…' : Accounts.offline
    ? 'Chế độ trên máy · Điểm chỉ lưu trong trình duyệt này.' : 'Đã kết nối với lớp';
  $('#gate-retry').hidden = checking || !Accounts.offline || !Accounts.api;
  const submit = $('#gate-body [type="submit"]');
  if (submit) submit.disabled = locked || !!form.dataset.wait || !!form.dataset.submitting;
  const note = $('.gate-sub');
  const list = $('#gate-classes');
  if (list) {
    list.replaceChildren();
    for (const c of Accounts.classes()) {
      if (/^12[A-Z]{1,2}\d{1,3}$/.test(c?.code)) list.appendChild(new Option(c.name || c.code, c.code));
    }
  }
  if (!form) return;
  note.textContent = checking ? 'Nhập thông tin tài khoản của bạn.' : Accounts.offline
    ? (reg ? 'Tạo tài khoản riêng trên máy này, không gửi lên lớp.' : 'Đăng nhập bằng tài khoản đã tạo trên máy này.')
    : (reg ? 'Nhập lớp của bạn để gửi yêu cầu duyệt tới thầy.' : 'Dùng tài khoản đã được thầy duyệt để vào học.');
}

function passwordField(id, mode) {
  return `<div class="fld"><label for="${id}">Mật khẩu</label><div class="gate-input">${studyIcon('lock')}
    <input id="${id}" type="password" autocomplete="${mode}-password" required ${mode === 'new' ? 'minlength="6" maxlength="128" placeholder="Ít nhất 6 ký tự"' : 'placeholder="Nhập mật khẩu"'}>
    <button type="button" class="reveal-pass" aria-label="Hiện mật khẩu" aria-pressed="false">${studyIcon('eye')}</button></div></div>`;
}
function gatePane(mode) {
  const body = $('#gate-body');
  const reg = mode === 'register';
  const id = reg ? 'gr' : 'gk';
  gateMsg('');
  $('.gate-title').textContent = reg ? 'Tạo tài khoản' : 'Đăng nhập';
  body.innerHTML = `<form class="gate-form">
    <div class="fld"><label for="${id}-u">Tên đăng nhập</label><div class="gate-input">${studyIcon('user')}
      <input id="${id}-u" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="24" required placeholder="${reg ? '3–24 ký tự, chữ thường, số hoặc _' : 'Nhập tên đăng nhập'}"></div></div>
    ${passwordField(id + '-p', reg ? 'new' : 'current')}
    ${reg ? `<div class="fld"><label for="gr-confirm">Nhập lại mật khẩu</label><div class="gate-input">${studyIcon('lock')}
      <input id="gr-confirm" autocomplete="new-password" type="password" maxlength="128" placeholder="Nhập lại để xác nhận" required></div></div>
    <div class="gate-pair"><div class="fld"><label for="gr-d">Tên hiển thị</label><div class="gate-input"><input id="gr-d" autocomplete="nickname" minlength="2" maxlength="24" placeholder="Minh Anh" required></div></div>
      <div class="fld"><label for="gr-c">Lớp</label><div class="gate-input"><input id="gr-c" list="gate-classes" maxlength="10" placeholder="12A1" autocapitalize="characters" required><datalist id="gate-classes"></datalist></div></div></div>` : ''}
    <button class="btn primary wide" type="submit" id="${id}-go">${reg ? 'Tạo tài khoản' : 'Vào học'} ${studyIcon('arrow')}</button>
    </form><div class="gate-seg">${reg ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}<button class="seg-b" type="button">${reg ? 'Đăng nhập' : 'Tạo tài khoản'}</button></div>`;
  const pass = $(`#${id}-p`);
  const confirm = $('#gr-confirm');
  confirm?.addEventListener('input', () => {
    if (confirm.hasAttribute('aria-invalid')) {
      confirm.removeAttribute('aria-invalid');
      gateMsg('');
    }
  });
  const reveal = $('.reveal-pass', body);
  reveal.addEventListener('click', () => {
    const hidden = pass.type === 'password';
    pass.type = hidden ? 'text' : 'password';
    if (confirm) confirm.type = pass.type;
    reveal.innerHTML = studyIcon(hidden ? 'hide' : 'eye');
    reveal.setAttribute('aria-label', hidden ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
    reveal.setAttribute('aria-pressed', String(hidden));
  });
  const toggle = $('.seg-b', body);
  toggle.addEventListener('click', () => {
    const username = $(`#${id}-u`).value;
    gatePane(reg ? 'login' : 'register');
    const field = $('input', body);
    field.value = username;
    if (matchMedia('(pointer:fine)').matches) field.focus();
  });
  gateConnection();
  const form = $('form', body);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = $('button[type="submit"]', form);
    if (submit.disabled || form.dataset.submitting === 'true' || !form.isConnected) return;
    gateMsg('');
    if (reg && pass.value !== confirm.value) {
      gateMsg('Hai mật khẩu chưa khớp. Kiểm tra lại ô xác nhận.');
      confirm.setAttribute('aria-invalid', 'true');
      confirm.setAttribute('aria-describedby', 'gate-msg');
      confirm.focus();
      return;
    }
    confirm?.removeAttribute('aria-invalid');
    if (reg && !/^12[A-Z]{1,2}\d{1,3}$/.test($('#gr-c').value.trim().toUpperCase().replace(/[ -]/g, ''))) {
      gateMsg('Nhập lớp theo mẫu 12A1 hoặc 12C12.');
      $('#gr-c').focus();
      return;
    }
    form.dataset.submitting = 'true';
    const local = $('#gate-local input');
    local.disabled = true;
    submit.disabled = toggle.disabled = $('#gate-retry').disabled = true;
    const label = submit.innerHTML;
    submit.textContent = reg ? 'Đang tạo…' : 'Đang đăng nhập…';
    try {
      const username = $(`#${id}-u`).value;
      const user = reg ? await Accounts.register({ username, password: pass.value, display: $('#gr-d').value, cls: $('#gr-c').value })
        : await Accounts.login(username, pass.value);
      if (!form.isConnected) return;
      if (user.pending) {
        $('.gate-title').textContent = 'Đã gửi đăng ký';
        $('.gate-sub').textContent = `Tài khoản @${user.username} đang chờ thầy duyệt.`;
        body.innerHTML = '<button class="btn primary wide" type="button">Quay lại đăng nhập</button>';
        const back = $('button', body);
        back.addEventListener('click', () => { gatePane('login'); $('#gk-u').value = user.username; $('#gk-p').focus(); });
        back.focus();
        return;
      }
      enterSite();
      toast(`Chào ${user.display}`, 'ok');
    } catch (e) {
      if (e.moderation && e.moderation.kind !== 'pending') {
        Accounts.moderation = e.moderation;
        showModeration(e.moderation);
      } else {
        gateMsg(e.message);
        if (e.retryAfterSec) {
          const until = Date.now() + e.retryAfterSec * 1000;
          const countdown = setInterval(() => {
            if (!form.isConnected) { clearInterval(countdown); return; }
            const n = Math.max(0, Math.ceil((until - Date.now()) / 1000));
            if (!n) {
              clearInterval(countdown);
              delete form.dataset.wait;
              submit.innerHTML = label;
              gateConnection(); gateMsg('');
            } else submit.textContent = `Thử lại sau ${n} giây`;
          }, 1000);
          form.dataset.wait = 'true';
        }
      }
    } finally {
      if (form.isConnected) {
        delete form.dataset.submitting;
        submit.innerHTML = label;
        submit.disabled = !!form.dataset.wait;
        local.disabled = toggle.disabled = $('#gate-retry').disabled = false;
      }
    }
  });
}

function showGate(mode) {
  if ($('#gate')) return;
  const gate = el('div', 'gate', `
    <aside class="study-scene">
      <img class="scene-art" src="assets/study.svg" alt="" fetchpriority="high" width="880" height="960">
      <div class="scene-copy"><div class="gate-brand"><img src="assets/book.svg" alt="" width="40" height="40">Hcung</div>
        <h2>Ôn thi tốt nghiệp THPT</h2>
        <p>Học theo chương, luyện đề và ôn lại câu sai.</p>
      </div>
    </aside>
    <main class="gate-column"><section class="gate-box" aria-labelledby="gate-title">
      <h1 id="gate-title" class="gate-title">Đăng nhập</h1>
      <p class="gate-sub"></p>
      <label id="gate-local" hidden><input type="checkbox">Dùng tài khoản riêng trên máy này, không đồng bộ với lớp</label>
      <div id="gate-body"></div>
      <p class="auth-msg" role="alert" id="gate-msg" hidden></p>
      <div class="gate-foot"><span role="status" id="gate-net"></span><button id="gate-retry" type="button" hidden>Thử lại</button></div>
    </section></main>`);
  gate.id = 'gate';
  document.body.appendChild(gate);
  document.body.classList.add('gated');
  $('#gate-retry').addEventListener('click', () => {
    // Không mang mật khẩu vừa nhập ở chế độ trên máy sang máy chủ.
    for (const field of $$('#gate-body input[autocomplete$="-password"]')) field.value = '';
    $('#gate-local input').checked = false;
    gateMsg('');
    connectGate();
  });
  $('#gate-local input').addEventListener('change', gateConnection);
  gatePane(mode || 'login');
}
