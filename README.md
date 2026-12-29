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

```
run.bat
```

| Lệnh | Việc |
|---|---|
| `run.bat` | mở web + bảng quản trị |
| `run.bat push` | đẩy `docs/` lên GitHub |
| `run.bat export` | xuất lại `docs/data/*.js` từ nguồn |
| `run.bat check` | kiểm tra cú pháp + chạy test chấm điểm |

Cần **Node 22 trở lên**. Không cần `npm install`, không cần Rust, không cần database.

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
| **Nội dung** | thông báo đầu trang, bật/tắt bảo trì + nội dung hiển thị |
| **Dữ liệu** | xuất lại dữ liệu, xem cấu trúc thư mục |
| **Góp ý** | đọc góp ý và báo lỗi, ảnh hiện thẳng kèm link mở lớn |
| **Công cụ** | kiểm tra dữ liệu, kiểm tra giao diện, mở thư mục |

Góp ý lưu ở `admin-data/feedback/`: mỗi báo cáo một tệp `.json`, ảnh đính kèm nằm cạnh với
cùng tiền tố — chép cả cặp ra ngoài là gửi được cho người khác, không cần mở gì.

---

## Ba trạng thái của web công khai

| Tình huống | Học sinh thấy |
|---|---|
| Bình thường | web đầy đủ — kể cả khi máy thầy tắt |
| Bảo trì bật trong admin | màn hình bảo trì với đúng nội dung thầy viết |
| Góp ý không gửi được | nội dung lưu trên máy học sinh, có nút sao chép để gửi qua Zalo |

Muốn web công khai hiện thông báo của mình thì phải **chủ động bật bảo trì**, và khi đó cần
điền địa chỉ công khai của máy vào `docs/config.js`. Để trống thì web chạy hoàn toàn tĩnh.

---

## Cấu trúc

```
exam-server/
├── run.bat              một lệnh chạy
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
│   ├── config.js        địa chỉ server admin (để trống mặc định)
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

Sửa ngân hàng câu hỏi rồi bấm **Xuất lại** trong admin (hoặc `run.bat export`). Không sửa
tay `docs/data/`.

Đề được chia theo môn vì môn Hoá nặng 4,2 MB; giữ cả bốn môn trong RAM là 7 MB vô ích nếu
học sinh chỉ làm một môn.

---

## Kiểm thử

```
run.bat check
```

| Bộ | Kiểm gì |
|---|---|
| `test_core.py` | 20 ca chấm đáp án, điểm bài/đề, thưởng đăng nhập, phạt AI, ngưỡng 8,5, bảng vinh danh |
| `test_shuffle.py` | đảo đáp án 1.600 lần, không lặp câu, không sửa ngân hàng gốc |
| `test_feedback.py` | gửi góp ý, đính kèm ảnh, byte khớp sau base64, chặn `../` |

Test đọc hàm thật từ `docs/core.js` và `docs/app.js` chứ không viết lại — bản viết lại chỉ
chứng minh bản viết lại đúng.

---

## Giấy phép

MIT.
