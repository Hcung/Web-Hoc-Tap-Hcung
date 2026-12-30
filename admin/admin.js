/*
  Hcung · Bảng quản trị — chạy trên máy nhà

  Đây là công cụ của một người: mở bằng `node runner.js`, dùng tại
  http://localhost:8787/admin. Không đẩy lên GitHub, không có tài khoản, không lộ ra ngoài.

  Bốn việc:
    Tổng quan   số liệu dữ liệu đang phục vụ
    Nội dung    sửa thông báo đầu trang, bật/tắt bảo trì
    Dữ liệu    kiểm tra tệp, xuất lại từ nguồn
    Công cụ    chạy kiểm thử, mở thư mục, xem log
*/
'use strict';

const Admin = {
  view: 'overview',
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(t || 'lỗi ' + res.status);
  }
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}

function toast(msg, kind) {
  const box = $('#toasts');
  const t = el('div', 'toast' + (kind ? ' ' + kind : ''), esc(msg));
  box.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

const VIEWS = {};

function route(view) {
  Admin.view = VIEWS[view] ? view : 'overview';
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.go === Admin.view));
  const v = $('#view');
  v.innerHTML = '';
  VIEWS[Admin.view](v);
}

/* ── Tổng quan ──────────────────────────────────────────────── */

VIEWS.overview = async function (root) {
  root.appendChild(el('div', 'sect-title', '<h2>Tổng quan</h2><span class="sub">dữ liệu đang phục vụ</span>'));

  const box = el('div');
  box.innerHTML = '<div class="skel" style="height:120px"></div>';
  root.appendChild(box);

  try {
    const s = await api('/api/admin/stats');
    box.innerHTML = '';

    const stats = el('div', 'hero-stats');
    [
      ['Câu luyện tập', s.bank],
      ['Đề', s.papers],
      ['Câu trong đề', s.examQuestions],
      ['Từ vựng', s.vocab],
      ['Ngữ pháp', s.grammar],
      ['Đề cơ bản', s.basic],
      ['Đề nâng cao', s.advanced],
      ['Kích thước data', s.sizeMB + ' MB'],
    ].forEach(([label, val]) => {
      const c = el('div', 'hero-stat');
      c.innerHTML = `<b>${esc(String(val))}</b><span>${esc(label)}</span>`;
      stats.appendChild(c);
    });
    box.appendChild(stats);

    const files = el('section', 'card');
    files.innerHTML = '<div class="card-h"><h3>Tệp dữ liệu</h3></div>';
    (s.files || []).forEach((f) => {
      const row = el('div', 'row');
      row.innerHTML = `<span class="row-name">${esc(f.name)}</span>
        <span class="row-meta">${f.kb} KB</span>
        <span class="badge ${f.ok ? 'ok' : 'bad'}">${f.ok ? 'có' : 'thiếu'}</span>`;
      files.appendChild(row);
    });
    box.appendChild(files);
  } catch (e) {
    box.innerHTML = `<div class="empty"><h3>Không tải được</h3><p>${esc(e.message)}</p></div>`;
  }
};

/* ── Nội dung ───────────────────────────────────────────────── */

