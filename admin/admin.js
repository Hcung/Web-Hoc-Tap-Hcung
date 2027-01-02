'use strict';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const format = new Intl.NumberFormat('vi-VN');
const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const pageSize = 20;
const views = {
  overview: ['Tổng quan', 'Kho đề và tài liệu trong bản trang học trên máy này.'],
  content: ['Nội dung', 'Cập nhật thông báo và chế độ bảo trì của trang học.'],
  classes: ['Lớp học', 'Danh sách chỉ đọc. Để tạo hoặc xoá lớp, dùng trang quản trị tài khoản.'],
  feedback: ['Góp ý và báo lỗi', 'Phản hồi nhận trên máy này, mới nhất trước.'],
  data: ['Dữ liệu nguồn', 'Tạo một bản riêng để đối chiếu với nội dung đang sử dụng.'],
  tools: ['Công cụ', 'Kiểm tra các tệp trên máy này trước khi đăng lại trang học.'],
};

// Phản hồi, tên tệp và dữ liệu máy chủ tài khoản đều là văn bản, không phải HTML.
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

function dateNode(value) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return null;
  const node = el('time', when.format(date));
  node.dateTime = date.toISOString();
  return node;
}

async function api(resource, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), resource === 'export' ? 30_000 : 8000);
  const write = body !== undefined;
  try {
    const res = await fetch('/api/admin/' + resource, {
      method: write ? 'POST' : 'GET',
      headers: write ? { 'Content-Type': 'application/json' } : {},
      body: write ? JSON.stringify(body) : undefined,
      signal: ctrl.signal, cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const retry = Number(res.headers.get('Retry-After'));
      if (res.status === 429 && retry > 0) throw new Error(`Gửi quá nhanh. Thử lại sau ${retry} giây.`);
      throw new Error(data?.error || `Yêu cầu không thành công (HTTP ${res.status}).`);
    }
    if (!data || typeof data !== 'object') throw new Error('Máy chủ trả về dữ liệu không hợp lệ.');
    return data;
  } catch (err) {
    if (ctrl.signal.aborted) throw new Error(write
      ? 'Chưa nhận được xác nhận. Hãy kiểm tra kết quả trước khi gửi lại.'
      : 'Máy chủ phản hồi quá chậm. Hãy thử tải lại.');
    if (err instanceof TypeError) throw new Error('Không kết nối được. Kiểm tra máy chủ quản trị rồi thử lại.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function message(node, text, kind = '') {
  node.textContent = text;
  node.dataset.kind = kind;
  node.hidden = !text;
}

// Một tác vụ chỉ gửi một lần. Lỗi không xoá nội dung người dùng vừa nhập.
async function submit(button, output, work) {
  if (button.disabled) return;
  const controls = button.form ? [...button.form.elements] : [button];
  const hadFocus = controls.includes(document.activeElement);
  controls.forEach((control) => { control.disabled = true; });
  button.setAttribute('aria-busy', 'true');
  message(output, 'Đang xử lý…');
  try {
    const result = await work();
    message(output, result.output, result.ok === false ? 'bad' : 'ok');
  } catch (err) {
    message(output, err.message, 'bad');
  } finally {
    controls.forEach((control) => { control.disabled = false; });
    button.removeAttribute('aria-busy');
    if (hadFocus && document.activeElement === document.body) button.focus({ preventScroll: true });
  }
}

for (const button of $$('[data-run]')) {
  button.addEventListener('click', () => submit(button, $('#' + button.dataset.output), async () => {
    const resource = button.dataset.run;
    const data = await api(resource, {});
    if (resource === 'export' && data.exported !== true) throw new Error('Máy chủ chưa xác nhận xuất dữ liệu.');
    if (!data.output) throw new Error('Chưa có kết quả từ máy chủ.');
    return data;
  }));
}

let files = [];
function filterFiles() {
  const query = $('#file-filter').value.trim().toLocaleLowerCase('vi');
  const visible = files.filter((file) => file.name.toLocaleLowerCase('vi').includes(query));
  $('#file-count').textContent = query ? `(${visible.length}/${files.length})` : `(${files.length})`;
  $('#no-files').hidden = visible.length !== 0;
  $('#file-rows').replaceChildren(...visible.map((file) => {
    const row = el('tr');
    const size = file.ok && file.kb === 0 ? '< 1 KB' : format.format(file.kb) + ' KB';
    row.append(el('td', file.name), el('td', size), el('td', file.ok ? 'Có' : 'Thiếu', file.ok ? 'ok' : 'bad'));
    return row;
  }));
}
$('#file-filter').addEventListener('input', filterFiles);

function overview(stats) {
  const admin = accountUrl(stats.school);
  $('#classroom-links').hidden = !admin;
  const nav = $('#school-nav');
  nav.replaceChildren();
  if (admin) {
    for (const [route,label] of [['overview','Thống kê lớp'],['accounts','Học sinh'],['vocabulary','Từ vựng'],['questions','Ngân hàng'],['library','Học liệu']]) {
      const link = el('a', label, 'btn');
      link.href = `${admin.href}/#${route}`;
      link.target = '_blank'; link.rel = 'noopener noreferrer'; nav.appendChild(link);
    }
  }
  for (const node of $$('[data-stat]')) {
    const key = node.dataset.stat;
    node.textContent = format.format(stats[key]) + (key === 'sizeMB' ? ' MB' : '');
  }
  const share = (count) => stats.papers ? Math.min(100, count / stats.papers * 100) + '%' : '0%';
  $('#paper-ring').style.setProperty('--basic-end', share(stats.basic));
  $('#paper-ring').style.setProperty('--advanced-end', share(stats.basic + stats.advanced));
  message($('#summary-alert'), stats.problems?.join('\n') || '', 'bad');
  files = stats.files;
  filterFiles();
}

let contentReady = false;
function previewNotice() {
  $('#ann-preview').textContent = $('#ann-text').value.trim() || 'Không hiện thông báo.';
}
$('#ann-text').addEventListener('input', previewNotice);

function content([settings, tunnel]) {
  $('#ann-text').value = settings.announcement || '';
  $('#mnt-on').checked = settings.maintenance === true;
  $('#mnt-note').value = settings.maintenanceNote || '';
  $('#tun-url').value = tunnel.url || '';
  previewNotice();
  contentReady = true;
}

function bindForm(id, save) {
  const form = $('#' + id + '-form');
  const output = $('#' + id + '-msg');
  form.addEventListener('input', () => message(output, 'Có thay đổi chưa lưu.'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit($('#' + id + '-save'), output, save);
  });
}
bindForm('ann', async () => {
  const announcement = $('#ann-text').value.trim();
  const saved = await api('content', { announcement });
  if (!saved.ok) throw new Error('Chưa lưu được thông báo.');
  $('#ann-text').value = saved.announcement;
  previewNotice();
  return { output: announcement ? 'Đã lưu thông báo.' : 'Đã gỡ thông báo.' };
});
function announceMaintenance(note) {
  const message = { type: 'maintenance', note };
  try { localStorage.setItem('hcung-maintenance-kick', JSON.stringify({ ...message, at: Date.now() })); } catch { /* polling remains the fallback */ }
  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel('hcung-maintenance');
      channel.postMessage(message);
      channel.close();
    }
  } catch { /* polling remains the fallback */ }
}
bindForm('mnt', async () => {
  const maintenance = $('#mnt-on').checked;
  const saved = await api('content', { maintenance, maintenanceNote: $('#mnt-note').value.trim() });
  if (!saved.ok) throw new Error('Chưa lưu được chế độ bảo trì.');
  $('#mnt-note').value = saved.maintenanceNote;
  if (saved.maintenance) announceMaintenance(saved.maintenanceNote);
  return { output: saved.maintenance ? 'Đã bật bảo trì.' : 'Đã tắt bảo trì.' };
});
async function saveTunnel(url) {
  const saved = await api('tunnel', { url });
  if (!saved.ok) throw new Error('Chưa lưu được địa chỉ.');
  $('#tun-url').value = saved.url;
  return { output: saved.url ? saved.note : 'Đã xoá địa chỉ. Đăng lại trang tĩnh để áp dụng.' };
}
bindForm('tun', () => saveTunnel($('#tun-url').value.trim()));
$('#tun-clear').addEventListener('click', () => submit($('#tun-clear'), $('#tun-msg'), () => saveTunnel('')));

