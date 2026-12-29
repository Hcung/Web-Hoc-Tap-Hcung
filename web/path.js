/* ============================================================================
   Hcung · lộ trình học

   Thẻ lộ trình đặt trên trang chủ: ba bước rõ ràng, trạng thái mở/khoá đọc từ server.
   Không tự quyết định mở khoá ở client — server trả `advanced_open`, đây chỉ hiển thị.
   ========================================================================= */
'use strict';

const PATH_STATE = {
  subject: '',
  data: null,
};

/** Lấy trạng thái lộ trình cho một môn. */
async function loadPath(subject) {
  PATH_STATE.subject = subject;
  try {
    const r = await api('/api/path?subject=' + encodeURIComponent(subject));
    PATH_STATE.data = r;
    return r;
  } catch {
    PATH_STATE.data = null;
    return null;
  }
}

/**
 * Vẽ thẻ lộ trình: Học bài → Đề cơ bản → Đề nâng cao.
 *
 * Ba bước hiển thị cùng lúc để người mới thấy ngay mình đang ở đâu và còn phải làm gì,
 * thay vì một danh sách đề không nói gì về thứ tự.
 */
function renderPath(root, subject) {
  const box = el('section', 'path');
  box.id = 'path-card';
  box.innerHTML = '<div class="skel" style="height:96px"></div>';
  root.appendChild(box);

  loadPath(subject).then((d) => {
    const card = document.getElementById('path-card');
    if (!card) return;
    if (!d) {
      card.innerHTML = '<p class="tiny">Không tải được lộ trình.</p>';
      return;
    }

    const pct = d.advanced_open
      ? 100
      : Math.min(100, Math.round((d.best_basic / d.advanced_at) * 100));

    // Bước đang làm: bước đầu tiên chưa xong. Nói thẳng "bắt đầu ở đây" thay vì
    // để người mới tự suy ra từ màu.
    const now = d.advanced_open ? 3 : (d.papers > 0 || d.best_basic > 0 ? 2 : 1);

    card.innerHTML = `
      <div class="path-head">
        <span class="path-title">Lộ trình · ${esc(subjectName(subject))}</span>
        <span class="path-points">${d.points.toFixed(2)} điểm</span>
      </div>

      <ol class="steps">
        <li class="step ${d.lessons > 0 ? 'done' : ''} ${now === 1 ? 'now' : ''}">
          <b>1. Học bài${now === 1 ? ' · bắt đầu ở đây' : ''}</b>
          <span>Mở một chương ở danh sách môn bên dưới. Xong ${d.lessons} bài · mỗi bài +${d.per_completion}</span>
        </li>
        <li class="step ${d.best_basic > 0 ? 'done' : ''} ${now === 2 ? 'now' : ''} ${now === 1 ? 'locked' : ''}">
          <b>2. Đề cơ bản${now === 2 ? ' · bắt đầu ở đây' : ''}</b>
          <span>Đạt <b>${d.advanced_at}/10 ở MỘT đề cơ bản bất kỳ</b> là mở bước 3.
            Điểm cao nhất hiện tại: ${d.best_basic.toFixed(2)}/10</span>
        </li>
        <li class="step ${d.advanced_open ? 'now' : 'locked'}">
          <b>3. Đề nâng cao</b>
          <span>${d.advanced_open
            ? 'đã mở · chọn mức "Nâng cao" trong tab Đề thi'
            : 'còn thiếu ' + d.need.toFixed(2) + ' điểm ở một đề cơ bản'}</span>
        </li>
      </ol>

      <div class="bar path-bar"><i style="transform:scaleX(${pct / 100})"></i></div>
      <p class="tiny path-note">Mỗi bài học và mỗi đề xong được +${d.per_completion} điểm.
        Đăng nhập mỗi ngày được thêm tối đa ${d.login_max} điểm ngẫu nhiên.</p>`;

    // nút sang đề cơ bản / nâng cao
    const acts = el('div', 'q-actions');
    const basic = el('button', 'btn primary sm', 'Đề cơ bản');
    basic.addEventListener('click', () => {
      S.examSubject = subject;
      S.examTier = 'basic';
      S.paper = null;
      route('papers');
    });
    acts.appendChild(basic);

    if (d.advanced_open) {
      const adv = el('button', 'btn sm', 'Đề nâng cao');
      adv.addEventListener('click', () => {
        S.examSubject = subject;
        S.examTier = 'advanced';
        S.paper = null;
        route('papers');
      });
      acts.appendChild(adv);
    }
    card.appendChild(acts);
  });
}

/** Nhận thưởng đăng nhập, gọi một lần mỗi lần mở trang. */
async function claimLogin() {
  try {
    const r = await api('/api/path/login', { method: 'POST' });
    if (r.awarded > 0) {
      toast('Đăng nhập hôm nay: +' + r.awarded.toFixed(2) + ' điểm', 'ok');
      S.todayPoints = r.total_points;
      paintChips();
    }
  } catch { /* bỏ qua: thưởng đăng nhập không quan trọng bằng việc vào được trang */ }
}