VIEWS.content = async function (root) {
  root.appendChild(el('div', 'sect-title', '<h2>Nội dung</h2><span class="sub">thông báo và bảo trì</span>'));

  const box = el('div', 'grid');
  root.appendChild(box);

  let cur = { announcement: '', maintenance: false, maintenanceNote: '' };
  try { cur = { ...cur, ...(await api('/api/admin/content')) }; } catch { /* dùng mặc định */ }

  const ann = el('section', 'card');
  ann.innerHTML = `
    <div class="card-h"><h3>Thông báo đầu trang</h3></div>
    <p class="tiny">Hiện một dải trên cùng của web. Để trống thì không hiện gì.</p>
    <label class="fld"><span>Nội dung</span>
      <textarea id="ann-text" rows="3" placeholder="Ví dụ: Chủ nhật tuần này bảo trì từ 8h đến 10h.">${esc(cur.announcement)}</textarea></label>
    <button class="btn primary" id="ann-save">Lưu thông báo</button>`;
  box.appendChild(ann);
  $('#ann-save', ann).addEventListener('click', async () => {
    try {
      await api('/api/admin/content', {
        method: 'POST',
        body: { announcement: $('#ann-text', ann).value },
      });
      toast('Đã lưu', 'ok');
    } catch (e) { toast(e.message, 'bad'); }
  });

  /* ── địa chỉ tunnel ── */
  const tun = el('section', 'card');
  tun.innerHTML = `
    <div class="card-h"><h3>Địa chỉ tunnel</h3></div>
    <p class="tiny">Để web trên GitHub hiện thông báo và nhận góp ý, nó cần biết máy này ở
      đâu. Chạy <code>cloudflared tunnel --url http://localhost:8787</code>, chép địa chỉ nó
      in ra, dán vào đây. Địa chỉ đổi mỗi lần khởi động lại tunnel.</p>
    <label class="fld"><span>https://…trycloudflare.com</span>
      <input id="tun-url" type="text" placeholder="https://abc-xyz.trycloudflare.com"></label>
    <div class="q-actions" style="margin-top:0">
      <button class="btn primary" id="tun-save">Lưu</button>
      <button class="btn ghost" id="tun-clear">Xoá địa chỉ</button>
    </div>
    <p class="tiny" id="tun-msg" style="margin-top:10px"></p>`;
  box.appendChild(tun);

  const tunInput = $('#tun-url', tun);
  const tunMsg = $('#tun-msg', tun);

  try {
    const cur = await api('/api/admin/tunnel');
    tunInput.value = cur.url || '';
    tunMsg.textContent = cur.url
      ? 'Đang dùng địa chỉ này. Nhớ chạy run.bat push sau khi đổi.'
      : 'Chưa đặt địa chỉ — web công khai chạy hoàn toàn tĩnh, không có thông báo.';
  } catch { /* chưa có endpoint: bỏ qua */ }

  const saveTunnel = async (url) => {
    try {
      const r = await api('/api/admin/tunnel', { method: 'POST', body: { url } });
      tunMsg.textContent = r.note || 'Đã lưu';
      tunMsg.style.color = 'var(--ok)';
      toast(url ? 'Đã lưu địa chỉ — chạy run.bat push' : 'Đã xoá địa chỉ', 'ok');
    } catch (e) {
      tunMsg.textContent = e.message;
      tunMsg.style.color = 'var(--bad)';
      toast('Lỗi', 'bad');
    }
  };

  $('#tun-save', tun).addEventListener('click', () => saveTunnel(tunInput.value.trim()));
  $('#tun-clear', tun).addEventListener('click', () => { tunInput.value = ''; saveTunnel(''); });

  const mnt = el('section', 'card');
  mnt.innerHTML = `
    <div class="card-h"><h3>Bảo trì</h3></div>
    <p class="tiny">Bật lên thì web công khai hiện đúng nội dung dưới đây thay vì màn hình
      "server đang tắt". Tắt máy nhà thì không cần bật — web tự báo mất kết nối.</p>
    <label class="switch"><span>Đang bảo trì</span>
      <input type="checkbox" id="mnt-on" ${cur.maintenance ? 'checked' : ''}></label>
    <label class="fld"><span>Nội dung hiển thị</span>
      <textarea id="mnt-note" rows="3" placeholder="Hệ thống đang nâng cấp, quay lại sau ít phút.">${esc(cur.maintenanceNote)}</textarea></label>
    <button class="btn primary" id="mnt-save">Lưu</button>`;
  box.appendChild(mnt);
  $('#mnt-save', mnt).addEventListener('click', async () => {
    try {
      await api('/api/admin/content', {
        method: 'POST',
        body: {
          maintenance: $('#mnt-on', mnt).checked,
          maintenanceNote: $('#mnt-note', mnt).value,
        },
      });
      toast('Đã lưu', 'ok');
    } catch (e) { toast(e.message, 'bad'); }
  });
};

/* ── Lớp ────────────────────────────────────────────────────── */

