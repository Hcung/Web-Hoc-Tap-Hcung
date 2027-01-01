import fsp from "node:fs/promises";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { readJsonBody, RequestError, sendJson } from "../http/bodyParser.js";
import { writeAtomic } from "../store/stateStore.js";
import { serveFeedbackFile } from "./feedbackStream.js";
import { checkUiFiles } from "./staticStream.js";

const ADMIN_SETTING = /^[ \t]*window\.HCUNG_ADMIN\s*=\s*(['"])([^'"\r\n]*)\1[ \t]*;?/m;

async function readConfig(file) {
  try {
    return await fsp.readFile(file, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    return "";
  }
}

function contentPatch(body) {
  const fields = { announcement: "string", maintenance: "boolean", maintenanceNote: "string" };
  for (const [key, value] of Object.entries(body)) {
    if (!Object.hasOwn(fields, key) || typeof value !== fields[key] || value.length > 4000) {
      throw new RequestError(400, "Chỉ nhận thông báo, trạng thái và nội dung bảo trì (tối đa 4.000 ký tự).");
    }
  }
  if (!Object.keys(body).length) throw new RequestError(400, "Thiếu nội dung cần lưu.");
  return body;
}

function pageNumber(value, fallback, min, max) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < min) throw new RequestError(400, "Tham số phân trang không hợp lệ.");
  return Math.min(Number(value), max);
}

async function fetchClasses(remote) {
  try {
    const r = await (remote.fetch || fetch)(remote.base + "/api/quiz/auth/classes", {
      cache: "no-store", signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new RequestError(502, `Máy chủ tài khoản trả HTTP ${r.status}.`);
    const data = await r.json();
    if (!Array.isArray(data?.classes)) throw new RequestError(502, "Danh sách lớp không hợp lệ.");
    return { rows: data.classes, remote: remote.base };
  } catch (err) {
    if (err instanceof RequestError) throw err;
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      throw new RequestError(504, "Máy chủ tài khoản chưa trả lời sau 5 giây. Thử lại sau khoảng một phút.");
    }
    throw new RequestError(502, "Không đọc được danh sách từ máy chủ tài khoản.");
  }
}

async function preview() {
  const { exportPreview } = await import("../../scripts/export.mjs");
  return exportPreview();
}

async function openFolder(folder) {
  if (process.platform !== "win32") throw new RequestError(501, "Mở thư mục chỉ hỗ trợ máy chủ Windows.");
  const child = spawn("explorer.exe", [folder], { detached: true, stdio: "ignore" });
  await once(child, "spawn");
  child.unref();
}

/** Bảng quản trị cục bộ. Dữ liệu tài khoản và lớp thuộc HCUNG_API, không ghi lớp cục bộ. */
export function createAdminStream({
  state, docsDir, adminDir, feedbackDir, listFeedback, stats, tunnelPath, remote = null,
  exportPreview = preview,
}) {
  let classesPending;
  let exportPending;
  return async function handleAdmin(req, res, pathname, url) {
    const name = pathname.slice("/api/admin/".length);
    const get = req.method === "GET" || req.method === "HEAD";
    const post = req.method === "POST";
    const reply = (payload) => sendJson(res, 200, payload, req);

    if (name === "classes" || name.startsWith("classes/")) {
      if (!remote?.base) throw new RequestError(503, "Chưa cấu hình máy chủ tài khoản (HCUNG_API).");
      if (name !== "classes" || !get) {
        throw new RequestError(409, `Quản lý lớp trên ${remote.base}/admin, tab Tài khoản.`);
      }
      // Các tab cùng mở khi Render đang khởi động chỉ cần một lần gọi.
      classesPending ??= fetchClasses(remote).finally(() => { classesPending = null; });
      return reply(await classesPending);
    }

    if (name === "stats" && get) return reply({...(await stats()),school:remote?.base || ''});
    if (name === "content" && get) return reply(state.read());
    if (name === "content" && post) {
      const patch = contentPatch(await readJsonBody(req));
      return reply({ ...(await state.write(patch)), ok: true });
    }

    if (name === "tunnel" && get) {
      const raw = await readConfig(tunnelPath);
      return reply({ url: raw.match(ADMIN_SETTING)?.[2] || "" });
    }
    if (name === "tunnel" && post) {
      const body = await readJsonBody(req);
      if (typeof body.url !== "string") throw new RequestError(400, "Thiếu địa chỉ tunnel.");
      const value = body.url.trim().replace(/\/+$/, "");
      if (value && (!/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(value) || !URL.canParse(value))) {
        throw new RequestError(400, "Địa chỉ phải có dạng https://ten-mien.");
      }
      // Không dựng lại toàn bộ tệp: HCUNG_API và các cài đặt khác phải được giữ nguyên.
      const raw = await readConfig(tunnelPath);
      const line = `window.HCUNG_ADMIN = '${value}';`;
      const next = ADMIN_SETTING.test(raw) ? raw.replace(ADMIN_SETTING, line) : `${raw.trimEnd()}\n${line}\n`;
      await writeAtomic(tunnelPath, next);
      return reply({ ok: true, url: value, note: "Đã lưu địa chỉ thông báo. Đăng lại trang tĩnh để áp dụng." });
    }

    if (name === "feedback" && get) {
      const limit = pageNumber(url.searchParams.get("limit"), 50, 1, 100);
      const offset = pageNumber(url.searchParams.get("offset"), 0, 0, 1_000_000);
      return reply({ ...(await listFeedback({ limit, offset })), folder: feedbackDir });
    }
    if (name === "feedback-file" && get) {
      return serveFeedbackFile(feedbackDir, url.searchParams.get("name"), res);
    }

    if (name === "export" && post) {
      // Bản xem trước riêng; tránh hai lần xuất ghi đồng thời vào cùng thư mục.
      exportPending ??= Promise.resolve().then(exportPreview).finally(() => { exportPending = null; });
      try {
        return reply({ exported: true, output: await exportPending });
      } catch {
        throw new RequestError(500, "Không xuất được bản xem trước. Kiểm tra tệp dữ liệu nguồn và quyền ghi.");
      }
    }
    if (name === "check-ui" && post) return reply(await checkUiFiles({ docsDir, adminDir }));
    if (name === "check-data" && post) {
      const s = await stats({ verify: true });
      const problems = s.problems;
      const output = problems.length
        ? "Có vấn đề:\n- " + problems.join("\n- ")
        : `OK\ncâu luyện tập: ${s.bank}\nđề: ${s.papers} (${s.examQuestions} câu, `
          + `${s.basic} cơ bản / ${s.advanced} nâng cao)\ntừ vựng: ${s.vocab}\n`
          + `ngữ pháp: ${s.grammar}\ntổng dung lượng: ${s.sizeMB} MB`;
      return reply({ ok: !problems.length, problems, output });
    }
    if ((name === "open-docs" || name === "open-feedback") && post) {
      const feedback = name === "open-feedback";
      if (feedback) await fsp.mkdir(feedbackDir, { recursive: true });
      await openFolder(feedback ? feedbackDir : docsDir);
      return reply({ output: feedback ? "Đã mở thư mục góp ý." : "Đã mở thư mục docs." });
    }
    throw new RequestError(404, "Không có API này.");
  };
}
