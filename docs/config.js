/*
  Địa chỉ máy chủ của web học tập.

  ## Một địa chỉ, hai việc

  `HCUNG_API` là máy chủ tài khoản (Render). Nó phục vụ đăng ký, đăng nhập, điểm và bảng
  xếp hạng — những thứ phải sống chung giữa các máy.

  `HCUNG_ADMIN` giữ nguyên nghĩa cũ: máy chủ ở nhà, chỉ để đọc thông báo và trạng thái bảo
  trì. Để trống thì web không gọi đi đâu cả; đó là mặc định đúng cho bản trên GitHub.

  ## Vì sao vẫn chạy được khi máy chủ chết

  Trang phải học được cả khi Render ngủ (gói miễn phí ngủ sau 15 phút không ai gọi). Mọi
  lệnh gọi đều có timeout và đều có đường lùi: `Accounts` tự chuyển sang chế độ offline và
  ghi rõ trên giao diện. Không có chỗ nào chặn trang vì một request phụ.
*/
window.HCUNG_API = 'https://sh12-license-server.onrender.com';

/* Để trống: không đọc thông báo từ máy ở nhà. Điền vào khi cần bật thông báo/bảo trì. */
window.HCUNG_ADMIN = 'https://sh12-license-server.onrender.com';