VIEWS.classes = async function (root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Lớp & tài khoản</h2><span class="sub">mã lớp để phát cho học sinh</span>'));

  const box = el('div', 'grid');
  root.appendChild(box);

  /* cảnh báo thật: tài khoản nằm trên máy học sinh, không ở đây */
  const note = el('section', 'card');
  note.innerHTML = `
    <div class="card-h"><h3>Cách hoạt động</h3></div>
    <p class="tiny">Học sinh tạo tài khoản ngay trên máy của em ấy, bằng mã lớp do thầy đặt
      ở dưới. Tài khoản và điểm nằm trong trình duyệt của em — không gửi lên máy này, không
      có email hay số điện thoại. Vì vậy bảng ở đây đếm <b>mã lớp đã cấp</b>, không đếm
      người đã đăng ký; muốn xem ai đăng ký thì mở trang chủ bằng chính máy của em ấy.</p>`;
  box.appendChild(note);

  /* tạo lớp */
  const form = el('section', 'card');
  form.innerHTML = `
    <div class="card-h"><h3>Tạo mã lớp</h3></div>
    <div class="grid cols">
      <label class="fld"><span>Mã lớp (4–8 ký tự, chữ và số)</span>
        <input id="cls-code" maxlength="8" placeholder="A1B2" style="text-transform:uppercase"></label>
      <label class="fld"><span>Tên lớp</span>
        <input id="cls-name" maxlength="30" placeholder="12A1"></label>
    </div>
    <button class="btn primary" id="cls-add">Tạo lớp</button>
    <p class="tiny" id="cls-msg" style="margin-top:10px"></p>`;
  box.appendChild(form);

  const msg = $('#cls-msg', form);

  $('#cls-add', form).addEventListener('click', async () => {
    const code = $('#cls-code', form).value.trim();
    const name = $('#cls-name', form).value.trim();
    try {
      const r = await api('/api/admin/classes', { method: 'POST', body: { code, name } });
      msg.textContent = 'Đã tạo · mã ' + r.class.code + ' — phát cho học sinh lớp ' + r.class.name;
      msg.style.color = 'var(--ok)';
      $('#cls-code', form).value = '';
      $('#cls-name', form).value = '';
      refreshClasses();
    } catch (e) {
      msg.textContent = e.message.replace(/^"/, '').replace(/"$/, '');
      msg.style.color = 'var(--bad)';
    }
  });

  /* danh sách */
  const list = el('section', 'card');
  list.innerHTML = '<div class="card-h"><h3>Mã lớp đã cấp</h3></div>';
  const body = el('div');
  body.id = 'cls-list';
  list.appendChild(body);
  box.appendChild(list);

  const refreshClasses = async () => {
    const host = $('#cls-list');
    if (!host) return;
    host.innerHTML = '<div class="skel" style="height:60px"></div>';
    try {
      const r = await api('/api/admin/classes');
      host.innerHTML = '';
      if (!r.rows.length) {
        host.appendChild(el('p', 'tiny', 'Chưa có mã lớp nào. Tạo một mã rồi phát cho học sinh.'));
        return;
      }
      r.rows.forEach((c) => {
        const row = el('div', 'row');
        row.innerHTML = `
          <span class="row-av">${esc(c.code.charAt(0))}</span>
          <span class="row-name"><b>${esc(c.code)}</b>
            <span class="tiny"> · ${esc(c.name)}</span></span>
          <span class="row-meta">${new Date(c.created).toLocaleDateString('vi-VN')}</span>`;
        const del = el('button', 'btn sm ghost', 'Xoá');
        del.addEventListener('click', async () => {
          if (!confirm('Xoá mã lớp ' + c.code + '? Học sinh đã đăng ký bằng mã này vẫn giữ '
            + 'tài khoản trên máy của em ấy.')) return;
          await api('/api/admin/classes/' + encodeURIComponent(c.code), { method: 'DELETE' });
          refreshClasses();
        });
        row.appendChild(del);
        host.appendChild(row);
      });
      host.appendChild(el('p', 'tiny',
        'Phát mã cho học sinh. Các em mở tab Tài khoản trên web, chọn "Tạo tài khoản", '
        + 'điền tên đăng nhập, mật khẩu, tên hiển thị và mã này.'));
    } catch (e) {
      host.innerHTML = `<p class="tiny">Không đọc được: ${esc(e.message)}</p>`;
    }
  };

  refreshClasses();
};

