/*
  Đề in A4 — bốn trang, dựng từ `State.exam.paper`.

  ## Vì sao có tệp này

  Bản lưu trữ `_ARCHIVE_HK1/vatly12-quiz` có `paper-exam.js` + `paper-exam.css` dựng đề
  giấy 4 trang 210×297mm. Web mới chỉ có đề làm trên màn hình. Học sinh vẫn cần bản in:
  thầy phát đề giấy, và tự làm lại trên giấy là cách ôn khác hẳn bấm chuột.

  ## Nền trắng trên giao diện tối

  Trang web nền `#0a0e1a`. Trang giấy **phải** trắng chữ đen bất kể giao diện, vì mực in
  không có màu nền. Cách làm: khung `.a4-sheet` gán cứng `background:#fff; color:#111`,
  không dùng biến CSS nào của giao diện, và mọi phần tử con cũng vậy. `@media print` thêm
  `print-color-adjust: exact` để trình duyệt không tự đổi màu, và `@page { margin: 0 }` để
  lề do CSS của mình quyết chứ không phải hộp thoại in.

  ## Chia trang

  `buildPlan()` chia câu theo phần, không theo số câu cố định — vì mỗi môn có cấu trúc
  khác nhau (Toán 22 câu TN + 4 ĐS, Văn tự luận, Anh 40 câu TN). Luật: mỗi trang không
  vượt `MAX_PER_PAGE` câu, phần mới bắt đầu trang mới nếu còn dưới 3 câu chỗ trống.
*/
'use strict';

