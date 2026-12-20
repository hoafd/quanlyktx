# Quản lý chỗ ở (Ký túc xá)

Hệ thống cho thuê chỗ ở theo phòng và giường. Nhân viên duyệt khách, xếp phòng, chốt giá và dịch vụ, rồi thu tiền hằng kỳ. Người thuê là khách nói chung, không chỉ sinh viên.

## Con người

**Khách thuê**:
Người thuê chỗ ở, định danh duy nhất bằng **CCCD**. Có thể là sinh viên hoặc không.
_Tránh dùng_: Sinh viên (để chỉ người thuê nói chung), người dùng

**Sinh viên**:
Một **Khách thuê** có kèm thông tin học tập (mã số sinh viên, trường). Thông tin này không bắt buộc và không dùng để định danh.
_Tránh dùng_: MSSV (để định danh)

**Nhân viên**:
Người vận hành chỗ ở: xác minh **Tài khoản khách**, **Duyệt xếp phòng**, ghi chỉ số, thu tiền.
_Tránh dùng_: Cán bộ, Officer

**Quản trị viên**:
**Nhân viên** có toàn quyền, gồm cấu hình giá và quản lý tài khoản nhân viên.
_Tránh dùng_: Admin (trong giao diện)

## Định danh và tài khoản

**CCCD**:
Số căn cước công dân 12 chữ số của **Khách thuê**. Dùng để định danh và để khai báo **Tạm trú**.
_Tránh dùng_: CMND, số định danh (khi nói về khóa của Khách thuê)

**Tài khoản khách**:
Tài khoản do **Khách thuê** tự tạo bằng thông tin **CCCD**, đăng nhập bằng số điện thoại. Email không bắt buộc. Phải được **Nhân viên** xác minh thì mới đi tiếp được sang **Duyệt xếp phòng**. Việc xác minh gồm đối chiếu CCCD và xác nhận số điện thoại qua Zalo. Quên mật khẩu thì Nhân viên đặt lại tại quầy. Tài khoản vẫn còn sau khi Khách thuê trả phòng; khách quay lại dùng chính tài khoản đó để xin thuê lần nữa. Sau khi trả phòng, Khách thuê có thể tự **Xóa CCCD**, và việc đó cũng xóa luôn Tài khoản khách.

**Xóa CCCD**:
Việc **Khách thuê** tự yêu cầu xóa dữ liệu **CCCD** của mình, chỉ được làm sau khi trả phòng. Dữ liệu bị xóa ngay và **Tài khoản khách** chấm dứt; muốn thuê lại phải tạo tài khoản mới.
Họ tên, số điện thoại, địa chỉ đã ghi trên **Hợp đồng**, **Hóa đơn**, **Biên lai** cũ vẫn giữ nguyên; chỉ số CCCD bị xóa.
_Tránh dùng_: xóa khách, xóa hồ sơ (hợp đồng và hóa đơn cũ vẫn còn)

**Tạm trú**:
Việc khai báo cư trú của **Khách thuê** với cơ quan công an. Hệ thống lưu và xuất dữ liệu cho việc này, nhưng không tự nộp.

## Chỗ ở

**Tòa nhà**:
Công trình chứa nhiều **Phòng**. Mỗi tòa có thể có một **Nhóm Zalo tòa nhà**.

**Nhóm Zalo tòa nhà**:
Nhóm chat Zalo của một **Tòa nhà**, nơi **Nhân viên** thêm **Khách thuê** đang ở để liên lạc và báo tin.

**Phòng**:
Đơn vị chỗ ở trong một **Tòa nhà**, gồm một hoặc nhiều **Giường**, và có giá niêm yết.

**Giường**:
Chỗ ở của một **Khách thuê** trong **Phòng**. Mỗi thời điểm chỉ thuộc tối đa một **Hợp đồng** đang hiệu lực.

## Thuê và tiền

**Duyệt xếp phòng**:
Quyết định của **Nhân viên** cho một **Khách thuê**: chọn **Phòng**/**Giường**, chốt **Giá thuê** và các **Dịch vụ** sẽ dùng.
_Tránh dùng_: Duyệt đơn (khi không rõ duyệt cái gì)

**Giá thuê**:
Giá chốt cho một **Khách thuê** khi **Duyệt xếp phòng**. Có thể khác giá niêm yết của **Phòng**.
_Tránh dùng_: Giá phòng (khi nói về giá chốt cho khách)

**Dịch vụ**:
Khoản ngoài tiền chỗ ở mà **Khách thuê** dùng và trả theo kỳ, ví dụ điện, nước, internet, gửi xe.
_Tránh dùng_: Phí (khi nói về thứ khách đăng ký dùng)

**Hợp đồng**:
Thỏa thuận thuê giữa **Khách thuê** và bên cho thuê. Ghi **Giường**, **Giá thuê**, **Dịch vụ** và thời hạn.

**Hóa đơn**:
Yêu cầu thanh toán gửi **Khách thuê** cho một kỳ hoặc một khoản phạt, gắn với **Hợp đồng**.

**Biên lai**:
Ghi nhận một lần **Khách thuê** trả tiền cho một **Hóa đơn**. Một hóa đơn có thể có nhiều biên lai.
_Tránh dùng_: Phiếu thu, thanh toán (khi nói về bản ghi)

**Chỉ số điện nước**:
Số đọc đồng hồ điện, nước của một **Phòng** trong một kỳ. Là căn cứ tính tiền **Dịch vụ** điện, nước.

**Biểu giá**:
Bộ **Bậc giá** có tên, dành cho điện hoặc nước, được gán cho **Phòng** và áp cho tổng tiêu thụ của cả phòng. Ví dụ "Điện miễn phí 400 số đầu" nghĩa là cả phòng dùng chung 400 số miễn phí. Mỗi phòng có thể dùng một biểu giá khác nhau.
_Tránh dùng_: Bảng giá, cấu hình phí (khi nói về bộ bậc)

**Bậc giá**:
Một khoảng tiêu thụ trong **Biểu giá** có chung đơn giá. Khoảng này kéo dài từ ngay sau bậc trước đến cận trên của nó; bậc cuối không có cận trên.

**Vi phạm**:
Hành vi sai nội quy của **Khách thuê** do **Nhân viên** ghi nhận. Có thể kèm tiền phạt.
_Tránh dùng_: Kỷ luật (khi nói về một lần vi phạm)
