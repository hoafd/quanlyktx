# Báo cáo rà soát: KTX-Admin (hạ tầng, xác thực, sinh viên, tài chính)

Phạm vi: `KTX-Admin/KTX-Admin/` gồm `Program.cs`, `appsettings.json`, `KTX-Admin.csproj`, `Properties/launchSettings.json`, `Services/OverdueBillService.cs`, `Models/`, và 7 controller `AuthController`, `StudentsController`, `ContractsController`, `BillsController`, `ReceiptsController`, `OverdueController`, `ReportsController`. Đối chiếu với `Database/StoredProcedures/05, 06, 07, 12, 13`, `01_Tables.sql`, `02_Constraints.sql`, `03_Indexes.sql` và `KTX-Gateway/KTX-Gateway/ocelot.json`.

Quy ước đường dẫn trong báo cáo: `KTX-Admin/...` là `KTX-Admin/KTX-Admin/...`; `SP05` đến `SP13` là các file trong `Database/StoredProcedures/`. Chỉ đọc mã nguồn, không build hay chạy. Các điểm chưa chắc chắn đều ghi "Cần xác minh".

## 1. Tóm tắt

- Tổng cộng **37 phát hiện**: **2 Nghiêm trọng**, **10 Cao**, **15 Trung bình**, **10 Thấp**.
- Hai lỗ hổng bảo mật nặng nhất: (1) `POST /api/auth/register` cho phép bất kỳ ai, không cần đăng nhập, tự tạo tài khoản với `VaiTro = "Admin"`, và Gateway không chặn route này; (2) JWT SecretKey nằm trong `appsettings.json` được commit, nên ai có mã nguồn đều ký được token Admin.
- Lỗi đúng đắn lớn nhất: mọi SP đều `SET NOCOUNT ON` nên `ExecuteNonQueryAsync()` trả về -1. Hậu quả là `DELETE /api/students/{id}` luôn trả 404 dù đã xóa thành công, còn mọi nhánh `rows == 0 -> 404` ở Contracts, Bills, Receipts, Overdue không bao giờ chạy (id không tồn tại vẫn trả "thành công").
- Có 1 endpoint chắc chắn lỗi: `PUT /api/bills/{id}/details/{detailId}` không truyền `@MaHoaDon`, tham số bắt buộc của `sp_ChiTietHoaDon_Update`, nên luôn trả 500. `PUT /api/students/{id}` thì xóa ảnh đại diện và đặt lại `TrangThai = 1` ở mỗi lần cập nhật.
- Logic tài chính có nhiều lỗ hổng: biên lai sửa hoặc xóa không tính lại trạng thái hóa đơn; số tiền thu có thể âm hoặc vượt tổng tiền; `TongTien` do client gửi và không liên hệ với chi tiết hóa đơn; SP tạo hóa đơn tháng tính toàn bộ điện nước của phòng cho từng sinh viên. Báo cáo công nợ lọc `Thang <= @Thang AND Nam <= @Nam` sai.
- Cả 7 controller đều `catch (Exception ex)` rồi trả `ex.Message` (54 chỗ), lặp mã ánh xạ reader nhiều lần và có định dạng response không đồng nhất (Login không có `data`, lỗi validate trả ProblemDetails, 403 không có body). Tất cả câu SQL trong phạm vi đều tham số hóa, **không phát hiện SQL injection**.

## 2. Phát hiện

