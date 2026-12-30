/*
  Hcung · Web Học Tập — tầng dữ liệu

  Toàn bộ dữ liệu nằm trong các tệp .js nạp bằng thẻ <script>, đúng cách web Vật lí 12
  đang chạy. Nhờ vậy trang mở được từ GitHub Pages hoặc từ file:// mà không cần server.

  Ba nhóm dữ liệu:
    window.BANK          1.095 câu luyện tập (nạp sẵn)
    window.VOCAB        1.969 từ A2–C2   (nạp sẵn)
    window.GRAMMAR        806 câu ngữ pháp (nạp sẵn)
    window.EXAM_INDEX     376 đề, chỉ metadata (nạp sẵn)
    window.EXAM_PART      câu hỏi của một môn, nạp khi cần

  EXAM_PART bị ghi đè mỗi lần nạp một môn mới, nên chỉ giữ một môn trong RAM. Môn Hoá
  nặng 4,1 MB; giữ cả bốn môn là 7 MB vô ích nếu người học chỉ làm một môn.
*/
'use strict';

const Data = {
  bank: () => window.BANK || [],
  vocab: () => window.VOCAB || [],
  grammar: () => window.GRAMMAR || [],
  index: () => window.EXAM_INDEX || [],
  loaded: Object.create(null),

  /**
   * Nạp câu hỏi của một môn. Gọi lại nhiều lần chỉ tải một lần.
   * Trả về mảng paper đầy đủ, hoặc [] nếu môn đó không có đề.
   */
  async loadPapers(subject) {
    if (this.loaded[subject]) return window.EXAM_PART || [];
    const valid = { hoa: 1, sinh: 1, toan: 1, vatly: 1 };
    if (!valid[subject]) return [];

    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'data/exam-' + subject + '.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('không tải được đề môn ' + subject));
      document.head.appendChild(s);
    });
    this.loaded[subject] = true;
    return window.EXAM_PART || [];
  },

  /** Câu hỏi theo id, tra trong ngân hàng luyện tập. */
  question(id) {
    return this.bank().find((q) => q.id === id) || null;
  },

  /** Đề theo id, chỉ tra được khi môn của nó đã nạp. */
  paper(id) {
    const meta = this.index().find((p) => p.id === id);
    if (!meta) return null;
    const full = (window.EXAM_PART || []).find((p) => p.id === id);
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
