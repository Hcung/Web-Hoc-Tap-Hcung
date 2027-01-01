import { randomUUID } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import { readJsonBody, RequestError, sendJson, sendText } from "../http/bodyParser.js";
import { writeAtomic } from "../store/stateStore.js";

const MAX_FILES = 5;
const MAX_BYTES = 4 * 1024 * 1024;

function attachments(files = []) {
  if (!Array.isArray(files) || files.length > MAX_FILES) {
    throw new RequestError(400, "Tối đa 5 tệp.");
  }
  let total = 0;
  return files.map((file) => {
    if (typeof file?.data !== "string") throw new RequestError(400, "Thiếu dữ liệu tệp.");
    // Buffer.from rất dễ dãi với ký tự lạ. FileReader luôn gửi base64 chuẩn có padding.
    const bytes = Buffer.from(file.data, "base64");
    if (bytes.toString("base64") !== file.data) throw new RequestError(400, "Dữ liệu tệp không hợp lệ.");
    total += bytes.length;
    if (total > MAX_BYTES) throw new RequestError(413, "Tổng dung lượng tệp vượt quá 4 MB.");
    const name = typeof file.name === "string" ? file.name.slice(0, 255) : "tep";
    const type = typeof file.type === "string" ? file.type.slice(0, 128) : "application/octet-stream";
    const ext = path.extname(name).toLowerCase();
    return { name, type, bytes, ext: /^\.(png|jpe?g|gif|webp|pdf|txt)$/.test(ext) ? ext : ".bin" };
  });
}

/** Mỗi báo cáo có tên riêng, kể cả khi nhiều học sinh gửi trong cùng mili giây. */
export function createFeedbackStream({ feedbackDir }) {
  return async function handleFeedback(req, res) {
    // 4 MiB sau giải mã + phần dư của base64 và JSON.
    const body = await readJsonBody(req, 6 * 1024 * 1024);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (text.length < 8 || text.length > 4000) throw new RequestError(400, "Nội dung cần từ 8 đến 4.000 ký tự.");
    const files = attachments(body.files);
    const kind = body.kind === "baoloi" ? "baoloi" : "gopy";
    const at = new Date().toISOString();
    const id = `${at.slice(0, -1).replace(/[:.]/g, "-")}_${kind}_${randomUUID()}`;
    const record = {
      id, kind, text, at,
      severity: typeof body.severity === "string" ? body.severity.slice(0, 64) : "",
      env: typeof body.env === "string" ? body.env.slice(0, 512) : "",
      page: typeof body.page === "string" ? body.page.slice(0, 2048) : "",
      files: [],
    };
    if (typeof body.at === "string" && Number.isFinite(Date.parse(body.at))) {
      record.submittedAt = new Date(body.at).toISOString();
    }

    await fsp.mkdir(feedbackDir, { recursive: true });
    try {
      for (const [i, { name, type, bytes, ext }] of files.entries()) {
        const disk = `${id}-${i + 1}${ext}`;
        await writeAtomic(path.join(feedbackDir, disk), bytes);
        record.files.push({ name, type, disk });
      }
      // JSON là dấu hiệu báo cáo đã đủ: không hiện bản ghi thiếu ảnh cho quản trị.
      await writeAtomic(path.join(feedbackDir, id + ".json"), JSON.stringify(record, null, 2));
    } catch (err) {
      await Promise.allSettled(record.files.map(({ disk }) => fsp.unlink(path.join(feedbackDir, disk))));
      throw err;
    }
    sendJson(res, 200, { ok: true, id, saved: record.files.length }, req);
  };
}

/** Tên bắt đầu bằng thời điểm nhận: phân trang trước khi đọc các tệp JSON. */
export function createFeedbackReader({ feedbackDir }) {
  return async function listFeedback({ limit = 50, offset = 0 } = {}) {
    let names;
    try {
      names = (await fsp.readdir(feedbackDir)).filter((n) => n.endsWith(".json")).sort().reverse();
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
      names = [];
    }
    const rows = [];
    for (const name of names.slice(offset, offset + limit)) {
      try {
        const row = JSON.parse(await fsp.readFile(path.join(feedbackDir, name), "utf8"));
        if (row && typeof row.text === "string" && Array.isArray(row.files)) rows.push(row);
      } catch (err) {
        // Một báo cáo cũ hỏng hoặc vừa bị xoá không làm mất cả trang.
        if (!(err instanceof SyntaxError) && err.code !== "ENOENT") throw err;
      }
    }
    return { rows, total: names.length, limit, offset, hasMore: offset + limit < names.length };
  };
}

/** Phục vụ một tệp đính kèm, không đọc tệp trạng thái hay bản ghi JSON. */
export async function serveFeedbackFile(feedbackDir, name, res) {
  if (!/^[A-Za-z0-9_-]+-\d+\.(png|jpe?g|gif|webp|pdf|txt|bin)$/i.test(name || "")) {
    return sendText(res, 400, "tên tệp không hợp lệ");
  }
  try {
    const buf = await fsp.readFile(path.join(feedbackDir, name));
    const ext = path.extname(name).toLowerCase();
    const type = {
      ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
      ".gif": "image/gif", ".webp": "image/webp", ".pdf": "application/pdf",
      ".txt": "text/plain; charset=utf-8",
    }[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Content-Length": buf.length, "Cache-Control": "no-store" });
    res.end(res.req?.method === "HEAD" ? undefined : buf);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    sendText(res, 404, "không thấy tệp");
  }
}
