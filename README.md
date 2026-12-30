# Hcung · Web Học Tập

Web ôn thi tốt nghiệp THPT. Học sinh vào bằng GitHub Pages. Bảng quản trị chạy trên máy của
thầy, dựng theo bộ khung của `VuaLụi.VIen/server`.

```
GitHub Pages  (học sinh vào đây)          Máy thầy (chỉ thầy vào)
───────────────────────────────           ────────────────────────
docs/                                     server.js
  index.html                              admin/
  app.css        ← cùng một web →          http://localhost:8787/admin
  app.js          giao diện, chấm điểm     nhận góp ý, quản lý lớp,
  core.js         điểm, lộ trình           bật bảo trì, xuất dữ liệu
  accounts.js     tài khoản, lớp
  feedback.js     góp ý + đính kèm
  status.js       thông báo, bảo trì
  data/*.js       8,5 MB dữ liệu
```

Hai phần độc lập: **tắt máy thầy thì học sinh vẫn học bình thường**.

---

## Chạy

PowerShell không chạy tệp ở thư mục hiện tại nếu thiếu `.\`.

| Lệnh | Việc |
|---|---|
| `.\run.bat` | mở web + bảng quản trị |
| `.\run.bat push` | đẩy `docs/` lên GitHub |
| `.\run.bat export` | xuất lại `docs/data/*.js` từ nguồn |
| `.\run.bat check` | kiểm tra cú pháp + chạy test |

Hoặc `.\run.ps1` với cùng lệnh con. Cần **Node 22 trở lên**; không `npm install`, không
Rust, không database.

Triển khai, tunnel, an toàn: [CACH_CHAY.md](CACH_CHAY.md).

---

## Học sinh dùng gì

Vào `https://hcung.github.io/Web-Hoc-Tap-Hcung/`.

**Ba khối** → **chọn môn** → **bốn bước**:

| Khối | Có gì |
|---|---|
| Ôn tập HK2 | 4 môn: bài giảng theo chương → ôn chương → đề cơ bản → đề nâng cao |
| Tổng hợp lớp 10–12 | 7 môn, gom theo chuyên đề |
| Đề tốt nghiệp | 4 môn, **tạo đề ngẫu nhiên**, đảo vị trí đáp án |

Ngoài ra: **Đấu trường** (10 câu, 4 phút), **Tiếng Anh** (1.969 từ A2–C2, 806 câu ngữ
pháp), **Vinh danh** (theo lớp và toàn bộ), **Góp ý** (báo lỗi kèm ảnh).

### Tài khoản và lớp

Đăng ký cần bốn thứ: tên đăng nhập, mật khẩu, tên hiển thị, **mã lớp** do thầy tạo. Không
email, không số điện thoại, không ngày sinh.

Mã lớp làm hai việc: gắn em vào đúng lớp để xếp hạng, và chặn người ngoài tự tạo tài khoản.

Mật khẩu băm bằng PBKDF2-SHA256 (210.000 vòng, Web Crypto). Tài khoản và điểm nằm trong
`localStorage` của máy học sinh — đó là giới hạn thật của một web không server, và nó được
nói rõ trong giao diện thay vì để người dùng tự phát hiện.

> Trên máy dùng chung của lớp, mỗi tài khoản có khoá lưu riêng. Đăng xuất rồi đăng nhập
> bằng tài khoản khác là thấy điểm của mình, không thấy điểm của bạn.

### Cơ chế điểm

| Việc | Điểm |
|---|---:|
| Xong một bài học | +0,2 |
| Xong một đề | +0,2 |
| Đăng nhập mỗi ngày | random 0,01 – 0,5 |

Mở khoá: **8,5/10 ở một đề cơ bản bất kỳ** → mở đề nâng cao. Dùng AI khi nộp thì **trừ 40%
điểm**, và điểm sau trừ mới là điểm dùng để mở khoá.

---

## Kiến trúc máy chủ

Theo đúng bộ khung của `VuaLụi.VIen/server`: router chỉ ánh xạ đường dẫn, mỗi nhóm route
là một tệp riêng.

```
server.js                    khởi động, ghép các stream
package.json

src/
├── http/
│   ├── router.js            chỉ ánh xạ, không chứa logic
│   ├── security.js          CORS, header an toàn, phép thử "từ máy này"
│   └── bodyParser.js        đọc và trả JSON
├── streams/
│   ├── staticStream.js      web tĩnh + số liệu cho admin
│   ├── adminStream.js       toàn bộ /api/admin/*
│   └── feedbackStream.js    nhận góp ý, ghi tệp, phục vụ tệp đính kèm
└── store/
    └── stateStore.js        thông báo, bảo trì, mã lớp
```

Thêm một nhóm route là thêm một tệp trong `streams/` và một nhánh trong `router.js` — không
sửa vào thân hàm định tuyến.

### Bảo vệ

| Đường dẫn | Qua tunnel | Từ máy thầy |
|---|---|---|
| `/`, `/app.js`, `/data/*.js` | ✅ | ✅ |
| `/api/status` | ✅ | ✅ |
| `/api/feedback` | ✅ | ✅ |
| `/admin`, `/api/admin/*` | ❌ 404 | ✅ |

Nhận diện bằng header `Host`: cloudflared đổi `Host` thành tên miền tunnel, nên request qua
tunnel không thể giả làm `localhost`. `EXAM_ADMIN_PUBLIC=1` mở ra ngoài khi thật cần, có
cảnh báo đỏ lúc khởi động.

---

## Bảng quản trị

`http://localhost:8787/admin` — sáu khu:

| Khu | Việc |
|---|---|
| **Tổng quan** | số câu, số đề, số từ, dung lượng tệp |
| **Nội dung** | địa chỉ tunnel, thông báo, bảo trì |
| **Lớp** | tạo mã lớp để phát cho học sinh, xoá mã |
| **Góp ý** | đọc góp ý và báo lỗi, ảnh hiện thẳng |
| **Dữ liệu** | xuất lại, xem cấu trúc thư mục |
| **Công cụ** | kiểm tra dữ liệu và giao diện |

---

## Cấu trúc

```
exam-server/
├── run.bat, run.ps1     một lệnh chạy
├── server.js            máy chủ
├── package.json
├── admin-state.json     trạng thái admin, tự tạo
├── secrets.txt          khoá Gemini, không bắt buộc
├── src/                 http/, streams/, store/
├── admin/               bảng quản trị, không đẩy lên GitHub
├── docs/                đẩy lên GitHub, học sinh tải về
│   └── data/            8 tệp .js, 8,5 MB
└── data/                bốn tệp .json nguồn
```

---

## Kiểm thử

```
.\run.bat check
```

| Bộ | Kiểm gì |
|---|---|
| `test_core.py` | chấm đáp án, điểm, thưởng đăng nhập, phạt AI, ngưỡng 8,5 |
| `test_shuffle.py` | đảo đáp án 1.600 lần, không lặp câu |
| `test_accounts.py` | đăng ký, đăng nhập, **điểm tách theo tài khoản**, bảng lớp |
| `test_feedback.py` | gửi góp ý, đính kèm, byte khớp sau base64 |
| `test_tunnel_safety.py` | CORS, admin bị chặn qua tunnel |
| `test_classes_api.py` | API lớp, mã công khai, bảo vệ tunnel |

Test đọc hàm thật từ `docs/` chứ không viết lại — bản viết lại chỉ chứng minh bản viết lại
đúng.

---

## Giấy phép

MIT.
