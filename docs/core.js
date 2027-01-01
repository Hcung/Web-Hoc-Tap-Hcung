/*
  Hcung · Web Học Tập — máy chấm điểm tại chỗ

  Chấm trong trình duyệt, lưu tiến độ theo tài khoản. Việc đồng bộ điểm do ServerSync đảm nhiệm.

  Bốn thứ được tính ở đây:

    mastery     làm đề / đấu trường: điểm/10 × 1 (= % của 10đ, vd 6,5/10 → +0,65đ)
                bài luyện 1 câu: +0,20 khi trả lời đúng, 0,00 khi sai
    đăng nhập   + random 0,01–0,5 mỗi ngày
    vinh danh   điểm mastery tích theo môn, dùng cho bảng xếp hạng
    lộ trình    đề nâng cao mở khi một đề cơ bản đạt >= 8,5/10

  `localStorage` trả về chuỗi, nên mọi chỗ đọc đều parse và mọi chỗ ghi đều làm tròn
  hai chữ số. Đó là nguồn lỗi số một của kiểu lưu này.
*/
'use strict';


const Progress = {
  data: null,

  /* Khoá lưu trữ nằm trong object: `Progress` phải chạy được cả khi tệp này bị nạp tách
     rời. Trước đây hai hằng số ở phạm vi tệp, nên nạp riêng `Progress` là mọi lần lưu
     đều ném lỗi và im lặng mất điểm của người học. */
  KEY: 'hcung_progress_v2',
  DEVICE_KEY: 'hcung_device_v1',

  // Giữ khoá cũ cho tài khoản trên máy, tách tài khoản máy chủ trùng tên.
  storageKey() {
    const who = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
    return who ? this.KEY + (who.server ? ':server:' : ':') + who.username : this.KEY;
  },

  load() {
    const key = this.storageKey();
    if (this.data && this.owner === key) return this.data;
    this.owner = key;
    let raw;
    try {
      let value = localStorage.getItem(key);
      const serverPrefix = this.KEY + ':server:';
      if (!value && key.startsWith(serverPrefix) && typeof Accounts.hasLocalUser === 'function') {
        // Không đoán chủ của dữ liệu cũ nếu trên máy có tài khoản cùng tên.
        const username = key.slice(serverPrefix.length);
        const legacy = this.KEY + ':' + username;
        if (Accounts.hasLocalUser(username) === false) {
          value = localStorage.getItem(legacy);
          if (value) {
            // Parse trước khi di trú: vẫn giữ được lịch sử trong phiên nếu hết chỗ.
            raw = JSON.parse(value);
            localStorage.setItem(key, value);
            localStorage.removeItem(legacy);
          }
        }
      }
      raw ??= JSON.parse(value || 'null');
    } catch { /* Không có bộ nhớ trình duyệt: vẫn cho làm bài trong phiên này. */ }
    const record = (v) => v && typeof v === 'object' && !Array.isArray(v);
    const p = this.data = record(raw) ? raw : this.blank();
    for (const name of ['lessons', 'papers', 'best', 'board', 'enDone', 'wrong']) {
      if (!record(p[name])) p[name] = {};
    }
    if (!Array.isArray(p.sprints)) p.sprints = [];
    if (!record(p.enToday)) p.enToday = { day: '', points: 0 };
    p.points = Number.isFinite(Number(p.points)) ? Number(p.points) : 0;
    p.lastLogin = p.lastLogin || '';
    // Lịch sử trước đây chỉ ghi id đề, không ghi môn.
    const index = typeof Data !== 'undefined' ? Data.index() : [];
    for (const [id, entry] of Object.entries(p.papers)) {
      if (!record(entry)) { delete p.papers[id]; continue; }
      if (!entry.subject) entry.subject = /^gen-([a-z]+)-/.exec(id)?.[1] || index.find((x) => x.id === id)?.subject;
      entry.score = Number.isFinite(Number(entry.score)) ? Number(entry.score) : 0;
    }
    return p;
  },

  blank() {
    return {
      device: this.deviceId(),
      created: new Date().toISOString(),
      points: 0,
      lessons: {},   // "môn|chủ đề" -> ISO date
      papers: {},    // paper id -> { subject, tier, title, score, raw, ai, at, done, paid, mastery }
      best: {},      // môn -> điểm cao nhất trên đề cơ bản, sau phạt
      board: {},     // môn -> điểm vinh danh
      sprints: [],
      wrong: {},
      lastLogin: '',
      /* Tiếng Anh: câu nào đã được tính điểm (chống cộng trùng) và điểm đã nhận hôm nay
         (chống cày). Hai khoá này phải có mặt trong `blank()` chứ không chỉ được tạo
         lười ở chỗ dùng — nếu không, một tài khoản mới mở tab Tiếng Anh lần đầu sẽ
         ghi thêm khoá vào dữ liệu đã lưu và lần đọc sau có hình dạng khác lần đầu. */
      enDone: {},
      enToday: { day: '', points: 0 },
    };
  },

  save() {
    if (!this.data || this.owner !== this.storageKey()) return false;
    try {
      localStorage.setItem(this.owner, JSON.stringify(this.data));
      return true;
    } catch (e) {
      if (!this.warned) {
        this.warned = true;
        console.warn('không lưu được tiến độ:', e.message);
        if (typeof toast === 'function') toast('Không thể lưu tiến độ trên máy này. Hãy kiểm tra bộ nhớ trình duyệt.', 'bad');
      }
      return false;
    }
  },

  deviceId() {
    try {
      const saved = localStorage.getItem(this.DEVICE_KEY);
      if (saved) return saved;
      const a = crypto.getRandomValues(new Uint8Array(8));
      const id = 'dev_' + Array.from(a, (b) => b.toString(36)).join('').slice(0, 14);
      localStorage.setItem(this.DEVICE_KEY, id);
      return id;
    } catch { return ''; }
  },

  lessonDone(subject, topic) {
    return !!this.load().lessons[subject + '|' + topic];
  },

  /** Quy đổi điểm thang 10 sang điểm mastery: 6,5/10 (65%) → +0,65. */
  masteryFromScore(outOf10) {
    const s = Number(outOf10);
    if (!Number.isFinite(s) || s <= 0) return 0;
    return round2(Math.min(10, s) / 10);
  },

  /** +0,20 cho một bài luyện 1 câu khi trả lời đúng (một lần duy nhất); sai thì 0. */
  finishLesson(subject, topic, correct = true) {
    if (!correct) return 0;
    const p = this.load();
    const k = subject + '|' + topic;
    if (p.lessons[k]) return 0;
    p.lessons[k] = new Date().toISOString();
    p.points = round2(p.points + 0.2);
    this.save();
    return 0.2;
  },

  /**
   * Cộng điểm mastery cho một đề (một lần duy nhất):
   * làm được bao nhiêu % của 10đ thì cộng tương ứng, ví dụ 6,5/10 (65%) → +0,65.
   */
  finishPaper(paperId, outOf10) {
    const p = this.load();
    if (!paperId || p.papers[paperId]?.paid) return 0;
    const gain = this.masteryFromScore(outOf10);
    if (gain > 0) p.points = round2(p.points + gain);
    const entry = p.papers[paperId] ||= { score: round2(outOf10), done: true, at: new Date().toISOString() };
    entry.paid = true;
    entry.mastery = gain;
    this.save();
    return gain;
  },

  /** Cộng điểm mastery cho một lượt đấu trường theo % đúng trên thang 10. */
  finishSprint(outOf10) {
    const p = this.load();
    const gain = this.masteryFromScore(outOf10);
    if (gain > 0) p.points = round2(p.points + gain);
    this.save();
    return gain;
  },

  /* ───────────────────────────────────────── sổ câu làm sai */

  /**
   * Ghi một câu làm sai vào sổ.
   *
   * Khoá theo `subject|topic`, không theo đề: cùng chủ đề có nhiều đề, câu sai ở đề nào
   * cũng là câu sai của chủ đề đó. `tries` đếm số lần sai để câu sai nhiều lần nổi lên
   * đầu danh sách ôn.
   */
  markWrong(question, subject, topic, defer = false) {
    if (!question || !question.id) return;
    const p = this.load();
    if (!p.wrong || typeof p.wrong !== 'object') p.wrong = {};

    const key = (subject || '') + '|' + (topic || '');
    const list = Array.isArray(p.wrong[key]) ? p.wrong[key] : [];
    const found = list.find((x) => x.id === question.id);
    if (found) {
      found.tries = (Number(found.tries) || 1) + 1;
      found.at = Date.now();
    } else {
      list.push({
        id: question.id,
        at: Date.now(),
        tries: 1,
        stem: String(question.stem || '').slice(0, 160),
      });
    }
    p.wrong[key] = list;
    if (!defer) this.save();
  },

  /** Làm đúng lại một câu đã nằm trong sổ thì gỡ ra — sổ chỉ giữ câu còn yếu. */
  clearWrong(questionId, subject, topic, defer = false) {
    if (!questionId) return;
    const p = this.load();
    const key = (subject || '') + '|' + (topic || '');
    const list = p.wrong && p.wrong[key];
    if (!Array.isArray(list)) return;
    const i = list.findIndex((x) => x.id === questionId);
    if (i < 0) return;
    list.splice(i, 1);
    if (!list.length) delete p.wrong[key];
    if (!defer) this.save();
  },

  // Chỉ câu từ ngân hàng có thể mở lại ở màn ôn tập. Ghi cả lượt một lần.
  reviewAnswers(detail) {
    for (const { q, ok, complete } of detail) {
      if (!complete || !q.subject || !q.topic) continue;
      if (ok) this.clearWrong(q.id, q.subject, q.topic, true);
      else this.markWrong(q, q.subject, q.topic, true);
    }
    this.save();
  },

  /** Câu sai sắp theo số lần sai rồi tới lần sai gần nhất. `key` rỗng thì gộp mọi chủ đề. */
  wrongList(key) {
    const p = this.load();
    const w = p.wrong || {};
    const keys = key ? [key] : Object.keys(w);
    const out = [];
    keys.forEach((k) => {
      (Array.isArray(w[k]) ? w[k] : []).forEach((x) => {
        const [subject, topic] = k.split('|');
        out.push({ ...x, subject, topic, key: k });
      });
    });
    return out.sort((a, b) => (b.tries || 1) - (a.tries || 1) || (b.at || 0) - (a.at || 0));
  },

  /** Đếm câu sai, dùng cho nhãn trên nút. */
  wrongCount(key) {
    return this.wrongList(key).length;
  },

  /**
   * Thưởng đăng nhập: mỗi **tài khoản** một lần mỗi ngày, không phải mỗi máy.
   *
   * ## Lỗi cũ
   *
   * `p.lastLogin` nằm trong localStorage — mỗi trình duyệt một bản. Đăng nhập PC nhận
   * +0,06, mở điện thoại thì `lastLogin` ở đó vẫn là hôm qua, nên lại được +0,06. Cùng một
   * người, cùng một ngày, hai lần cộng.
   *
   * ## Cách sửa
   *
   * Khoá chống trùng phải theo **tài khoản**, và phải nằm ở nơi mọi thiết bị đọc chung.
   * - Đang online: máy chủ giữ `last_bonus_day` trong bảng tài khoản, cộng vào `points`
   *   của tài khoản. Client chỉ hiện số máy chủ trả về.
   * - Offline: khoá là `bonusDay` trong hồ sơ, nhưng khoá theo tên tài khoản chứ không
   *   theo máy — `bonusDay: { [username]: '2026-12-30' }`.
   *
   * Trả về số điểm vừa cộng, hoặc 0 nếu hôm nay đã nhận.
   */
  loginBonus() {
    /* Biến này bị xoá nhầm ở a74dbe4 trong khi ba chỗ bên dưới vẫn dùng `me`,
       nên hàm ném ReferenceError ở dòng đầu tiên và `enterSite()` không bao giờ chạy.
       Không có nó thì đăng nhập xong là màn hình trắng. */
    const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
    /* Đang online: máy chủ quyết định. Gọi ở đây chỉ để đồng bộ con số hiển thị;
       phần cộng thật nằm trong `handleLogin` của máy chủ. */
    if (me && me.server) return 0;

    const p = this.load();
    const today = new Date().toISOString().slice(0, 10);
    const who = me ? me.username : '@may-nay';

    if (!p.bonusDay || typeof p.bonusDay !== 'object') p.bonusDay = {};
    if (p.bonusDay[who] === today) return 0;

    const amount = round2(0.01 + Math.random() * 0.49);
    p.points = round2(p.points + amount);
    p.bonusDay[who] = today;
    p.lastLogin = today;          // giữ lại cho bản cũ đọc được
    this.save();
    return amount;
  },

  /**
   * Ghi kết quả một đề.
   *
   * Điểm sau phạt là con số được lưu và được dùng để mở khoá, nên một lượt có AI không
   * thể mở đề nâng cao dù điểm thô đủ 8,5.
   */
  recordPaper(paperId, subject, tier, outOf10raw, ai, title) {
    const p = this.load();
    const outOf10 = ai ? round2(outOf10raw * 0.6) : round2(outOf10raw);

    /* Giữ các khoá đã có (`paid`, `mastery`) — ghi đè cả object từng làm mất cờ `paid`,
       nên mỗi lần làm lại cùng một đề được cộng mastery thêm lần nữa (QA #2). */
    p.papers[paperId] = {
      ...(p.papers[paperId] || {}),
      subject, tier, title,
      score: outOf10,
      raw: round2(outOf10raw),
      ai: !!ai,
      at: new Date().toISOString(),
      done: true,
    };

    if (tier === 'basic') {
      p.best[subject] = Math.max(Number(p.best[subject]) || 0, outOf10);
    }
    this.save();
    return { outOf10, deducted: round2(outOf10raw - outOf10) };
  },

  /**
   * Điểm vinh danh / mastery cho một lượt làm bài.
   *
   * Quy tắc mới: đúng bằng điểm trên thang 10 chia 10 (% của 10đ), ví dụ 6,5/10 → +0,65.
   */
  addBoardPoints(subject, outOf10) {
    const p = this.load();
    const gain = this.masteryFromScore(outOf10);
    if (gain <= 0) return 0;
    p.board[subject] = round2((Number(p.board[subject]) || 0) + gain);
    this.save();
    return gain;
  },

  /** Bảng vinh danh: các môn, sắp theo điểm. */
  board() {
    const p = this.load();
    const rows = [];
    for (const [subject, points] of Object.entries(p.board)) {
      if (!points) continue;
      const papers = Object.values(p.papers).filter((x) => x.subject === subject).length;
      rows.push({
        subject,
        points: round2(points),
        best: round2(Number(p.best[subject]) || 0),
        papers,
        me: true,
      });
    }
    return rows.sort((a, b) => b.points - a.points);
  },

  /** Trạng thái lộ trình của một môn. */
  state(subject) {
    const p = this.load();
    const lessons = subject
      ? Object.keys(p.lessons).filter((k) => k.startsWith(subject + '|')).length
      : Object.keys(p.lessons).length;
    const papers = subject
      ? Object.values(p.papers).filter((x) => x.subject === subject).length
      : Object.keys(p.papers).length;
    const best = round2(Number(p.best[subject]) || 0);
    return {
      points: round2(p.points),
      lessons,
      papers,
      best,
      advancedOpen: best >= 8.5,
      need: best >= 8.5 ? 0 : round2(8.5 - best),
    };
  },

  reset() {
    this.owner = this.storageKey();
    if (typeof ExamDraft !== 'undefined') ExamDraft.clear();
    this.data = this.blank();
    this.save();
  },
};

