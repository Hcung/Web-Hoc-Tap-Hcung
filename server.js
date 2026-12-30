/*
  Hcung · Web Học Tập — máy chủ

      node server.js

  Phục vụ hai thứ trên một cổng:

      http://localhost:8787/         web học tập   (docs/)
      http://localhost:8787/admin    bảng quản trị (admin/)

  ## Vì sao web học tập vẫn là tệp tĩnh

  Học sinh vào web qua GitHub Pages, không qua máy này. Trang đó tải `docs/index.html`
  cùng `docs/data/*.js` rồi tự chấm điểm trong trình duyệt — không gọi về đây. Nên tắt máy
  này thì việc học không bị ảnh hưởng.

  Máy chủ này tồn tại cho bốn việc mà trình duyệt không làm được:

      1  nhận góp ý, ghi ra đĩa
      2  bật/tắt bảo trì, sửa thông báo
      3  xuất lại dữ liệu từ nguồn
      4  chạy kiểm tra

  ## Không phụ thuộc gói ngoài

  Chỉ dùng những gì Node 22 trở lên có sẵn. Không `npm install`, không `node_modules`.
  Chép thư mục sang máy khác là chạy.
*/
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = __dirname;
const DOCS = path.join(ROOT, 'docs');
const ADMIN = path.join(ROOT, 'admin');
const DATA = path.join(DOCS, 'data');
const STATE = path.join(ROOT, 'admin-state.json');
const FEEDBACK_DIR = path.join(ROOT, 'admin-data', 'feedback');
/* nguồn gốc của dữ liệu, dùng khi bấm "Xuất lại" trong admin */
const SOURCE_DATA = path.join(ROOT, 'data');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';

/* ─────────────────────────────────────────────── trạng thái admin */

const DEFAULTS = {
  announcement: '',
  maintenance: false,
  maintenanceNote: 'Hệ thống đang nâng cấp. Vui lòng quay lại sau ít phút.',
};

function readState() {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(STATE, 'utf8')) };
  } catch {
    return { ...DEFAULTS };
  }
}

async function writeState(next) {
  const merged = { ...readState(), ...next };
  await fsp.writeFile(STATE, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

/* ─────────────────────────────────────────────── tiện ích */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function json(res, code, obj) {
  send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8');
}

/* ─────────────────────────────────────────────── CORS

   Web học tập nằm ở hcung.github.io, API nằm ở tunnel. Hai tên miền khác nhau, nên trình
   duyệt chặn mọi request trừ khi máy chủ trả lời rõ. Không có phần này thì form góp ý và
   dải thông báo im lặng thất bại — đúng những thứ cần chúng hoạt động nhất. */

const DEFAULT_ORIGINS = [
  'https://hcung.github.io',
  'http://localhost:8787',
  'http://127.0.0.1:8787',
];

/** Danh sách origin được phép: mặc định của web + biến môi trường nếu có. */
const ALLOWED = (() => {
  const extra = (process.env.EXAM_ALLOW_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ORIGINS, ...extra]);
})();

function cors(req, res) {
  const origin = req.headers.origin || '';
  /* Chỉ trả về origin cụ thể khi nó nằm trong danh sách. Không dùng '*' vì cookie phiên
     và yêu cầu có thân đều không hợp với wildcard. */
  if (origin && ALLOWED.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

/**
 * Bảng quản trị chỉ mở từ máy này.
 *
 * cloudflared đổi Host thành tên miền tunnel, nên một request đi qua tunnel không thể giả
 * làm localhost. Kiểm tra Host là cách phân biệt chắc chắn nhất mà không cần đọc IP.
 */
function isLocalRequest(req) {
  if (process.env.EXAM_ADMIN_PUBLIC === '1') return true;
  const host = String(req.headers.host || '').toLowerCase();
  const name = host.split(':')[0];
  return name === 'localhost' || name === '127.0.0.1' || name === '[::1]' || name === '::1';
}

/** Chặn đường dẫn thoát khỏi thư mục gốc. */
function safeJoin(base, urlPath) {
  const clean = decodeURIComponent(urlPath).replace(/^\/+/, '').replace(/\\/g, '/');
  const full = path.join(base, clean);
  const rel = path.relative(base, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return full;
}

async function serveFile(res, file) {
  try {
    const stat = await fsp.stat(file);
    if (stat.isDirectory()) return serveFile(res, path.join(file, 'index.html'));
    const ext = path.extname(file).toLowerCase();
    const buf = await fsp.readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': buf.length,
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
    return true;
  } catch {
    return false;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 12_000_000) req.destroy();   // 12 MB: đủ cho 4 MB base64 + phần chữ
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd: ROOT, shell: true, ...opts });
    let out = '';
    const cap = (d) => { out += d.toString(); if (out.length > 20000) out = out.slice(-20000); };
    p.stdout.on('data', cap);
    p.stderr.on('data', cap);
    p.on('close', (code) => resolve({ code, out }));
    p.on('error', (e) => resolve({ code: -1, out: String(e.message) }));
  });
}

