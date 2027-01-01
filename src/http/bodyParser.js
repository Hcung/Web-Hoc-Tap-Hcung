/** Chỉ lỗi kiểm tra đầu vào được phép trả nguyên văn cho người gọi. */
export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Các API nhận một đối tượng JSON. Chỉ route đính kèm mới cần thân lớn. */
export async function readJsonBody(req, maxBytes = 16 * 1024) {
  const tooLarge = () => new RequestError(413, "Nội dung gửi lên quá lớn.");
  if (Number(req.headers["content-length"]) > maxBytes) {
    req.resume();
    throw tooLarge();
  }

  let size = 0;
  const chunks = [];
  // Không destroy socket khi vượt giới hạn: trình duyệt cần nhận được HTTP 413.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > maxBytes) {
      req.resume();
      throw tooLarge();
    }
    chunks.push(bytes);
  }
  if (!size) return {};

  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks, size).toString("utf8"));
  } catch {
    throw new RequestError(400, "JSON không hợp lệ.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new RequestError(400, "Cần một đối tượng JSON.");
  }
  return data;
}

export function sendJson(res, statusCode, payload, req) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(req?.method === "HEAD" ? undefined : body);
}

export function sendText(res, statusCode, body) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(res.req?.method === "HEAD" ? undefined : body);
}