function round2(x) {
  return Math.round((Number(x) + Number.EPSILON) * 100) / 100;
}

/* ─────────────────────────────────────────────── chấm đáp án */

/**
 * So khớp đáp án, cùng quy tắc với bản Rust cũ:
 *   mcq          chữ cái đầu, không phân biệt hoa thường
 *   true_false   bốn dấu Đ/S, bỏ qua dấu ngăn
 *   short_answer bỏ khoảng trắng, dấu phẩy = dấu chấm, chịu sai số 0,5%
 */
const Grade = {
  letter(s) {
    const t = String(s || '').trim().replace(/^[^A-Za-z0-9]+/, '');
    const c = (t[0] || '').toUpperCase();
    return 'ABCDE'.includes(c) ? c : '';
  },

  marks(s) {
    return String(s || '')
      .split('')
      .map((c) => ({ 'Đ': 'Đ', 'đ': 'Đ', 'D': 'Đ', 'd': 'Đ', 'S': 'S', 's': 'S' }[c] || ''))
      .join('');
  },

  // Không xoá ngoặc cuối trong công thức hoá học hay danh sách (1), (2), (6).
  short(s) {
    return String(s ?? '').trim().replace(/\s+/g, ' ')
      .replace(/^[≈∼~±]\s*/, '').replace(/−/g, '-')
      .replace(/,/g, '.').toLowerCase().replace(/\.+$/, '').trim();
  },

  // Không coi đuôi của 1/4, 10^8, 1:1 hay 2,4,5,6 là đơn vị của số đầu.
  quantity(text) {
    const m = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)\s*(.*)$/.exec(text);
    if (!m || !Number.isFinite(Number(m[1]))) return null;
    const unit = m[2].replace(/^\(([^()]+)\)$/, '$1').trim();
    if (unit && !/^(?:[%‰]|triệu tấn|[\p{L}°µ]+[²³]?(?:\/[\p{L}µ]+[²³]?)?)$/u.test(unit)) return null;
    return { num: Number(m[1]), unit };
  },

  /**
   * So khớp ở mức CÂU — dùng cho câu viết lại (transform).
   *
   * ## Vì sao không dùng `check()`
   *
   * `check()` so chuỗi sau khi bỏ khoảng trắng và dấu chấm cuối. Với một câu dài, học sinh
   * viết đúng từ nhưng đặt dấu phẩy ở chỗ khác — hoặc không đặt — là bị chấm sai. Với câu
   * "If we plant more trees, the air will be cleaner." thì cách viết không dấu phẩy vẫn
   * đúng ngữ pháp, nhưng `check()` từ chối. Đó là lỗi chấm, không phải lỗi học sinh.
   *
   * ## Quy tắc
   *
   *   - bỏ MỌI dấu câu hai bên (phẩy, chấm, chấm than, chấm hỏi, nháy, gạch nối)
   *   - gộp khoảng trắng, viết thường
   *
   * Sau khi bỏ dấu, hai câu chỉ khớp khi **đúng từng từ và đúng thứ tự** — vẫn nghiêm, chỉ
   * không phạt vì cách đặt dấu. Viết lại câu là bài về cấu trúc, không phải về dấu phẩy.
   */
  sentence(expected, given) {
    const norm = (s) => String(s || '')
      .toLowerCase()
      .replace(/[’‘`´]/g, "'")
      .replace(/[.,!?;:"“”()\[\]\-–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const a = norm(given);
    const b = norm(expected);
    if (!a || !b) return false;
    return a === b;
  },

  answered(q, given) {
    const text = String(given ?? '').trim();
    if (q.type === 'true_false') return !text.includes('?') && this.marks(text).length === 4;
    if (q.type === 'mcq') return !!text && Object.hasOwn(q.options || {}, this.letter(text));
    return text.length > 0;
  },

  // Lượt đấu và đề thi dùng chung trọng số, mẫu số và cách đếm câu đã trả lời.
  paper(questions, answers) {
    let score = 0, max = 0, correct = 0, answered = 0;
    const detail = questions.map((q) => {
      const given = answers[q.id] ?? '';
      const complete = this.answered(q, given);
      const ok = complete && this.matchesQuestion(q, given);
      const weight = q.type === 'true_false' ? 1 : q.type === 'short_answer' ? 0.75 : 0.5;
      max += weight;
      if (complete) answered += 1;
      if (ok) { score += weight; correct += 1; }
      return { q, given, ok, complete };
    });
    return { raw: max ? score / max * 10 : 0, correct, answered, detail };
  },

  matchesQuestion(q, given) {
    if (q.type !== 'short_answer' || !q.revision) return this.check(q.type, q.answer, given);
    const candidates = [q.answer, ...(q.acceptedAnswers || [])];
    const value = this.short(given);
    if (!value) return false;
    return candidates.some(candidate => {
      if (!Number.isFinite(q.tolerance)) return this.check(q.type, candidate, given);
      if (this.short(candidate) === value) return true;
      const actual = this.quantity(value), expected = this.quantity(this.short(candidate));
      return !!(actual && expected && (!actual.unit || actual.unit === expected.unit)
        && Math.abs(actual.num - expected.num) <= q.tolerance + Number.EPSILON);
    });
  },

  check(type, expected, given) {
    if (type === 'mcq') {
      const answer = this.letter(given);
      return !!answer && answer === this.letter(expected);
    }
    if (type === 'true_false') {
      const marks = this.marks(given);
      return marks.length === 4 && marks === this.marks(expected);
    }
    const a = this.short(given), b = this.short(expected);
    if (!a || !b) return false;
    if (a === b) return true;
    const input = this.quantity(a), target = this.quantity(b);
    if (!input || !target || (input.unit && input.unit !== target.unit)) return false;
    // Có thể bỏ đơn vị ghi sẵn ở đáp án, nhưng không tự thêm hoặc đổi đơn vị.
    return input.num === target.num || Math.abs(input.num - target.num) < Math.abs(target.num) * 0.005;
  },
};

/* Chỉ lưu mã câu, hoán vị và bài làm. Nội dung, hình và đáp án luôn lấy lại từ
   bộ đề gốc, không chèn HTML lấy từ localStorage vào trang. */
const ExamDraft = {
  key() { return Progress.storageKey() + ':exam-draft-v1'; },

  read() {
    try {
      const d = JSON.parse(localStorage.getItem(this.key()) || 'null');
      if (!d || typeof d.id !== 'string' || !d.id || typeof d.title !== 'string'
          || typeof d.subject !== 'string' || !['basic', 'advanced'].includes(d.stage)
          || !['hk1', 'hk2', 'tonghop', 'tn', 'library'].includes(d.track)
          || !Number.isFinite(d.updated) || !Number.isFinite(d.started)
          || !Array.isArray(d.ids) || !d.ids.length || d.ids.length !== d.total
          || new Set(d.ids).size !== d.total || !d.ids.every((id) => typeof id === 'string')
          || (d.currentIndex != null && (!Number.isInteger(d.currentIndex) || d.currentIndex < 0 || d.currentIndex >= d.total))
          || !Number.isInteger(d.answered) || d.answered < 0 || d.answered > d.total
          || !d.answers || typeof d.answers !== 'object' || Array.isArray(d.answers)
          || (d.generated && (!Array.isArray(d.orders) || d.orders.length !== d.total
            || !d.orders.every((order) => typeof order === 'string')))) return null;
      return d;
    } catch { return null; }
  },

  save(exam, replace = false) {
    if (!exam || exam.owner !== Progress.storageKey()) return false;
    const { paper, answers, started, track } = exam;
    const current = this.read();
    // Một tab cũ không được ghi đè đề mới hoặc khôi phục đề đã nộp ở tab khác.
    if (!replace && (current ? current.started !== started || current.id !== paper.id : exam.saved)) return false;
    const { hidden, paste, copy, automation } = Proctor.signals;
    const draft = {
      id: paper.id, title: paper.title, subject: paper.subject, track, stage: paper.tier,
      started, updated: Date.now(), answers, generated: !!paper.generated, currentIndex: exam.index ?? 0,
      ids: paper.questions.map((q) => q.id),
      editions: paper.questions.some(q=>q.edition) ? paper.questions.map(q=>q.edition || 0) : undefined,
      orders: paper.generated ? paper.questions.map((q) => q.optionOrder || '') : undefined,
      total: paper.questions.length,
      answered: paper.questions.filter((q) => Grade.answered(q, answers[q.id])).length,
      signals: { hidden, paste, copy, automation },
    };
    try {
      localStorage.setItem(this.key(), JSON.stringify(draft));
      exam.saved = true;
      return true;
    } catch { return false; }
  },

  clear(attempt) {
    if (attempt) {
      const current = this.read();
      if (!current || current.id !== attempt.id || current.started !== attempt.started) return false;
    }
    try { localStorage.removeItem(this.key()); return true; } catch { return false; }
  },
};

/* ─────────────────────────────────────────────── giám sát */

/**
 * Tín hiệu giám sát, chạy ngầm. Không chặn ai; chỉ tạo cờ để bước chấm trừ 40%.
 *
 * Ngưỡng đặt cao có chủ đích: không có server để đối chiếu, nên chỉ những dấu hiệu rõ
 * ràng mới bị tính — paste đáp án nhiều lần, hoặc rời tab quá nhiều, hoặc trình duyệt tự
 * động hoá. Rời tab một hai lần là chuyện bình thường, không phạt.
 */
const Proctor = {
  signals: { hidden: 0, paste: 0, copy: 0, automation: false },

  start() {
    this.signals.automation = !!navigator.webdriver;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.signals.hidden += 1;
    });
    document.addEventListener('paste', () => { this.signals.paste += 1; });
    document.addEventListener('copy', () => { this.signals.copy += 1; });
  },

  reset() {
    this.signals.automation = typeof navigator !== 'undefined' && !!navigator.webdriver;
    this.signals.hidden = 0;
    this.signals.paste = 0;
    this.signals.copy = 0;
  },

  flagged() {
    const s = this.signals;
    return s.automation || s.paste >= 2 || s.hidden >= 4;
  },

  reason() {
    const s = this.signals;
    const out = [];
    if (s.automation) out.push('trình duyệt tự động hoá');
    if (s.paste >= 2) out.push('dán đáp án ' + s.paste + ' lần');
    if (s.hidden >= 4) out.push('rời tab ' + s.hidden + ' lần');
    return out.join(' · ');
  },
};
