import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { sendJson } from "../http/bodyParser.js";

/**
 * Phục vụ tệp tĩnh cho web học tập và bảng quản trị.
 *
 * Hai điểm phải làm đúng:
 *   1  chặn `..` để một URL không đọc được tệp ngoài thư mục
 *   2  đường dẫn không tồn tại thì trả trang chủ, để link chia sẻ vẫn mở được
 */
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
  const clean = decodeURIComponent(urlPath).replace(/^\/+/, "").replace(/\\/g, "/");
  const full = path.join(base, clean);
  const rel = path.relative(base, full);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return full;
}

export async function serveFile(res, file) {
  try {
    const stat = await fsp.stat(file);
    if (stat.isDirectory()) return serveFile(res, path.join(file, "index.html"));
    const ext = path.extname(file).toLowerCase();
    const buf = await fsp.readFile(file);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": buf.length,
      "Cache-Control": "no-cache",
    });
    res.end(buf);
    return true;
  } catch {
    return false;
  }
}

/** Web học tập, phục vụ từ `docs/`. */
export function createStaticStream({ docsDir }) {
  return async function handleStatic(req, res, pathname) {
    /* Thư mục không có `/` cuối phải chuyển hướng trước khi phục vụ.

       `index.html` nạp `<script src="app.js">` — đường dẫn tương đối. Trình duyệt phân giải
       nó theo URL đang mở, nên `/admin` + `app.js` thành `/app.js`: tệp của trang khác, không
       phải của trang này. Kết quả là một trang trắng trong khi HTTP vẫn 200 và HTML vẫn đủ
       thẻ — lỗi không bài kiểm tra tĩnh nào bắt được. */
    if (!pathname.endsWith("/") && !pathname.includes(".") && pathname !== "/") {
      const target = safeJoin(docsDir, pathname);
      try {
        const s = await fsp.stat(target);
        if (s.isDirectory()) {
          res.writeHead(301, { Location: pathname + "/" });
          res.end();
          return;
        }
      } catch {
        /* không phải thư mục: để đường dưới xử lý */
      }
    }

    const rel = pathname === "/" ? "index.html" : pathname;
    const file = safeJoin(docsDir, rel);
    if (file && (await serveFile(res, file))) return;
    await serveFile(res, path.join(docsDir, "index.html"));
  };
}

/** Bảng quản trị, phục vụ từ `admin/`. */
export function createAdminStaticStream({ adminDir }) {
  return async function handleAdminStatic(req, res, pathname) {
    /* `/admin` -> `/admin/`. Cùng lý do với `createStaticStream`: `admin/index.html` nạp
       `<script src="app.js">` tương đối, nên thiếu `/` cuối là trình duyệt tải `/app.js`
       của trang khác và bảng quản trị thành màn hình trắng. */
    if (pathname === "/admin") {
      res.writeHead(301, { Location: "/admin/" });
      res.end();
      return;
    }

    const rel = pathname.replace(/^\/admin\/?/, "") || "index.html";
    const file = safeJoin(adminDir, rel);
    if (file && (await serveFile(res, file))) return;
    sendJson(res, 404, { ok: false, error: "không thấy trang quản trị" }, req);
  };
}

/**
 * Số liệu cho tab Tổng quan.
 *
 * Đọc các tệp `.js` đã sinh trong `docs/data/`, vì đó đúng là thứ trình duyệt tải về. Đếm
 * từ JSON nguồn sẽ có lúc lệch với thứ học sinh thật sự nhận.
 */
export function createStatsReader({ docsDir }) {
  const DATA = path.join(docsDir, "data");

  function readVar(file, varname) {
    try {
      const raw = fs.readFileSync(path.join(DATA, file), "utf8");
      const i = raw.indexOf("window." + varname + " =");
      if (i < 0) return null;
      const body = raw.slice(raw.indexOf("=", i) + 1).trim().replace(/;\s*$/, "");
      return JSON.parse(body);
    } catch {
      return null;
    }
  }

  return async function stats() {
    const bank = readVar("bank.js", "BANK") || [];
    const examIndex = readVar("exam-index.js", "EXAM_INDEX") || [];
    const vocab = readVar("vocab.js", "VOCAB") || [];
    const gram = readVar("grammar.js", "GRAMMAR") || [];

    let examQuestions = 0;
    for (const p of examIndex) examQuestions += Number(p.count) || 0;
    const basic = examIndex.filter((p) => p.tier === "basic").length;
    const advanced = examIndex.filter((p) => p.tier === "advanced").length;

    const files = [];
    let total = 0;
    for (const dir of [DATA, docsDir]) {
      let names = [];
      try {
        names = await fsp.readdir(dir);
      } catch {
        /* thiếu thư mục */
      }
      for (const name of names) {
        if (!/\.(js|css|html)$/.test(name)) continue;
        try {
          const s = await fsp.stat(path.join(dir, name));
          total += s.size;
          files.push({ name: path.basename(dir) + "/" + name, kb: Math.round(s.size / 1024), ok: true });
        } catch {
          /* bỏ qua */
        }
      }
    }

    return {
      bank: bank.length,
      papers: examIndex.length,
      examQuestions,
      vocab: vocab.length,
      grammar: gram.length,
      basic,
      advanced,
      sizeMB: (total / 1024 / 1024).toFixed(1),
      files: files.sort((a, b) => a.name.localeCompare(b.name)),
    };
  };
}