| ID | Mức độ | File:dòng | Vấn đề | Hậu quả | Đề xuất sửa |
|---|---|---|---|---|---|
| ADM1-01 | Nghiêm trọng | `KTX-Admin/Controllers/AuthController.cs:114-139`; `KTX-Gateway/KTX-Gateway/ocelot.json:17-23` | `Register` không có `[Authorize]`, nhận `VaiTro` và `MaSinhVien` trực tiếp từ body (dòng 134-135). Route `/auth/{everything}` của Gateway không có `AuthenticationOptions`. | Bất kỳ ai gọi `POST /auth/register` với `"VaiTro":"Admin"` đều có quyền Admin toàn hệ thống. Có thể gán `MaSinhVien` của người khác để mạo danh. | Xóa endpoint, hoặc `[Authorize(Roles="Admin")]`. Nếu cần tự đăng ký, chỉ cho `Student` và bỏ qua `VaiTro` từ client. |
| ADM1-02 | Nghiêm trọng | `KTX-Admin/appsettings.json:11-16`; `AuthController.cs:460-466` | `JwtSettings:SecretKey` hard-code và commit trong repo. `GenerateJwtToken` còn một secret fallback khác trong mã (dòng 463). | Ai đọc được repo đều tự ký token `Role=Admin` hợp lệ với Issuer và Audience công khai. Nếu 3 service dùng chung key thì lộ cả 3 (Cần xác minh). | Đưa secret vào User Secrets hoặc biến môi trường (`JwtSettings__SecretKey`), xoay key ngay, xóa fallback, tạo key ngẫu nhiên ≥ 256 bit. |
| ADM1-03 | Cao | `AuthController.cs:48, 83-84, 417-458` | `Login` đọc `TrangThai` (dòng 48) nhưng không bao giờ kiểm tra. Cột `SoLanDangNhapSai`, `NgayKhoa` không dùng. JWT sống 24 giờ và không bị thu hồi. | Tài khoản bị khóa (endpoint `lock`) vẫn đăng nhập được. Dò mật khẩu không bị giới hạn. Token cũ vẫn dùng được sau khi khóa, xóa hoặc đổi quyền. | Từ chối khi `TrangThai = 0`. Cài lockout bằng `SoLanDangNhapSai` và `NgayKhoa`. Rút ngắn token và thêm refresh token. |
| ADM1-04 | Cao | `StudentsController.cs:244-246`; `ContractsController.cs:139-140, 183-184`; `BillsController.cs:182-184, 238-240, 382-384, 408-410`; `ReceiptsController.cs:176-177, 219-220`; `OverdueController.cs:157-159, 210-212`; SP05:164-177 | Mọi SP có `SET NOCOUNT ON` nên `ExecuteNonQueryAsync` trả về -1. | `DELETE /api/students/{id}` luôn trả 404 dù đã xóa. Ở nơi khác `rows == 0` không bao giờ đúng, nên xóa hoặc sửa id không tồn tại vẫn báo "thành công". | SP trả `SELECT @@ROWCOUNT AS Affected` (dùng `ExecuteScalar`), hoặc bỏ NOCOUNT ở các SP UPDATE/DELETE. |
| ADM1-05 | Cao | `BillsController.cs:371-380`; SP07:490-513 | `sp_ChiTietHoaDon_Update` yêu cầu `@MaHoaDon` (không có default), nhưng C# không truyền. | `PUT /api/bills/{id}/details/{detailId}` luôn 500. Cả Update và Delete chi tiết không kiểm tra `detailId` thuộc `id` (IDOR logic). | Truyền `@MaHoaDon = id`, thêm điều kiện `MaHoaDon = @MaHoaDon` vào WHERE của SP. |
| ADM1-06 | Cao | `StudentsController.cs:166-181`; SP05:127-161 | C# không truyền `@AnhDaiDien`, `@TrangThai`, `@NguoiCapNhat` cho `sp_SinhVien_Update`. SP gán thẳng `AnhDaiDien = @AnhDaiDien` (default NULL) và `TrangThai = @TrangThai` (default 1). | Mỗi lần sửa sinh viên xóa mất ảnh đại diện và kích hoạt lại `TrangThai`. Không ghi người cập nhật. | Thêm các tham số vào request và truyền xuống, hoặc sửa SP dùng `ISNULL(@AnhDaiDien, AnhDaiDien)`. |
| ADM1-07 | Cao | `ReceiptsController.cs:135-227`; SP07:264-324, 326-365 | `sp_BienLaiThu_Create` không kiểm tra `SoTienThu > 0`, không chặn thu vượt, không chặn thu cho hóa đơn đã thanh toán, không dùng transaction. `Update` và `Delete` biên lai không tính lại trạng thái hóa đơn. | Số tiền âm "xóa" khoản thu. Xóa biên lai khiến hóa đơn vẫn "Đã thanh toán". Hai lần thu đồng thời có thể sai trạng thái. Thanh toán một phần không có trạng thái riêng. | Ràng buộc `SoTienThu > 0` và `<= còn nợ`. Bọc transaction với `UPDLOCK`. Viết SP tính lại trạng thái dùng chung cho Create, Update, Delete. |
| ADM1-08 | Cao | `BillsController.cs:125-222, 332-392`; SP07:472-513 | `TongTien`, `TrangThai`, `NgayThanhToan`, `ThanhTien` đều do client gửi. Thêm, sửa, xóa chi tiết không cập nhật `HoaDon.TongTien`; `ThanhTien` không bị ép bằng `SoLuong * DonGia`. | Officer đặt hóa đơn "Đã thanh toán" mà không có biên lai. Tổng tiền lệch với chi tiết. Báo cáo doanh thu theo `TrangThai` bị sai. | Tính `ThanhTien` và `TongTien` phía SP. Chỉ đổi `TrangThai` qua biên lai. Giới hạn `Update` hóa đơn cho Admin. |
| ADM1-09 | Cao | SP13:112-362 (gọi bởi `BillsController.cs:250-285` và `ReportsController.cs:220-253`) | `sp_TaoHoaDonHangThang` lấy điện nước theo phòng (`MaPhong`) rồi tính đủ cho từng sinh viên của phòng, không chia theo đầu người. Tiền phòng lấy `MucPhi 'Phí phòng'` thay vì `HopDong.GiaPhong`. `DonGia = 0` ở chi tiết điện nước. Không dùng transaction, `MaHopDong` không được lưu. | Phòng 4 người bị thu gấp 4 lần tiền điện nước (Cần xác minh nghiệp vụ). Giá hợp đồng bị bỏ qua. Lỗi giữa chừng để lại hóa đơn dở dang. | Chia theo số người ở, dùng `HopDong.GiaPhong`, lưu `MaHopDong`, bọc transaction, bổ sung unique index `(MaSinhVien, Thang, Nam)`. |
| ADM1-10 | Cao | `ContractsController.cs:96-172, 231-305`; SP06:84-132, 134-209, 351-387, 389-503 | Create, Update nhận `TrangThai` tùy ý. Admin không có endpoint gọi `sp_HopDong_Confirm` (chỉ NguoiDung gọi). `Extend` gọi `sp_HopDong_Update`, không gọi `sp_HopDong_Extend`; không kiểm tra `SoThangGiaHan > 0`. | Tạo hợp đồng "Có hiệu lực" trực tiếp thì giường vẫn "Trống" và `SinhVien.MaPhong` không đặt, dẫn tới xếp trùng giường. Gia hạn số âm hoặc 0 làm rút ngắn hợp đồng. Gia hạn được cả hợp đồng đã hủy. | Chặn `TrangThai` từ client ở Create, Update. Thêm endpoint confirm gọi `sp_HopDong_Confirm`. `Extend` gọi `sp_HopDong_Extend` và kiểm tra trạng thái. |
| ADM1-11 | Cao | 54 chỗ `catch` trong 7 controller, ví dụ `AuthController.cs:110, 163, 167`; `StudentsController.cs:68` | Mọi `catch` trả `$"Lỗi server: {ex.Message}"`, kể cả `SqlException`; không ghi log. | Lộ tên server SQL, tên SP, tên bảng, tên ràng buộc. Không có log để điều tra. | Middleware xử lý lỗi toàn cục: ghi log, trả thông báo chung kèm mã lỗi; chỉ ánh xạ lỗi nghiệp vụ đã biết sang 400 hoặc 409. |
| ADM1-12 | Cao | SP05:84-120; `StudentsController.cs:150`; `AuthController.cs:66-81` | `sp_SinhVien_Create` tạo tài khoản Student có mật khẩu bằng MSSV, lưu plaintext tới lần đăng nhập đầu. Response của API in luôn mật khẩu. | Ai biết MSSV (công khai trong lớp) đều đăng nhập được tài khoản chưa đổi mật khẩu. Plaintext nằm trong DB. | Sinh mật khẩu ngẫu nhiên, hash BCrypt ngay trong C#, buộc đổi mật khẩu lần đầu, bỏ nhánh plaintext ở Login sau khi migrate. |
| ADM1-13 | Trung bình | `Program.cs:52-60, 116` | CORS `AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader()`. | Mọi website gọi được API bằng token của người dùng. | Giới hạn origin theo cấu hình (frontend và gateway). |
| ADM1-14 | Trung bình | `StudentsController.cs:11`; `ContractsController.cs:11`; `BillsController.cs:11`; `ReceiptsController.cs:12` | Mọi action ở cấp class là `Admin,Officer`, kể cả Delete, sửa tiền, xóa biên lai. | Officer sửa hoặc xóa chứng từ tài chính và hồ sơ. Không phân tách quyền. | Thao tác hủy và sửa tiền chỉ cho `Admin`; Officer chỉ đọc, thu tiền, tạo. (Cần xác nhận nghiệp vụ.) |
| ADM1-15 | Trung bình | `AuthController.cs:120-135, 236, 293-327, 401`; `BillsController.cs:251`; `ReportsController.cs:22,59,140,179,221` | Gần như không validate: mật khẩu rỗng, `VaiTro` ngoài danh sách, `Thang`, `Nam`, `SoTienThu`, email. `[ApiController]` chỉ kiểm null. | Mật khẩu rỗng vẫn được băm và chấp nhận. Giá trị sai gây lỗi SQL 500. | Thêm DataAnnotations hoặc FluentValidation. Whitelist `VaiTro`; mật khẩu ≥ 8 ký tự; `Thang` 1-12. |
| ADM1-16 | Trung bình | `AuthController.cs:141-168`; `StudentsController.cs:152`; `ContractsController.cs:116` | Chỉ nhận diện lỗi 2627 (UNIQUE constraint). Unique index lọc (email, `MaSinhVien`) báo mã 2601 nhưng vẫn vào nhánh vì chuỗi "duplicate key", rồi báo sai là "Tên đăng nhập đã tồn tại". MSSV trùng, giường đã có người (RAISERROR) đều thành 500. | Thông báo sai gây nhầm; frontend không phân biệt được lỗi nghiệp vụ với lỗi hệ thống. | Ánh xạ `SqlException.Number` (2601, 2627, 50000 cho RAISERROR) sang 409 hoặc 400 kèm thông điệp đúng. |
| ADM1-17 | Trung bình | `ContractsController.cs:111, 138`; `ReceiptsController.cs:147-149, 175`; `StudentsController.cs:147`; `BillsController.cs:137-145`; các lệnh Delete | `NguoiTao`, `NguoiCapNhat` lấy từ body client (Contracts, Receipts), hoặc luôn NULL (Students, Bills), hoặc không truyền ở Delete. | Nhật ký thao tác giả mạo được hoặc trống. | Luôn lấy từ claim `MaTaiKhoan` hoặc `Name` ở server; bỏ các trường audit khỏi request. |
| ADM1-18 | Trung bình | `AuthController.cs:226-241, 340-381, 291-338` | `ChangePassword` không kiểm `IsDeleted`/`TrangThai`, không kiểm độ dài mới. `DeleteUser` cho phép tự xóa chính mình. `UpdateUser` đổi được `VaiTro` và `TrangThai` của `admin`/`officer` mặc định, vượt qua rào chắn ở Delete (dòng 363) và Lock (dòng 438). | Admin tự khóa mình; tài khoản hệ thống bị hạ quyền hoặc khóa gián tiếp. | Dùng ID hệ thống thay vì so tên; chặn tự xóa; áp rào chắn trong `UpdateUser`. |
| ADM1-19 | Trung bình | SP13:421-449; `ReportsController.cs:97-137` | `sp_BaoCaoCongNo` lọc `hd.Thang <= @Thang AND hd.Nam <= @Nam` (dòng 445). `NULL` được thay bằng tháng, năm hiện tại (dòng 428-429) nên "tất cả" không hoạt động. Chỉ tính hóa đơn "Chưa thanh toán", cộng nguyên `TongTien` bỏ qua phần đã thu. | Hóa đơn tháng 12/2024 bị loại khi xem công nợ 03/2025. Công nợ thanh toán một phần bị sai. | `WHERE (hd.Nam < @Nam OR (hd.Nam = @Nam AND hd.Thang <= @Thang))`; trừ khoản đã thu từ `BienLaiThu`. |
| ADM1-20 | Trung bình | SP13:366-392, 453-477; `ReportsController.cs:21-56, 139-176` | Tỷ lệ lấp đầy: join `SinhVien` làm nhân bản dòng `Phong`, nên `TongSoPhong` và `SoPhongCoSinhVien` bị tính theo số sinh viên (có thể > 100%). Báo cáo điện nước cộng chỉ số công tơ tích lũy thay vì mức tiêu thụ; `AVG` trên INT bị cắt. | Số liệu báo cáo sai. `@Thang`, `@Nam` của lấp đầy không dùng. | Dùng `COUNT(DISTINCT p.MaPhong)`, đếm phòng có sinh viên qua `EXISTS`; điện nước dùng chênh lệch với tháng trước. |
| ADM1-21 | Trung bình | `Services/OverdueBillService.cs:53-77, 129-133` | Chỉ tạo thông báo, không cập nhật `HoaDon.TrangThai` (không nơi nào đặt "Quá hạn"). Nội dung dùng toàn bộ `TongTien`. Mỗi ngày sinh thêm một thông báo cho mỗi hóa đơn quá hạn, không giới hạn. | Trạng thái hóa đơn không phản ánh quá hạn. Bảng thông báo phình ra. Số tiền sai với hóa đơn thu một phần. | Cập nhật trạng thái khi quá hạn, tính phần còn nợ, giới hạn tần suất (hàng tuần hoặc 3 lần). |
| ADM1-22 | Trung bình | `AuthController.cs:99-106, 139`; `Program.cs:87-103`; `BillsController.cs:150, 355` | Format response không đồng nhất: Login trả `user`, `token` ở gốc, không có `data`. Register trả `MaTaiKhoan` ở gốc. Lỗi validate của `[ApiController]` trả ProblemDetails. 403 trả body rỗng (chỉ xử lý `OnChallenge`). Create trả 201 ở nơi này, 200 nơi khác; Bills Create trỏ Location về `GetAll`. | Frontend phải xử lý nhiều dạng response. | Chuẩn hóa `{ success, data, message }`; thêm `OnForbidden`; cấu hình `InvalidModelStateResponseFactory`. |
| ADM1-23 | Trung bình | `StudentsController.cs:122-156, 158-227`; `01_Tables.sql` (`SinhVien.MSSV UNIQUE`) | Create, Update cho đặt `MaPhong` trực tiếp, bỏ qua hợp đồng và giường. Xóa mềm sinh viên không vô hiệu hóa `TaiKhoan` liên kết. Đổi MSSV không đồng bộ `TenDangNhap`. `MSSV UNIQUE` tính cả bản ghi đã xóa mềm. | Phòng, giường và công suất lệch. Tài khoản sinh viên đã xóa vẫn đăng nhập (kết hợp ADM1-03). Không tạo lại được MSSV cũ. | Gán phòng qua hợp đồng; xóa sinh viên thì khóa tài khoản; dùng filtered unique index `WHERE IsDeleted = 0`. |
| ADM1-24 | Trung bình | `ContractsController.cs:97`; `BillsController.cs:126, 159`; `ReceiptsController.cs:136, 161`; `OverdueController.cs:65` | Bind trực tiếp entity (`HopDong`, `HoaDon`, `BienLaiThu`, `ThongBaoQuaHan`) làm request, kể cả `IsDeleted`, `NgayTao`, `MaXxx`. | Over-posting; client gửi giá trị audit. | Dùng DTO riêng cho từng request. |
| ADM1-25 | Trung bình | `BillsController.cs:125-156`; `03_Indexes.sql` | Không có unique index `HoaDon(MaSinhVien, Thang, Nam)`; Create thủ công không chặn trùng. SP kiểm tra trùng theo `COUNT(*)` không an toàn khi chạy đồng thời. | Hóa đơn trùng tháng cho cùng sinh viên. | Unique index lọc `WHERE IsDeleted = 0`; bắt lỗi 2601. |
| ADM1-26 | Trung bình | `StudentsController.cs:39-61, 89-111, 195-217, 272-294`; `ContractsController.cs:33-48, 70-85, 148-163, 205-220, 281-296`; `ReceiptsController.cs:41-79, 110-124, 185-199` | Khối ánh xạ `SqlDataReader` sang model lặp 4 đến 5 lần mỗi controller; khối try/catch và lấy connection string lặp ở cả 7 controller. | Sửa một cột phải sửa nhiều nơi (dễ lệch, như ADM1-06). | Hàm `Map(SqlDataReader)` dùng chung hoặc Dapper; `BaseApiController`; middleware lỗi. |
| ADM1-27 | Trung bình | `BillsController.cs:34-68`; `ReceiptsController.cs:60-88`; `StudentsController.cs:21-70` | Tải toàn bộ bảng rồi lọc trong bộ nhớ (`maHoaDon`, `ngay`, `thang`, `nam`, `trangThai`); không phân trang. | Chậm khi dữ liệu lớn. | Truyền bộ lọc xuống SP; thêm phân trang. |
| ADM1-28 | Thấp | `Program.cs:94-100` | `OnChallenge` dùng `WriteAsync(...).Wait()` chặn luồng. | Rủi ro bế tắc ở tải cao. | Dùng `async` và `await` (`context.Response.WriteAsync`). |
| ADM1-29 | Thấp | `Program.cs:64`; `AuthController.cs:105, 463-468` | Program dùng `Encoding.ASCII` còn tạo token dùng `UTF8`. `expiresIn` cố định 24 giờ trong khi token dùng `ExpiryInHours`. Fallback Audience `"KTX-Users"` khác `"KTX-Clients"` trong cấu hình. | Secret có ký tự không ASCII sẽ ký khác khi xác thực. Thời hạn trả về có thể sai cấu hình. | Thống nhất UTF8; dùng `expiryHours`; bỏ fallback mặc định. |
| ADM1-30 | Thấp | `Program.cs:117`; `Properties/launchSettings.json:10` | `UseHttpsRedirection()` trong khi chỉ có `http://localhost:8001`. | Cảnh báo không xác định được cổng HTTPS. | Bỏ redirect khi chạy sau gateway, hoặc cấu hình HTTPS. |
| ADM1-31 | Thấp | SP06:346 | `sp_HopDong_GetCurrentBySinhVien` dùng `GETDATE() BETWEEN NgayBatDau AND NgayKetThuc` với cột DATE. | Ngày cuối hợp đồng không tính là hiện tại (do có giờ). | `CAST(GETDATE() AS DATE)`. |
| ADM1-32 | Thấp | `AuthController.cs:47-48`; `ReportsController.cs:207`; `01_Tables.sql` (cột nullable có DEFAULT) | `GetString("VaiTro")`, `GetBoolean("TrangThai")`, `GetDecimal("MucPhat")` đọc cột cho phép NULL mà không kiểm `IsDBNull`. | `SqlNullValueException` nếu ai chèn NULL tường minh (Cần xác minh). | Thêm NOT NULL vào cột hoặc kiểm `IsDBNull`. |
| ADM1-33 | Thấp | `Models/BienLaiThu.cs` (`NgayThu = DateTime.UtcNow`); `Models/*.cs` | Giá trị mặc định dùng UTC trong khi DB dùng `GETDATE()` (giờ cục bộ). | Biên lai thiếu `NgayThu` bị ghi lệch ngày khi UTC khác cục bộ (UTC+7). | Dùng `DateTime.Now`, hoặc bắt buộc client gửi. |
| ADM1-34 | Thấp | `KTX-Admin.csproj:11-23` | `Folder Include="Models\RequestModels\"` thư mục không dùng; request model nằm trong file controller. `EPPlus 7.0.0` theo license NonCommercial (dòng `Program.cs:10`). `System.IdentityModel.Tokens.Jwt 7.5.1` đi cùng `JwtBearer 8.0.0`. | Cấu trúc không nhất quán; ràng buộc giấy phép với EPPlus (Cần xác minh); lệch phiên bản gói. | Dọn thư mục, tách model; kiểm tra giấy phép; đồng bộ phiên bản gói. |
| ADM1-35 | Thấp | `Services/OverdueBillService.cs:34, 79-80, 136-151, 154-156` | Chạy ngay khi khởi động rồi cứ 24 giờ kể từ lúc đó. Không truyền `stoppingToken` vào lệnh DB. Kiểm tra trùng lặp hai lần (SELECT đã có `NOT EXISTS`, sau đó kiểm lại). Dùng SQL nội tuyến thay vì `sp_ThongBaoQuaHan_Insert`. | Lịch không cố định; mã dư thừa; tắt chậm. | Dùng giờ cố định hoặc `PeriodicTimer`; truyền token; bỏ kiểm tra thừa; gọi SP. |
| ADM1-36 | Thấp | `AuthController.cs:28-112` | Không rate limit. Khi tên không tồn tại, trả ngay (không băm) nên có thể phân biệt bằng thời gian. | Dò tài khoản, brute force. | Thêm `AddRateLimiter` cho `login`; thực hiện băm giả khi không tìm thấy. |
| ADM1-37 | Thấp | SP05:466-480, 446-464; SP07:599-612 | Alias `sp_TaiKhoan_Insert` khai báo `@TenDangNhap NVARCHAR(100)`, `@VaiTro NVARCHAR(50)`, rộng hơn `sp_TaiKhoan_Create` (50, 20). `sp_BienLaiThu_Insert` có `@PhuongThucThanhToan NVARCHAR(50)` khi bảng là 100. | Khi truyền sang SP bên trong, giá trị bị cắt âm thầm. | Đồng bộ kích thước tham số với `Create` và bảng. |

