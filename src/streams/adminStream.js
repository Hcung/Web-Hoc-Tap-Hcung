import fs from "node:fs";
import path from "node:path";
import { readJsonBody, sendJson, sendText } from "../http/bodyParser.js";

/**
 * Toàn bộ API của bảng quản trị.
 *
 * Một tệp, theo khuôn `adminStream.js` của VuaLụi: các route cùng chia sẻ cách đọc trạng
 * thái, nên tách ra sẽ chỉ nhân bản phần khung. Mỗi khối dưới đây là một tài nguyên.
 */
export function createAdminStream({ state, docsDir, dataDir, feedbackDir, listFeedback, stats, tunnelPath, remote = null }) {
  return async function handleAdmin(req, res, pathname, url) {
    const name = pathname.slice("/api/admin/".length);

    /*
     * Lớp học giờ thuộc máy chủ tài khoản ở Render, không thuộc tệp `admin-state.json`.
     *
     * Bản cũ ghi lớp vào đây, và không ai đọc lại: web học tập hỏi `/api/quiz/auth/classes`
     * trên Render, còn máy này trả một danh sách khác. Hai danh sách cùng tồn tại nghĩa là
     * thầy tạo một lớp rồi học sinh không đăng ký được bằng mã đó — mà lỗi lại im lặng.
     *
     * Nên máy này chỉ chuyển tiếp. Ghi thì từ chối kèm lý do, vì ghi vào tệp cục bộ sẽ
     * đúng là cái lỗi im lặng đó, chỉ ở dạng tệ hơn: bảng quản trị báo thành công.
     */
    if (name === "classes" || name.startsWith("classes/")) {
      if (!remote || !remote.base) {
        sendJson(res, 503, {
          ok: false,
          error: "Chưa cấu hình địa chỉ máy chủ tài khoản. Đặt HCUNG_API hoặc sửa docs/config.js.",
        }, req);
        return;
      }

      if (name === "classes" && req.method === "GET") {
        try {
          /* Render gói miễn phí ngủ sau 15 phút; đánh thức mất 30–50 giây. Không có timeout
             thì `fetch` treo, và bảng quản trị nhà treo theo — người dùng thấy một tab quay
             mãi không có lý do. 8 giây rồi trả 504 kèm lời giải thích là hành vi đúng. */
          const r = await fetch(remote.base + "/api/quiz/auth/classes", {
            cache: "no-store",
            signal: AbortSignal.timeout(8000),
          });
          if (!r.ok) {
            /* 404 ở đây thường có nghĩa bản Render chưa có route tài khoản (chưa deploy).
               Đọc thân như JSON sẽ ném và biến một thông báo rõ thành một lỗi mơ hồ. */
            sendJson(res, 502, {
              ok: false,
              error: `Máy chủ tài khoản trả ${r.status} cho /api/quiz/auth/classes.`,
              remote: remote.base,
            }, req);
            return;
          }
          const data = await r.json();
          sendJson(res, 200, { rows: data.classes || [], remote: remote.base }, req);
        } catch (err) {
          const timedOut = err.name === "TimeoutError" || /abort/i.test(err.message || "");
          sendJson(res, timedOut ? 504 : 502, {
            ok: false,
            error: timedOut
              ? "Máy chủ tài khoản không trả lời trong 8 giây (Render có thể đang khởi động). Thử lại sau ~1 phút."
              : "Không gọi được máy chủ: " + err.message,
            remote: remote.base,
          }, req);
        }
        return;
      }

      sendJson(res, 409, {
        ok: false,
        error: "Lớp được tạo trên máy chủ tài khoản. Mở " + remote.base + "/admin, tab TÀI KHOẢN.",
      }, req);
      return;
    }

    /* ── tổng quan ── */
    if (name === "stats" && req.method === "GET") {
      sendJson(res, 200, await stats(), req);
      return;
    }

    /* ── nội dung: thông báo, bảo trì, địa chỉ tunnel ── */
    if (name === "content" && req.method === "GET") {
      sendJson(res, 200, state.read(), req);
      return;
    }
    if (name === "content" && req.method === "POST") {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message }, req);
        return;
      }
      sendJson(res, 200, { ok: true, ...(await state.write(body)) }, req);
      return;
    }

    /* ── địa chỉ tunnel: ghi thẳng vào docs/config.js ── */
    if (name === "tunnel" && req.method === "GET") {
      let current = "";
      try {
        const raw = fs.readFileSync(tunnelPath, "utf8");
        const m = raw.match(/HCUNG_ADMIN\s*=\s*['"]([^'"]*)['"]/);
        if (m) current = m[1];
      } catch {
        /* chưa có tệp */
      }
      sendJson(res, 200, { url: current }, req);
      return;
    }
    if (name === "tunnel" && req.method === "POST") {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message }, req);
        return;
      }
      const value = String(body.url || "").trim().replace(/\/+$/, "");
      if (value && !/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(value)) {
        sendJson(res, 400, { ok: false, error: "địa chỉ phải dạng https://ten-mien" }, req);
        return;
      }
      let raw = "";
      try {
        raw = fs.readFileSync(tunnelPath, "utf8");
      } catch {
        /* tạo mới bên dưới */
      }
      const line = `window.HCUNG_ADMIN = '${value}';`;
      if (/window\.HCUNG_ADMIN\s*=\s*['"][^'"]*['"];/.test(raw)) {
        raw = raw.replace(/window\.HCUNG_ADMIN\s*=\s*['"][^'"]*['"];/, line);
      } else {
        raw = (raw.trim() ? raw.trimEnd() + "\n" : "") + line + "\n";
      }
      fs.writeFileSync(tunnelPath, raw, "utf8");
      sendJson(res, 200, {
        ok: true,
        url: value,
        note: value
          ? "đã ghi vào docs/config.js — chạy run.bat push để đẩy lên GitHub"
          : "đã xoá địa chỉ — web công khai chạy hoàn toàn tĩnh",
      }, req);
      return;
    }

    /* ── góp ý ── */
    if (name === "feedback" && req.method === "GET") {
      sendJson(res, 200, { rows: await listFeedback(), folder: feedbackDir }, req);
      return;
    }
    if (name === "feedback-file" && req.method === "GET") {
      const { serveFeedbackFile } = await import("./feedbackStream.js");
      await serveFeedbackFile(feedbackDir, url.searchParams.get("name"), res);
      return;
    }

    /* ── lớp: chuyển tiếp lên máy chủ tài khoản (xem khối đầu tệp) ── */
    if (name === "classes" && req.method === "GET") {
      const s = state.read();
      const rows = Object.values(s.classes || {}).sort((a, b) => a.code.localeCompare(b.code));
      sendJson(res, 200, { rows }, req);
      return;
    }
    if (name === "classes" && req.method === "POST") {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message }, req);
        return;
      }
      const code = String(body.code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      const label = String(body.name || "").trim();

      if (code.length < 4 || code.length > 8) {
        sendJson(res, 400, { ok: false, error: "mã lớp 4–8 ký tự, chữ và số" }, req);
        return;
      }
      const s = state.read();
      s.classes = s.classes || {};
      if (s.classes[code]) {
        sendJson(res, 400, { ok: false, error: "mã lớp đã tồn tại" }, req);
        return;
      }
      s.classes[code] = { code, name: label || `Lớp ${code}`, created: new Date().toISOString() };
      await state.write({ classes: s.classes });
      sendJson(res, 200, { ok: true, class: s.classes[code] }, req);
      return;
    }
    if (name.startsWith("classes/") && req.method === "DELETE") {
      const code = decodeURIComponent(name.slice("classes/".length)).toUpperCase();
      const s = state.read();
      s.classes = s.classes || {};
      if (!s.classes[code]) {
        sendJson(res, 404, { ok: false, error: "không có lớp này" }, req);
        return;
      }
      delete s.classes[code];
      await state.write({ classes: s.classes });
      sendJson(res, 200, { ok: true }, req);
      return;
    }

    /* ── công cụ ── */
    if (name === "export" && req.method === "POST") {
      sendJson(res, 200, { output: "chạy run.bat export trên máy để xuất lại dữ liệu" }, req);
      return;
    }
    if (name === "check-data" && req.method === "POST") {
      const s = await stats();
      const problems = [];
      if (!s.bank) problems.push("bank.js rỗng hoặc thiếu");
      if (!s.papers) problems.push("exam-index.js rỗng hoặc thiếu");
      if (!s.vocab) problems.push("vocab.js rỗng hoặc thiếu");
      if (!s.grammar) problems.push("grammar.js rỗng hoặc thiếu");
      const output = problems.length
        ? "Có vấn đề:\n- " + problems.join("\n- ")
        : `OK\ncâu luyện tập: ${s.bank}\nđề: ${s.papers} (${s.examQuestions} câu, `
          + `${s.basic} cơ bản / ${s.advanced} nâng cao)\ntừ vựng: ${s.vocab}\n`
          + `ngữ pháp: ${s.grammar}\ntổng dung lượng: ${s.sizeMB} MB`;
      sendJson(res, 200, { output }, req);
      return;
    }
    if (name === "open-docs" && req.method === "POST") {
      const { spawn } = await import("node:child_process");
      spawn("explorer", [docsDir], { detached: true, shell: true }).unref();
      sendJson(res, 200, { output: "đã mở thư mục docs" }, req);
      return;
    }
    if (name === "open-feedback" && req.method === "POST") {
      const { spawn } = await import("node:child_process");
      fs.mkdirSync(feedbackDir, { recursive: true });
      spawn("explorer", [feedbackDir], { detached: true, shell: true }).unref();
      sendJson(res, 200, { output: "đã mở thư mục góp ý" }, req);
      return;
    }

    sendJson(res, 404, { ok: false, error: "không có api này" }, req);
  };
}
