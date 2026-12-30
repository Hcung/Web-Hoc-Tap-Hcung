/*
  Hcung · Web Học Tập — máy chấm điểm tại chỗ

  Mọi thứ chạy trong trình duyệt: không server, không tài khoản, không gửi dữ liệu đi đâu.
  Tiến độ lưu trong localStorage của máy đang dùng.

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

  /**
   * Khoá lưu trữ, tách theo người dùng.
   *
   * Trên máy dùng chung của lớp, một khoá chung nghĩa là hai học sinh thấy điểm của nhau —
   * và bảng vinh danh cộng dồn công của người khác vào tên mình. Đăng nhập thì khoá có tên
   * người dùng; chưa đăng nhập thì dùng khoá cũ, để dữ liệu đã có không mất.
   */
  storageKey() {
    const who = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
    return who ? this.KEY + ':' + who.username : this.KEY;
  },

  load() {
    if (this.data) return this.data;
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(this.storageKey()) || 'null');
    } catch {
      raw = null;
    }
    this.data = raw && typeof raw === 'object' ? raw : this.blank();
    this.data.lessons = this.data.lessons || {};
    this.data.papers = this.data.papers || {};
    this.data.best = this.data.best || {};
    this.data.board = this.data.board || {};
    this.data.sprints = this.data.sprints || [];
    this.data.enDone = this.data.enDone || {};
    this.data.enToday = this.data.enToday || { day: '', points: 0 };
    this.data.points = Number(this.data.points) || 0;
    this.data.lastLogin = this.data.lastLogin || '';
    return this.data;
  },

  blank() {
    return {
      device: this.deviceId(),
      created: new Date().toISOString(),
      points: 0,
      lessons: {},   // "môn|chủ đề" -> ISO date
      papers: {},    // paper id -> { score, outOf10, ai, at, done }
      best: {},      // môn -> điểm cao nhất trên đề cơ bản, sau phạt
      board: {},     // môn -> điểm vinh danh
      sprints: [],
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
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(this.data));
    } catch (e) {
      if (!this.warned) {
        this.warned = true;
        console.warn('không lưu được tiến độ:', e.message);
      }
    }
  },

  deviceId() {
    /* hằng số nằm trong hàm: `Progress` phải dùng được cả khi tệp này bị nạp tách rời
       (test, hoặc một lần tách module sau này), không phụ thuộc biến top-level */
    let id = localStorage.getItem(this.DEVICE_KEY);
    if (!id) {
      const a = new Uint8Array(8);
      crypto.getRandomValues(a);
      id = 'dev_' + Array.from(a, (b) => b.toString(36)).join('').slice(0, 14);
      localStorage.setItem(this.DEVICE_KEY, id);
    }
    return id;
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
    if (p.papers[paperId] && p.papers[paperId].paid) return 0;
    const gain = this.masteryFromScore(outOf10);
    if (gain > 0) p.points = round2(p.points + gain);
    if (p.papers[paperId]) {
      p.papers[paperId].paid = true;
      p.papers[paperId].mastery = gain;
    }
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
  markWrong(question, subject, topic) {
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
    this.save();
  },

  /** Làm đúng lại một câu đã nằm trong sổ thì gỡ ra — sổ chỉ giữ câu còn yếu. */
  clearWrong(questionId, subject, topic) {
    if (!questionId) return;
    const p = this.load();
    const key = (subject || '') + '|' + (topic || '');
    const list = p.wrong && p.wrong[key];
    if (!Array.isArray(list)) return;
    const i = list.findIndex((x) => x.id === questionId);
    if (i < 0) return;
    list.splice(i, 1);
    if (!list.length) delete p.wrong[key];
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
  recordPaper(paperId, subject, tier, outOf10raw, ai) {
    const p = this.load();
    const outOf10 = ai ? round2(outOf10raw * 0.6) : round2(outOf10raw);

    /* Giữ các khoá đã có (`paid`, `mastery`) — ghi đè cả object từng làm mất cờ `paid`,
       nên mỗi lần làm lại cùng một đề được cộng mastery thêm lần nữa (QA #2). */
    p.papers[paperId] = {
      ...(p.papers[paperId] || {}),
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
      const papers = Object.keys(p.papers).length;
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
    const papers = Object.keys(p.papers).length;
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
    return 'ABCD'.includes(c) ? c : '';
  },

  marks(s) {
    return String(s || '')
      .split('')
      .map((c) => ({ 'Đ': 'Đ', 'đ': 'Đ', 'D': 'Đ', 'd': 'Đ', 'S': 'S', 's': 'S' }[c] || ''))
      .join('')
      .slice(0, 4);
  },

  /**
   * Chuẩn hoá câu trả lời ngắn.
   *
   * Bỏ ký hiệu không mang nghĩa: ≈ ± ~ và đơn vị đi kèm trong ngoặc. Đề thật viết đáp án
   * kiểu "≈ 9,8" hoặc "9,8 (m/s)", còn học sinh gõ "9,8" — nếu không bỏ thì câu đúng bị
   * chấm sai, và đó là lỗi tệ nhất mà một web học tập có thể mắc.
   */
  short(s) {
    return String(s || '')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[≈∼~]/g, '')
      .replace(/[±]/g, '')
      /*
       * Bỏ đơn vị trong ngoặc ở CUỐI chuỗi.
       *
       * Bản cũ chỉ bỏ ngoặc có chữ "đơn vị" — nên `9,8 (m/s²)` không khớp `9,8`, và học
       * sinh gõ đúng đáp án như đề viết lại bị chấm sai. Đề thật viết đơn vị trong ngoặc ở
       * đúng vị trí này; không có trường hợp nào ngoặc cuối lại là phần có nghĩa của đáp án.
       */
      .replace(/\s*\([^)]*\)\s*$/g, '')
      .replace(/,/g, '.')
      .toLowerCase()
      .replace(/\.+$/, '')
      .trim();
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

  check(type, expected, given) {
    const e = String(expected ?? '');
    const g = String(given ?? '');

    if (type === 'mcq') {
      const a = this.letter(g);
      return a !== '' && a === this.letter(e);
    }
    if (type === 'true_false') {
      const a = this.marks(g);
      /* "ĐSĐS" là bốn ký tự, không phải bốn byte: đếm bằng [...str] */
      return [...a].length === 4 && a === this.marks(e);
    }

    const a = this.short(g);
    const b = this.short(e);
    if (a === b) return true;

    /*
     * So sánh số có sai số — NHƯNG chỉ khi cả hai vế đều là số thuần.
     *
     * ## Lỗi cũ
     *
     * `parseFloat('10m')` trả `10`, nên học sinh gõ `10kg` hoặc `10%` cho đáp án `10` vẫn
     * được chấm đúng. Đo được: `10m`, `10kg`, `10%`, `9.8abc`, `5 con` đều qua. Với đề Vật
     * lí, `10` và `10m` là hai câu trả lời khác nhau về đơn vị — chấm đúng cả hai là dạy sai.
     *
     * ## Cách sửa
     *
     * Chỉ so số khi chuỗi đã chuẩn hoá là số thuần (cho phép dấu trừ và một dấu chấm thập
     * phân). Có chữ cái, phần trăm, hay đơn vị phía sau thì rơi xuống so chuỗi — và ở đó
     * `10kg` khác `10` nên bị chấm sai, đúng như mong đợi.
     *
     * Đơn vị trong ngoặc đã bị `short()` bỏ từ trước: `9,8 (m/s)` vẫn khớp `9,8`. Chỉ đơn vị
     * gõ liền không ngoặc mới bị tính là khác — và đó là chủ ý.
     */
    /*
     * So phần SỐ, rồi so ĐƠN VỊ nếu cả hai bên đều có.
     *
     * ## Ba lỗi phải tránh cùng lúc
     *
     * 1. `parseFloat` nuốt đơn vị: `10kg` từng được chấm đúng cho đáp án `10`. Sửa bằng
     *    cách chỉ so số khi chuỗi là số thuần — nhưng cách đó phá trường hợp thứ hai.
     * 2. Đáp án CÓ đơn vị gõ liền trong dữ liệu thật: `20%`, `28%`, `100 phút`, `60S`,
     *    `29,5%`. Học sinh gõ `20` cho đáp án `20%` là đúng — chặn nó là chấm oan.
     * 3. Hai đơn vị khác nhau thì phải sai: `100 phút` không nhận `100 giây`.
     *
     * ## Quy tắc
     *
     *     số khác nhau                        -> sai
     *     số giống, cả hai có đơn vị, khác     -> sai
     *     số giống, một bên không có đơn vị    -> đúng
     *     số giống, đơn vị giống               -> đúng
     *
     * Dòng thứ ba là chỗ chấp nhận có chủ đích: đề không ghi đơn vị thì không có căn cứ nào
     * để nói `10kg` sai khi đáp án là `10` — máy không biết đề hỏi khối lượng hay chiều dài.
     * Chỉ khi HAI BÊN cùng nêu đơn vị mà chúng khác nhau thì mới có bằng chứng để chấm sai.
     */
    const split = (s) => {
      const m = String(s).match(/^(-?\d+(?:\.\d+)?)\s*(.*)$/);
      return m ? { num: parseFloat(m[1]), unit: m[2].replace(/\s+/g, ' ').trim() } : null;
    };

    const pa = split(a);
    const pb = split(b);
    if (pa && pb) {
      const scale = Math.max(Math.abs(pa.num), Math.abs(pb.num), 1);
      if (Math.abs(pa.num - pb.num) / scale >= 0.005) return false;
      /*
       * Số khớp. Giờ xét đơn vị — hai chiều KHÔNG đối xứng:
       *
       *   đáp án có, bài làm không   → ĐÚNG.  Đề ghi `20%`, học sinh gõ `20` là đúng ý;
       *                                        bắt gõ lại ký hiệu là bắt đúng định dạng,
       *                                        không phải đúng kiến thức.
       *   đáp án không, bài làm có   → SAI.   Đáp án `10` nghĩa là đề không nêu đơn vị;
       *                                        học sinh thêm `kg` là tự bịa một chiều đo
       *                                        mà đề không hỏi. Trước đây `10kg` được
       *                                        chấm đúng cho `10`, và đó là lỗ hổng.
       *   cả hai có, khác nhau       → SAI.   `100 phút` không nhận `100 giây`.
       */
      if (!pb.unit && pa.unit) return false;
      if (pa.unit && pb.unit && pa.unit !== pb.unit) return false;
      return true;
    }

    return false;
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