### Chi tiết các phát hiện Nghiêm trọng và Cao

**ADM1-01. Đăng ký tự do với vai trò Admin.**
`Register` không có thuộc tính xác thực nên mặc định ai cũng gọi được, và `request.VaiTro` đi thẳng xuống `sp_TaiKhoan_Insert`. CHECK trong DB (`02_Constraints.sql`, `CK_TaiKhoan_VaiTro`) cho phép giá trị `Admin`, nên không có lớp nào chặn.
```csharp
// AuthController.cs:114-135
[HttpPost("register")]
public async Task<IActionResult> Register([FromBody] RegisterRequest request)
{ ...
  command.Parameters.AddWithValue("@VaiTro", request.VaiTro);        // client tự chọn
  command.Parameters.AddWithValue("@MaSinhVien", request.MaSinhVien ?? (object)DBNull.Value);
```
Gateway chuyển tiếp `/auth/{everything}` sang `/api/auth/{everything}` không có xác thực (`ocelot.json:17-23`), nên endpoint này tiếp xúc trực tiếp với client.
Cách sửa: chuyển thành tạo tài khoản bởi Admin và ép vai trò theo whitelist.
```csharp
[HttpPost("register")]
[Authorize(Roles = "Admin")]
public async Task<IActionResult> Register([FromBody] RegisterRequest request)
{
    var allowed = new[] { "Admin", "Officer", "Student" };
    if (!allowed.Contains(request.VaiTro)) return BadRequest(new { success = false, message = "Vai trò không hợp lệ" });
    if (string.IsNullOrWhiteSpace(request.MatKhau) || request.MatKhau.Length < 8) return BadRequest(...);
    ...
```

