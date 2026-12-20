# Báo cáo rà soát: Frontend Sinh viên, Cán bộ, Xác thực & Postman

Phạm vi: `Frontend-React/src/pages/student/*` (11 trang), `pages/officer/*` (7 trang), `pages/auth/Login.tsx`, `ChangePassword.tsx`, thư mục `Postman/`.
Cách làm: chỉ đọc mã; đối chiếu từng lời gọi API với `KTX-Gateway/KTX-Gateway/ocelot.json`, controller `KTX-NguoiDung` / `KTX-Admin`, stored procedure và schema trong `Database/`. Không chạy ứng dụng, không chạy `tsc` (repo chưa có `node_modules`). Mục nào dựa trên suy luận từ SP/schema mà chưa chạy thật được ghi "Cần xác minh".

## 1. Tóm tắt

- Tổng cộng **40 phát hiện**: **4 Nghiêm trọng**, **11 Cao**, **16 Trung bình**, **9 Thấp** (33 phát hiện FE2-xx + 7 phát hiện Postman PM-xx; trong đó có 3 mục đối chiếu lỗi phía backend, ghi rõ "[BE]").
- **Nguyên nhân gốc chung**: frontend viết theo một "hợp đồng dữ liệu tưởng tượng" (tên trường `tenPhong`, `giaThue`, `soTien`, `maDangKy`, `matKhauCu`...) không khớp backend thật (`SoPhong`, `GiaPhong`, `SoTienThu`, `MaDon`, `OldPassword`...). Build chỉ chạy `vite build` (không `tsc`), lint script hỏng, nên không có lưới an toàn nào bắt lỗi này. Hậu quả: nhiều trang hiển thị `0 đ`, ô trống, hoặc thao tác thất bại.
- **Chức năng hỏng hoàn toàn**: Đổi mật khẩu (cả 3 vai trò) luôn báo "Mật khẩu cũ không đúng"; Dashboard sinh viên luôn rỗng (endpoint `/user/api/home` chỉ là stub); Cán bộ không thể duyệt/từ chối đơn đăng ký (id gửi lên là `undefined`); xác nhận hợp đồng của sinh viên không bao giờ chạy được.
- **Bảo mật**: không thấy IDOR từ client. Mọi trang sinh viên không gửi `MaSinhVien` hay id người dùng; backend lấy từ JWT (`MaTaiKhoan` -> `TaiKhoan.MaSinhVien`) và kiểm tra quyền sở hữu hóa đơn/thông báo. Rủi ro lớn nhất nằm ở backend mà Postman collection để lộ: `POST /auth/register` không cần xác thực và nhận `VaiTro` từ client (tạo được tài khoản Admin), và Login không kiểm tra tài khoản bị khóa. Trang Login còn hiển thị sẵn nút điền mật khẩu admin.
- **Phân quyền Officer**: mọi endpoint `/admin/api/*` mà trang Officer gọi đều là `[Authorize(Roles = "Admin,Officer")]` nên không bị 403. Ngược lại, Officer cũng có quyền DELETE trên hầu hết controller admin, phần này nên để agent backend xem xét.
- **Postman**: collection bám sát route backend (đa số khớp). Nhưng có request phá hoại chạy theo thứ tự chữ cái (xóa/khóa/đặt lại mật khẩu user 1), một biến `token` dùng chung cho 3 vai trò, mật khẩu demo ghi thẳng trong env và body, thiếu 4 endpoint, tài liệu kết quả test tham chiếu file `run-api-tests.js` không tồn tại.

## 2. Phát hiện

Thang mức độ: Nghiêm trọng = chức năng cốt lõi hỏng hoặc lỗ hổng chiếm quyền; Cao = sai dữ liệu/thao tác thất bại trên luồng chính; Trung bình = sai lệch có đường vòng hoặc ảnh hưởng chất lượng; Thấp = tinh chỉnh.

