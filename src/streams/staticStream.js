import fsp from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { RequestError, sendText } from "../http/bodyParser.js";
export { createStatsReader } from "../store/studyData.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

export function safeJoin(base, urlPath) {
  let clean;
  try {
    clean = decodeURIComponent(urlPath).replace(/\\/g, "/").replace(/^\/+/, "");
  } catch {
    return null;
  }
  if (clean.includes("\0")) return null;
  const full = path.join(base, clean);
  const rel = path.relative(base, full);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return full;
}

// Tệp đề lớn không cần đọc và băm lại khi trình duyệt kiểm tra bản cache chưa đổi.
const tags = new Map();
const bodyCache = new Map();
const MAX_CACHED_BODY_BYTES = 256 * 1024;

function evictOldest(map) {
  if (map.size >= 256) map.delete(map.keys().next().value);
}

export async function serveFile(res, file) {
  try {
    const stat = await fsp.stat(file);
    if (stat.isDirectory()) return serveFile(res, path.join(file, "index.html"));
    if (!stat.isFile()) return false;
    const stamp = `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
    const previous = tags.get(file);
    const validators = (res.req?.headers["if-none-match"] || "").split(",").map((s) => s.trim().replace(/^W\//, ""));
    const matches = (tag) => validators.includes(tag) || validators.includes("*");
    const headers = {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache, must-revalidate",
    };
    let buf;
    const cached = bodyCache.get(file);
    if (cached?.stamp === stamp) {
      buf = cached.body;
      headers.ETag = cached.tag;
    } else if (previous?.stamp === stamp && matches(previous.tag)) {
      headers.ETag = previous.tag;
    } else {
      buf = await fsp.readFile(file);
      headers.ETag = '"' + createHash("sha256").update(buf).digest("hex").slice(0, 24) + '"';
      if (tags.size >= 256) tags.delete(tags.keys().next().value);
      tags.set(file, { stamp, tag: headers.ETag });
      if (buf.length <= MAX_CACHED_BODY_BYTES) {
        evictOldest(bodyCache);
        bodyCache.set(file, { stamp, tag: headers.ETag, body: buf });
      } else {
        bodyCache.delete(file);
      }
    }
    if (matches(headers.ETag)) {
      res.writeHead(304, headers);
      res.end();
    } else {
      if (!buf) buf = await fsp.readFile(file);
      headers["Content-Length"] = buf.length;
      res.writeHead(200, headers);
      res.end(res.req?.method === "HEAD" ? undefined : buf);
    }
    return true;
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "ENOTDIR") return false;
    throw err;
  }
}

/** Link chia sẻ vẫn về trang chủ, nhưng thiếu JS/CSS phải trả 404 thay vì HTML. */
export function createStaticStream({ docsDir }) {
  return async function handleStatic(req, res, pathname) {
    const file = safeJoin(docsDir, pathname);
    if (!file) throw new RequestError(400, "Đường dẫn không hợp lệ.");
    if (!pathname.endsWith("/") && !path.extname(file)) {
      const stat = await fsp.stat(file).catch(() => null);
      if (stat?.isDirectory()) {
        res.writeHead(301, { Location: pathname + "/" });
        return res.end();
      }
    }
    if (await serveFile(res, file)) return;
    if (!path.extname(file) && pathname !== "/" && await serveFile(res, path.join(docsDir, "index.html"))) return;
    sendText(res, 404, "Không thấy tệp.");
  };
}

export function createAdminStaticStream({ adminDir }) {
  return async function handleAdminStatic(req, res, pathname) {
    // /admin/ để trình duyệt phân giải đúng các đường dẫn tương đối trong index.html.
    if (pathname === "/admin") {
      res.writeHead(301, { Location: "/admin/" });
      return res.end();
    }
    const file = safeJoin(adminDir, pathname.slice("/admin/".length) || "index.html");
    if (!file) throw new RequestError(400, "Đường dẫn không hợp lệ.");
    if (!await serveFile(res, file)) throw new RequestError(404, "Không thấy trang quản trị.");
  };
}

/** Chỉ kiểm tra tài nguyên cục bộ, không tải CDN hay thực thi mã của trang. */
export async function checkUiFiles({ docsDir, adminDir }) {
  const problems = [];
  let checked = 0;
  for (const [label, dir] of [["docs", docsDir], ["admin", adminDir]]) {
    const html = await fsp.readFile(path.join(dir, "index.html"), "utf8").catch(() => "");
    if (!html.trim()) {
      problems.push(`${label}/index.html thiếu hoặc rỗng`);
      continue;
    }
    const refs = html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']+)["']/gi);
    const paths = new Set();
    for (const [, ref] of refs) {
      const src = ref.split(/[?#]/)[0];
      if (!/^(?:[a-z]+:|\/\/)/i.test(src) && /\.(?:m?js|css)$/i.test(src)) paths.add(src);
    }
    if (!paths.size) problems.push(`${label}/index.html không khai báo JS/CSS cục bộ`);
    for (const src of paths) {
      checked++;
      const file = safeJoin(dir, src);
      const stat = file && await fsp.stat(file).catch(() => null);
      if (!stat?.isFile() || !stat.size) problems.push(`${label}/${src} thiếu hoặc rỗng`);
    }
  }
  const output = `Kiểm tra tệp tĩnh: ${checked} liên kết JS/CSS cục bộ.\n` +
    (problems.length ? "- " + problems.join("\n- ") : "OK");
  return { ok: !problems.length, problems, output };
}