/* ─────────────────────────────────────────────── số liệu cho admin */

async function stats() {
  /* Đọc tệp .js đã sinh, vì đó đúng là thứ trang tải về. Đếm từ JSON gốc sẽ có lúc lệch
     với thứ học sinh thật sự nhận. */
  const readVar = (file, varname) => {
    try {
      const raw = fs.readFileSync(path.join(DATA, file), 'utf8');
      const i = raw.indexOf('window.' + varname + ' =');
      if (i < 0) return null;
      const body = raw.slice(raw.indexOf('=', i) + 1).trim().replace(/;\s*$/, '');
      return JSON.parse(body);
    } catch {
      return null;
    }
  };

  const bank = readVar('bank.js', 'BANK') || [];
  const examIndex = readVar('exam-index.js', 'EXAM_INDEX') || [];
  const vocab = readVar('vocab.js', 'VOCAB') || [];
  const gram = readVar('grammar.js', 'GRAMMAR') || [];

  let examQuestions = 0;
  for (const p of examIndex) examQuestions += Number(p.count) || 0;
  const basic = examIndex.filter((p) => p.tier === 'basic').length;
  const advanced = examIndex.filter((p) => p.tier === 'advanced').length;

  const files = [];
  let total = 0;
  for (const dir of [DATA, DOCS]) {
    let names = [];
    try { names = await fsp.readdir(dir); } catch { /* thiếu thư mục */ }
    for (const name of names) {
      if (!/\.(js|css|html)$/.test(name)) continue;
      try {
        const s = await fsp.stat(path.join(dir, name));
        total += s.size;
        files.push({ name: path.basename(dir) + '/' + name, kb: Math.round(s.size / 1024), ok: true });
      } catch { /* bỏ qua */ }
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
}

/* ─────────────────────────────────────────────── định tuyến */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const p = url.pathname;

  cors(req, res);

  /* Trình duyệt hỏi trước khi gửi POST khác tên miền. Trả lời xong là hết, không chạy
     tiếp vào các nhánh bên dưới. */
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  /* ── nhận góp ý. Không cần đăng nhập: học sinh gửi ẩn danh ── */
  if (p === '/api/feedback' && req.method === 'POST') {
    const body = await readBody(req);

    const text = String(body.text || '').trim();
    if (text.length < 8) return json(res, 400, { error: 'nội dung quá ngắn' });
    if (text.length > 4000) return json(res, 400, { error: 'nội dung quá dài' });

    const files = Array.isArray(body.files) ? body.files : [];
    if (files.length > 5) return json(res, 400, { error: 'tối đa 5 tệp' });

    let total = 0;
    for (const f of files) total += String(f.data || '').length * 0.75;
    if (total > 4 * 1024 * 1024) return json(res, 400, { error: 'tệp quá lớn' });

    await fsp.mkdir(FEEDBACK_DIR, { recursive: true });

    const kind = body.kind === 'baoloi' ? 'baoloi' : 'gopy';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const base = stamp + '_' + kind;

    const record = {
      id: base,
      kind,
      text,
      severity: body.severity || '',
      env: body.env || '',
      page: body.page || '',
      at: body.at || new Date().toISOString(),
      files: [],
    };

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const name = String(f.name || 'tep');
      const ext = (name.match(/\.[A-Za-z0-9]{1,5}$/) || [''])[0].toLowerCase();
      const type = String(f.type || 'application/octet-stream');
      /* tên tệp do người gửi đặt: chỉ giữ phần mở rộng, không giữ tên gốc, để không có
         đường dẫn lạ nào đi vào thư mục */
      const safeExt = /^\.(png|jpe?g|gif|webp|pdf|txt)$/.test(ext) ? ext : '.bin';
      const onDisk = `${base}-${i + 1}${safeExt}`;
      try {
        await fsp.writeFile(
          path.join(FEEDBACK_DIR, onDisk),
          Buffer.from(String(f.data || ''), 'base64'),
        );
        record.files.push({ name, type, disk: onDisk });
      } catch (e) {
        record.files.push({ name, type, error: String(e.message) });
      }
    }

    await fsp.writeFile(
      path.join(FEEDBACK_DIR, base + '.json'),
      JSON.stringify(record, null, 2),
      'utf8',
    );

    return json(res, 200, { ok: true, id: base, saved: record.files.length });
  }

  /* ── API cho bảng quản trị. Chỉ từ máy này: tunnel là địa chỉ công khai ── */
  if (p.startsWith('/api/admin/')) {
    if (!isLocalRequest(req)) return send(res, 404, 'không có');
    const name = p.slice('/api/admin/'.length);

    if (name === 'stats' && req.method === 'GET') {
      return json(res, 200, await stats());
    }

    if (name === 'feedback' && req.method === 'GET') {
      const rows = [];
      try {
        const names = await fsp.readdir(FEEDBACK_DIR);
        for (const n of names) {
          if (!n.endsWith('.json')) continue;
          try {
            rows.push(JSON.parse(await fsp.readFile(path.join(FEEDBACK_DIR, n), 'utf8')));
          } catch { /* bỏ qua tệp hỏng */ }
        }
      } catch { /* chưa có góp ý nào */ }
      rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      return json(res, 200, { rows, folder: FEEDBACK_DIR });
    }

    if (name === 'feedback-file' && req.method === 'GET') {
      const want = url.searchParams.get('name') || '';
      if (!/^[A-Za-z0-9._-]+$/.test(want)) return send(res, 400, 'tên tệp không hợp lệ');
      const full = path.join(FEEDBACK_DIR, want);
      if (!full.startsWith(FEEDBACK_DIR)) return send(res, 400, 'đường dẫn không hợp lệ');
      return (await serveFile(res, full)) ? undefined : send(res, 404, 'không thấy tệp');
    }

    /* Địa chỉ tunnel, đọc/ghi thẳng vào docs/config.js — tệp duy nhất mà trang công khai
       đọc để biết gọi API ở đâu. */
    if (name === 'tunnel' && req.method === 'GET') {
      let current = '';
      try {
        const raw = await fsp.readFile(path.join(DOCS, 'config.js'), 'utf8');
        const m = raw.match(/HCUNG_ADMIN\s*=\s*['"]([^'"]*)['"]/);
        if (m) current = m[1];
      } catch { /* chưa có tệp */ }
      return json(res, 200, { url: current });
    }

    if (name === 'tunnel' && req.method === 'POST') {
      const body = await readBody(req);
      const url = String(body.url || '').trim().replace(/\/+$/, '');

      if (url && !/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(url)) {
        return json(res, 400, { error: 'địa chỉ phải dạng https://ten-mien' });
      }

      const file = path.join(DOCS, 'config.js');
      let raw = '';
      try { raw = await fsp.readFile(file, 'utf8'); } catch { /* tạo mới bên dưới */ }

      const line = `window.HCUNG_ADMIN = '${url}';`;
      if (/window\.HCUNG_ADMIN\s*=\s*['"][^'"]*['"];/.test(raw)) {
        raw = raw.replace(/window\.HCUNG_ADMIN\s*=\s*['"][^'"]*['"];/, line);
      } else {
        raw = (raw.trim() ? raw.trimEnd() + '\n' : '') + line + '\n';
      }
      await fsp.writeFile(file, raw, 'utf8');

      return json(res, 200, {
        ok: true,
        url,
        push: 'run.bat push',
        note: url ? 'đã ghi vào docs/config.js — chạy run.bat push để đẩy lên GitHub'
                  : 'đã xoá địa chỉ — web công khai chạy hoàn toàn tĩnh',
      });
    }

    if (name === 'content' && req.method === 'GET') {
      return json(res, 200, readState());
    }
    if (name === 'content' && req.method === 'POST') {
      return json(res, 200, { ok: true, ...(await writeState(await readBody(req))) });
    }

    if (name === 'export' && req.method === 'POST') {
      const script = path.join(ROOT, '..', 'study-and-docs', 'export_data_js.py');
      if (!fs.existsSync(script)) {
        return json(res, 200, { code: -1, output: 'không thấy export_data_js.py' });
      }
      const r = await run('python', ['"' + script + '"']);
      return json(res, 200, { code: r.code, output: r.out });
    }

    if (name === 'check-data' && req.method === 'POST') {
      const s = await stats();
      const problems = [];
      if (!s.bank) problems.push('bank.js rỗng hoặc thiếu');
      if (!s.papers) problems.push('exam-index.js rỗng hoặc thiếu');
      if (!s.vocab) problems.push('vocab.js rỗng hoặc thiếu');
      if (!s.grammar) problems.push('grammar.js rỗng hoặc thiếu');
      const out = problems.length
        ? 'Có vấn đề:\n- ' + problems.join('\n- ')
        : `OK\ncâu luyện tập: ${s.bank}\nđề: ${s.papers} (${s.examQuestions} câu, `
          + `${s.basic} cơ bản / ${s.advanced} nâng cao)\ntừ vựng: ${s.vocab}\n`
          + `ngữ pháp: ${s.grammar}\ntổng dung lượng: ${s.sizeMB} MB`;
      return json(res, 200, { output: out });
    }

    if (name === 'check-ui' && req.method === 'POST') {
      const obscura = path.join(ROOT, '..', 'tools-repos', 'obscura-bin', 'obscura.exe');
      if (!fs.existsSync(obscura)) {
        return json(res, 200, { output: 'không thấy obscura.exe — bỏ qua bước này' });
      }
      const r = await run('"' + obscura + '"', [
        'fetch', `http://${HOST}:${PORT}/`, '--allow-private-network', '--dump', 'text', '--wait', '8',
      ]);
      const ok = /Hcung|Chọn phần|Học/.test(r.out);
      return json(res, 200, {
        output: (ok ? 'trang tải được, có nội dung\n\n' : 'trang KHÔNG tải được\n\n') + r.out.slice(0, 1200),
      });
    }

    if (name === 'open-docs' && req.method === 'POST') {
      const r = await run('explorer', ['"' + DOCS + '"']);
      return json(res, 200, { output: r.code === 0 ? 'đã mở thư mục docs' : r.out });
    }

    if (name === 'open-feedback' && req.method === 'POST') {
      await fsp.mkdir(FEEDBACK_DIR, { recursive: true });
      const r = await run('explorer', ['"' + FEEDBACK_DIR + '"']);
      return json(res, 200, { output: r.code === 0 ? 'đã mở thư mục góp ý' : r.out });
    }

    return json(res, 404, { error: 'không có api này' });
  }

  /* ── bảng quản trị. Mở từ máy này, không mở qua tunnel ── */
  if (p === '/admin' || p.startsWith('/admin/')) {
    if (!isLocalRequest(req)) {
      /* Trả 404 chứ không 403: một địa chỉ công khai không nên xác nhận rằng ở đây có
         một bảng quản trị. */
      return send(res, 404, 'không có');
    }
    const file = safeJoin(ADMIN, p.replace(/^\/admin\/?/, '') || 'index.html');
    if (file && await serveFile(res, file)) return;
    return send(res, 404, 'không thấy trang quản trị');
  }

  /* ── trạng thái công khai: chỉ đọc, không lộ gì riêng tư ── */
  if (p === '/api/status') {
    const s = readState();
    return json(res, 200, {
      maintenance: s.maintenance,
      announcement: s.announcement,
      note: s.maintenanceNote,
    });
  }

  /* ── web học tập: phục vụ như máy chủ tĩnh ── */
  if (p === '/' || !p.startsWith('/api')) {
    const rel = p === '/' ? 'index.html' : p;
    const file = safeJoin(DOCS, rel);
    if (file && await serveFile(res, file)) return;
    // đường dẫn không tồn tại thì trả trang chủ, để link chia sẻ vẫn mở được
    return serveFile(res, path.join(DOCS, 'index.html'));
  }

  send(res, 404, 'không có');
});

server.listen(PORT, HOST, () => {
  const line = '─'.repeat(54);
  console.log('\n  Hcung · Web Học Tập\n  ' + line);
  console.log(`  Học sinh    http://${HOST}:${PORT}/`);
  console.log(`  Quản trị    http://${HOST}:${PORT}/admin`);
  console.log('  ' + line);
  console.log('  Học sinh vào web qua GitHub Pages, không qua máy này.');
  console.log('  Tắt cửa sổ này chỉ tắt bảng quản trị.');
  console.log('  ' + line);
  if (process.env.EXAM_ADMIN_PUBLIC === '1') {
    console.log('  ⚠  Chế độ công khai: /admin MỞ cho mọi người. Chỉ dùng khi thật cần.');
  } else {
    console.log('  /admin chỉ mở từ máy này. Qua tunnel sẽ trả 404.');
  }
  console.log('  Nhận góp ý qua tunnel: bật (POST /api/feedback).');
  console.log('  ' + line + '\n');
});
