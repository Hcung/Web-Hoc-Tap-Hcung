/*
  Hcung · Web Học Tập — tầng dữ liệu

  Toàn bộ dữ liệu nằm trong các tệp .js nạp bằng thẻ <script>, đúng cách web Vật lí 12
  đang chạy. Nhờ vậy trang mở được từ GitHub Pages hoặc từ file:// mà không cần server.

  Ba nhóm dữ liệu:
    window.BANK          câu luyện tập đi kèm và cập nhật từ lớp
    window.VOCAB        từ A2–C1 có nguồn, loại từ và phiên âm (nạp sẵn)
    window.GRAMMAR        806 câu ngữ pháp (nạp sẵn)
    window.EXAM_INDEX     376 đề, chỉ metadata (nạp sẵn)
    window.EXAM_PART      câu hỏi của một môn, nạp khi cần

  EXAM_PART chỉ là chỗ giao dữ liệu của thẻ script. Giữ tham chiếu riêng cho từng môn
  đã mở: script tiếp theo sẽ thay EXAM_PART, không thay nội dung của mảng cũ.
*/
'use strict';

const Data = {
  bank: () => window.BANK || [],
  vocab: () => window.VOCAB || [],
  grammar: () => window.GRAMMAR || [],
  index: () => window.EXAM_INDEX || [],
  loaded: Object.create(null),
  loading: Object.create(null),

  /**
   * Nạp câu hỏi của một môn. Gọi lại nhiều lần chỉ tải một lần.
   * Trả về mảng paper đầy đủ, hoặc [] nếu môn đó không có đề.
   */
  async loadPapers(subject) {
    if (!['hoa', 'sinh', 'toan', 'vatly'].includes(subject)) return [];
    if (this.loaded[subject]) return this.loaded[subject];
    if (this.loading[subject]) return this.loading[subject];

    const revision = this.revision;
    this.loading[subject] = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'data/exam-' + subject + '.js';
      const fail = () => reject(new Error('Không tải được đề môn ' + subject + '. Hãy thử lại.'));
      const timer = setTimeout(() => {
        script.onload = script.onerror = null;
        script.remove();
        fail();
      }, 12000);
      script.onerror = () => { clearTimeout(timer); fail(); };
      script.onload = () => {
        clearTimeout(timer);
        // Chụp ngay trong onload, trước khi script của môn khác thay EXAM_PART.
        const papers = window.EXAM_PART;
        if (!Array.isArray(papers) || !papers.length || papers.some((p) => p?.subject !== subject)) {
          fail();
          return;
        }
        if (this.revision !== revision) { fail(); return; }
        const updated = typeof Classroom==='undefined' ? papers : Classroom.papers(papers);
        this.loaded[subject] = updated;
        resolve(updated);
      };
      document.head.appendChild(script);
    }).finally(() => { if (this.revision === revision) delete this.loading[subject]; });
    return this.loading[subject];
  },

  /** Câu hỏi theo id, tra trong ngân hàng luyện tập. */
  question(id) {
    return this.bank().find((q) => q.id === id) || null;
  },

  /** Đề theo id, chỉ tra được khi môn của nó đã nạp. */
  paper(id) {
    const meta = this.index().find((p) => p.id === id);
    if (!meta) return null;
    const full = (this.loaded[meta.subject] || []).find((p) => p.id === id);
    return full || null;
  },

  /** Danh sách chủ đề của một môn trong ngân hàng luyện tập. */
  topicsOf(subject) {
    const seen = new Map();
    for (const q of this.bank()) {
      if (q.subject !== subject) continue;
      const t = (q.topic || '').trim();
      if (!t) continue;
      seen.set(t, (seen.get(t) || 0) + 1);
    }
    return [...seen.entries()].map(([topic, n]) => ({ topic, n }));
  },

  /**
   * Chủ đề của một môn, **lọc theo học kỳ**.
   *
   * `term` rỗng nghĩa là câu không gán được học kỳ (chủ đề chỉ ghi "Phần 1", "Đề 1 (HV)").
   * Những câu đó **không** vào lộ trình HK1 hay HK2 — chúng chỉ nằm ở Tổng hợp và Đề tốt
   * nghiệp. Đó là hành vi đúng: thà không xếp còn hơn xếp bừa rồi học sinh ôn nhầm chương.
   */
  topicsOfTerm(subject, term) {
    const seen = new Map();
    for (const q of this.bank()) {
      if (q.subject !== subject) continue;
      if (term && q.term !== term) continue;
      const t = (q.topic || '').trim();
      if (!t) continue;
      seen.set(t, (seen.get(t) || 0) + 1);
    }
    return [...seen.entries()].map(([topic, n]) => ({ topic, n }));
  },

  /** Đếm câu theo học kỳ, cho một môn hoặc toàn bộ. */
  termCounts(subject) {
    const out = { hk1: 0, hk2: 0, none: 0 };
    for (const q of this.bank()) {
      if (subject && q.subject !== subject) continue;
      if (q.term === 'hk1') out.hk1 += 1;
      else if (q.term === 'hk2') out.hk2 += 1;
      else out.none += 1;
    }
    return out;
  },

  /** Câu luyện tập của một môn + học kỳ — dùng cho chế độ bài giảng. */
  questionsFor(subject, term) {
    return this.bank().filter((q) => q.subject === subject && (!term || q.term === term));
  },
};
