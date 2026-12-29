# Hcung · Web Học Tập

Web ôn thi tốt nghiệp THPT chạy bằng Rust, một binary, không cần cài runtime.

## Chạy

> Muốn đưa trang lên GitHub Pages mà vẫn chạy server ở nhà: xem
> [CACH_CHAY.md](CACH_CHAY.md).

```
exam-server.exe
```

Mở `http://localhost:8787`.

Lần chạy đầu tự tạo `data/exam.db` và in ra mật khẩu admin **một lần duy nhất** trong log.
Chép lại mật khẩu đó trước khi đóng cửa sổ.

## Thư mục

```
exam-server/
├── exam-server.exe     binary, không cần cài gì thêm
├── data/
│   ├── bank.json       1.095 câu luyện tập (7 môn, 3 dạng)
│   ├── exam.json       252 đề thật, 11.680 câu, có đáp án
│   ├── vocab.json      1.969 từ A2–C2, đủ IPA + nghĩa + ví dụ
│   ├── grammar.json    806 câu ngữ pháp, 55 điểm, 4 dạng bài
│   └── exam.db         tự tạo — toàn bộ người dùng, điểm, lịch sử
└── web/
    ├── index.html
    ├── app.css
    └── app.js
```

Chép nguyên thư mục sang máy khác là chạy. Muốn giữ dữ liệu người dùng thì chép cả
`data/exam.db`; muốn bắt đầu sạch thì xoá nó đi, lần chạy sau tự tạo lại.

## Biến môi trường

| Biến | Mặc định | Việc |
|---|---|---|
| `EXAM_PORT` | `8787` | cổng nghe |
| `EXAM_DATA` | `data` | thư mục chứa json + db |
| `EXAM_STATIC` | `web` | thư mục chứa giao diện |
| `RUST_LOG` | `exam_server=info` | mức log |

Ví dụ đổi cổng:

```
set EXAM_PORT=9000
exam-server.exe
```

PowerShell: `$env:EXAM_PORT=9000`

## Sáu khu vực

| Khu | Việc |
|---|---|
| **Học** | chọn môn, làm từng câu, xem lời giải, hỏi AI giải thích thêm |
| **Đề thi** | 252 đề thật, lọc theo môn và học kỳ, làm cả đề rồi nộp, chấm theo trọng số |
| **Đấu trường** | 10 câu tính giờ, xếp hạng theo điểm, nghỉ 3 phút giữa các lượt |
| **Tiếng Anh** | 1.969 từ A2–C2 có phiên âm, kiểm tra từ, 806 câu ngữ pháp 4 dạng |
| **Bảng** | vinh danh theo ngày / tuần / tất cả |
| **Event** | 1–2 event mỗi ngày, nhận một lần |

Tab **Quản trị** chỉ hiện khi đăng nhập bằng tài khoản admin.

## Điểm và giới hạn

| Kênh | Điều kiện | Điểm |
|---|---|---:|
| Trả lời đúng | môn hệ số 2 / hệ số 1 | +4 / +2 |
| Thưởng tốc độ | dưới 0,6 × trung vị | +1 |
| Thưởng chuỗi | 10 câu đúng liên tiếp | +10 |
| Chuỗi ngày | số ngày liên tiếp × 5 | tối đa 30 |
| Event | do admin đặt | 20–60 |
| Đấu trường | điểm lượt đấu ÷ 3 | tối đa 30 |
| **Trần ngày** | | **240** |

Trần 240 làm cho việc cày điểm trở nên trung thực: thức cả đêm cũng chỉ bằng một giờ
học tập trung, nên bảng xếp hạng phản ánh sự đều đặn.

## Giám sát khi làm bài

Không chặn ai. Hệ thống đo ba lớp tín hiệu rồi hạ **trần mastery**:

```
suspicion = 0,35 × môi trường + 0,30 × nhịp độ + 0,35 × nội dung
mastery   = min(điểm thật, 100 − 45 × suspicion),  sàn 45
```

Dưới 0,15 thì hoàn toàn im lặng — đó là nhiễu trình duyệt, nói ra chỉ làm người học lo.

## Quyền riêng tư

Không lưu IP ở bất kỳ bảng nào. Không email, không số điện thoại, không dấu vân tay
thiết bị. Danh tính là một chuỗi ngẫu nhiên do trình duyệt tự sinh và giữ trong
`localStorage`, cộng một tên đăng nhập nếu người học tự tạo tài khoản.

Mật khẩu băm bằng Argon2id. Phiên là 32 byte ngẫu nhiên, trong database chỉ lưu SHA-256.

## Bảo trì

Tab **Quản trị → Hệ thống**: bật bảo trì, đặt tiêu đề lớn và nội dung hiển thị. Trang
bảo trì vẫn tải được (chỉ `/api` bị chặn, trừ `/api/meta`, `/api/health`, `/api/auth`,
`/api/admin`), nên người học đọc được thông báo và admin vẫn tắt được.

## Biên dịch lại

```
cargo build --release
```

Cần Rust 1.75 trở lên. Binary ra ở `target/release/exam-server.exe`.

## Kiểm thử

```
cargo test --release
```

Bao gồm: so khớp đáp án 3 dạng, trọng số đề, lọc đề, tạo câu từ vựng, chấm điểm
đấu trường.