| ID | Mức độ | File:dòng | Vấn đề | Hậu quả | Đề xuất sửa |
|---|---|---|---|---|---|
| FE2-01 | Nghiêm trọng | `pages/auth/ChangePassword.tsx:39-49`; `KTX-NguoiDung/Controllers/StudentsController.cs:299-303`; `KTX-Admin/Controllers/AuthController.cs:518-522` | FE gửi `{matKhauCu, matKhauMoi}`, backend (cả 2 service) bind `{OldPassword, NewPassword}`. Case-insensitive không giúp vì tên khác hẳn. | `OldPassword` luôn rỗng nên mọi lần đổi mật khẩu của Admin, Officer, Student đều trả 400 "Mật khẩu cũ không đúng". | Gửi `{ oldPassword: matKhauCu, newPassword: matKhauMoi }`. |
| FE2-02 | Nghiêm trọng | `hooks/useStudentHome.ts:23-24`; `pages/student/Dashboard.tsx:10-19`; `KTX-NguoiDung/Controllers/HomeController.cs:10-11` | Dashboard sinh viên đọc `data.room/bills/contracts/requests/notifications` từ `/user/api/home`, nhưng endpoint này chỉ trả `{ status: "ok" }` và còn không có `[Authorize]`. | Trang chủ sinh viên luôn hiện "Chưa có phòng", 0 hóa đơn, 0 hợp đồng, không có thông báo, dù dữ liệu có thật. | Gộp dữ liệu phía FE từ các endpoint `/my` có sẵn (rooms/current, bills/my, contracts/my, registrations/my-registrations, notifications/my) hoặc làm endpoint `/home` thật có `[Authorize(Roles="Student")]`. |
| FE2-03 | Nghiêm trọng | `pages/officer/Registrations.tsx:97-120`; `pages/student/Requests.tsx:159-160`; `types/api.ts:189` | Hai trang dùng `r.maDangKy`, backend trả `MaDon` (-> `maDon`; trang admin `pages/admin/Registrations.tsx:102` dùng đúng `maDon`). | Officer bấm Duyệt/Từ chối gọi `PUT /admin/api/registrations/undefined` (404). Cột Mã trống và `key` trùng `undefined` cho mọi dòng (cả trang sinh viên). Cán bộ không xử lý được đơn đăng ký. | Đổi toàn bộ thành `r.maDon`. |
| FE2-04 | Nghiêm trọng [BE] | `KTX-Admin/Controllers/AuthController.cs:114-127`; `ocelot.json` (route `/auth/{everything}` không có AuthenticationOptions); `Postman collection: "Register Account"` | `POST /auth/register` không có `[Authorize]`, nhận `VaiTro` và `MaSinhVien` từ body; collection còn có sẵn request mẫu `VaiTro: "Officer"` không gửi token. | Bất kỳ ai gọi được gateway đều tự tạo tài khoản Admin/Officer rồi đăng nhập. | `[Authorize(Roles="Admin")]` cho `register`, hoặc ép `VaiTro="Student"` cho đăng ký công khai. Cần agent backend xác nhận và xử lý. |
| FE2-05 | Cao (Cần xác minh runtime) | `pages/officer/Registrations.tsx:32`; `pages/officer/ChangeRequests.tsx:32`; `KTX-Admin/Controllers/RegistrationController.cs:130-141`; `ChangeRequestsController.cs:122-135`; `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:113-149` | Duyệt/từ chối chỉ gửi `{ trangThai }`. API `PUT /{id}` là cập nhật toàn bộ (`DonDangKy`/`YeuCauChuyenPhong` đầy đủ) nên `MaSinhVien`=0, `PhongHienTai`=0, `LyDo`=null. SP gán thẳng `SET MaSinhVien = @MaSinhVien`. | Rất có thể vi phạm khóa ngoại và trả 500; nếu không thì ghi đè sai dữ liệu. Tài liệu Postman ghi rõ harness phải "fetch object trước rồi gửi full payload" mới chạy. Trang admin cùng lỗi mẫu (`pages/admin/Registrations.tsx:102,113`). | Fetch bản ghi rồi PUT lại đủ trường, hoặc tốt hơn thêm endpoint `PUT /{id}/status` (backend) chỉ nhận `{trangThai, ghiChu}`. |
| FE2-06 | Cao | `pages/student/Contract.tsx:19,32,42,106-108`; `KTX-NguoiDung/Controllers/ContractsController.cs:66-119,121,145` | (a) Xác nhận hợp đồng dùng `POST`, backend là `PUT my/{id}/confirm` -> 405. (b) FE dùng trạng thái `Chờ xác nhận`/`Đang hoạt động`, DB dùng `Chờ duyệt`/`Có hiệu lực`. (c) `/my/current` chỉ trả hợp đồng `Có hiệu lực` còn trong hạn, nếu không có thì 404 và FE hiện lỗi đỏ thay vì "chưa có hợp đồng". (d) `tienDatCoc`, `tenPhong`, `hoTen` không tồn tại. | Nút "Xác nhận hợp đồng" không bao giờ hiện, và nếu hiện cũng 405. Hợp đồng chờ duyệt không xem được. Tiền đặt cọc luôn `0 đ`, không hiện giá phòng thật. | Dùng `GET /my`, chọn hợp đồng `Chờ duyệt` trước; `needsConfirmation = trangThai === 'Chờ duyệt'`; `apiClient.put`; bắt 404 thành trạng thái rỗng; hiển thị `giaPhong`. |
| FE2-07 | Cao | `pages/student/Payments.tsx:29,74,75`; `KTX-NguoiDung/Controllers/ReceiptsController.cs:48,50` | Backend trả `SoTienThu`, `PhuongThucThanhToan`; FE đọc `soTien`, `phuongThuc` (chỉ có alias `ngayThu` -> `ngayThanhToan` trong `apiClient.ts:77`). | Cột Số tiền `0 đ`, tổng "Đã thanh toán" `0 đ` (cộng `undefined` ra NaN), cột Phương thức trống. | Đổi sang `soTienThu`/`phuongThucThanhToan` (và cập nhật `types/api.ts` `Receipt`). |
| FE2-08 | Cao | `pages/student/Room.tsx:7-15,30-35,81-86,96,113,160-163`; `pages/student/Requests.tsx:108`; `KTX-NguoiDung/Controllers/RoomsController.cs:109-150,152-190` | FE kỳ vọng `tenPhong`, `giaThue`, `toaNha{}`, `giuong{}`, `danhSachSinhVien[]`; backend `/rooms/current` trả đối tượng phẳng `SoPhong, TenToaNha, SoGiuong, LoaiPhong, GiaPhong, TrangThai`. `/rooms/current` trả 404 khi chưa có phòng, mà `Promise.all` ném lỗi làm cả trang (cả tab Phòng trống) hiện lỗi. | Tên phòng trống, giá `0 đ`, Địa chỉ/Số tầng `N/A`, không có thẻ giường và danh sách bạn cùng phòng (chức năng "giả"). Danh sách chọn phòng khi đăng ký hiện " - Tòa A" không có tên phòng. Sinh viên chưa xếp phòng thấy lỗi thay vì thông báo. | Đổi sang `soPhong`, `giaPhong`, `tenToaNha`; bắt 404 riêng; bỏ khối giường/bạn cùng phòng hoặc yêu cầu backend bổ sung. |
| FE2-09 | Cao | `pages/student/Requests.tsx:17,48,100-110`; `KTX-NguoiDung/Controllers/RegistrationController.cs:93,173` | FE gửi `{maToaNha, maPhongYeuCau, ghiChu}`, backend nhận `{MaPhongDeXuat, LyDo, GhiChu}`. Ô chọn phòng cho phép giá trị `0` mà `required` không chặn. | Đơn đăng ký được tạo nhưng `MaPhongDeXuat = NULL`, nguyện vọng phòng bị mất; cán bộ thấy "N/A". Có thể gửi đơn không chọn phòng. | Gửi `maPhongDeXuat` và `lyDo`; validate `maPhongYeuCau > 0` trước submit. |
| FE2-10 | Cao | `pages/officer/DisciplineScores.tsx:42-48,102-103,152,163`; `pages/student/DisciplineScores.tsx:28-31`; `Database/02_Constraints.sql:163-167`; `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:125-130` | DB và SP dùng thang 0-100 (CHECK 0..100, "Xuất sắc" >= 90). FE giới hạn nhập `max=10`, xếp loại 9/8/7/5, màu theo 8/6. | Cán bộ không nhập được điểm hợp lệ (vd 85); nhập 8 thì thành "Tốt" nhưng thực tế là 8/100. Xếp loại sinh ra sai và lệch với SP trừ điểm. Màu điểm bên sinh viên luôn xanh. | Đổi `max={100}`, ngưỡng 90/80/70/60 (khớp SP), màu theo thang 100. |
| FE2-11 | Cao | `pages/officer/MeterReadings.tsx:14-20,52-53,107,112-113,179-180`; `KTX-Admin/Models/ChiSoDienNuoc.cs`; `Controllers/MeterReadingsController.cs:68-98` | Backend lưu 1 dòng/phòng/tháng với `ChiSoDien` và `ChiSoNuoc`. Form FE có ô "Loại" (Điện/Nước), "Chỉ số cũ", "Chỉ số mới" rồi ép `chiSoMoi -> chiSoDien`, `chiSoCu -> chiSoNuoc`. Ô chọn phòng hiển thị `r.tenPhong` (không tồn tại). | Dữ liệu điện nước ghi sai ngữ nghĩa (chỉ số "cũ" lưu thành chỉ số nước, bất kể chọn Điện hay Nước), tính hóa đơn sai. Dropdown phòng toàn mục trống nên không chọn được. | Form đúng mô hình: Phòng (`soPhong - tenToaNha`), Tháng, Năm, Chỉ số điện, Chỉ số nước. Bỏ ô Loại/cũ/mới. |
| FE2-12 | Cao | `pages/officer/ChangeRequests.tsx:100-101`; `pages/officer/Dashboard.tsx:48-50`; `pages/student/Requests.tsx:190-191`; `KTX-Admin/Controllers/ChangeRequestsController.cs:36-48`; `KTX-NguoiDung/Controllers/ChangeRequestsController.cs:46-48` | Backend chỉ trả id `PhongHienTai`, `PhongMongMuon`, không có tên phòng lẫn tên sinh viên. FE đọc `maPhongHienTai`, `maPhongYeuCau`, `tenPhong*`, `hoTen`. | Cột "Phòng hiện tại/yêu cầu" và "Sinh viên" trống (chỉ còn `maSinhVien`) ở Officer, Dashboard Officer và trang Yêu cầu của sinh viên. Cán bộ duyệt chuyển phòng mà không biết chuyển từ đâu đến đâu. | Đổi sang `phongHienTai`/`phongMongMuon` và tra tên từ danh sách phòng/sinh viên đã tải, hoặc để backend JOIN trả thêm tên. |
| FE2-13 | Cao | `pages/student/Profile.tsx:34,80-81,94-95,106-107,153,162`; `KTX-NguoiDung/Controllers/StudentsController.cs:50,289-297` | (a) FE dùng `soDienThoai`, backend `SDT` (-> `sDT`): sửa số điện thoại không lưu và hiển thị luôn "N/A". (b) Trường `cccd` không có trong DB. (c) `trangThai` là boolean nhưng FE so với `'Đang ở'`. (d) `ngaySinh` là ISO datetime đưa vào `<input type="date">` nên ô trống. | Sinh viên không cập nhật được SĐT; hiển thị CCCD giả; trạng thái luôn badge xám hiện `true`; ngày sinh bị trống khi sửa. Không validate SĐT (backend có CHECK `CK_SinhVien_PhoneFormat`). | Dùng `sDT`, bỏ `cccd`, hiển thị `trangThai ? 'Đang ở' : 'Rời KTX'`, cắt `ngaySinh.slice(0,10)`, validate SĐT `^(0\d{9}|\+84\d{9,10})$`. |
| FE2-14 | Cao | `pages/auth/Login.tsx:82-106`; `utils/constants.ts:160-164`; `Database/SeedData/16_SeedData_Student.sql:64-71` | Trang Login luôn hiển thị 3 nút "Admin/Officer/Student" tự điền `admin/admin@123`, `officer/officer@123`, `student/student@123` (cả trong bundle production). Mật khẩu seed của `student` là hash của `123456` theo comment seed, không phải `student@123`. | Ai mở trang đăng nhập cũng đăng nhập được tài khoản quản trị mặc định. Nút Student rất có thể không đăng nhập được (Cần xác minh bằng bcrypt). | Chỉ render khối demo khi `import.meta.env.DEV`; xóa `DEMO_ACCOUNTS`; đổi mật khẩu mặc định khi triển khai; sửa lại mật khẩu student cho khớp. |
| FE2-15 | Cao [BE] | `KTX-Admin/Controllers/AuthController.cs:48` (và 28-110) | `Login` đọc `TrangThai` nhưng không kiểm tra; cũng không dùng `SoLanDangNhapSai`/`NgayKhoa`. | Tài khoản bị khóa (`PUT /auth/users/{id}/lock`) vẫn đăng nhập được; không có chống dò mật khẩu. | Từ chối khi `trangThai == false`, tăng bộ đếm đăng nhập sai. Agent backend xử lý. |
| FE2-16 | Trung bình | `pages/student/Violations.tsx:30,89`; `pages/officer/Violations.tsx:22,158-159,202`; `Database/01_Tables.sql` (KyLuat `DEFAULT N'Chưa xử lý'`); SP `sp_KyLuat_Create` | FE dùng trạng thái `Chưa nộp phạt`/`Đã nộp phạt`; DB/SP/seed dùng `Chưa xử lý`/`Đã xử lý`. | Thẻ "Chưa nộp phạt" của sinh viên luôn 0 với dữ liệu seed; badge luôn "warning" cho cả bản ghi đã xử lý. Dữ liệu cán bộ nhập (`Chưa nộp phạt`) lệch với dữ liệu hệ thống. | Thống nhất một tập trạng thái (nên `Chưa xử lý`/`Đã xử lý`) và đặt ở `utils/constants.ts`. |
| FE2-17 | Trung bình | `pages/officer/Violations.tsx:72,151-152` | Khi sửa vi phạm, `ngayViPham` lấy nguyên ISO (`2024-01-10T00:00:00`) gán vào `<input type="date" required>`; ô hiển thị trống nên trình duyệt chặn submit. | Cán bộ phải nhập lại ngày mới sửa được bất kỳ vi phạm nào. | `ngayViPham: v.ngayViPham?.slice(0,10)`. |
| FE2-18 | Trung bình | `pages/officer/Reports.tsx:40,31-34,21-23`; `Database/StoredProcedures/13_SP_BusinessLogic.sql:383` | `tyLeLapDay` backend đã là phần trăm (`*100.0`), FE nhân thêm 100 nên hiện 4500%. `soPhongCoSinhVien` thực chất đếm sinh viên (JOIN SinhVien) nên "Trống" có thể âm. Trang bỏ qua `isError`. | Báo cáo lấp đầy sai. Lỗi API bị che thành "Không có dữ liệu". | Bỏ `* 100`; xử lý `isError`; phần SP đếm sai chuyển agent backend (Cần xác minh). |
| FE2-19 | Trung bình | `pages/student/Bills.tsx:40-46,133`; `KTX-NguoiDung/Controllers/BillsController.cs:160-173` | (a) `handleRowClick` đóng chi tiết thay vì chuyển sang hóa đơn khác khi đang mở một hóa đơn. (b) Cột "Tên phí" đọc `tenPhi` không có trong API (`ChiTietHoaDon` chỉ có `LoaiChiPhi`, `GhiChu`). (c) Không hiển thị hạn thanh toán/ngày thanh toán dù API trả `HanThanhToan`, `NgayThanhToan`. (d) Lỗi tải chi tiết bị nuốt (`catch {}`) thành "Không có chi tiết". | Khó xem chi tiết nhiều hóa đơn, cột trống, sinh viên không thấy hạn đóng tiền. | Lưu `selectedId`; dùng `ghiChu` thay `tenPhi`; thêm cột Hạn thanh toán; hiển thị lỗi chi tiết. |
| FE2-20 | Trung bình | `pages/student/Services.tsx:17,30-64,108-112,129-130` | Bảng giá dịch vụ đọc `maPhi,tenPhi,soTien,moTa`, API trả `MaMucPhi,TenMucPhi,GiaTien,GhiChu`. Danh sách 6 dịch vụ (WiFi, nước, điện, gửi xe, PCCC, giờ giấc) và thông tin liên hệ (`(028) 1234-5678`, `ktv@uni.edu.vn`, "Tầng 1, Tòa nhà A") là dữ liệu cố định, tất cả `available: true`. Đường dẫn `by-type/Dịch vụ` không `encodeURIComponent`. | Bảng giá hiện dòng trống, `key` undefined; thông tin giả có thể sai thực tế. | Sửa tên trường; lấy nội dung từ cấu hình/API hoặc ghi rõ là thông tin tĩnh; mã hóa URL. |
| FE2-21 | Trung bình | `officer/Registrations.tsx:10,23`; `officer/ChangeRequests.tsx:10,23`; `officer/Violations.tsx:11,37`; `officer/DisciplineScores.tsx:10,36`; `officer/MeterReadings.tsx:11,37`; `student/Requests.tsx:11,31`; `officer/Reports.tsx:21-23`; `officer/Dashboard.tsx:9-13` | 5 trang officer và trang Requests của sinh viên `setError(...)` nhưng không bao giờ render `error`; Dashboard/Reports bỏ qua `isError`. | Khi API lỗi (401/403/500) bảng hiện "Không có dữ liệu", người dùng tưởng chưa có dữ liệu. | Render `error` (hoặc dùng React Query và `isError`) ở mọi trang; thêm nút Thử lại. |
| FE2-22 | Trung bình | `hooks/useRegistrations.ts:15-19,22-33`; `hooks/useContracts.ts:17`; `hooks/useStudentHome.ts:40-42` | Hooks gọi endpoint không tồn tại: `PUT /registrations/{id}/approve|reject`, `PUT /change-requests/{id}/approve|reject`, `PUT /user/api/notifications/my/{id}` (backend chỉ GET). `useExtendContract` dùng `PUT .../extend` nhưng backend là `POST`. Các hook này không được trang nào dùng. | Mã chết đánh lừa người sửa sau; nếu ai gắn vào sẽ lỗi 404/405. | Xóa hoặc sửa theo route thật; dùng chúng thay cho `apiClient` trực tiếp trong trang (xem FE2-27). |
| FE2-23 | Trung bình [BE] | Mọi `KTX-Admin/Controllers/*.cs` trừ `CauHinhPhiController` (`[Authorize(Roles = "Admin,Officer")]`) | Officer có đủ quyền POST/PUT/DELETE trên Tòa nhà, Phòng, Sinh viên, Hóa đơn, Biên lai... dù UI officer chỉ cần đăng ký, chuyển phòng, điện nước, kỷ luật, điểm rèn luyện, báo cáo. | Không phải lỗi 403 ở UI, nhưng quyền thực tế rộng hơn chức năng giao; token Officer gọi API trực tiếp xóa được dữ liệu. | Agent backend: tách policy theo hành động (đọc cho Officer, ghi cho Admin) trừ nhóm nghiệp vụ Officer phụ trách. |
| FE2-24 | Trung bình | `Frontend-React/package.json:6-11`; `Frontend-React/lint_log.txt` | Script `build` chỉ `vite build` (không `tsc --noEmit`); `lint` dùng `--ext` không hợp lệ với ESLint 10 (log báo lỗi) và chỉ quét `js,jsx`. Các trang sai kiểu (`Profile.tsx` dùng `cccd`, `soDienThoai` ngoài type `Student`; `Contract.tsx` dùng `tienDatCoc`; `Services.tsx` dùng `maPhi`; `Requests.tsx` dùng `maDangKy`) vẫn build thành công. | Lỗi tên trường ở FE2-03/06/07/08/13/20 không bị phát hiện. | Thêm `"typecheck": "tsc -b --noEmit"` vào CI; sửa script lint theo flat config. Cần xác minh danh sách lỗi `tsc` thực tế. |
| FE2-25 | Trung bình | `pages/student/Requests.tsx` (không có form); `utils/constants.ts:145` (`USER_CHANGE_REQUESTS` không được dùng); `KTX-NguoiDung/Controllers/ChangeRequestsController.cs:69` | Backend có `POST /user/api/change-requests` nhưng trang Yêu cầu không có form tạo yêu cầu chuyển phòng, chỉ xem. Tab "Yêu cầu chuyển phòng" tồn tại nhưng không tạo được dữ liệu. | Sinh viên không thể gửi yêu cầu chuyển phòng qua UI. | Thêm form (phòng hiện tại lấy từ `/rooms/current`, phòng muốn lấy từ `/rooms/available`, lý do). |
| FE2-26 | Trung bình | `pages/officer/MeterReadings.tsx:70-74,151-152`; `KTX-Admin/Controllers/MeterReadingsController.cs:232-243,305` | Input chấp nhận `.csv` và ghi "Định dạng: .xlsx, .xls, .csv" nhưng backend chỉ nhận `.xlsx/.xls`. Sau import luôn báo "Nhập Excel thành công!" dù response có `importedCount`, `errorCount`, `errors`. Không có nút tải file mẫu (`GET /meter-readings/template` có sẵn). | Import CSV bị 400; import lỗi toàn bộ vẫn báo thành công. | Bỏ `.csv`; hiển thị số dòng thành công/lỗi và danh sách lỗi; thêm link tải template (cần gửi kèm token). |
| FE2-27 | Trung bình | Toàn bộ `pages/officer/*`, `pages/student/*` (30 `useEffect`+`useState` thủ công) | Trang student/officer tự quản lý fetch/loading/error bằng state, trong khi hạ tầng React Query và `Alert`/`Modal`/`DataTable` đã có và được trang admin dùng. Code trùng lặp lớn giữa Officer và Admin (xem mục 3.4). | Lặp mã, lỗi sửa một chỗ không sửa chỗ kia (đã xảy ra: Officer sai `maDangKy`, Admin đúng); dữ liệu không dùng chung cache. | Chuyển sang hooks React Query; dùng chung component theo `role`. |
| FE2-28 | Thấp | `contexts/AuthContext.tsx:100-101,63-73`; `api/apiClient.ts:156-158` | Token và user lưu `localStorage`, không kiểm tra hạn (`expiresIn` bị bỏ qua), chỉ đăng xuất khi gặp 401. Điều hướng theo `user.vaiTro` đọc từ localStorage (chỉ là UX; backend vẫn kiểm role). | Rủi ro XSS lấy token; người dùng với token hết hạn thấy lỗi khi gọi API đầu tiên. | Cân nhắc cookie `HttpOnly`; kiểm tra `exp` khi khởi động. Không gấp. |
| FE2-29 | Thấp | `api/apiClient.ts:185-200`; `KTX-Gateway/UnauthorizedMiddleware.cs:25-37` | Lỗi 400 của model validation (`ProblemDetails`: `title`/`errors`) không có `message` nên FE hiện "HTTP error! status: 400". 403 do role sai được gateway gắn body `"Unauthorized"` (không đăng xuất, nhưng thông báo gây nhầm). | Thông báo lỗi nghèo nàn. | Đọc `errorData.message ?? errorData.title`, ghép `errors`; thông báo riêng cho 403. |
| FE2-30 | Thấp | `pages/officer/Dashboard.tsx:96,115,132-147`; `pages/student/Dashboard.tsx:97,140-155`; `components/layout/StudentLayout.tsx:108`, `OfficerLayout.tsx:86` | Dùng `<a href>` nên tải lại cả trang thay vì `<Link>`; tiêu đề header luôn "Dashboard"; class `bg-info` không có CSS (badge "Khá", "Đang xử lý" mất màu); import `React` thừa. | Mất state SPA, giao diện chưa nhất quán. | Dùng `Link`, tiêu đề theo route, thêm `.bg-info`. |
| FE2-31 | Thấp | `pages/student/Fees.tsx:29,47`; `pages/student/DisciplineScores.tsx:23-26,48` | "Tổng tiền phí" cộng đơn giá khác đơn vị (phí tháng + `VND/kWh` + `VND/m3`) nên vô nghĩa; điểm TB "N/A" thành `Number('N/A')` = NaN rồi hiện màu đỏ. | Số liệu gây hiểu nhầm. | Bỏ thẻ tổng; xử lý rỗng riêng. |
| FE2-32 | Thấp | `pages/student/Profile.tsx:34-39`; `pages/auth/ChangePassword.tsx:50-54` | Sau cập nhật hồ sơ không gọi `updateUser` nên tên ở sidebar cũ; đổi mật khẩu thành công chỉ `navigate(-1)`, không buộc đăng nhập lại; chính sách mật khẩu chỉ >= 6 ký tự, không kiểm tra khác mật khẩu cũ. | UX/bảo mật nhẹ. | Gọi `updateUser`; đặt policy mạnh hơn (cả backend). |
| FE2-33 | Thấp | `components/layout/NotificationDropdown.tsx:65-69` | Với Officer/Admin hiện câu "Admin/Officer xem tại menu hệ thống" nhưng `OfficerLayout.tsx` không có mục Thông báo quá hạn nào. | Hướng dẫn sai. | Sửa câu chữ hoặc thêm mục menu. |
| PM-01 | Trung bình | `Postman/QuanLyKTX.postman_collection.json` (folder `🔐 Authentication`) | Các request `DELETE /auth/users/1`, `PUT /auth/users/1/reset-password` (`newpassword123`), `PUT /auth/users/1/lock`, `POST /auth/change-password` nằm cùng cấp với Login và các request được sắp theo thứ tự chữ cái (Change Password, Delete, Get... đứng trước Login). | Chạy Collection Runner có thể xóa/khóa/đặt lại mật khẩu tài khoản id=1 (thường là admin) hoặc đổi mật khẩu đang dùng. | Dùng biến `{{target_user_id}}`; tách thư mục "Destructive" tắt mặc định; đặt Login lên đầu. |
| PM-02 | Trung bình | `postman_collection.json` (Login Admin/Officer/Student: `pm.environment.set('token', ...)`; 138/142 request có header `Authorization: Bearer {{token}}` viết tay) | Cả 3 lần đăng nhập ghi đè cùng biến `token`; không có biến theo vai trò; auth không đặt ở cấp collection. | Chạy tuần tự sẽ kết thúc bằng token Student nên các request Admin trả 403; không kiểm thử phân quyền đúng vai trò. | Biến `token_admin/token_officer/token_student`; đặt `auth` Bearer ở cấp folder; đặt `{{token_xxx}}` theo vai trò. |
| PM-03 | Trung bình | `Postman/QuanLyKTX.postman_environment.json:34-61`; body các request Login trong collection | Environment chứa `admin_password`, `officer_password`, `student_password` dạng văn bản thường (kiểu `default`), và 6 biến này không được collection dùng (body Login ghi cứng chuỗi `admin@123`...). `admin`/`user` host cũng không dùng (chỉ `{{gateway}}`, 284 lần). `_postman_exported_at` 2024-01-15. | Mật khẩu mặc định bị nhân bản ở 3 nơi (env, collection, FE); dễ lộ khi commit. Mật khẩu `student@123` có thể sai (xem FE2-14). | Tham chiếu `{{admin_username}}`/`{{admin_password}}` trong body; đặt `type: "secret"`; xóa biến thừa. |
| PM-04 | Trung bình | `postman_collection.json` (folder Reports, Bills); `utils/constants.ts:101`; `KTX-Admin/Controllers/ReportsController.cs:220`; `BillsController.cs:332-394` | Thiếu `POST /admin/api/reports/generate-monthly-bills` (đường FE dùng thật), `POST/PUT/DELETE /admin/api/bills/{id}/details[/{detailId}]`. Request "Generate Monthly Bills" trong folder Reports thực chất gọi `bills/calculate-monthly`, trùng với "Calculate Monthly Bills" ở folder Bills. | Collection không phủ hết route; hiểu nhầm hai chức năng. | Bổ sung 4 request, sửa trùng lặp. |
| PM-05 | Thấp | `postman_collection.json` ("Create Registration" admin, "Create/Update Change Request"); folder `👤 User - Profile` | Body mẫu dùng trạng thái `"Đang chờ"` (hệ thống dùng `Chờ duyệt`); body "User - Create Change Request" chứa `MaSinhVien`, `NgayYeuCau`, `TrangThai` bị backend bỏ qua (lấy từ JWT); folder "User - Profile" thực ra chứa các request `rooms`. | Gây hiểu nhầm về hợp đồng API. | Dọn body theo DTO thật; đổi tên folder. |
| PM-06 | Thấp | `Postman/QuanLyKTX-API-TEST-RESULTS.md:6,68-76`; `postman_collection.json` | Chỉ 37/142 request có kịch bản test. Báo cáo kết quả (ngày 2026-03-28, 89 case) tham chiếu file `run-api-tests.js` nhưng file này không tồn tại trong repo; mục "Edge cases" mô tả hành vi đã sửa nhưng không có script chạy lại. | Không tái lập được kết quả "86/89 PASS". | Đưa `run-api-tests.js` vào repo hoặc bỏ tham chiếu; thêm test cho 105 request còn lại. |
| PM-07 | Thấp | `postman_collection.json` (`fees/by-type/Phí điện`, `user/fees/by-type/Dien`, `fee-configs/by-type/Dien`, `price-tiers/by-type/Điện`) | Giá trị `loaiPhi` không nhất quán với dữ liệu (`Phí điện`, `Dịch vụ`...), nhiều URL chứa chữ có dấu chưa mã hóa. | Request mẫu trả rỗng/không ổn định. | Dùng đúng giá trị seed và `%`-encode. |