/* ── Dữ liệu ────────────────────────────────────────────────── */

VIEWS.data = function (root) {
  root.appendChild(el('div', 'sect-title', '<h2>Dữ liệu</h2><span class="sub">xuất lại từ nguồn gốc</span>'));

  const card = el('section', 'card');
  card.innerHTML = `
    <div class="card-h"><h3>Xuất lại tệp .js</h3></div>
    <p class="tiny">Chạy <code>export_data_js.py</code> để dựng lại <code>data/*.js</code> từ
      <code>bank.json</code>, <code>exam.json</code>, <code>vocab.json</code>,
      <code>grammar.json</code>. Làm bước này sau khi sửa ngân hàng câu hỏi.</p>
    <button class="btn primary" id="export">Xuất lại</button>
    <pre id="export-log" class="tiny" style="margin-top:12px;white-space:pre-wrap"></pre>`;
  root.appendChild(card);

  $('#export', card).addEventListener('click', async () => {
    const btn = $('#export', card);
    const log = $('#export-log', card);
    btn.disabled = true;
    log.textContent = 'đang chạy…';
    try {
      const r = await api('/api/admin/export', { method: 'POST' });
      log.textContent = r.output || 'xong';
      toast('Đã xuất lại', 'ok');
    } catch (e) {
      log.textContent = e.message;
      toast('Lỗi', 'bad');
    }
    btn.disabled = false;
  });

  const info = el('section', 'card');
  info.innerHTML = `
    <div class="card-h"><h3>Cấu trúc thư mục</h3></div>
    <pre class="tiny" style="white-space:pre-wrap;line-height:1.7">docs/                  web công khai, đẩy lên GitHub
  index.html
  app.css
  app.js               giao diện + chấm điểm
  core.js              điểm, lộ trình, giám sát
  data.js              nạp dữ liệu
  data/                bank, vocab, grammar, exam-*
admin/                 bảng này, không đẩy lên GitHub
  index.html
  admin.js
  admin.css
runner.js              một lệnh: phục vụ web + admin
server.js              API cho bảng admin</pre>`;
  root.appendChild(info);
};

/* ── Góp ý ──────────────────────────────────────────────────── */

