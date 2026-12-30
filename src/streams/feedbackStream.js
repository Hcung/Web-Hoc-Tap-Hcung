import fsp from "node:fs/promises";
import path from "node:path";
import { readJsonBody, sendJson, sendText } from "../http/bodyParser.js";

/**
 * Nhận góp ý và báo lỗi từ trang công khai.
 *
 * Mỗi báo cáo là một cặp tệp trong `admin-data/feedback/`:
 *
 *     2026-12-30T10-53-11_gopy.json     nội dung
 *     2026-12-30T10-53-11_gopy-1.png    ảnh đính kèm
 *
 * Cặp cùng tiền tố nên chép cả hai ra ngoài là gửi được cho người khác, không cần mở gì.
 *
 * Tên tệp do người gửi đặt: chỉ giữ phần mở rộng, không giữ tên gốc. Đó là chỗ duy nhất
 * một đường dẫn lạ có thể lọt vào thư mục, nên nó bị bỏ hẳn.
 */
export function createFeedbackStream({ feedbackDir }) {
  return async function handleFeedback(req, res) {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message }, req);
      return;
    }

    const text = String(body.text || "").trim();
    if (text.length < 8) return sendJson(res, 400, { ok: false, error: "nội dung quá ngắn" }, req);
    if (text.length > 4000) return sendJson(res, 400, { ok: false, error: "nội dung quá dài" }, req);

    const files = Array.isArray(body.files) ? body.files : [];
    if (files.length > 5) return sendJson(res, 400, { ok: false, error: "tối đa 5 tệp" }, req);

    let total = 0;
    for (const f of files) total += String(f.data || "").length * 0.75;
    if (total > 4 * 1024 * 1024) return sendJson(res, 400, { ok: false, error: "tệp quá lớn" }, req);

    await fsp.mkdir(feedbackDir, { recursive: true });

    const kind = body.kind === "baoloi" ? "baoloi" : "gopy";
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const base = `${stamp}_${kind}`;

    const record = {
      id: base,
      kind,
      text,
      severity: body.severity || "",
      env: body.env || "",
      page: body.page || "",
      at: body.at || new Date().toISOString(),
      files: [],
    };

    for (let i = 0; i < files.length; i += 1) {
      const f = files[i];
      const name = String(f.name || "tep");
      const ext = (name.match(/\.[A-Za-z0-9]{1,5}$/) || [""])[0].toLowerCase();
      const type = String(f.type || "application/octet-stream");
      const safeExt = /^\.(png|jpe?g|gif|webp|pdf|txt)$/.test(ext) ? ext : ".bin";
      const onDisk = `${base}-${i + 1}${safeExt}`;
      try {
        await fsp.writeFile(path.join(feedbackDir, onDisk), Buffer.from(String(f.data || ""), "base64"));
        record.files.push({ name, type, disk: onDisk });
      } catch (err) {
        record.files.push({ name, type, error: String(err.message) });
      }
    }

    await fsp.writeFile(path.join(feedbackDir, base + ".json"), JSON.stringify(record, null, 2), "utf8");

    sendJson(res, 200, { ok: true, id: base, saved: record.files.length }, req);
  };
}

/** Đọc danh sách góp ý, mới nhất trước. */
export function createFeedbackReader({ feedbackDir }) {
  return async function listFeedback() {
    const rows = [];
    try {
      const names = await fsp.readdir(feedbackDir);
      for (const n of names) {
        if (!n.endsWith(".json")) continue;
        try {
          rows.push(JSON.parse(await fsp.readFile(path.join(feedbackDir, n), "utf8")));
        } catch {
          /* tệp hỏng: bỏ qua thay vì làm hỏng cả danh sách */
        }
      }
    } catch {
      /* chưa có góp ý nào */
    }
    rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return rows;
  };
}

/** Phục vụ một tệp đính kèm. Tên bị kiểm chặt để không đi ngược thư mục. */
export async function serveFeedbackFile(feedbackDir, name, res) {
  if (!/^[A-Za-z0-9._-]+$/.test(name || "")) {
    sendText(res, 400, "tên tệp không hợp lệ");
    return;
  }
  const full = path.join(feedbackDir, name);
  if (!full.startsWith(feedbackDir)) {
    sendText(res, 400, "đường dẫn không hợp lệ");
    return;
  }
  try {
    const buf = await fsp.readFile(full);
    const ext = path.extname(full).toLowerCase();
    const type = {
      ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
      ".gif": "image/gif", ".webp": "image/webp", ".pdf": "application/pdf",
      ".txt": "text/plain; charset=utf-8",
    }[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Content-Length": buf.length, "Cache-Control": "no-store" });
    res.end(buf);
  } catch {
    sendText(res, 404, "không thấy tệp");
  }
}