### Chi tiết các phát hiện Nghiêm trọng và Cao

**FE2-01 - Đổi mật khẩu luôn thất bại.** `ChangePassword.tsx` gửi `matKhauCu/matKhauMoi`, trong khi cả hai service khai báo `OldPassword/NewPassword` (`PropertyNameCaseInsensitive = true` chỉ bỏ qua hoa thường, không đổi tên).

```tsx
// ChangePassword.tsx:39-49 (hiện tại)
await apiClient.post(ENDPOINTS.USER_CHANGE_PASSWORD, { matKhauCu, matKhauMoi });
// sửa
await apiClient.post(url, { oldPassword: matKhauCu, newPassword: matKhauMoi });
```

Nên gom hai nhánh `if/else` về một: `const url = user?.vaiTro === 'Student' ? ENDPOINTS.USER_CHANGE_PASSWORD : ENDPOINTS.CHANGE_PASSWORD;`. Đồng thời yêu cầu backend kiểm tra độ dài mật khẩu mới (hiện không có ràng buộc phía server).

**FE2-02 - Dashboard sinh viên rỗng.** `HomeController` chỉ trả `{ success: true, data: { status: "ok" } }`. Sau `apiClient` unwrap, `data = { status: 'ok' }` nên mọi `data?.xxx` là `undefined`. Cách sửa tối thiểu ở FE, không cần backend:

```ts
// useStudentHome.ts
const [room, bills, contracts, regs, notes] = await Promise.allSettled([
  apiClient.get(ENDPOINTS.USER_ROOMS_CURRENT),
  apiClient.get(ENDPOINTS.USER_BILLS),
  apiClient.get(ENDPOINTS.USER_CONTRACTS),
  apiClient.get(ENDPOINTS.USER_REGISTRATIONS),
  apiClient.get(ENDPOINTS.USER_NOTIFICATIONS),
]);
```

Dùng `allSettled` vì `rooms/current` trả 404 khi chưa có phòng. Cập nhật trạng thái so sánh theo FE2-06 (`Có hiệu lực`) và đổi `room.tenPhong` thành `room.soPhong`, `room.tenToaNha`. Thông báo thực tế có `noiDung`, `ngayThongBao`, `trangThai`; không có `tieuDe` hay `daDoc`.

**FE2-03 - `maDangKy` không tồn tại.** `types/api.ts:189` đã khai đúng `maDon`, nhưng hai trang quên dùng. Chỉ cần thay `r.maDangKy` -> `r.maDon` ở `officer/Registrations.tsx:97,98,109,111,112,117,119,120` và `student/Requests.tsx:159,160`. Nên sửa luôn vì `handleStatusChange(undefined, ...)` hiện tạo URL `/admin/api/registrations/undefined`.

