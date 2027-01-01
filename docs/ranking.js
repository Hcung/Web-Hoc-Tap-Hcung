/* Điểm xếp hạng có một nguồn duy nhất. Điểm trên máy của tài khoản trực tuyến là
   lịch sử luyện tập, KHÔNG cộng lại vào tổng đã được máy chủ xác nhận. */
'use strict';
const Rankings = {
  cents(value) {
    const n = Number(value);
    const units = Math.round((n + Number.EPSILON) * 100);
    return Number.isSafeInteger(units) && units > 0 ? units : 0;
  },
  format(value) { return (this.cents(value) / 100).toFixed(2); },
  points(me, local) { return this.cents(me?.server ? me.points : local.points) / 100; },
  total(rows) { return rows.reduce((n, row) => n + this.cents(row.points), 0) / 100; },
  people(source, cls = '') {
    const users = new Map();
    for (const row of source) {
      if (!row?.username || (row.status && row.status !== 'approved')) continue;
      const username = String(row.username).trim().toLowerCase();
      const code = String(row.cls || '').trim().toUpperCase();
      if (!username || users.has(username) || (cls && code !== cls)) continue;
      users.set(username, {
        username, cls: code, display: String(row.display || username),
        points: this.cents(row.points) / 100, best: this.cents(row.best) / 100,
        lessons: Math.max(0, Math.trunc(Number(row.lessons)) || 0),
      });
    }
    // Khớp máy chủ: điểm giảm dần, số bài tăng dần, sau đó tên tiếng Việt.
    return [...users.values()].sort((a, b) => b.points - a.points || a.lessons - b.lessons
      || a.display.localeCompare(b.display, 'vi')).map((r, i) => ({ ...r, rank: i + 1 }));
  },
  classes(source) {
    const grouped = new Map();
    for (const { cls, points } of source) {
      if (!cls) continue;
      if (!grouped.has(cls)) grouped.set(cls, { code: cls, members: 0, units: 0 });
      const item = grouped.get(cls);
      item.members++;
      item.units += this.cents(points);
    }
    return this.classRows([...grouped.values()].map(r => ({ ...r, points: r.units / 100 })));
  },
  classRows(source) {
    return source.filter(c => c?.code && Number(c.members) > 0).map(c => {
      const members = Math.max(1, Math.trunc(Number(c.members)));
      const units = this.cents(c.points);
      return { code: String(c.code), display: `Lớp ${c.code}`, members,
        points: units / 100, average: Math.round(units / members) / 100 };
    }).sort((a, b) => b.points - a.points || a.code.localeCompare(b.code, 'vi', { numeric: true }))
      .map((row, i) => ({ ...row, rank: i + 1 }));
  },
  localPeople() {
    const me = Accounts.current();
    const users = Accounts.db().users;
    const rows = Object.entries(users).map(([username, rec]) => {
      let p;
      if (username === me.username) p = Progress.load();
      else {
        try { p = JSON.parse(localStorage.getItem(`${Progress.KEY}:${username}`) || '{}'); }
        catch { p = {}; }
      }
      return { username, display: rec.display, cls: rec.cls, points: p?.points,
        lessons: Object.keys(p?.lessons || {}).length,
        best: Math.max(0, ...Object.values(p?.best || {}).map(value => Number(value) || 0)) };
    });
    return this.people(rows);
  },
  // Chỉ áp dụng bản công khai mới nếu phiên chưa đổi từ lúc bắt đầu đọc.
  reconcile(me, report, revision) {
    if (!me.server || !report || report.stale || report.local || Accounts._revision !== revision) return;
    const mine = report.rows.find(r => r.username === me.username);
    if (!mine || Accounts.current()?.username !== me.username) return;
    Accounts._cacheProfile({ ...Accounts._me, points: mine.points, lessons: mine.lessons, best: mine.best });
    paintPoints();
  },
  async load(scope, code = '') {
    if (Accounts.offline) {
      const local = this.localPeople();
      const rows = scope === 'classes' ? this.classes(local) : this.people(local, scope === 'class' ? code : '');
      return { rows, local: true, total: this.total(rows), count: rows.length };
    }
    const key = `hcung.rank.v3:${Accounts.api}:${scope}:${scope === 'class' ? code : ''}`;
    const data = scope === 'class' ? await Accounts.boardOfClass(code)
      : scope === 'classes' ? await Accounts.classSummary() : await Accounts.boardAll();
    if (!Array.isArray(data)) {
      try {
        const cached = JSON.parse(localStorage.getItem(key));
        if (Array.isArray(cached?.rows) && cached.at) return { ...cached, stale: true };
      } catch { /* Không thay bảng lớp bằng dữ liệu của lớp khác. */ }
      return null;
    }
    const rows = scope === 'classes' ? this.classRows(data) : this.people(data, scope === 'class' ? code : '');
    const capped = scope !== 'classes' && data.length >= Accounts.BOARD_LIMIT;
    const result = { rows, at: Date.now(), capped, total: this.total(rows), count: rows.length };
    if (capped) {
      // Bảng cá nhân chỉ có 500 hạng đầu. Thống kê lớp không giới hạn theo hạng.
      const classes = await Accounts.classSummary();
      if (Array.isArray(classes)) {
        const groups = this.classRows(classes).filter(r => scope === 'all' || r.code === code);
        const count = groups.reduce((n, r) => n + r.members, 0);
        const total = this.total(groups);
        const codes = new Set(groups.map(c => c.code));
        if (count >= rows.length && total >= result.total && rows.every(r => codes.has(r.cls))) {
          result.count = count;
          result.total = total;
          result.fromClasses = true;
        }
      }
    }
    try { localStorage.setItem(key, JSON.stringify(result)); } catch { /* bộ đệm không bắt buộc */ }
    return result;
  },
};