function accountUrl(base) {
  try {
    const url = new URL(base);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    url.pathname = url.pathname.replace(/\/+$/, '') + '/admin';
    url.search = '';
    url.hash = '';
    return url;
  } catch { return null; }
}

function classes(data) {
  const url = accountUrl(data.remote);
  const link = $('#class-admin');
  link.hidden = !url;
  if (url) link.href = url.href;
  else link.removeAttribute('href');
  $('#class-origin').textContent = url ? `Nguồn: ${url.host}` : 'Chưa có địa chỉ quản trị tài khoản hợp lệ.';
  const rows = data.rows.map((row) => typeof row === 'string' ? { code: row } : row).filter((row) => row?.code);
  $('#class-count').textContent = `(${rows.length})`;
  $('#no-classes').hidden = rows.length > 0;
  $('#cls-list').replaceChildren(...rows.map((row) => {
    const item = el('li');
    item.append(el('strong', row.code));
    if (row.name && row.name !== row.code) item.append(el('span', row.name));
    const created = dateNode(row.created || row.createdAt);
    if (created) item.append(created);
    return item;
  }));
}

function attachment(file) {
  const name = file?.name || 'Tệp đính kèm';
  if (!file?.disk) return el('span', `${name}: không có tệp để mở.`, 'bad');
  const link = el('a', null, 'attachment');
  link.href = '/api/admin/feedback-file?name=' + encodeURIComponent(file.disk);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (/\.(?:png|jpe?g|gif|webp)$/i.test(file.disk)) {
    const image = el('img');
    image.alt = '';
    image.loading = 'lazy';
    image.width = 180;
    image.height = 112;
    image.src = link.href;
    link.append(image);
  }
  link.append(el('span', name));
  return link;
}