**ADM1-02. Secret JWT trong mã nguồn.**
`appsettings.json:12` chứa `SecretKey` rõ ràng, còn `GenerateJwtToken` (dòng 463) có thêm một chuỗi fallback khác. Cấu hình xác thực ở `Program.cs:62-85` kiểm tra chữ ký, issuer, audience và lifetime đúng, nên chính secret là điểm yếu: ai có secret tạo được token `ClaimTypes.Role = Admin`.
Cách sửa: cấu hình bằng biến môi trường và xóa fallback.
```csharp
var secretKey = builder.Configuration["JwtSettings:SecretKey"]
    ?? throw new InvalidOperationException("JwtSettings:SecretKey chưa cấu hình");
// AuthController: bỏ giá trị mặc định
var secretKey = jwtSettings["SecretKey"] ?? throw new InvalidOperationException();
```
Chạy `dotnet user-secrets set "JwtSettings:SecretKey" "<chuỗi ngẫu nhiên>"` khi dev; khi triển khai dùng biến môi trường. Phải xoay key vì key cũ đã lộ qua lịch sử repo.

**ADM1-03. Đăng nhập bỏ qua trạng thái khóa.**
```csharp
// AuthController.cs:48 (đọc nhưng không kiểm tra), 83-84 (chỉ kiểm mật khẩu)
var trangThai = reader.GetBoolean("TrangThai");
...
if (!isPasswordValid) return Unauthorized(...);
```
Endpoint `PUT users/{id}/lock` đặt `TrangThai = 0` (dòng 444-449) nhưng Login không áp dụng, nên khóa tài khoản vô hiệu. Cách sửa: sau khi xác thực mật khẩu thêm `if (!trangThai) return StatusCode(403, new { success=false, message="Tài khoản đã bị khóa" });`. Tăng `SoLanDangNhapSai` khi sai, đặt `NgayKhoa` sau N lần sai, reset khi đúng. Bổ sung kiểm tra `TrangThai` và `IsDeleted` mỗi lần xác thực token (OnTokenValidated) hoặc rút ngắn thời hạn token.

**ADM1-04. `ExecuteNonQuery` trả -1 do `SET NOCOUNT ON`.**
```csharp
// StudentsController.cs:244-246
var affectedRows = await command.ExecuteNonQueryAsync();   // luôn -1
if (affectedRows > 0) return Ok(...);                      // không bao giờ
return NotFound(new { success = false, message = "Không tìm thấy sinh viên" });
```
SP tương ứng (`SP05:165-177`) bật `SET NOCOUNT ON`. Với `rows == 0` ở các controller khác thì ngược lại: điều kiện luôn sai, nên id không tồn tại vẫn trả 200 "thành công" và `Update` rơi xuống `Ok(model)` dùng dữ liệu client. Cần xác minh bằng cách chạy thử để chắc chắn (hành vi này theo tài liệu của ADO.NET). Cách sửa: trong SP, thêm `SELECT @@ROWCOUNT AS Affected;` sau lệnh UPDATE rồi ở C# dùng `var affected = Convert.ToInt32(await command.ExecuteScalarAsync());`. Áp dụng cho mọi SP Update, Delete mà controller kiểm tra số dòng.