function currentPoints() {
  return Rankings.points(Accounts.current(), Progress.load());
}

function refreshStandings() {
  const view = document.querySelector('.rank-area, .profile-score');
  if (view && view.getAttribute('aria-busy') !== 'true') view.dispatchEvent(new Event('points-changed'));
}

function renderBoard(root) {
  const me = Accounts.current();
  if (!me) return;
  const header = el('header', 'people-head', `<div><h1>Bảng vinh danh</h1>
    <p>${me.server ? 'Xếp hạng theo điểm đã đồng bộ.' : 'Chỉ xếp hạng các tài khoản trên trình duyệt này.'}</p></div>`);
  const reload = el('button', 'btn refresh-board', `${studyIcon('reset')} Làm mới`);
  header.appendChild(reload);
  const nav = el('div', 'scope-tabs');
  const area = el('section', 'rank-area');
  const rules = el('details', 'scoring-rules', `<summary>Cách tính điểm</summary>
    <p>Mỗi chủ đề trả lời đúng lần đầu cộng 0,20 điểm. Mỗi đề tính một lần: lấy điểm sau điều chỉnh chia 10. Ví dụ, 8,50/10 cộng 0,85 điểm.</p>
    <p>Đấu trường tính theo điểm bài làm chia 10, không cộng thưởng tốc độ vào bảng này. Tiếng Anh cộng 0,05 cho mỗi mục đúng chưa nhận thưởng, tối đa 2 điểm/ngày.</p>
    <p>Tổng điểm là tổng của từng người trong phạm vi đã chọn, gồm cả thưởng đăng nhập. Không cộng lại điểm chờ gửi hay cộng điểm của lớp vào điểm cá nhân.</p>`);
  root.append(header, nav, rules, area);
  let scope = me.cls ? 'class' : 'all';
  let code = me.cls;
  let revision = 0;
  const scopes = [...(me.cls ? [['class', `Lớp ${me.cls}`]] : []), ['all', 'Toàn bộ'], ['classes', 'Các lớp']];
  for (const [key, name] of scopes) {
    const b = el('button', 'scope', esc(name));
    b.dataset.scope = key;
    b.addEventListener('click', () => { code = me.cls; scope = key; update(); });
    nav.appendChild(b);
  }
  function show(row) {
    if (row.code) {
      code = row.code;
      scope = 'class';
      update();
      header.scrollIntoView({ block: 'start' });
    } else if (row.username === me.username) goTab('profile');
    else showPublicProfile(row, scope === 'class' ? `lớp ${code}` : 'toàn bộ');
  }
  async function update() {
    const id = ++revision;
    const active = () => area.isConnected && id === revision && Accounts.current()?.username === me.username;
    for (const b of nav.children) {
      b.setAttribute('aria-pressed', String(b.dataset.scope === scope && (scope !== 'class' || code === me.cls)));
    }
    reload.disabled = true;
    area.setAttribute('aria-busy', 'true');
    area.replaceChildren(el('p', 'rank-loading', 'Đang tải bảng xếp hạng…'));
    if (me.server) await ServerSync.flush();
    if (!active()) { if (area.isConnected && !Accounts.current()) checkSession(); return; }
    const rev = Accounts._revision;
    const result = await Rankings.load(scope, code);
    if (!active()) return;
    reload.disabled = false;
    area.setAttribute('aria-busy', 'false');
    area.replaceChildren();
    if (!result) {
      area.appendChild(el('div', 'empty', '<h3>Không kết nối được với lớp</h3><p>Kiểm tra mạng, rồi bấm Làm mới.</p>'));
      return;
    }
    const { rows, count, total, capped, fromClasses } = result;
    const isGroup = scope === 'classes';
    const mine = rows.find(r => isGroup ? r.code === me.cls : r.username === me.username);
    if (mine && !isGroup) Rankings.reconcile(me, result, rev);
    if (scope === 'class' && code !== me.cls) {
      const crumb = el('button', 'btn ghost', `Các lớp / Lớp ${esc(code)}`);
      crumb.addEventListener('click', () => { scope = 'classes'; update(); });
      area.appendChild(crumb);
    }
    if (result.stale) area.appendChild(el('p', 'notice', `Mất kết nối · Bản lưu lúc ${esc(new Date(result.at).toLocaleString('vi-VN'))}.`));
    const pending = ServerSync.queue().length;
    if (pending) area.appendChild(el('p', 'notice', `${pending} lượt chờ đồng bộ. Điểm chờ chưa tính vào thứ hạng.`));
    if (!rows.length) {
      area.appendChild(el('div', 'empty', '<h3>Chưa có dữ liệu xếp hạng</h3><p>Chọn phạm vi khác hoặc làm mới sau.</p>'));
      return;
    }
    const limited = capped && !fromClasses;
    const outsideScope = isGroup || (scope === 'class' && code !== me.cls);
    const myScore = mine ? Rankings.format(mine.points) : outsideScope ? '—' : Rankings.format(currentPoints());
    const summary = el('dl', 'rank-summary', `
      <div><dt>${limited ? 'Điểm đang hiển thị' : 'Tổng điểm'}</dt><dd>${Rankings.format(total)}</dd></div>
      <div><dt>${isGroup ? 'Số lớp' : limited ? 'Đang hiển thị' : 'Học sinh'}</dt><dd>${count}</dd></div>
      <div><dt>${isGroup ? 'Hạng lớp bạn' : 'Hạng của bạn'}</dt><dd>${mine ? '#' + mine.rank : '—'}</dd></div>
      <div><dt>${isGroup ? 'Điểm lớp bạn' : 'Điểm của bạn'}</dt><dd>${myScore}</dd></div>`);
    area.appendChild(summary);
    if (capped) area.appendChild(el('p', 'tiny rank-note', `Danh sách hiển thị ${rows.length} hạng đầu. ${fromClasses ? 'Tổng điểm và số học sinh lấy từ thống kê lớp.' : 'Tổng chỉ tính những người đang hiển thị.'}`));
    const featured = el('div', 'honours');
    featured.dataset.size = Math.min(rows.length, 3);
    for (const row of rows.slice(0, 3)) {
      const card = el('button', 'honour', `<span class="medal">${studyIcon('crown')} Hạng ${row.rank}</span>
        ${portraitHTML(row)}<strong>${esc(row.display)}</strong><small>${rowMeta(row)}</small>
        <b>${Rankings.format(row.points)} <small>điểm</small></b>`);
      card.dataset.rank = row.rank;
      card.addEventListener('click', () => show(row));
      featured.appendChild(card);
    }
    area.appendChild(featured);
    const listHead = el('div', 'rank-tools', `<h2>${isGroup ? 'Xếp hạng lớp' : 'Danh sách xếp hạng'}</h2>
      <label class="study-search">${studyIcon('search')}<input type="search" placeholder="${isGroup ? 'Tìm lớp' : 'Tìm tên hoặc lớp'}" aria-label="Tìm trong bảng xếp hạng"></label>`);
    const input = $('input', listHead);
    if (mine && mine.rank > 3) {
      const jump = el('button', 'btn ghost', isGroup ? 'Tìm lớp tôi' : 'Tìm hạng của tôi');
      jump.addEventListener('click', () => {
        input.value = '';
        filter();
        while (shown < mine.rank && shown < filtered.length) appendRows();
        const line = $('.is-me', list);
        line?.focus({ preventScroll: true });
        line?.scrollIntoView({ block: 'center' });
      });
      listHead.insertBefore(jump, $('.study-search', listHead));
    }
    const list = el('div', 'rank-table');
    const note = el('p', 'tiny rank-note');
    note.setAttribute('role', 'status');
    const more = el('button', 'btn rank-more', 'Xem thêm');
    area.append(listHead, note, list, more);
    function rowMeta(row) {
      if (isGroup) return `${row.members} học sinh · TB ${Rankings.format(row.average)}`;
      return esc([row.cls, row.username === me.username ? 'Bạn' : '@' + row.username].filter(Boolean).join(' · '));
    }
    let shown;
    let filtered;
    function appendRows() {
      for (const row of filtered.slice(shown, shown + 20)) {
        const line = el('button', 'rank-line' + (row === mine ? ' is-me' : ''), `
          <span class="place">#${row.rank}</span>${portraitHTML(row)}
          <span class="rank-name"><b>${esc(row.display)}</b><small>${rowMeta(row)}</small></span>
          ${isGroup ? `<span class="rank-detail">${row.members} học sinh</span>` : `<span class="rank-detail">${row.lessons} bài · ${Rankings.format(row.best)}/10</span>`}
          <strong>${Rankings.format(row.points)}</strong>${studyIcon('next')}`);
        line.addEventListener('click', () => show(row));
        list.appendChild(line);
        shown++;
      }
      more.hidden = shown >= filtered.length;
    }
    function filter() {
      const term = searchTerm(input.value);
      filtered = rows.filter(row => searchTerm([row.display, row.username, row.cls].join(' ')).includes(term));
      note.textContent = term ? `${filtered.length} kết quả · ${Rankings.format(Rankings.total(filtered))} điểm · Giữ thứ hạng gốc.`
        : isGroup ? 'Chọn lớp để xem thành viên.' : 'Chọn một người để xem hồ sơ. Bằng điểm: ưu tiên ít bài hơn, sau đó theo tên.';
      shown = 0;
      list.replaceChildren();
      if (!filtered.length) list.appendChild(el('p', 'empty', 'Không có kết quả phù hợp.'));
      appendRows();
    }
    input.addEventListener('input', filter);
    more.addEventListener('click', appendRows);
    filter();
  }
  reload.addEventListener('click', update);
  area.addEventListener('points-changed', () => { if (!reload.disabled) update(); });
  update();
}