**FE2-04 - Đăng ký tài khoản không cần xác thực (đối chiếu BE).** `AuthController.cs:114` không có `[Authorize]`, route gateway `/auth/{everything}` không có `AuthenticationOptions`, collection có sẵn request mẫu gửi `VaiTro: "Officer"` không kèm token. Đề xuất:

```csharp
[HttpPost("register")]
[Authorize(Roles = "Admin")]
public async Task<IActionResult> Register(...)
```

FE hiện không có trang đăng ký công khai (`ENDPOINTS.REGISTER` không được dùng) nên việc khóa lại không làm hỏng luồng nào.

**FE2-05 - PUT thiếu trường.** Với `PUT /api/registrations/{id}` `[FromBody] DonDangKy model`, thiếu trường nghĩa là `MaSinhVien = 0` và `NgayDangKy = DateTime.UtcNow`. `sp_DonDangKy_Update` thực thi `UPDATE DonDangKy SET MaSinhVien = @MaSinhVien ...` trước khi xử lý duyệt, và `DonDangKy.MaSinhVien` có FK tới `SinhVien` (`Database/01_Tables.sql`, bảng `DonDangKy`). Tương tự `YeuCauChuyenPhong` (`PhongHienTai` FK, `LyDo NOT NULL`). Cách tối thiểu ở FE:

```ts
const current = registrations.find(r => r.maDon === id)!;
await apiClient.put(ENDPOINTS.REGISTRATION_BY_ID(id), {
  maSinhVien: current.maSinhVien, maPhongDeXuat: current.maPhongDeXuat,
  lyDo: current.lyDo, ngayDangKy: current.ngayDangKy,
  ghiChu: current.ghiChu, trangThai: newStatus,
});
```

Cách tốt hơn là thêm endpoint trạng thái riêng ở backend. Lưu ý duyệt đơn còn tự tạo hợp đồng (SP dòng 151-): chỉ nên cho phép khi trạng thái cũ là `Chờ duyệt`.

**FE2-06 - Luồng xác nhận hợp đồng.** Ba lỗi chồng nhau: `POST` vs `PUT`; `Chờ xác nhận` vs `Chờ duyệt`; `/my/current` loại bỏ hợp đồng chưa có hiệu lực. Mã tối thiểu:

```tsx
const list = await apiClient.get<Contract[]>(ENDPOINTS.USER_CONTRACTS); // /my
const contract = list.find(c => c.trangThai === 'Chờ duyệt') ?? list.find(c => c.trangThai === 'Có hiệu lực') ?? null;
...
await apiClient.put(ENDPOINTS.USER_CONTRACT_CONFIRM(contract.maHopDong), {});
```

Hiển thị `giaPhong` thay `tienDatCoc` (DB `HopDong` không có cột đặt cọc).

**FE2-07 - Biên lai.** Entity `BienLaiThu` trả `SoTienThu`, `PhuongThucThanhToan`. Đổi `r.soTien -> r.soTienThu`, `r.phuongThuc -> r.phuongThucThanhToan` ở `Payments.tsx:29,74,75` và `types/api.ts` (`Receipt`).

**FE2-08 - Trang Phòng ở.** `GET /rooms/current` trả phẳng `{MaPhong, SoPhong, MaToaNha, TenToaNha, SoGiuong, LoaiPhong, GiaPhong, MoTa, TrangThai}`. Sửa interface `CurrentRoomData` theo đúng cấu trúc đó, bắt 404 riêng:

```tsx
const [cur, avail] = await Promise.allSettled([...]);
setCurrentRoom(cur.status === 'fulfilled' ? cur.value : null);
```

Xóa các khối `giuong`, `danhSachSinhVien` nếu không bổ sung backend; hiện chúng không bao giờ hiển thị nên chức năng "giường/bạn cùng phòng" là giả.

**FE2-09 - Đăng ký phòng.** Payload đúng: `{ maPhongDeXuat: newForm.maPhongYeuCau, lyDo, ghiChu }` và chặn `maPhongYeuCau === 0` trước khi gửi (thêm `if (!newForm.maPhongYeuCau) { setShowAlert(...); return; }`).

**FE2-10 - Thang điểm rèn luyện.** `CK_DiemRenLuyen_DiemSo` giới hạn 0..100 và `sp_KyLuat_Create` trừ điểm trên cùng thang đó. Sửa `max={100}`, `step={1}`, `calculateRank` theo ngưỡng 90/80/70/60 và `getScoreColor` theo 80/60.