**ADM1-05. `UpdateBillDetail` thiếu tham số bắt buộc.**
```csharp
// BillsController.cs:371-380: chỉ truyền @MaChiTiet, @LoaiChiPhi, @SoLuong, @DonGia, @ThanhTien, @GhiChu
// SP07:491-493: @MaChiTiet INT, @MaHoaDon INT,  <-- không có DEFAULT
```
SQL Server báo "Procedure ... expects parameter '@MaHoaDon', which was not supplied" nên API luôn 500. Cách sửa: `command.Parameters.AddWithValue("@MaHoaDon", id);` và trong SP `WHERE MaChiTiet = @MaChiTiet AND MaHoaDon = @MaHoaDon AND IsDeleted = 0`. Tương tự `DeleteBillDetail` (dòng 402-406) nên nhận `@MaHoaDon` để chặn xóa chi tiết của hóa đơn khác.

**ADM1-06. Cập nhật sinh viên làm mất ảnh và kích hoạt lại.**
C# (`StudentsController.cs:171-181`) chỉ truyền 11 tham số. SP05:139 đặt `@TrangThai BIT = 1` và dòng 138 `@AnhDaiDien ... = NULL`, rồi UPDATE ghi đè cả hai (dòng 155-156). Hậu quả: một sinh viên đã bị vô hiệu (`TrangThai = 0`) được bật lại, ảnh đại diện bị xóa. Cách sửa: thêm `AnhDaiDien` và `TrangThai` vào `UpdateSinhVienRequest` và truyền; hoặc SP dùng `AnhDaiDien = ISNULL(@AnhDaiDien, AnhDaiDien)`. Truyền thêm `@NguoiCapNhat` từ claim.

**ADM1-07. Biên lai và trạng thái hóa đơn.**
`sp_BienLaiThu_Create` chỉ so sánh `@TongDaThu >= @TongTienHoaDon` (SP07:303), không kiểm các điều kiện sau: số tiền dương, không quá số còn nợ, hóa đơn chưa thanh toán đủ. Không có `BEGIN TRAN`: INSERT biên lai và UPDATE hóa đơn là hai lệnh độc lập. `sp_BienLaiThu_Update` (dòng 327-349) và `Delete` (dòng 353-365) chỉ sửa bảng biên lai, không đụng hóa đơn.
```sql
-- Đề xuất cho sp_BienLaiThu_Create
IF @SoTienThu <= 0 BEGIN RAISERROR(N'Số tiền thu phải > 0',16,1); RETURN; END
BEGIN TRAN;
SELECT @TongTienHoaDon = TongTien FROM HoaDon WITH (UPDLOCK) WHERE MaHoaDon=@MaHoaDon AND IsDeleted=0;
SELECT @TongDaThu = ISNULL(SUM(SoTienThu),0) FROM BienLaiThu WHERE MaHoaDon=@MaHoaDon AND IsDeleted=0;
IF @TongDaThu + @SoTienThu > @TongTienHoaDon BEGIN ROLLBACK; RAISERROR(N'Thu vượt số còn nợ',16,1); RETURN; END
-- INSERT biên lai + cập nhật trạng thái trong cùng transaction, COMMIT
```
Viết thêm SP `sp_HoaDon_RecalcStatus @MaHoaDon` và gọi từ Create, Update, Delete biên lai. Hóa đơn chỉ nên có một nguồn chân lý về số đã thu (tổng biên lai), có thể thêm trạng thái "Thanh toán một phần".

**ADM1-08. Số tiền hóa đơn do client quyết định.**
`Create` và `Update` hóa đơn (`BillsController.cs:137-145, 170-180`) truyền `TongTien`, `TrangThai`, `NgayThanhToan` từ body. `CreateBillDetail` (dòng 344-349) truyền `ThanhTien` từ client và SP không cập nhật `HoaDon.TongTien`. Kết quả: có thể nhập `TongTien` khác tổng chi tiết, và Officer đặt "Đã thanh toán" mà không có biên lai. Cách sửa: SP tính `ThanhTien = SoLuong * DonGia`, sau mỗi thay đổi chi tiết `UPDATE HoaDon SET TongTien = (SELECT SUM(ThanhTien) ...)`; `Update` hóa đơn không cho đổi `TrangThai`, `NgayThanhToan` (chỉ qua biên lai), và giới hạn cho Admin.

**ADM1-09. Tạo hóa đơn tháng tính sai (SP13:112-362).**
Điện nước đọc theo phòng: `ChiSoDienNuoc WHERE MaPhong = @MaPhong` (dòng 170-177, 239-246) trong vòng lặp con trỏ qua từng sinh viên (dòng 127-132, 140). Kết quả: mỗi sinh viên trong phòng bị tính đủ `@TongTienDien` và `@TongTienNuoc` của cả phòng (dòng 303). Cần xác minh quy tắc nghiệp vụ (chia đầu người hay thu theo phòng); nếu chia đầu người thì đây là lỗi tính tiền trực tiếp. Các lỗi kèm theo:
- Tiền phòng lấy từ `MucPhi` (dòng 148-150), không dùng `HopDong.GiaPhong`; nếu có nhiều dòng `Phí phòng` thì giá trị lấy ngẫu nhiên.
- `INSERT INTO HoaDon` không đặt `MaHopDong` (dòng 317).
- Chi tiết điện, nước có `DonGia = 0` (dòng 344, 350) nên `SoLuong * DonGia != ThanhTien`.
- Chạy mức tối thiểu khi chưa có chỉ số (dòng 188-189, 257-258).
- Không có transaction; sự cố giữa chừng để lại hóa đơn thiếu chi tiết.
Hai endpoint trùng chức năng: `POST /api/bills/calculate-monthly` (gọi `sp_HoaDon_GenerateMonthly`) và `POST /api/reports/generate-monthly-bills` (gọi `sp_TaoHoaDonHangThang`); `NguoiTao` một bên lấy `MaTaiKhoan` (`BillsController.cs:264`), bên kia lấy `User.Identity.Name` (`ReportsController.cs:234`). Nên giữ một endpoint, thêm validate `thang` 1-12 (giá trị 0 hiện làm `DATEFROMPARTS` lỗi 500).

**ADM1-10. Hợp đồng bỏ qua quy trình xác nhận.**
`Create` (`ContractsController.cs:109`) và `Update` (dòng 136) nhận `TrangThai` từ client. Chỉ chuyển từ "Có hiệu lực" sang trạng thái khác mới được SP xử lý (SP06:159-196); chuyển sang "Có hiệu lực" không đánh dấu giường "Đã có người" hay gán `SinhVien.MaPhong`, chỉ `sp_HopDong_Confirm` (SP06:389-503) làm việc đó, và Admin API không gọi SP này (chỉ `KTX-NguoiDung/.../ContractsController.cs:154`). `Extend` (dòng 247-270) cộng tháng bằng C# rồi gọi `sp_HopDong_Update`, bỏ qua `sp_HopDong_Extend`; `SoThangGiaHan` không bị chặn số âm hoặc 0, và `GhiChu` nối với null thành `" | Gia hạn..."`. Cách sửa: không nhận `TrangThai` ở Create, Update (cố định "Chờ duyệt", đổi qua endpoint riêng); thêm `POST {id}/confirm` gọi `sp_HopDong_Confirm`; `Extend` gọi `sp_HopDong_Extend` và kiểm tra `SoThangGiaHan >= 1` và trạng thái "Có hiệu lực".

