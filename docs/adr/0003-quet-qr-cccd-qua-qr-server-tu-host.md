# Quét QR CCCD qua QR Server API tự host, không cho khách nhập tay

Chủ dự án (2026-12-21) quyết định khách tự đăng ký bằng cách chụp mã QR trên CCCD. Các trường định danh (số CCCD, họ tên, ngày sinh, giới tính, địa chỉ, ngày cấp) lấy từ QR và không ai sửa được, kể cả nhân viên tại quầy: đăng ký bắt buộc quét QR hoặc tải ảnh QR lên, và mọi CCCD gắn chip đều có QR. Hệ thống không lưu ảnh QR; chỉ lưu chuỗi văn bản thô giải mã được từ QR cùng các trường đã tách. Các chuỗi thô được giữ thành danh sách lịch sử kèm ngày đăng ký; nhân viên và ứng dụng không sửa, xóa được. Ngoại lệ duy nhất: chính khách đăng nhập và yêu cầu xóa CCCD thì chuỗi thô và các trường CCCD lập tức thành NULL, dòng lịch sử vẫn giữ. Chỉ khách tự quét khi đăng ký; nhân viên không quét hộ. Việc giải mã do **QR Server API** đảm nhận. Đây là một service Node tự host, chạy cạnh hệ thống, nghe `127.0.0.1`, có khóa API. Service có nhiều tầng giải mã, kể cả super-resolution, nên đọc được ảnh chụp mờ từ điện thoại. Trình duyệt gửi ảnh cho KTX-NguoiDung, rồi KTX-NguoiDung gọi QR Server. QR Server không được đưa ra Internet.

## Considered Options

- **Giải mã ngay trong trình duyệt bằng thư viện JS:** không phải gửi ảnh CCCD lên máy chủ, nhưng đọc kém với ảnh mờ hoặc nhỏ. Dữ liệu cũng do client tạo ra nên dễ bị sửa trước khi gửi.
- **Cho nhập tay (kể cả nhân viên nhập tại quầy khi QR hỏng):** dễ sai chính tả và dễ khai giả số CCCD. Bị loại hẳn, không có lối tắt nhập tay.

## Consequences

- Dữ liệu quét được server ký thành token phiên ngắn hạn. Khi nộp hồ sơ, server dùng dữ liệu trong token, không tin dữ liệu frontend gửi lại.
- QR không có chữ ký số, nên ai cũng tạo được QR giả. Nhân viên vẫn phải đối chiếu thẻ gốc.
- Hệ thống có thêm một tiến trình Node phải vận hành và giám sát. Đây là mã bên thứ ba cần rà soát trước khi triển khai, kể cả việc nó có ghi log hay giữ cache dữ liệu CCCD trong RAM không.
