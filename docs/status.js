/*
  Trạng thái công khai: thông báo đầu trang và chế độ bảo trì.

  Đây là chỗ duy nhất web gọi về máy chủ, và nó phải chịu được việc máy chủ không tồn tại
  — vì trang chạy trên GitHub, còn máy chủ chỉ bật khi chủ web cần sửa nội dung.

  Quy tắc:
    * không có máy chủ  → coi như bình thường, không hiện gì. Web tĩnh vẫn học được.
    * có máy chủ, bảo trì bật → phủ màn hình bảo trì với nội dung chủ web viết.
    * có máy chủ, có thông báo → hiện một dải trên cùng, đóng được.

  Chờ tối đa 2,5 giây. Trang không được phép chậm vì một tính năng phụ.
*/
'use strict';

const Status = {
  /** Địa chỉ máy chủ quản trị. Để trống thì bỏ qua hoàn toàn. */
  api: globalThis.window?.HCUNG_ADMIN || (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(globalThis.location?.hostname)
    ? location.origin : ''),

  async load() {
    if (!this.api) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
      const res = await fetch(this.api.replace(/\/$/, '') + '/api/quiz/config', {
        signal: ctrl.signal,
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      return { ...data, note: data.maintenanceNote || data.note || '' };
    } catch {
      /* máy chủ tắt, hoặc chưa cấu hình: web vẫn phải chạy */
      return null;
    } finally { clearTimeout(timer); }
  },

  /** Dải thông báo. Trả về phần tử, hoặc null nếu không có gì để nói. */
  banner(text) {
    if (!text || !String(text).trim()) return null;
    const bar = document.createElement('div');
    bar.className = 'annbar';
    bar.innerHTML = '<div class="wrap annbar-in">' +
      '<span class="annbar-dot"></span>' +
      '<span class="annbar-txt" id="ann-text"></span>' +
      '<button class="annbar-x" aria-label="Đóng">&times;</button></div>';
    bar.querySelector('#ann-text').textContent = text;
    bar.querySelector('.annbar-x').addEventListener('click', () => bar.remove());
    return bar;
  },

  /** Màn hình bảo trì, phủ toàn trang. */
  curtain(note) {
    const box = document.createElement('div');
    box.className = 'curtain';
    box.innerHTML = `
      <div class="curtain-in">
        <div class="curtain-badge">BẢO TRÌ</div>
        <h1>Đang nâng cấp</h1>
        <p id="curtain-note"></p>
        <p class="tiny">Trang sẽ tự kiểm tra lại mỗi 60 giây.</p>
      </div>`;
    box.querySelector('#curtain-note').textContent =
      note || 'Hệ thống đang nâng cấp. Vui lòng quay lại sau ít phút.';
    return box;
  },
};