**ADM1-11. Lộ thông tin lỗi.**
Mẫu lặp 54 chỗ: `return StatusCode(500, new { success = false, message = $"Lỗi server: {ex.Message}" });`. Với `SqlException`, thông điệp chứa tên server (khi mất kết nối), tên SP, bảng và ràng buộc. Không có `ILogger` trong controller nên lỗi không được ghi lại. Cách sửa:
```csharp
// Program.cs
app.UseExceptionHandler(a => a.Run(async ctx => {
    ctx.Response.StatusCode = 500; ctx.Response.ContentType = "application/json; charset=utf-8";
    await ctx.Response.WriteAsJsonAsync(new { success = false, message = "Lỗi máy chủ" });
}));
// log ở middleware; controller chỉ bắt SqlException có Number đã biết để trả 400 hoặc 409
```

**ADM1-12. Mật khẩu mặc định của sinh viên.**
SP05:84-120: `INSERT INTO TaiKhoan ... VALUES (@MSSV, @MSSV, ...)`, nghĩa là `TenDangNhap = MatKhau = MSSV` ở dạng plaintext, và `StudentsController.cs:150` nêu rõ trong response "tên đăng nhập và mật khẩu là MSSV". Login (dòng 66-81) so sánh plaintext bằng `==` rồi mới băm. Cách sửa: C# tạo mật khẩu ngẫu nhiên hoặc băm BCrypt rồi gọi `sp_TaiKhoan_Insert`, hoặc `sp_SinhVien_Create` nhận `@MatKhauHash`. Thêm cờ buộc đổi mật khẩu lần đầu. Sau khi di cư xong dữ liệu cũ, xóa nhánh plaintext.

## 3. Lệch C# ↔ Stored Procedure

| Controller.Action | SP | Vấn đề |
|---|---|---|
| `BillsController.UpdateBillDetail` | `sp_ChiTietHoaDon_Update` | **Thiếu `@MaHoaDon`** (bắt buộc, không default, SP07:493); gọi luôn lỗi. |
| `StudentsController.Update` | `sp_SinhVien_Update` | Không truyền `@AnhDaiDien`, `@TrangThai`, `@NguoiCapNhat` nên SP ghi đè bằng default (NULL, 1, NULL). |
| `StudentsController.Delete` | `sp_SinhVien_Delete` | Không truyền `@NguoiCapNhat`; kết quả `ExecuteNonQuery` luôn -1 (NOCOUNT ON) nên luôn trả 404. |
| `StudentsController.Create` | `sp_SinhVien_Create` | Đủ 13 tham số, khớp. `@NguoiTao` luôn NULL. SP tạo luôn tài khoản MSSV/MSSV (ADM1-12). |
| `AuthController.Register` | `sp_TaiKhoan_Insert` -> `sp_TaiKhoan_Create` | Tên và kiểu khớp. Alias rộng hơn bảng (`@TenDangNhap` 100 so với 50, `@VaiTro` 50 so với 20) nên bị cắt âm thầm. `ExecuteScalar` trả `decimal` (SCOPE_IDENTITY). |
| `AuthController.UpdateUser` | `sp_TaiKhoan_GetById`, `sp_TaiKhoan_Update` | Khớp 8 tham số. `VaiTro` không được kiểm trước khi đến CHECK của DB. |
| `AuthController.GetAllUsers`, `GetUserById` | `sp_TaiKhoan_GetAll`, `sp_TaiKhoan_GetById` | Tên cột khớp. Không đọc `MaSinhVien`, `SoLanDangNhapSai`, `NgayKhoa` (GetAll). |
| `AuthController.Login`, `DeleteUser`, `ResetPassword`, `LockOrUnlockUser`, `ChangePassword` | (SQL nội tuyến, tham số hóa) | Không dùng SP dù đã có `sp_TaiKhoan_GetByTenDangNhap`, `sp_TaiKhoan_Delete`, `sp_TaiKhoan_ChangePassword`. Không phải lỗi, nhưng phá quy ước "controller gọi SP". |
| `ContractsController.Delete` | `sp_HopDong_Delete` | Không truyền `@NguoiCapNhat`; `rows == 0` không bao giờ đúng. |
| `ContractsController.Update` | `sp_HopDong_Update` | Khớp; `@NguoiCapNhat` lấy từ body client. |
| `ContractsController.Extend` | `sp_HopDong_GetById` + `sp_HopDong_Update` | Có sẵn `sp_HopDong_Extend` nhưng không dùng (ADM1-10). |
| `BillsController.Create` | `sp_HoaDon_Insert` | Khớp; không truyền `@NguoiTao`. |
| `BillsController.Update` | `sp_HoaDon_Update` | Khớp; không truyền `@NguoiCapNhat`. |
| `BillsController.Delete` | `sp_HoaDon_Delete` | Không truyền `@NguoiCapNhat`; kiểm tra `rows == 0` vô hiệu. |
| `BillsController.GetAll` | `sp_HoaDon_GetAll` | Có sẵn `sp_HoaDon_GetBySinhVien` nhưng không dùng; không đọc `TenSinhVien`, `MSSV`, `SoPhong`, `TenToaNha` mà SP trả về. |
| `BillsController.CalculateMonthly` | `sp_HoaDon_GenerateMonthly` | Khớp 3 tham số. `NguoiTao` lấy từ `MaTaiKhoan`. |
| `BillsController.CreateBillDetail`, `DeleteBillDetail` | `sp_ChiTietHoaDon_Create`, `sp_ChiTietHoaDon_Delete` | Khớp; không truyền `@NguoiTao`, `@NguoiCapNhat`. |
| `ReceiptsController.Create` | `sp_BienLaiThu_Insert` -> `sp_BienLaiThu_Create` | Khớp. `@PhuongThucThanhToan` rộng 50 trong alias so với 100 trong bảng. |
| `ReceiptsController.Update`, `Delete` | `sp_BienLaiThu_Update`, `sp_BienLaiThu_Delete` | Khớp tham số; SP không tính lại hóa đơn (ADM1-07); `Delete` không truyền `@NguoiCapNhat`. |
| `ReceiptsController.GetAll` | `sp_BienLaiThu_GetAll`, `sp_BienLaiThu_GetBySinhVien` | Khớp; lọc `maHoaDon`, `ngay` trong bộ nhớ. |
| `OverdueController.*` | `sp_ThongBaoQuaHan_GetAll`, `_GetById`, `_Insert`, `_Update`, `_Delete` | Khớp tên và tham số. `Create` không truyền `@NguoiTao`; `rows == 0` vô hiệu (ADM1-04). |
| `ReportsController.GetOccupancyRate` | `sp_BaoCaoTyLeLapDay` | Khớp tên cột đọc; `@Thang`, `@Nam` không được SP dùng; số liệu sai (ADM1-20). |
| `ReportsController.GetRevenueReport` | `sp_BaoCaoDoanhThu` | Khớp. `TrungBinhHoaDon` không đọc. Doanh thu theo `TrangThai`, bỏ "Quá hạn". |
| `ReportsController.GetDebtReport` | `sp_BaoCaoCongNo` | Khớp cột; `NULL` bị thay bằng tháng, năm hiện tại; lọc sai (ADM1-19). |
| `ReportsController.GetElectricityWaterReport` | `sp_BaoCaoDienNuoc` | Khớp; `AVG` của INT cho kết quả nguyên (ADM1-20). |
| `ReportsController.GetViolationsReport` | `sp_BaoCaoKyLuat` | Khớp. Đọc `MucPhat` bằng `GetDecimal` dù cột cho phép NULL (ADM1-32). |
| `ReportsController.GenerateMonthlyBills` | `sp_TaoHoaDonHangThang` | Khớp; trùng chức năng với `BillsController.CalculateMonthly` (ADM1-09). |
| `ReportsController.CalculateElectricity`, `CalculateWater` | `sp_TinhTienDien`, `sp_TinhTienNuoc` | Khớp; `@Thang`, `@Nam` không dùng; không validate `soKwh`, `soKhoi` âm. |
| `OverdueBillService` | (SQL nội tuyến, tham số hóa) | Có `sp_ThongBaoQuaHan_Insert` nhưng không dùng; `INSERT` không đặt `GhiChu`. Không phải lỗi. |