**FE2-11 - Điện nước.** Backend có đúng một bản ghi cho mỗi `(MaPhong, Thang, Nam)` gồm cả điện và nước. Form nên là:

```tsx
await apiClient.post(ENDPOINTS.METER_READINGS, {
  maPhong, thang, nam, chiSoDien, chiSoNuoc, trangThai: 'Đã ghi',
});
```

và dropdown dùng `{r.soPhong} - {r.tenToaNha}`; bảng hiển thị tên phòng bằng cách tra `rooms` theo `maPhong` (API meter không trả `tenPhong`).

**FE2-12 - Chuyển phòng.** Dữ liệu trả `PhongHienTai` và `PhongMongMuon` (số). Dựng map `maPhong -> "soPhong - tenToaNha"` từ `ENDPOINTS.ROOMS` (officer) hoặc `ENDPOINTS.USER_ROOMS` (student) và map `maSinhVien -> hoTen` từ `ENDPOINTS.STUDENTS`. Cập nhật `types/api.ts` `ChangeRequest`.

**FE2-13 - Hồ sơ cá nhân.** `GET profile` trả `SDT` (-> `sDT`); `PUT` nhận `SDT`. Thay `soDienThoai` -> `sDT` (6 chỗ), xóa trường `cccd`, hiển thị `trangThai` boolean, và `value={form.ngaySinh?.slice(0,10) || ''}`. Trước khi gửi, lọc form về đúng `{hoTen, ngaySinh, gioiTinh, sDT, email, diaChi}`.

**FE2-14 - Tài khoản demo trên trang Login.**

```tsx
{import.meta.env.DEV && (<div className="login-demo">...</div>)}
```

Xóa `DEMO_ACCOUNTS` trong `constants.ts` (không được dùng). Kiểm tra `student@123` bằng bcrypt trên hash ở `16_SeedData_Student.sql:66-71`; comment seed ghi "Mật khẩu: 123456".

**FE2-15 - Tài khoản bị khóa vẫn đăng nhập (đối chiếu BE).** Thêm sau khi xác thực mật khẩu: `if (!trangThai) return StatusCode(403, new { success = false, message = "Tài khoản đã bị khóa" });`.

## 3. Lệch hợp đồng API (FE ↔ Gateway ↔ Backend)

### 3.1 Gateway

`ocelot.json` có 3 route catch-all, không cấu hình xác thực ở gateway (token do từng service kiểm tra):

| Upstream | Phương thức cho phép | Downstream |
|---|---|---|
| `/admin/{everything}` | GET, POST, PUT, DELETE, OPTIONS | `localhost:8001/{everything}` |
| `/user/{everything}` | GET, POST, PUT, DELETE, OPTIONS | `localhost:8002/{everything}` |
| `/auth/{everything}` | GET, POST, PUT, DELETE, OPTIONS | `localhost:8001/api/auth/{everything}` |

FE dùng prefix `/admin/api/*`, `/user/api/*`, `/auth/*` đúng với các route trên. FE chỉ dùng GET/POST/PUT/DELETE nên không vướng giới hạn thiếu PATCH/HEAD. Mã 401/403 không có body được `UnauthorizedMiddleware` bù `{"success":false,"message":"Unauthorized"}`.

### 3.2 Đối chiếu từng endpoint các trang này gọi

| FE gọi | Backend thật | Kết quả |
|---|---|---|
| `POST /auth/login` | `AuthController.Login` (`[HttpPost("login")]`, ẩn danh) | Khớp route và request; response `{success,message,user,token,expiresIn}`. Không kiểm tra `TrangThai` (FE2-15). |
| `POST /auth/change-password` (Admin/Officer) | `[HttpPost("change-password")] [Authorize]` body `OldPassword/NewPassword` | Sai tên trường (FE2-01). |
| `POST /user/api/students/change-password` | `[HttpPost("change-password")]` body `OldPassword/NewPassword` | Sai tên trường (FE2-01). |
| `GET /user/api/home` | `HomeController.Get` stub `{status:"ok"}`, không `[Authorize]` | Sai dữ liệu (FE2-02). |
| `GET /user/api/students/profile` | `GetProfile` trả `SDT, TrangThai(bool), MSSV, Lop, Khoa, SoPhong, TenToaNha...` | Khớp route; field lệch (FE2-13). |
| `PUT /user/api/students/profile` | `UpdateProfile` body `HoTen, NgaySinh, GioiTinh, SDT, Email, DiaChi` | Khớp route; `soDienThoai`/`cccd` bị bỏ qua (FE2-13). |
| `GET /user/api/bills/my`, `GET /user/api/bills/my/{id}/details` | `BillsController` `my`, `my/{id}/details` (kiểm tra sở hữu) | Khớp; `tenPhi` không tồn tại (FE2-19). |
| `GET /user/api/contracts/my/current` | `[HttpGet("my/current")]` chỉ `Có hiệu lực`, 404 nếu không có | Khớp route; xử lý 404/trạng thái sai (FE2-06). |
| `POST /user/api/contracts/my/{id}/confirm` | `[HttpPut("my/{id:int}/confirm")]` | **Sai method** (FE2-06). |
| `GET /user/api/receipts/my` | `ReceiptsController.My` | Khớp route; field lệch (FE2-07). |
| `GET /user/api/fees`, `GET /user/api/fees/by-type/{loaiPhi}` | `FeesController` | Khớp; trang Fees đúng field, Services sai (FE2-20). |
| `GET /user/api/rooms/current`, `GET /user/api/rooms/available` | `RoomsController` `current` (404 nếu không), `available` | Khớp route; shape lệch (FE2-08). |
| `GET /user/api/registrations/my-registrations` | `RegistrationController` | Khớp; `MaDon` (FE2-03). |
| `POST /user/api/registrations` | `[HttpPost]` body `{MaPhongDeXuat, LyDo, GhiChu}` | **Sai tham số** (FE2-09). |
| `GET /user/api/change-requests/my-requests` | `ChangeRequestsController` | Khớp route; field lệch (FE2-12). |
| `POST /user/api/change-requests` | có, không dùng ở FE | Thiếu UI (FE2-25). |
| `GET /user/api/violations/my-violations`, `GET /user/api/discipline-scores/my-scores` | có | Khớp; trạng thái/thang điểm lệch (FE2-10, FE2-16). |
| `GET /user/api/notifications/my` (layout) | có | Khớp; `PUT .../my/{id}` trong hook không tồn tại (FE2-22). |
| `GET /admin/api/registrations`, `PUT /admin/api/registrations/{id}` | `[HttpGet]`, `[HttpPut("{id:int}")]` full model | Route khớp; body thiếu (FE2-05); id undefined (FE2-03). |
| `GET /admin/api/change-requests`, `PUT /admin/api/change-requests/{id}` | có | Route khớp; body thiếu, thiếu tên (FE2-05, FE2-12). |
| `GET/POST /admin/api/meter-readings`, `GET /admin/api/rooms`, `POST /admin/api/meter-readings/import-excel` | có (field upload `file`) | Khớp route; ngữ nghĩa chỉ số sai (FE2-11), `.csv` (FE2-26). |
| `GET/POST/PUT/DELETE /admin/api/violations`, `GET /admin/api/students` | có | Khớp; ngày/trạng thái (FE2-16/17). |
| `GET/POST/PUT/DELETE /admin/api/discipline-scores` | có (`DiemRenLuyen` không trả `HoTen`) | Khớp route; thang điểm (FE2-10); cột Sinh viên chỉ hiện mã nếu không tra tên. |
| `GET /admin/api/reports/occupancy-rate\|revenue\|debt?thang&nam` | có | Khớp; `tyLeLapDay` (FE2-18). |
| Dashboard Officer: `GET /admin/api/buildings\|rooms\|students\|registrations\|change-requests` | có | Khớp. |

Quyền: toàn bộ `/admin/api/*` mà Officer gọi thuộc controller `[Authorize(Roles = "Admin,Officer")]` (đã đối chiếu `grep` tất cả controller; chỉ `CauHinhPhiController` là Admin). Không có trang Officer gọi `fee-configs`, nên không có lỗi 403 ở UI. Mọi controller `/user/api/*` (trừ `HomeController`) là `[Authorize(Roles = "Student")]`: `NotificationDropdown` đã chặn không gọi cho Admin/Officer.

