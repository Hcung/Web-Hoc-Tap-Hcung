# Hcung · Web Học Tập

Web ôn thi tốt nghiệp THPT. Học sinh vào bằng GitHub Pages. Bảng quản trị chạy trên máy
của thầy.

```
GitHub Pages  (học sinh vào đây)          Máy thầy (chỉ thầy vào)
───────────────────────────────           ────────────────────────
docs/                                     server.js
  index.html                              admin/
  app.css        ← cùng một web →          http://localhost:8787/admin
  app.js                                  nhận góp ý, bật bảo trì,
  core.js                                 xuất dữ liệu, chạy kiểm tra
  data.js
  feedback.js
  status.js
  data/*.js  (8,5 MB dữ liệu)
```

Hai phần độc lập: **tắt máy thầy thì học sinh vẫn học bình thường**, vì web không gọi về máy.

---

## Chạy

**PowerShell không chạy tệp ở thư mục hiện tại nếu thiếu `.\`** — phải gõ `.\run.bat`,
không phải `run.bat`. Hoặc nhấp đúp trong Explorer.

| Lệnh | Việc |
|---|---|
| `.\run.bat` | mở web + bảng quản trị |
| `.\run.bat push` | đẩy `docs/` lên GitHub |
| `.\run.bat export` | xuất lại `docs/data/*.js` từ nguồn |
| `.\run.bat check` | kiểm tra cú pháp + chạy bộ test |

Hoặc dùng `.\run.ps1` với cùng các lệnh con. Cần **Node 22 trở lên**; không cần
`npm install`, không cần Rust, không cần database.

Chi tiết triển khai, tunnel và an toàn: [CACH_CHAY.md](CACH_CHAY.md).

---

## Học sinh dùng gì

Vào `https://hcung.github.io/Web-Hoc-Tap-Hcung/` — không cần đăng nhập, không cần cài gì.

**Ba khối chọn** → **chọn môn** → **bốn bước**:

| Khối | Có gì |
|---|---|
| Ôn tập HK2 | 4 môn, bài giảng theo chương → ôn chương → đề cơ bản → đề nâng cao |
| Tổng hợp lớp 10–12 | 7 môn, gom theo chuyên đề |
| Đề tốt nghiệp | 4 môn, **tạo đề ngẫu nhiên** từ ngân hàng, đảo vị trí đáp án |

Ngoài ra: **Đấu trường** (10 câu, 4 phút), **Tiếng Anh** (1.969 từ A2–C2, 806 câu ngữ
pháp), **Vinh danh** (bảng điểm theo môn), **Góp ý** (báo lỗi kèm ảnh chụp).

### Cơ chế điểm

| Việc | Điểm |
|---|---:|
| Xong một bài học | +0,2 |
| Xong một đề | +0,2 |
| Đăng nhập mỗi ngày | random 0,01 – 0,5 |

Mở khoá: **đạt 8,5/10 ở một đề cơ bản bất kỳ** thì mở đề nâng cao. Bị phát hiện dùng AI khi
nộp thì **trừ 40% điểm**, và điểm sau trừ mới là điểm dùng để mở khoá.

Điểm lưu trong `localStorage` của máy học sinh. Không tài khoản, không gửi dữ liệu đi đâu,
không thu thập IP.

---

## Bảng quản trị

`http://localhost:8787/admin` — năm khu:

| Khu | Việc |
|---|---|
| **Tổng quan** | số câu, số đề, số từ, dung lượng tệp, tệp nào thiếu |
| **Nội dung** | địa chỉ tunnel, thông báo đầu trang, bật/tắt bảo trì |
| **Dữ liệu** | xuất lại dữ liệu, xem cấu trúc thư mục |
| **Góp ý** | đọc góp ý và báo lỗi, ảnh hiện thẳng kèm link mở lớn |
| **Công cụ** | kiểm tra dữ liệu, kiểm tra giao diện, mở thư mục |

**Bảng quản trị chỉ mở từ máy thầy.** Qua tunnel nó trả 404 — tunnel là địa chỉ công khai,
và không ai khác được đọc góp ý hay đổi cấu hình.

---

## Ba trạng thái của web công khai

| Tình huống | Học sinh thấy |
|---|---|
| Không có tunnel | web đầy đủ — học, làm đề, có điểm, có bảng vinh danh |
| Có tunnel | thêm dải thông báo và nhận được góp ý |
| Bảo trì bật trong admin | màn hình bảo trì với đúng nội dung thầy viết |

Tắt máy hay tắt tunnel **không** làm web hỏng, vì web không phụ thuộc máy.

---

## Cấu trúc

```
exam-server/
├── run.bat              một lệnh chạy (Windows)
├── run.ps1              bản PowerShell, cùng lệnh con
├── server.js            phục vụ docs/ và admin/
├── admin-state.json     trạng thái admin, tự tạo
├── secrets.txt          khoá Gemini, không bắt buộc
│
├── docs/                ← đẩy lên GitHub, học sinh tải về
│   ├── index.html
│   ├── app.css
│   ├── app.js           giao diện, chấm điểm, tạo đề
│   ├── core.js          điểm, lộ trình, giám sát
│   ├── data.js          nạp dữ liệu theo môn
│   ├── feedback.js      góp ý + đính kèm
│   ├── status.js        thông báo + bảo trì
│   ├── config.js        địa chỉ tunnel (admin ghi vào)
│   └── data/
│       ├── bank.js          1.095 câu luyện tập
│       ├── exam-index.js    376 đề (metadata)
│       ├── exam-hoa.js      câu hỏi Hoá, nạp khi cần
│       ├── exam-sinh.js
│       ├── exam-toan.js
│       ├── exam-vatly.js
│       ├── vocab.js         1.969 từ A2–C2
│       └── grammar.js       806 câu ngữ pháp
│
├── admin/               ← không đẩy lên GitHub
│   ├── index.html
│   ├── admin.js
│   └── admin.css
│
└── data/                nguồn gốc, dùng khi bấm "Xuất lại"
    ├── bank.json
    ├── exam.json
    ├── vocab.json
    └── grammar.json
```

---

## Dữ liệu từ đâu ra

`docs/data/*.js` sinh từ `data/*.json` bằng `../study-and-docs/export_data_js.py`.

```
data/bank.json    →  docs/data/bank.js
data/exam.json    →  docs/data/exam-index.js + exam-{hoa,sinh,toan,vatly}.js
data/vocab.json   →  docs/data/vocab.js
data/grammar.json →  docs/data/grammar.js
```

Sửa ngân hàng câu hỏi rồi bấm **Xuất lại** trong admin (hoặc `.\run.bat export`). Không sửa
tay `docs/data/`.

---

## Kiểm thử

```
.\run.bat check
```

| Bộ | Kiểm gì |
|---|---|
| `test_core.py` | 20 ca chấm đáp án, điểm bài/đề, thưởng đăng nhập, phạt AI, ngưỡng 8,5, bảng vinh danh |
| `test_shuffle.py` | đảo đáp án 1.600 lần, không lặp câu, không sửa ngân hàng gốc |
| `test_feedback.py` | gửi góp ý, đính kèm ảnh, byte khớp sau base64, chặn `../` |
| `test_tunnel_safety.py` | CORS đúng origin, admin bị chặn qua tunnel |

Test đọc hàm thật từ `docs/core.js` và `docs/app.js` chứ không viết lại — bản viết lại chỉ
chứng minh bản viết lại đúng.

---

## Giấy phép

MIT.