function report(row) {
  const article = el('article', null, 'panel report');
  const head = el('div', null, 'report-head');
  const heading = el('h3', row.kind === 'baoloi' ? 'Báo lỗi' : 'Góp ý');
  const severity = { nhe: 'Nhẹ', vua: 'Vừa', nang: 'Nặng' };
  if (row.severity) heading.append(el('span', ' · ' + (Object.hasOwn(severity, row.severity) ? severity[row.severity] : row.severity)));
  head.append(heading);
  const received = dateNode(row.at);
  if (received) head.append(received);
  article.append(head, el('p', row.text, 'report-body'));
  if (row.env || row.page) {
    const list = el('dl', null, 'details');
    for (const [label, value] of [['Thiết bị', row.env], ['Trang', row.page]]) {
      if (!value) continue;
      const pair = el('div');
      pair.append(el('dt', label), el('dd', value));
      list.append(pair);
    }
    article.append(list);
  }
  if (row.files?.length) {
    const attachments = el('div', null, 'files');
    attachments.append(...row.files.map(attachment));
    article.append(attachments);
  }
  return article;
}

function feedback(data) {
  const page = 1 + Math.floor(data.offset / data.limit);
  const count = Math.max(1, Math.ceil(data.total / data.limit));
  $('#feedback-total').textContent = `${format.format(data.total)} phản hồi`;
  const empty = data.total ? 'Không đọc được phản hồi trên trang này.' : 'Máy này chưa nhận được góp ý nào.';
  $('#reports').replaceChildren(...(data.rows.length ? data.rows.map(report) : [el('p', empty, 'panel empty')]));
  $('#pages').hidden = count === 1 && page === 1;
  $('#page-info').textContent = `Trang ${page}/${count}`;
  $('#feedback-prev').disabled = page === 1;
  $('#feedback-next').disabled = !data.hasMore;
  $('#feedback-prev').onclick = () => { location.hash = page <= 2 ? 'feedback' : `feedback?page=${page - 1}`; };
  $('#feedback-next').onclick = () => { location.hash = `feedback?page=${page + 1}`; };
}

const loaders = {
  overview: () => api('stats'),
  content: () => Promise.all([api('content'), api('tunnel')]),
  classes: () => api('classes'),
  feedback: (page) => api(`feedback?limit=${pageSize}&offset=${(page - 1) * pageSize}`),
};
const render = { overview, content, classes, feedback };
let navigation = 0;

async function route(focus = false) {
  const request = ++navigation;
  const [key, query] = location.hash.slice(1).split('?');
  const view = Object.hasOwn(views, key) ? key : 'overview';
  const pageParam = Number(new URLSearchParams(query).get('page'));
  const page = Number.isSafeInteger(pageParam) && pageParam > 0 && pageParam <= 50001 ? pageParam : 1;
  const panel = $(`[data-view="${view}"]`);
  for (const tab of $$('.tab')) {
    if (tab.dataset.go === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  const [title, subtitle] = views[view];
  document.title = title + ' · Quản trị Hcung';
  $('#title').textContent = title;
  $('#subtitle').textContent = subtitle;
  if (focus) {
    window.scrollTo(0, 0);
    $('#title').focus({ preventScroll: true });
  }
  for (const section of $$('[data-view]')) section.hidden = true;
  $('#problem').hidden = true;
  $('#reload').hidden = true;
  $('#pending').hidden = true;
  if (!loaders[view] || (view === 'content' && contentReady)) {
    panel.hidden = false;
    return;
  }
  $('#pending').hidden = false;
  try {
    const data = await loaders[view](page);
    // Nếu đổi khu khi mạng chậm, kết quả của khu cũ không được thay nội dung mới.
    if (request !== navigation) return;
    if (view === 'feedback' && page > 1 && data.offset >= data.total) {
      const last = Math.max(1, Math.ceil(data.total / pageSize));
      history.replaceState(null, '', last === 1 ? '#feedback' : `#feedback?page=${last}`);
      return route();
    }
    render[view](data);
    panel.hidden = false;
    $('#reload').hidden = view === 'content';
  } catch (err) {
    if (request !== navigation) return;
    $('#problem-text').textContent = err.message;
    $('#problem').hidden = false;
  } finally {
    if (request === navigation) $('#pending').hidden = true;
  }
}

$('#skip').onclick = () => $('#title').focus();
$('#reload').onclick = $('#retry').onclick = () => route(true);
window.addEventListener('hashchange', () => route(true));
route();
