/*
  Hcung · Góp ý và báo lỗi

  Trang này có hai chế độ, cùng một cơ chế gửi:

      Góp ý     nội dung + ảnh đính kèm
      Báo lỗi   mô tả + mức độ + ảnh chụp màn hình

  ## Vì sao phải có đường dự phòng

  Web chạy tĩnh trên GitHub, còn server nhận góp ý nằm trên máy của thầy và thường tắt.
  Nên thứ tự là:

      1. có server  → gửi thẳng, lưu vào admin-data/feedback/
      2. không có   → lưu vào localStorage của máy đang dùng, kèm nút sao chép nội dung
                      để học sinh gửi qua Zalo/Messenger, và nút thử lại

  Không có bước nào giả vờ đã gửi. Nếu chưa tới được server thì trang nói rõ là chưa tới.

  ## Giới hạn tệp

  Ảnh chụp màn hình điện thoại thường 1–3 MB. Giới hạn 4 MB tổng và 5 tệp là đủ cho một
  báo lỗi, đồng thời không làm nghẽn đường truyền của server ở nhà.
*/
'use strict';

const Feedback = {
  kind: 'gopy',        // 'gopy' | 'baoloi'
  files: [],           // [{ name, type, size, data }]
  sending: false,
  queueKey: 'hcung_feedback_queue_v1',
  maxFiles: 5,
  maxTotal: 4 * 1024 * 1024,   // 4 MB

  reset() {
    this.files = [];
    this.sending = false;
  },

  totalSize() {
    return this.files.reduce((n, f) => n + f.size, 0);
  },

  /**
   * Đọc tệp thành base64 để gửi được qua JSON.
   *
   * Trả về danh sách lỗi thay vì ném, để form hiện được đúng tệp nào bị từ chối và vì sao.
   */
  async addFiles(fileList) {
    const errors = [];
    const room = this.maxTotal - this.totalSize();

    for (const f of fileList) {
      if (this.files.length >= this.maxFiles) {
        errors.push(`${f.name}: tối đa ${this.maxFiles} tệp`);
        continue;
      }
      if (!f.type.startsWith('image/') && f.type !== 'application/pdf' && !f.type.startsWith('text/')) {
        errors.push(`${f.name}: chỉ nhận ảnh, PDF hoặc tệp văn bản`);
        continue;
      }
      if (f.size > room) {
        errors.push(`${f.name}: vượt quá ${(this.maxTotal / 1024 / 1024).toFixed(0)} MB tổng cộng`);
        continue;
      }
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(',')[1] || '');
        r.onerror = () => reject(new Error('không đọc được tệp'));
        r.readAsDataURL(f);
      }).catch(() => null);

      if (data == null) {
        errors.push(`${f.name}: không đọc được`);
        continue;
      }
      this.files.push({ name: f.name, type: f.type, size: f.size, data });
    }
    return errors;
  },

  removeFile(i) {
    this.files.splice(i, 1);
  },

  /** Nội dung để dán vào Zalo khi không gửi được. */
  asText(text, severity) {
    const lines = [];
    lines.push(this.kind === 'baoloi' ? 'BÁO LỖI' : 'GÓP Ý');
    if (this.kind === 'baoloi' && severity) lines.push('Mức độ: ' + severity);
    lines.push('');
    lines.push(text);
    lines.push('');
    lines.push('Trang: ' + location.href);
    if (this.files.length) {
      lines.push('Tệp đính kèm: ' + this.files.map((f) => f.name).join(', ')
        + ' (cần gửi kèm ảnh riêng)');
    }
    return lines.join('\n');
  },

  /**
   * Gửi lên server. Trả về { sent, saved, error }.
   *
   * ## Địa chỉ: Render, không phải máy thầy
   *
   * Bản trước gửi tới `HCUNG_ADMIN` — máy thầy ở nhà, qua tunnel Cloudflare. Kiến trúc đó
   * đã bị bỏ: `HCUNG_ADMIN` để trống, nên **không góp ý nào gửi được**, và thông báo bảo
   * "máy thầy đang tắt" trong khi máy thầy không còn trong hệ thống nữa.
   *
   * Render đã có route `/api/admin/feedback` và thư mục `data/feedback/` — đó là nơi đúng.
   * Dùng `HCUNG_API` (máy chủ tài khoản), không phải `HCUNG_ADMIN`.
   *
   * ## Hai đường, cùng một đích
   *
   * `/api/feedback` công khai trên Render nhận góp ý từ học sinh. Nếu Render ngủ (15 phút
   * không ai gọi) thì lưu tạm vào `localStorage` và báo thật — không giả vờ đã gửi.
   */
  async submit(payload) {
    const api = (typeof window !== 'undefined' && (window.HCUNG_API || window.HCUNG_ADMIN))
      ? String(window.HCUNG_API || window.HCUNG_ADMIN).replace(/\/$/, '')
      : '';

    if (api) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        const res = await fetch(api + '/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (res.ok) return { sent: true, saved: false };
        let msg = 'HTTP ' + res.status;
        try {
          const j = await res.json();
          if (j && j.error) msg = j.error;
        } catch { /* giữ mã HTTP */ }
        return { sent: false, saved: false, error: msg, rejected: res.status >= 400 && res.status < 500 };
      } catch (e) {
        /* server tắt hoặc lỗi mạng: rơi xuống nhánh lưu tạm */
        this.enqueue(payload);
        return { sent: false, saved: true, error: e.message };
      }
    }

    this.enqueue(payload);
    return { sent: false, saved: true };
  },

  enqueue(payload) {
    try {
      const q = JSON.parse(localStorage.getItem(this.queueKey) || '[]');
      q.push({ ...payload, at: new Date().toISOString() });
      localStorage.setItem(this.queueKey, JSON.stringify(q.slice(-20)));
    } catch { /* hết dung lượng: không còn chỗ lưu tạm */ }
  },

  /**
   * Xa hang doi gop y da luu tam - goi moi lan nguoi dung mo lai trang Gop y.
   * Khong buoc nay thi enqueue ghi ma khong ai doc: gop y nam chet trong localStorage,
   * trai loi hua "tu gui lai" tren giao dien.
   */
  async flushQueue() {
    const q = this.queue();
    const base = this.api();
    if (!q.length || !base) return 0;
    let sent = 0;
    const rest = [];
    for (const item of q) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        const res = await fetch(base + '/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        /* 2xx: da gui. 4xx: noi dung bi tu choi vinh vien - bo kho hang doi luon. */
        if (res.ok || (res.status >= 400 && res.status < 500)) { sent += 1; continue; }
        rest.push(item);
      } catch {
        rest.push(item);
        break; // may chu van ngu: giu nguyen phan con lai, lan sau thu tiep
      }
    }
    try { localStorage.setItem(this.queueKey, JSON.stringify(rest)); } catch { /* khong sao */ }
    return sent;
  },

  api() {
    const cfg = (typeof window !== 'undefined' && (window.HCUNG_API || window.HCUNG_ADMIN)) || '';
    return String(cfg).replace(/\/$/, '');
  },

  queue() {
    try {
      return JSON.parse(localStorage.getItem(this.queueKey) || '[]');
    } catch {
      return [];
    }
  },

  clearQueue() {
    localStorage.removeItem(this.queueKey);
  },
};
