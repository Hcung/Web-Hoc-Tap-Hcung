# Vận hành Hcung

## Chạy tại máy

Cần Node.js 22+. Từ thư mục `exam-server`:

```powershell
npm.cmd run check
npm.cmd run build
npm.cmd start
```

- Học sinh: http://127.0.0.1:8787/
- Quản trị: http://127.0.0.1:8787/admin/
- Kiểm tra tiến trình: `GET /healthz` hoặc `HEAD /healthz`.

Mặc định lắng nghe `127.0.0.1:8787`; có thể cấu hình `HOST` và `PORT`. Không cần database hay tài khoản dịch vụ để chạy máy chủ tĩnh. Các thao tác mở thư mục trong quản trị cần Windows.

## Ba nguồn dữ liệu

| Nguồn | Nội dung |
|---|---|
| `docs/` | Giao diện, dữ liệu học đã biên tập và hình. `npm run build` đóng gói vào `dist/site/`. |
| Máy giáo viên | Thông báo, bảo trì, API nhận góp ý tại máy, kiểm dữ liệu, xuất bản xem trước. |
| `window.HCUNG_API` | Máy chủ tài khoản. Thực hiện đăng ký, duyệt, đăng nhập, đổi mật khẩu, cộng điểm, bảng xếp hạng và nhận góp ý khi được cấu hình. |

Đặt địa chỉ máy chủ tài khoản tại `docs/config.js`. Biến môi trường `HCUNG_API` chỉ ghi đè địa chỉ cho phần quản trị Node, không tự sửa cấu hình công khai. Khi dịch vụ tài khoản không trả lời, màn đăng nhập thông báo **chế độ trên máy**. Có thể bấm **Thử lại** khi dịch vụ sẵn sàng. Tài khoản và điểm tạo tại máy không tự chuyển thành tài khoản lớp.

Tài khoản trực tuyến sử dụng các đường `/api/quiz/auth/` gồm `classes`, `register`, `login`, `session`, `logout`, `password`, `progress`, `board`, `classes-board` và `library`. Phiên trực tuyến lưu theo tab, thời gian không hoạt động 5 phút; đang làm đề thì ứng dụng gia hạn phiên. Cài đặt cá nhân, lịch sử chi tiết, sổ câu sai và bản nháp trên thiết bị không nằm trong phản hồi của máy chủ. Xoá dữ liệu trình duyệt sẽ xoá những nội dung cục bộ này.

### Địa chỉ máy giáo viên

Khi chạy bằng máy chủ ở localhost, ứng dụng đọc `/api/status` tại máy nếu `window.HCUNG_ADMIN` để trống. Bản GitHub Pages chỉ đọc trạng thái khi chỉ định `HCUNG_ADMIN`. Địa chỉ này **không** nhận mật khẩu tài khoản.

Nếu cần phục vụ thông báo qua tunnel, chạy riêng:

```powershell
cloudflared tunnel --url http://localhost:8787
```

Nhập URL HTTPS được cấp trong **Quản trị → Nội dung**. Lưu địa chỉ sẽ cập nhật `docs/config.js` nhưng không tự xuất bản. Giữ mặc định chỉ quản trị trên máy này. Không bật `EXAM_ADMIN_PUBLIC` trên máy có tunnel công khai. Cấu hình thêm origin hợp lệ bằng `EXAM_ALLOW_ORIGINS` nếu dùng tên miền khác.

### Góp ý

Ứng dụng ưu tiên gửi tới `HCUNG_API`, kế đến là `HCUNG_ADMIN` nếu không có `HCUNG_API`, cuối cùng mới dùng máy chủ localhost khi cả hai trống. Bảng quản trị tại máy chỉ đọc góp ý gửi tới chính máy này. Mỗi lượt tối đa 5 ảnh, PDF hoặc TXT với tổng 4 MB. Nếu dịch vụ tạm thời không nhận, ứng dụng cố lưu và cho gửi lại; khi không lưu được, giữ nội dung để sao chép.

### Kho ôn theo đợt

Trang `/admin/` của máy giáo viên là bảng cục bộ; nhập học liệu dùng [bảng quản trị tài khoản → Học liệu](https://sh12-license-server.onrender.com/admin/#library). Chọn kỳ, môn, tệp JSON/JS dữ liệu môn hoặc PDF → **Kiểm tra tệp → Lưu nháp → Phát hành**. Tệp chỉ xuất hiện trong mục Ôn theo đợt khi đã phát hành. Không cần đóng gói lại web tĩnh sau mỗi lần thêm bộ ôn.

Nếu máy chủ lớp dùng ổ tạm, hãy gắn ổ bền và trỏ `HCUNG_LIBRARY_DB` tới tệp SQLite trên ổ đó trước khi nhập tài liệu chính thức. Sao lưu từng bộ qua **Tải về**. [Cấu trúc tệp và cách lưu bền](https://github.com/Hcung/sh12-license-server/blob/main/docs/HOC_LIEU.md).

### Quản trị và dữ liệu

- Tổng quan và Công cụ: thống kê, kiểm tra tính nhất quán dữ liệu và liên kết JS/CSS nội bộ. Kiểm tra liên kết không thay cho kiểm thử trình duyệt.
- Lớp: xem dữ liệu qua dịch vụ tài khoản; tạo, xoá lớp và duyệt học sinh tại bảng quản trị dịch vụ đó.
- Dữ liệu: xuất thử bốn bộ JSON bằng `npm.cmd run export` hoặc nút trong quản trị. Kết quả ở `dist/from-source/data/` không được đưa vào `dist/site/`.
- Sao lưu tệp `admin-state.json`, thư mục `admin-data/feedback/`, `data/` và bản biên tập `docs/data/`. Phần phục vụ cục bộ thiết kế cho một tiến trình, không chia sẻ bộ đếm giới hạn giữa các máy.

## Phát hành

Với GitHub Pages có thể phục vụ trực tiếp `docs/` trên nhánh đã chọn. Nếu thay đổi giao diện, ghi nhận các tệp mới trong `docs/` cùng lúc, kiểm tra bản build trước khi phát hành. Đối với hosting tĩnh khác, xuất bản **nội dung của `dist/site/`**, không phải toàn bộ thư mục `dist/` hoặc dự án. Không đưa cấu hình riêng, dữ liệu quản trị hay tệp khóa vào thư mục công khai.