### 3.3 Lệch tên trường (đã xác minh trên mã backend)

| Trang | FE đọc | Backend trả (sau `norm`) | Hệ quả |
|---|---|---|---|
| Student Payments | `soTien`, `phuongThuc` | `soTienThu`, `phuongThucThanhToan` | `0 đ`, trống |
| Student Room (current) | `tenPhong`, `giaThue`, `toaNha.*`, `giuong`, `danhSachSinhVien` | `soPhong`, `giaPhong`, `tenToaNha`, `loaiPhong` | trống, `0 đ`, thẻ không hiện |
| Student Room/Requests (available) | `tenPhong`, `giaThue` | `soPhong`, `giaPhong` | trống, `0 đ` |
| Student Requests (đăng ký) | `maDangKy` | `maDon` | key undefined |
| Student Requests (chuyển phòng) | `maPhongHienTai`, `maPhongYeuCau`, `tenPhong*` | `phongHienTai`, `phongMongMuon` | trống |
| Student Contract | `tienDatCoc`, `tenPhong`, `hoTen`; trạng thái `Chờ xác nhận`/`Đang hoạt động` | không có cột; trạng thái `Chờ duyệt`/`Có hiệu lực` | `0 đ`, nút ẩn |
| Student Profile | `soDienThoai`, `cccd`; `trangThai === 'Đang ở'` | `sDT`; không có; `trangThai` boolean | không lưu SĐT |
| Student Bills (chi tiết) | `tenPhi` | `ghiChu` (không có tên phí) | cột trống |
| Student Services | `maPhi`, `tenPhi`, `soTien`, `moTa` | `maMucPhi`, `tenMucPhi`, `giaTien`, `ghiChu` | dòng trống |
| Student Violations | trạng thái `Chưa nộp phạt` | `Chưa xử lý` | đếm 0 |
| Student/Officer Discipline | thang 0-10 | thang 0-100 | xếp loại sai |
| Officer Registrations | `maDangKy` | `maDon` | không duyệt được |
| Officer ChangeRequests/Dashboard | `tenPhongHienTai`, `tenPhongYeuCau`, `hoTen` | chỉ id (`phongHienTai`, `phongMongMuon`, `maSinhVien`) | trống |
| Officer MeterReadings | `tenPhong`, `loai`; gửi `chiSoCu/chiSoMoi` | không có; `chiSoDien`, `chiSoNuoc` | sai ngữ nghĩa |
| Officer Reports | `tyLeLapDay * 100` | đã là % | 4500% |

`apiClient.ts` (36-123) có bảng `FIELD_ALIASES` gồm 12 alias dùng chung toàn cục (ví dụ `diemSo -> diem`, `ghiChu -> nhanXet`, `tenSinhVien -> hoTen`). Cơ chế này che bớt một số lệch nhưng chính nó là lý do không ai cập nhật `types/api.ts` cho khớp; những lệch ở bảng trên không có alias nào bù. Alias `tenSinhVien -> hoTen` còn có rủi ro ghi đè `HoTen` thật nếu `TenSinhVien` đứng trước trong cùng object (đọc `norm`, dòng 134-141; Cần xác minh).

### 3.4 Trùng lặp mã giữa Officer và Admin

| Cặp trang | Mức độ trùng | Ghi chú | Đề xuất |
|---|---|---|---|
| Registrations | Cao (~70%) | Cùng GET/PUT trạng thái; admin thêm tạo mới/modal, officer lỗi `maDangKy`. | Một `RegistrationsPage` với prop `canCreate`, dùng `DataTable`, `Alert`, hook `useRegistrations`. |
| ChangeRequests | Cao (~70%) | Gần như giống; admin có thêm CRUD đầy đủ. | Như trên. |
| Violations | Rất cao (~85%) | Cùng form CRUD, cùng endpoint; officer viết lại bảng/form thủ công, admin dùng `Modal` + `DataTable`. | Dùng chung một component, tham số hóa phần chỉ Admin. |
| DisciplineScores | Rất cao (~85%) | Cùng payload `diemSo/ghiChu/xepLoai`; cả hai cần sửa thang điểm. | Dùng chung. |
| MeterReadings | Cao (~70%) | Cùng GET/POST/import; cả hai dùng `tenPhong`. | Dùng chung; sửa một lần. |
| Reports | Trung bình (officer = tập con 3/5 tab, cùng hook `useReports`) | Officer thiếu tab Điện/Nước và Vi phạm dù hook có sẵn. | Một `ReportsPage` nhận danh sách tab theo vai trò. |

Gợi ý: tạo `pages/shared/*` nhận `role`/`capabilities`, và `components/layout` chỉ chọn route. Việc này giúp tránh lặp lại kiểu lỗi "admin đúng, officer sai" đã thấy ở `maDon`.

## 4. Trang chưa hoàn thiện / dữ liệu giả

| Vị trí | Mô tả | Mức độ |
|---|---|---|
| `student/Dashboard.tsx` + `hooks/useStudentHome.ts` | Toàn bộ trang dựa vào endpoint stub, không có dữ liệu thật (FE2-02). | Hỏng |
| `student/Room.tsx` | Thẻ "Giường của bạn" và "Cùng phòng" chờ dữ liệu `giuong`, `danhSachSinhVien` không bao giờ có (FE2-08). | Chức năng giả |
| `student/Services.tsx` | Danh sách 6 dịch vụ, mô tả, "Đang hoạt động", địa chỉ/số điện thoại/email/giờ làm việc đều là chuỗi cứng (`Services.tsx:30-64,126-131`); email `ktv@uni.edu.vn` có vẻ lỗi gõ. | Dữ liệu giả |
| `student/Profile.tsx` | Trường CCCD không có trong DB; trạng thái "Đang ở" không tồn tại. | Giả/hỏng |
| `student/Contract.tsx` | Nút xác nhận hợp đồng không bao giờ hiện; "Tiền đặt cọc" không có trong DB. | Hỏng |
| `student/Requests.tsx` | Không có form tạo yêu cầu chuyển phòng; lỗi tải bị nuốt (FE2-25, FE2-21). | Thiếu chức năng |
| `student/Payments.tsx`, `Bills.tsx` | Chỉ xem; không có luồng thanh toán trực tuyến (không có endpoint). Số tiền biên lai `0 đ` (FE2-07). | Thiếu/hỏng |
| `officer/Registrations.tsx` | Nút Duyệt/Từ chối gửi id `undefined` (FE2-03); không có ô nhập lý do từ chối dù trường `ghiChu` tồn tại. | Hỏng |
| `officer/MeterReadings.tsx` | Ô "Loại", "Chỉ số cũ/mới" là khái niệm không có trong API (FE2-11); không có nút tải mẫu. | Chức năng giả |
| `officer/Reports.tsx` | Chỉ 3/5 báo cáo; tỷ lệ lấp đầy sai (FE2-18). | Một phần |
| `components/layout/*Layout.tsx` | Tiêu đề header cố định "Dashboard". `NotificationDropdown` với Officer trỏ tới "menu hệ thống" không tồn tại (FE2-33). | Thiếu |
| `hooks/useRegistrations.ts`, `useContracts.ts`, `useBills.ts`, `useStudentHome.ts` | Hook approve/reject/extend/markRead không được dùng và gọi endpoint không có (FE2-22). `useDashboard` đặt `activeContracts: 0` cứng. | Mã chết |

## 5. Kiểm kê (dữ kiện để viết tài liệu)

### 5.1 Bảng chức năng theo vai trò