VIEWS.feedback = async function (root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Góp ý & báo lỗi</h2><span class="sub">do học sinh gửi từ trang web</span>'));

  const box = el('div');
  box.innerHTML = '<div class="skel" style="height:120px"></div>';
  root.appendChild(box);

  let data;
  try {
    data = await api('/api/admin/feedback');
  } catch (e) {
    box.innerHTML = `<div class="empty"><h3>Không đọc được</h3><p>${esc(e.message)}</p></div>`;
    return;
  }

  box.innerHTML = '';
  const rows = data.rows || [];

  if (!rows.length) {
    box.appendChild(el('div', 'empty',
      '<h3>Chưa có góp ý nào</h3><p>Khi học sinh gửi, nội dung hiện ở đây.</p>'));
    box.appendChild(el('p', 'tiny', 'Lưu tại: ' + (data.folder || '')));
    return;
  }

  const counts = { gopy: 0, baoloi: 0 };
  rows.forEach((r) => { counts[r.kind] = (counts[r.kind] || 0) + 1; });

  const stats = el('div', 'hero-stats');
  [['Tổng', rows.length], ['Góp ý', counts.gopy], ['Báo lỗi', counts.baoloi], ['Mới nhất',
    new Date(rows[0].at).toLocaleDateString('vi-VN')]].forEach(([k, v]) => {
    const c = el('div', 'hero-stat');
    c.innerHTML = `<b>${esc(String(v))}</b><span>${esc(k)}</span>`;
    stats.appendChild(c);
  });
  box.appendChild(stats);

  rows.forEach((r) => {
    const card = el('section', 'card');

    const head = el('div', 'row');
    head.style.borderBottom = '1px solid var(--line)';
    head.style.paddingBottom = '10px';
    head.innerHTML = `
      <span class="badge ${r.kind === 'baoloi' ? 'bad' : 'ok'}">
        ${r.kind === 'baoloi' ? 'Báo lỗi' : 'Góp ý'}</span>
      ${r.severity ? `<span class="badge">${esc(r.severity)}</span>` : ''}
      <span class="row-name tiny">${esc(new Date(r.at).toLocaleString('vi-VN'))}</span>`;
    card.appendChild(head);

    const text = el('p');
    text.textContent = r.text;
    text.style.cssText = 'font-size:13px;line-height:1.65;white-space:pre-wrap;margin:12px 0';
    card.appendChild(text);

    if (r.env) card.appendChild(el('p', 'tiny', 'Thiết bị: ' + r.env));
    if (r.page) card.appendChild(el('p', 'tiny', 'Trang: ' + r.page));

    if (r.files && r.files.length) {
      const list = el('div', 'grid');
      list.style.marginTop = '10px';
      r.files.forEach((f) => {
        if (f.disk && /\.(png|jpe?g|gif|webp)$/i.test(f.disk)) {
          const a = document.createElement('a');
          a.href = '/api/admin/feedback-file?name=' + encodeURIComponent(f.disk);
          a.target = '_blank';
          a.rel = 'noopener';
          const img = document.createElement('img');
          img.src = a.href;
          img.alt = f.name;
          img.style.cssText =
            'max-width:100%;max-height:280px;border-radius:8px;border:1px solid var(--line);display:block';
          a.appendChild(img);
          const cap = el('p', 'tiny', f.name);
          list.appendChild(a);
          list.appendChild(cap);
        } else if (f.disk) {
          const a = document.createElement('a');
          a.href = '/api/admin/feedback-file?name=' + encodeURIComponent(f.disk);
          a.textContent = '📄 ' + f.name;
          a.className = 'tiny';
          a.target = '_blank';
          a.rel = 'noopener';
          list.appendChild(a);
        } else {
          list.appendChild(el('p', 'tiny', '⚠ ' + f.name + ' — ' + (f.error || 'không lưu được')));
        }
      });
      card.appendChild(list);
    }

    box.appendChild(card);
  });

  box.appendChild(el('p', 'tiny', 'Lưu tại: ' + (data.folder || '')));
};

/* ── Công cụ ────────────────────────────────────────────────── */

VIEWS.tools = function (root) {
  root.appendChild(el('div', 'sect-title', '<h2>Công cụ</h2><span class="sub">chạy trên máy này</span>'));

  const card = el('section', 'card');
  card.innerHTML = `
    <div class="card-h"><h3>Kiểm tra</h3></div>
    <div class="grid">
      <button class="btn" id="test-ui">Kiểm tra giao diện (obscura)</button>
      <button class="btn" id="test-data">Kiểm tra dữ liệu</button>
      <button class="btn" id="open-docs">Mở thư mục docs</button>
    </div>
    <pre id="tool-log" class="tiny" style="margin-top:12px;white-space:pre-wrap"></pre>`;
  root.appendChild(card);

  const log = $('#tool-log', card);
  const run = async (path, label, body) => {
    log.textContent = 'đang chạy ' + label + '…';
    try {
      const r = await api(path, { method: 'POST', body: body || {} });
      log.textContent = r.output || 'xong';
    } catch (e) {
      log.textContent = e.message;
    }
  };

  $('#test-ui', card).addEventListener('click', () => run('/api/admin/check-ui', 'kiểm tra giao diện'));
  $('#test-data', card).addEventListener('click', () => run('/api/admin/check-data', 'kiểm tra dữ liệu'));
  $('#open-docs', card).addEventListener('click', () => run('/api/admin/open-docs', 'mở thư mục'));
};

/* ── khởi động ──────────────────────────────────────────────── */

$$('[data-go]').forEach((b) => b.addEventListener('click', (e) => {
  e.preventDefault();
  route(b.dataset.go);
}));

window.addEventListener('hashchange', () => {
  const want = (location.hash || '#overview').slice(1);
  if (want !== Admin.view) route(want);
});

const fromHash = (location.hash || '').replace(/^#/, '');
route(VIEWS[fromHash] ? fromHash : 'overview');
