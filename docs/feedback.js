/* Góp ý gửi qua dịch vụ đã cấu hình. Chỉ báo thành công nếu máy chủ nhận.
   Hàng đợi không có tài khoản: nội dung gửi đi không chứa hồ sơ hay mã phiên. */
'use strict';
const Feedback = {
  kind: 'gopy', files: [], sending: false,
  queueKey: 'hcung_feedback_queue_v1',
  maxFiles: 5,
  maxTotal: 4 * 1024 * 1024,

  reset() {
    this.files = [];
    this.kind = 'gopy';
    this.sending = false;
  },
  totalSize() { return this.files.reduce((n, f) => n + f.size, 0); },

  async addFiles(fileList) {
    const errors = [];
    const target = this.files;
    for (const f of fileList) {
      if (target !== this.files) break;
      const limit = () => target.length >= this.maxFiles ? 'tối đa 5 tệp'
        : f.size + this.totalSize() > this.maxTotal ? 'tổng dung lượng vượt 4 MB' : '';
      const invalid = !/^(image\/(png|jpe?g|webp|gif)|application\/pdf|text\/plain)$/i.test(f.type)
        ? 'chỉ nhận PNG, JPEG, WebP, GIF, PDF hoặc TXT' : !f.size ? 'tệp rỗng' : limit();
      if (invalid) { errors.push(`${f.name}: ${invalid}`); continue; }
      const data = await new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = reader.onabort = () => resolve(null);
        reader.readAsDataURL(f);
      }).catch(() => null);
      if (!data || limit()) { errors.push(`${f.name}: ${limit() || 'không đọc được tệp'}`); continue; }
      target.push({ name: f.name, type: f.type, size: f.size, data });
    }
    return errors;
  },
  removeFile(i) { this.files.splice(i, 1); },
  asText(text, severity) {
    const lines = [this.kind === 'baoloi' ? 'BÁO LỖI' : 'GÓP Ý'];
    if (this.kind === 'baoloi' && severity) lines.push('Mức độ: ' + severity);
    lines.push('', text, '', 'Trang: ' + location.href);
    if (this.files.length) lines.push('Tệp đính kèm: ' + this.files.map(f => f.name).join(', ') + ' (gửi riêng)');
    return lines.join('\n');
  },

  api() {
    const win = globalThis.window;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(win?.location?.hostname);
    return String(win?.HCUNG_API || win?.HCUNG_ADMIN || (local && win.location.port ? win.location.origin : '')).replace(/\/$/, '');
  },
  async deliver(item) {
    const base = this.api();
    if (!base) return { sent: false };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(base + '/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item), signal: ctrl.signal,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.ok !== false) return { sent: true };
      const busy = res.status === 429;
      return { sent: false, rejected: res.status >= 400 && res.status < 500 && !busy && res.status !== 408,
        error: data?.error || (busy ? 'Máy chủ đang bận' : 'HTTP ' + res.status) };
    } catch { return { sent: false, error: 'Không kết nối được máy chủ' }; }
    finally { clearTimeout(timer); }
  },
  async submit(payload) {
    const result = await this.deliver(payload);
    return { ...result, saved: !result.sent && !result.rejected && this.enqueue(payload) };
  },
  queue() {
    try {
      const items = JSON.parse(localStorage.getItem(this.queueKey) || '[]');
      return Array.isArray(items) ? items : [];
    } catch { return []; }
  },
  enqueue(payload) {
    const items = this.queue();
    if (items.length >= 20) return false;
    try {
      items.push({ ...payload, at: payload.at || new Date().toISOString() });
      localStorage.setItem(this.queueKey, JSON.stringify(items));
      return true;
    } catch { return false; }
  },
  clearQueue() { localStorage.removeItem(this.queueKey); },

  // Gộp các lượt mở tab. Đọc lại sau mỗi lần gửi để không bỏ sót tin vừa thêm.
  async flushQueue() {
    if (!this._flush) this._flush = this._drain().finally(() => { this._flush = null; });
    return this._flush;
  },
  async _drain() {
    let sent = 0;
    for (const item of this.queue()) {
      const result = await this.deliver(item);
      if (result.rejected) continue;
      if (!result.sent) break;
      sent++;
      const remaining = this.queue();
      const idx = remaining.findIndex(r => r.at === item.at && r.text === item.text && r.kind === item.kind);
      if (idx < 0) continue;
      remaining.splice(idx, 1);
      try { localStorage.setItem(this.queueKey, JSON.stringify(remaining)); } catch { break; }
    }
    return sent;
  },
};