| Vai trò | Trang (route) | Chức năng | Endpoint gọi |
|---|---|---|---|
| Student | `/student/dashboard` | Tổng quan: phòng, hóa đơn, hợp đồng, yêu cầu, thông báo (đang hỏng) | `GET /user/api/home` |
| Student | `/student/profile` | Xem/sửa hồ sơ cá nhân | `GET`, `PUT /user/api/students/profile` |
| Student | `/student/room` | Phòng hiện tại; danh sách phòng trống | `GET /user/api/rooms/current`, `GET /user/api/rooms/available` |
| Student | `/student/contract` | Xem hợp đồng hiện tại; xác nhận hợp đồng (hỏng) | `GET /user/api/contracts/my/current`, `POST /user/api/contracts/my/{id}/confirm` |
| Student | `/student/bills` | Danh sách hóa đơn, xem chi tiết | `GET /user/api/bills/my`, `GET /user/api/bills/my/{id}/details` |
| Student | `/student/payments` | Lịch sử biên lai | `GET /user/api/receipts/my` |
| Student | `/student/fees` | Bảng giá phí | `GET /user/api/fees` |
| Student | `/student/services` | Thông tin dịch vụ (tĩnh) + giá dịch vụ | `GET /user/api/fees/by-type/Dịch vụ` |
| Student | `/student/requests` | Xem đăng ký phòng/chuyển phòng; gửi đăng ký phòng mới | `GET /user/api/registrations/my-registrations`, `GET /user/api/change-requests/my-requests`, `GET /user/api/rooms/available`, `POST /user/api/registrations` |
| Student | `/student/discipline-scores` | Xem điểm rèn luyện | `GET /user/api/discipline-scores/my-scores` |
| Student | `/student/violations` | Xem kỷ luật/vi phạm | `GET /user/api/violations/my-violations` |
| Student (layout) | Chuông thông báo | Thông báo quá hạn | `GET /user/api/notifications/my` |
| Student/Officer/Admin | `/{role}/change-password` | Đổi mật khẩu | `POST /user/api/students/change-password` (Student), `POST /auth/change-password` (còn lại) |
| Officer | `/officer/dashboard` | Số liệu tổng quan, đơn chờ duyệt | `GET /admin/api/registrations`, `change-requests`, `buildings`, `rooms`, `students` |
| Officer | `/officer/registrations` | Lọc theo trạng thái; duyệt/từ chối đơn đăng ký | `GET /admin/api/registrations`, `PUT /admin/api/registrations/{id}` |
| Officer | `/officer/change-requests` | Lọc; duyệt/từ chối chuyển phòng | `GET /admin/api/change-requests`, `PUT /admin/api/change-requests/{id}` |
| Officer | `/officer/meter-readings` | Ghi chỉ số điện nước, import Excel | `GET /admin/api/meter-readings`, `GET /admin/api/rooms`, `POST /admin/api/meter-readings`, `POST /admin/api/meter-readings/import-excel` |
| Officer | `/officer/violations` | CRUD vi phạm | `GET/POST /admin/api/violations`, `PUT/DELETE /admin/api/violations/{id}`, `GET /admin/api/students` |
| Officer | `/officer/discipline-scores` | CRUD điểm rèn luyện | `GET/POST /admin/api/discipline-scores`, `PUT/DELETE /admin/api/discipline-scores/{id}`, `GET /admin/api/students` |
| Officer | `/officer/reports` | Báo cáo lấp đầy, doanh thu, công nợ | `GET /admin/api/reports/occupancy-rate`, `revenue`, `debt` (`?thang&nam`) |

Phân quyền đường dẫn: `ProtectedRoute` (`components/layout/ProtectedRoute.tsx:19-28`) chặn theo `user.vaiTro` và chuyển người dùng sai vai trò về trang chủ của họ; đây chỉ là UX, quyền thật do `[Authorize(Roles=...)]` ở backend.

### 5.2 Luồng đăng nhập

1. `Login.tsx` kiểm tra rỗng, gọi `useAuth().login(tenDangNhap, matKhau)`.
2. `AuthContext.login` (`AuthContext.tsx:78`) dùng `fetch` trực tiếp (không qua `apiClient`): `POST {API_BASE_URL}/auth/login` (mặc định `http://localhost:8000`, ghi đè bằng `VITE_API_BASE_URL`), body `{ tenDangNhap, matKhau }` (backend bind không phân biệt hoa thường vào `TenDangNhap`, `MatKhau`).
3. Gateway định tuyến `/auth/login` -> `http://localhost:8001/api/auth/login`. Backend kiểm tra BCrypt (tự nâng cấp mật khẩu plaintext cũ sang BCrypt), tạo JWT HS256 24 giờ với claim `NameIdentifier`, `MaTaiKhoan`, `Name`, `GivenName`, `Email`, `Role`, `MaSinhVien`, `Jti`, `Iat`; trả `{ success, message, user{MaTaiKhoan,TenDangNhap,HoTen,Email,VaiTro,TrangThai,MaSinhVien}, token, expiresIn }`.
4. FE chuẩn hóa khóa user sang camelCase (`normUser`), lưu `localStorage.token` và `localStorage.user`, cập nhật state.
5. `navigate('/')` -> `RootRedirect` (`App.tsx:5-12`): `Student` -> `/student`, `Officer` -> `/officer`, còn lại -> `/admin`.
6. Mọi lời gọi qua `apiClient` gắn `Authorization: Bearer <token>`; khi 401 thì xóa token/user, phát sự kiện `unauthorized` để `AuthContext` đặt `user=null` và `ProtectedRoute` chuyển về `/login`.
7. Lỗi đăng nhập: hiển thị `message` của server; không lộ thêm dữ liệu. Backend trả chung "Tên đăng nhập hoặc mật khẩu không đúng" (không phân biệt user tồn tại), nhưng lỗi 500 trả nguyên `Lỗi server: {ex.Message}` (lộ chi tiết nội bộ, cần agent backend xem).

### 5.3 Luồng đổi mật khẩu

1. Trang `ChangePassword.tsx` dùng chung cho `/admin|student|officer/change-password`. Validate FE: đủ 3 ô, mới == xác nhận, độ dài >= 6.
2. Student gọi `POST /user/api/students/change-password`; các vai trò khác gọi `POST /auth/change-password`. Cả hai backend yêu cầu body `{ OldPassword, NewPassword }`, xác minh mật khẩu cũ bằng BCrypt (service user vẫn chấp nhận so sánh plaintext cho tài khoản cũ), băm mật khẩu mới rồi cập nhật.
3. FE hiện gửi sai tên trường nên luôn thất bại (FE2-01). Sau khi sửa: thành công -> xóa form, `navigate(-1)` sau 1,5 giây; token cũ vẫn dùng được đến khi hết hạn.

### 5.4 Postman: cách dùng

Tệp: `QuanLyKTX.postman_collection.json` (142 request, 31 folder, schema v2.1, mô tả trong collection), `QuanLyKTX.postman_environment.json`, `QuanLyKTX-API-TEST-RESULTS.md`.

Biến cần đặt (environment `QuanLyKTX Environment`):

| Biến | Giá trị mặc định | Dùng bởi |
|---|---|---|
| `gateway` | `http://localhost:8000` | Tất cả request (284 lần) |
| `admin`, `user` | `http://localhost:8001`, `http://localhost:8002` | Không request nào dùng; chỉ để gọi thẳng service |
| `token` | rỗng | Header `Authorization: Bearer {{token}}` (164 lần); Login ghi vào |
| `user_role`, `user_id` | rỗng | Login ghi vào, không request nào đọc |
| `admin_username/password`, `officer_username/password`, `student_username/password` | `admin/admin@123`, `officer/officer@123`, `student/student@123` | Không dùng; body Login ghi cứng |

Các bước: (1) Chạy backend 3 service (8001, 8002) và gateway (8000), khởi tạo DB bằng `Database/00_Master.sql`; (2) Import collection và environment, chọn environment; (3) Chạy một trong 3 request "Login Admin/Officer/Student" (script test lưu `token`, `user_role`, `user_id`; vì cùng một biến `token`, token cuối cùng thắng); (4) Gọi các request còn lại; id trong URL (`/1`) là giá trị mẫu phải sửa theo dữ liệu thật; (5) Không dùng Collection Runner cho cả collection (xem PM-01, PM-02). Nhóm request `User - *` yêu cầu token vai trò Student, nhóm `Admin - *` yêu cầu Admin hoặc Officer (riêng `Fee Configs` chỉ Admin).

Nhận xét thêm: collection khớp route backend ở hầu hết nhóm (đã đối chiếu `[HttpGet]/[HttpPost]/[HttpPut]/[HttpDelete]` của các controller); thiếu 4 request (PM-04). Body các request Postman dùng tên trường PascalCase đúng với backend (ví dụ `OldPassword`, `NewPassword`), trong khi FE hiện sai, chứng tỏ mã FE chưa được kiểm thử đối chiếu với collection.