const PaperA4 = (() => {
  const MAX_PER_PAGE = 12;          // câu tối đa một trang A4 cỡ chữ 11pt
  const PAGE_BREAK_MIN_ROOM = 3;    // còn dưới 3 chỗ thì sang trang cho phần mới

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  /** Đã có đề để in chưa. */
  function ready() {
    return !!(State.exam && State.exam.paper && (State.exam.paper.questions || []).length);
  }

  /**
   * Chia câu thành các trang.
   *
   * Trả mảng trang, mỗi trang là mảng khối `{kind, part, items}`.
   */
  function buildPlan(paper) {
    const qs = paper.questions || [];
    const groups = [];
    let cur = { part: '', items: [] };

    qs.forEach((q) => {
      const part = q.part || (q.type === 'true_false' ? 'II' : ['short', 'short_answer'].includes(q.type) ? 'III' : 'I');
      if (part !== cur.part && cur.items.length) { groups.push(cur); cur = { part, items: [] }; }
      cur.part = part;
      cur.items.push(q);
    });
    if (cur.items.length) groups.push(cur);

    const pages = [[]];
    let room = MAX_PER_PAGE;
    const newPage = () => { pages.push([]); room = MAX_PER_PAGE; };
    const take = (n) => { room -= n; };

    groups.forEach((g) => {
      let rest = g.items.slice();
      let first = true;
      while (rest.length) {
        /* Phần mới mà trang hiện tại gần đầy thì sang trang — tiêu đề phần nằm sát đáy
           trang trông như lỗi in. */
        if (first && room < PAGE_BREAK_MIN_ROOM && pages[pages.length - 1].length) newPage();
        if (first) {
          pages[pages.length - 1].push({ kind: 'heading', part: g.part });
          take(1);
          first = false;
        }
        const slice = rest.slice(0, Math.min(room, rest.length));
        const kind = g.part === 'II' ? 'tf' : g.part === 'III' ? 'short' : 'mc';
        pages[pages.length - 1].push({ kind, part: g.part, items: slice });
        take(slice.length);
        rest = rest.slice(slice.length);
        if (rest.length) newPage();
      }
    });

    return pages;
  }

  const PART_TITLE = {
    I: ['Phần I. Câu trắc nghiệm nhiều phương án lựa chọn',
        'Thí sinh chọn một phương án đúng cho mỗi câu.'],
    II: ['Phần II. Câu trắc nghiệm đúng sai',
         'Trong mỗi ý a), b), c), d), thí sinh ghi Đ nếu đúng, S nếu sai.'],
    III: ['Phần III. Câu trả lời ngắn',
          'Thí sinh viết kết quả vào chỗ trống.'],
  };

  function heading(part) {
    const [title, note] = PART_TITLE[part] || ['Phần ' + part, ''];
    return `<div class="a4-part">
      <h3 class="a4-part-title">${esc(title)}</h3>
      ${note ? `<p class="a4-part-note">${esc(note)}</p>` : ''}
    </div>`;
  }

  function mcBlock(items, startNo) {
    return items.map((q, i) => {
      const n = startNo + i;
      const opts = q.options || {};
      const optHtml = Object.keys(opts).sort().map((key, k) => {
        const o = opts[key];
        const letter = Array.isArray(opts) ? 'ABCDE'[k] || String(k + 1) : key;
        const text = typeof o === 'string' ? o : (o && o.text) || '';
        return `<li><span class="a4-opt-key">${esc(letter)}.</span>${esc(text)}</li>`;
      }).join('');
      return `<div class="a4-q">
        <div class="a4-q-stem"><span class="a4-q-no">Câu ${n}.</span> ${renderStem(q)}</div>
        <ol class="a4-opts">${optHtml}</ol>
      </div>`;
    }).join('');
  }

  function tfBlock(items, startNo) {
    return items.map((q, i) => {
      const n = startNo + i;
      const rows = (q.statements || q.items || []).map((it, k) => `
        <tr>
          <td class="a4-tf-k">${esc(it.key || 'abcd'[k] || k + 1)})</td>
          <td class="a4-tf-t">${esc(it.text || it)}</td>
          <td class="a4-tf-c"></td>
          <td class="a4-tf-c"></td>
        </tr>`).join('');
      return `<div class="a4-q">
        <div class="a4-q-stem"><span class="a4-q-no">Câu ${n}.</span> ${renderStem(q)}</div>
        <table class="a4-tf">
          <thead><tr><th></th><th></th><th class="a4-tf-h">Đ</th><th class="a4-tf-h">S</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    }).join('');
  }

  function shortBlock(items, startNo) {
    return items.map((q, i) => `<div class="a4-q">
      <div class="a4-q-stem"><span class="a4-q-no">Câu ${startNo + i}.</span> ${renderStem(q)}</div>
      <div class="a4-answer-line">Trả lời: <span class="a4-line"></span></div>
    </div>`).join('');
  }

  /** Dùng lại `renderMath` của app để công thức hiện đúng trên giấy. */
  function renderStem(q) {
    const raw = esc(q.stem || q.question || '');
    if (typeof renderMath === 'function') {
      try { return renderMath(raw); } catch { return raw; }
    }
    return raw;
  }

  /**
   * Dựng HTML của cả bộ trang. Trả chuỗi HTML đầy đủ.
   */
  function render(paper, meta = {}) {
    const pages = buildPlan(paper);
    const total = (paper.questions || []).length;
    const title = meta.title || paper.title || 'Đề kiểm tra';
    const subject = meta.subject || paper.subject || '';
    const minutes = meta.minutes || paper.minutes || Math.max(15, Math.round(total * 1.6));
    const when = new Date().toLocaleDateString('vi-VN');

    let no = 0;
    const sheets = pages.map((blocks, pi) => {
      let body = '';
      blocks.forEach((b) => {
        if (b.kind === 'heading') { body += heading(b.part); return; }
        const start = no + 1;
        if (b.kind === 'mc') body += mcBlock(b.items, start);
        else if (b.kind === 'tf') body += tfBlock(b.items, start);
        else body += shortBlock(b.items, start);
        no += b.items.length;
      });

      return `<section class="a4-sheet" data-page="${pi + 1}">
        <header class="a4-head">
          <div class="a4-head-row">
            <span>TRƯỜNG THPT</span>
            <span>ĐỀ CHÍNH THỨC</span>
          </div>
          <h1 class="a4-title">${esc(title)}</h1>
          <div class="a4-meta">
            <span>Môn: ${esc(subject)}</span>
            <span>Thời gian: ${minutes} phút</span>
            <span>${total} câu</span>
          </div>
          <div class="a4-meta a4-meta-sub">
            <span>Họ tên thí sinh: <span class="a4-line-sm"></span></span>
            <span>Lớp: <span class="a4-line-xs"></span></span>
            <span>Ngày: ${esc(when)}</span>
          </div>
        </header>
        <div class="a4-body">${body}</div>
        <footer class="a4-foot">
          <span>Trang ${pi + 1} / ${pages.length}</span>
          <span>— Hết —</span>
        </footer>
      </section>`;
    }).join('');

    return `<div class="a4-stack">${sheets}</div>`;
  }

  /** In. Chỉ in phần đề, không in giao diện. */
  function print() {
    document.body.classList.add('printing-a4');
    const done = () => document.body.classList.remove('printing-a4');
    window.addEventListener('afterprint', done, { once: true });
    setTimeout(() => { window.print(); setTimeout(done, 800); }, 60);
  }

  return { ready, render, print, buildPlan };
})();