## 4. Kiểm kê

### 4.1 Cấu hình

- **Cổng**: `http://localhost:8001` (`Properties/launchSettings.json:10`, profile `KTX-Admin`; profile `IIS Express` dùng `http://localhost:53958/`, SSL 44309). Chỉ có HTTP. Gateway trỏ về `localhost:8001` (`ocelot.json`).
- **Gateway**: `/admin/{everything}` -> `/{everything}` cổng 8001; `/auth/{everything}` -> `/api/auth/{everything}` cổng 8001 (không có xác thực ở gateway).
- **Connection string**: khóa `ConnectionStrings:KTX` (`appsettings.json:9`), SQL Server Express, database `QuanLyKyTucXa`, `Integrated Security=True`, `Trust Server Certificate=True`. Tên máy chủ hard-code trong file.
- **JWT** (`appsettings.json:11-16`): `Issuer = "KTX-Admin"`, `Audience = "KTX-Clients"`, `ExpiryInHours = 24`, `SecretKey` hard-code (không chép). Cấu hình xác thực `Program.cs:66-104`: `ValidateIssuerSigningKey`, `ValidateIssuer`, `ValidateAudience`, `ValidateLifetime` đều `true`, `ClockSkew = 0`, `RequireHttpsMetadata = false`, `SaveToken = true`; `OnChallenge` trả JSON 401 `{"success":false,"message":"Unauthorized"}`. Claim phát hành: `NameIdentifier`, `MaTaiKhoan`, `Name`, `GivenName`, `Email`, `Role`, `MaSinhVien`, `Jti`, `Iat` (`AuthController.cs:471-482`).
- **CORS**: chính sách `AllowAll` (mọi origin, method, header) (`Program.cs:52-60`).
- **JSON**: `PropertyNameCaseInsensitive = true`, `PropertyNamingPolicy = null` (giữ PascalCase) (`Program.cs:12-18`).
- **Pipeline middleware**: Swagger và SwaggerUI (chỉ Development) -> `UseCors("AllowAll")` -> `UseHttpsRedirection` -> `UseAuthentication` -> `UseAuthorization` -> `MapControllers`. Dịch vụ nền: `AddHostedService<OverdueBillService>` (dòng 22). Swagger có định nghĩa bảo mật Bearer. Không có xử lý lỗi toàn cục, rate limit, health check.
- **EPPlus**: `LicenseContext = NonCommercial` (`Program.cs:10`).
- **Gói NuGet** (`KTX-Admin.csproj`, `net8.0`, `Nullable` bật, `ImplicitUsings` bật): `BCrypt.Net-Next 4.0.3`, `ExcelDataReader 3.6.0`, `ExcelDataReader.DataSet 3.6.0`, `EPPlus 7.0.0`, `Microsoft.AspNetCore.Authentication.JwtBearer 8.0.0`, `Microsoft.Data.SqlClient 5.2.2`, `Swashbuckle.AspNetCore 6.6.2`, `System.IdentityModel.Tokens.Jwt 7.5.1`.
- **Dịch vụ nền `OverdueBillService`**: kế thừa `BackgroundService`; chạy ngay khi khởi động, sau đó lặp mỗi 24 giờ; lỗi mỗi vòng được bắt và ghi log nên dịch vụ không chết; không phụ thuộc DI scoped (chỉ `IConfiguration`, `ILogger`); dùng SQL nội tuyến đọc `HoaDon` quá hạn (`TrangThai = N'Chưa thanh toán'` và `HanThanhToan < hôm nay`) rồi chèn `ThongBaoQuaHan` (TrangThai "Đã gửi", NguoiTao "System"), chống trùng theo ngày.

### 4.2 Bảng endpoint

`Role` ghi theo thuộc tính `[Authorize]`. "Admin,Officer" nghĩa là chấp nhận một trong hai vai trò. Route đầy đủ qua Gateway thêm tiền tố `/admin` (Auth qua `/auth/...` thay cho `/api/auth/...`).

**AuthController** (`/api/auth`)

| Method | Route đầy đủ | Role | SP gọi | Mô tả |
|---|---|---|---|---|
| POST | `/api/auth/login` | Công khai | (SQL nội tuyến `SELECT * FROM TaiKhoan`; `UPDATE` migrate hash) | Đăng nhập, trả JWT. |
| POST | `/api/auth/register` | **Công khai (lỗi, ADM1-01)** | `sp_TaiKhoan_Insert` | Tạo tài khoản. |
| GET | `/api/auth/users` | Admin | `sp_TaiKhoan_GetAll` | Danh sách tài khoản. |
| GET | `/api/auth/users/{id}` | Admin | `sp_TaiKhoan_GetById` | Chi tiết tài khoản. |
| PUT | `/api/auth/users/{id}` | Admin | `sp_TaiKhoan_GetById`, `sp_TaiKhoan_Update` | Sửa tài khoản (giữ tên đăng nhập). |
| DELETE | `/api/auth/users/{id}` | Admin | (SQL nội tuyến `SELECT`, `UPDATE IsDeleted`) | Xóa mềm, không cho xóa `admin`, `officer`. |
| PUT | `/api/auth/users/{id}/reset-password` | Admin | (SQL nội tuyến) | Đặt lại mật khẩu. |
| PUT | `/api/auth/users/{id}/lock` | Admin | (SQL nội tuyến) | Khóa hoặc mở khóa tài khoản. |
| POST | `/api/auth/change-password` | Đã đăng nhập (mọi vai trò) | (SQL nội tuyến) | Đổi mật khẩu của chính mình. |

**StudentsController** (`/api/students`, class `Admin,Officer`)

| Method | Route đầy đủ | Role | SP gọi | Mô tả |
|---|---|---|---|---|
| GET | `/api/students` | Admin,Officer | `sp_SinhVien_GetAll` | Danh sách sinh viên. |
| GET | `/api/students/{id}` | Admin,Officer | `sp_SinhVien_GetById` | Chi tiết sinh viên. |
| POST | `/api/students` | Admin,Officer | `sp_SinhVien_Create` | Tạo sinh viên và tài khoản MSSV/MSSV. |
| PUT | `/api/students/{id}` | Admin,Officer | `sp_SinhVien_Update`, `sp_SinhVien_GetById` | Sửa sinh viên và trả bản ghi mới. |
| DELETE | `/api/students/{id}` | Admin,Officer | `sp_SinhVien_Delete` | Xóa mềm (luôn trả 404, ADM1-04). |
| GET | `/api/students/by-room/{maPhong}` | Admin,Officer | `sp_SinhVien_GetByPhong` | Sinh viên theo phòng. |

**ContractsController** (`/api/contracts`, class `Admin,Officer`)

| Method | Route đầy đủ | Role | SP gọi | Mô tả |
|---|---|---|---|---|
| GET | `/api/contracts` | Admin,Officer | `sp_HopDong_GetAll` | Danh sách hợp đồng. |
| GET | `/api/contracts/{id}` | Admin,Officer | `sp_HopDong_GetById` | Chi tiết hợp đồng. |
| POST | `/api/contracts` | Admin,Officer | `sp_HopDong_Insert` | Tạo hợp đồng. |
| PUT | `/api/contracts/{id}` | Admin,Officer | `sp_HopDong_Update`, `sp_HopDong_GetById` | Sửa hợp đồng. |
| DELETE | `/api/contracts/{id}` | Admin,Officer | `sp_HopDong_Delete` | Xóa mềm hợp đồng. |
| GET | `/api/contracts/student/{studentId}/current` | Admin,Officer | `sp_HopDong_GetCurrentBySinhVien` | Hợp đồng hiện hành của sinh viên. |
| POST | `/api/contracts/{id}/extend` | Admin,Officer | `sp_HopDong_GetById`, `sp_HopDong_Update` | Gia hạn thêm N tháng. |

**BillsController** (`/api/bills`, class `Admin,Officer`)

| Method | Route đầy đủ | Role | SP gọi | Mô tả |
|---|---|---|---|---|
| GET | `/api/bills` | Admin,Officer | `sp_HoaDon_GetAll` | Danh sách, lọc `maSinhVien`, `thang`, `nam`, `trangThai` trong bộ nhớ. |
| GET | `/api/bills/{id}` | Admin,Officer | `sp_HoaDon_GetById` | Chi tiết hóa đơn. |
| POST | `/api/bills` | Admin,Officer | `sp_HoaDon_Insert` | Tạo hóa đơn thủ công. |
| PUT | `/api/bills/{id}` | Admin,Officer | `sp_HoaDon_Update`, `sp_HoaDon_GetById` | Sửa hóa đơn. |
| DELETE | `/api/bills/{id}` | Admin,Officer | `sp_HoaDon_Delete` | Xóa mềm hóa đơn. |
| POST | `/api/bills/calculate-monthly?thang=&nam=` | Admin,Officer | `sp_HoaDon_GenerateMonthly` | Tạo hóa đơn hàng tháng. |
| GET | `/api/bills/{id}/details` | Admin,Officer | `sp_ChiTietHoaDon_GetByHoaDon` | Chi tiết hóa đơn. |
| POST | `/api/bills/{id}/details` | Admin,Officer | `sp_ChiTietHoaDon_Create` | Thêm dòng chi tiết. |
| PUT | `/api/bills/{id}/details/{detailId}` | Admin,Officer | `sp_ChiTietHoaDon_Update` | Sửa dòng chi tiết (luôn lỗi, ADM1-05). |
| DELETE | `/api/bills/{id}/details/{detailId}` | Admin,Officer | `sp_ChiTietHoaDon_Delete` | Xóa dòng chi tiết. |

**ReceiptsController** (`/api/receipts`, class `Admin,Officer`)

| Method | Route đầy đủ | Role | SP gọi | Mô tả |
|---|---|---|---|---|
| GET | `/api/receipts?maSinhVien=&maHoaDon=&ngay=` | Admin,Officer | `sp_BienLaiThu_GetAll` hoặc `sp_BienLaiThu_GetBySinhVien` | Danh sách biên lai. |
| GET | `/api/receipts/{id}` | Admin,Officer | `sp_BienLaiThu_GetById` | Chi tiết biên lai. |
| POST | `/api/receipts` | Admin,Officer | `sp_BienLaiThu_Insert` | Lập biên lai, cập nhật trạng thái hóa đơn. |
| PUT | `/api/receipts/{id}` | Admin,Officer | `sp_BienLaiThu_Update`, `sp_BienLaiThu_GetById` | Sửa biên lai. |
| DELETE | `/api/receipts/{id}` | Admin,Officer | `sp_BienLaiThu_Delete` | Xóa mềm biên lai. |

**OverdueController** (`/api/overdue-notices`, class `Admin,Officer`)

| Method | Route đầy đủ | Role | SP gọi | Mô tả |
|---|---|---|---|---|
| GET | `/api/overdue-notices` | Admin,Officer | `sp_ThongBaoQuaHan_GetAll` | Danh sách thông báo quá hạn. |
| GET | `/api/overdue-notices/{id}` | Admin,Officer | `sp_ThongBaoQuaHan_GetById` | Chi tiết thông báo. |
| POST | `/api/overdue-notices` | Admin,Officer | `sp_ThongBaoQuaHan_Insert` | Tạo thông báo thủ công. |
| PUT | `/api/overdue-notices/{id}` | Admin,Officer | `sp_ThongBaoQuaHan_Update`, `sp_ThongBaoQuaHan_GetById` | Sửa thông báo. |
| DELETE | `/api/overdue-notices/{id}` | Admin,Officer | `sp_ThongBaoQuaHan_Delete` | Xóa mềm thông báo. |

**ReportsController** (`/api/reports`, class `Admin,Officer`)

| Method | Route đầy đủ | Role | SP gọi | Mô tả |
|---|---|---|---|---|
| GET | `/api/reports/occupancy-rate?thang=&nam=` | Admin,Officer | `sp_BaoCaoTyLeLapDay` | Tỷ lệ lấp đầy theo tòa nhà. |
| GET | `/api/reports/revenue?thang=&nam=` | Admin,Officer | `sp_BaoCaoDoanhThu` | Doanh thu tháng. |
| GET | `/api/reports/debt?thang=&nam=` | Admin,Officer | `sp_BaoCaoCongNo` | Công nợ theo sinh viên. |
| GET | `/api/reports/electricity-water?thang=&nam=` | Admin,Officer | `sp_BaoCaoDienNuoc` | Tiêu thụ điện nước theo tòa. |
| GET | `/api/reports/violations?thang=&nam=` | Admin,Officer | `sp_BaoCaoKyLuat` | Báo cáo kỷ luật tháng. |
| POST | `/api/reports/generate-monthly-bills?thang=&nam=` | Admin,Officer | `sp_TaoHoaDonHangThang` | Tạo hóa đơn tháng (trùng với bills/calculate-monthly). |
| POST | `/api/reports/calculate-electricity?soKwh=&thang=&nam=` | Admin,Officer | `sp_TinhTienDien` | Tính tiền điện theo bậc giá. |
| POST | `/api/reports/calculate-water?soKhoi=&thang=&nam=` | Admin,Officer | `sp_TinhTienNuoc` | Tính tiền nước theo bậc giá. |

### 4.3 Dữ kiện bổ sung cho tài liệu

- Vai trò hợp lệ trong DB (`CK_TaiKhoan_VaiTro`): `Admin`, `Officer`, `Student`, `User`.
- Trạng thái hóa đơn thực tế xuất hiện: "Chưa thanh toán", "Đã thanh toán". "Quá hạn" chỉ nằm trong chú thích (SP07:315), chưa nơi nào đặt. Không có CHECK cho `HoaDon.TrangThai`.
- Trạng thái hợp đồng: "Chờ duyệt", "Có hiệu lực" (và các trạng thái khác do client tự nhập, không có CHECK).
- Tài khoản mặc định: `admin` (seed `SeedData/14_SeedData_Admin.sql`, mật khẩu ghi trong chú thích seed) và `officer`; được bảo vệ khỏi xóa và khóa bằng so sánh tên (`AuthController.cs:363, 438`).
- Quy ước SP: tất cả có `SET NOCOUNT ON`; xóa mềm bằng `IsDeleted`; audit bằng `NgayTao`, `NguoiTao`, `NgayCapNhat`, `NguoiCapNhat`.
- Kết quả rà soát bảo mật tích cực: mọi truy vấn trong phạm vi dùng `SqlParameter` hoặc `CommandType.StoredProcedure`; mật khẩu được băm BCrypt (trừ giai đoạn plaintext chờ migrate); JWT xác thực issuer, audience, lifetime, chữ ký; mọi controller trong phạm vi (trừ `AuthController.login`, `register`) có `[Authorize]` ở cấp class hoặc action.
