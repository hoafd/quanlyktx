# Báo cáo rà soát: KTX-NguoiDung & KTX-Gateway

Phạm vi: `KTX-Gateway/KTX-Gateway/*`, `KTX-NguoiDung/KTX-NguoiDung/*` (13 controller), đối chiếu route với KTX-Admin (chỉ grep `[Route]/[Http*]/[Authorize]`), đối chiếu SP trong `Database/StoredProcedures/*.sql`, so sánh cấu hình JWT 3 service. Chỉ đọc mã, không build/chạy. Mọi đường dẫn tính từ thư mục gốc `quanlyktx/`.

## 1. Tóm tắt

- Tổng 29 phát hiện: **1 Nghiêm trọng, 8 Cao, 12 Trung bình, 8 Thấp**. Một số mục đánh dấu "Cần xác minh" vì cần chạy thử (GW-03 phần AuthenticationOptions, GW-04, GW-05, USR-08 phần tên trường, USR-13, USR-18).
- **IDOR phía sinh viên: không phát hiện.** Tất cả endpoint `my*` lấy `MaSinhVien` từ claim `MaTaiKhoan` (JWT đã ký) rồi tra lại DB (`GetCurrentStudentId`), không endpoint nào nhận `studentId` từ route/query/body. Các endpoint theo `{id}` (hóa đơn, thông báo, xác nhận hợp đồng) đều kiểm tra chủ sở hữu. Không có SQL ghép chuỗi (mọi SQL inline đều tham số hóa). Mọi controller (trừ `HomeController`) có `[Authorize(Roles = "Student")]`.
- Rủi ro bảo mật lớn nhất nằm ngoài tầng NguoiDung: `POST /auth/register` (qua gateway) cho phép **tự đăng ký bất kỳ vai trò nào, kể cả Admin, không cần đăng nhập** (GW-01); khóa JWT ký token nằm cứng trong repo và dùng chung cho 3 service (GW-02); Gateway chỉ chuyển tiếp, không xác thực JWT (GW-03).
- Lỗi chức năng phía sinh viên nặng nhất: **đổi mật khẩu không thể thành công** (USR-01 sai tên trường JSON từ frontend; USR-02 `SET NOCOUNT ON` làm `ExecuteNonQuery` trả -1 nên API báo lỗi dù đã đổi); **đăng ký phòng mất phòng đề xuất** vì frontend gửi `maPhongYeuCau` còn backend nhận `MaPhongDeXuat` (USR-06); nghiệp vụ đăng ký/chuyển phòng thiếu kiểm tra trùng đơn, hợp đồng hiện có, phòng hiện tại (USR-04, USR-05).
- Tên SP và tên/kiểu tham số C# khớp định nghĩa SP ở cả 30 lời gọi SP (mục 4); không có lệch tên cột khi đọc reader. Rủi ro còn lại là cột nullable đọc bằng `GetXxx` không `IsDBNull` (USR-14) và SP/ADO.NET hành vi `NOCOUNT` (USR-02).
- Định tuyến: gateway chỉ có 3 route catch-all, cổng downstream đúng (Admin 8001, NguoiDung 8002); không có route trỏ tới endpoint không tồn tại, nhưng catch-all làm lộ mọi endpoint của backend (kể cả `register`, swagger) (mục 3).

## 2. Phát hiện

| ID | Mức độ | File:dòng | Vấn đề | Hậu quả | Đề xuất sửa |
|---|---|---|---|---|---|
| GW-01 | Nghiêm trọng | `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:113-137, 509-517`; `KTX-Gateway/KTX-Gateway/ocelot.json:17-23` | `POST register` không có `[Authorize]`; `RegisterRequest.VaiTro` do client gửi, đi thẳng vào `sp_TaiKhoan_Insert`; CHECK `CK_TaiKhoan_VaiTro` cho phép `Admin`,`Officer`. Gateway expose qua `/auth/register` và `/admin/api/auth/register` không xác thực. `MaSinhVien` cũng do client chọn. | Bất kỳ ai gọi API đều tạo được tài khoản Admin, đăng nhập và điều khiển toàn hệ thống; hoặc gắn tài khoản vào `MaSinhVien` của sinh viên khác chưa có tài khoản để xem hóa đơn/kỷ luật của họ. | Thêm `[Authorize(Roles="Admin")]` cho `register` (hoặc tách endpoint tự đăng ký chỉ tạo `Student`, bỏ qua `VaiTro` từ body, ràng buộc MSSV hợp lệ); chặn route ở gateway bằng route riêng yêu cầu auth. |
| GW-02 | Cao | `KTX-Gateway/KTX-Gateway/appsettings.json:9`; `KTX-NguoiDung/KTX-NguoiDung/appsettings.json:12`; `KTX-Admin/KTX-Admin/appsettings.json` (JwtSettings:SecretKey); `KTX-Gateway/KTX-Gateway/Program.cs:25`; `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:463-465` | Khóa HMAC đặt cứng trong appsettings (cả 3 service dùng cùng một giá trị, đã so sánh bằng băm), Gateway còn có giá trị mặc định cứng trong mã nguồn, Admin có fallback secret/audience khác config (`KTX-Users` ≠ `KTX-Clients`). Khóa có dạng đoán được. | Ai có mã nguồn đều tự ký được JWT với vai trò Admin → chiếm toàn quyền. Fallback sai audience gây token bị từ chối nếu thiếu config. | Lấy khóa từ biến môi trường/User Secrets/Key Vault, khóa ngẫu nhiên >= 256 bit; xoay khóa hiện tại; bỏ fallback trong mã (throw nếu thiếu như Admin `Program.cs:63`). Dự án đã có `UserSecretsId` ở Gateway nhưng chưa dùng. |
| GW-03 | Cao | `KTX-Gateway/KTX-Gateway/ocelot.json:2-24, 25-31`; `Program.cs:110-111, 132` | Không route nào khai báo `AuthenticationOptions`; `GlobalConfiguration.AuthenticationOptions` không thuộc schema Ocelot (Cần xác minh với Ocelot 18) và dù có cũng không áp xuống route. Gateway chạy `UseAuthentication/UseAuthorization` nhưng Ocelot là terminal middleware, nên JWT chỉ được xác thực ở downstream. 3 route catch-all `{everything}` chuyển tiếp mọi đường dẫn. | Bảo mật phụ thuộc 100% vào `[Authorize]` ở từng controller downstream; endpoint mới quên `[Authorize]` (như `register`) bị lộ ngay. Request token sai/hết hạn vẫn bị forward. Lộ cả `/admin/swagger*`, `/user/swagger*` khi downstream chạy Development. | Thêm `AuthenticationOptions: {AuthenticationProviderKey:"Bearer"}` cho từng route cần bảo vệ và tách route công khai (`/auth/login`) khỏi route có auth; thay catch-all bằng whitelist route cụ thể hoặc ít nhất tách `swagger`; giữ `[Authorize]` ở downstream (defense in depth). |
| USR-01 | Cao | `KTX-NguoiDung/KTX-NguoiDung/Controllers/StudentsController.cs:299-303`; `Frontend-React/src/pages/auth/ChangePassword.tsx:40-44` | Frontend gửi `{matKhauCu, matKhauMoi}`, backend nhận `OldPassword`/`NewPassword`. JSON binding chỉ bỏ qua hoa/thường nên 2 trường không bind, giá trị mặc định `""`. (Admin `AuthController.cs:518-521` cùng lỗi, thuộc phạm vi agent khác.) | Sinh viên không đổi được mật khẩu: luôn nhận "Mật khẩu cũ không đúng". | Đổi tên thuộc tính DTO hoặc dùng `[JsonPropertyName]`/chấp nhận cả hai; thống nhất hợp đồng JSON trong tài liệu. |
| USR-02 | Cao | `StudentsController.cs:221-234`; `Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:396-408` (đồng nhất `CSDL.sql:2005-2015`) | `sp_TaiKhoan_ChangePassword` có `SET NOCOUNT ON` nên `ExecuteNonQueryAsync()` trả -1; code kiểm tra `if (result > 0)`, ngược lại trả `400 "Không thể đổi mật khẩu"`. | Sau khi sửa USR-01, mật khẩu vẫn được cập nhật trong DB nhưng API báo thất bại; người dùng thử lại bằng mật khẩu cũ sẽ bị "mật khẩu cũ không đúng". | Không dựa vào số dòng bị ảnh hưởng: bỏ kiểm tra `result > 0` hoặc để SP `SELECT @@ROWCOUNT`/`RAISERROR` khi không có dòng nào cập nhật. |
| USR-03 | Cao | `Controllers/*.cs` (`GetCurrentStudentId`, vd `BillsController.cs:197`); `KTX-Admin/.../AuthController.cs:28-95` (đọc `trangThai` nhưng không chặn) | Truy vấn tài khoản chỉ lọc `IsDeleted = 0`, không kiểm tra `TrangThai` (khóa). Login Admin cũng không chặn tài khoản khóa; JWT sống 24h, không thu hồi. | Tài khoản bị admin khóa (`PUT users/{id}/lock`) vẫn đăng nhập và gọi API bình thường đến hết hạn token; chức năng khóa vô hiệu. | Thêm `AND TrangThai = 1` vào truy vấn, kiểm tra `TrangThai` (và `NgayKhoa`) ở login; cân nhắc `TokenVersion`/blacklist hoặc rút ngắn hạn token. |
| USR-04 | Cao | `Controllers/RegistrationController.cs:78-122`; `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:91-106`; `02_Constraints.sql` (không có ràng buộc đơn trùng) | Tạo đơn đăng ký không kiểm tra: đã có đơn "Chờ duyệt", đã có hợp đồng "Có hiệu lực"/đang ở phòng, phòng đề xuất tồn tại/còn trống. SP chỉ `INSERT`. | Spam đơn trùng, sinh viên đang ở KTX vẫn đăng ký mới, đề xuất phòng đã đầy; làm sai dữ liệu duyệt đơn. | Kiểm tra trong SP (transaction): không có đơn `Chờ duyệt` và hợp đồng hiệu lực của sinh viên; `MaPhongDeXuat` phải `TrangThai = N'Trống'` và chưa xóa; thêm filtered unique index cho đơn đang chờ. |
| USR-05 | Cao | `Controllers/ChangeRequestsController.cs:69-129, 178-184`; `10_SP...sql:372-388` | `PhongHienTai` lấy từ body client, không đối chiếu phòng thực của sinh viên (`SinhVien.MaPhong`); không kiểm tra `PhongMongMuon` tồn tại/khác phòng hiện tại/còn chỗ, không chặn yêu cầu đang chờ trùng, sinh viên chưa có phòng vẫn gửi được. `LyDo` rỗng vẫn được chấp nhận (`?? string.Empty`). | Dữ liệu yêu cầu chuyển phòng có thể giả mạo/không hợp lệ, gây sai quyết định duyệt. | Bỏ `PhongHienTai` khỏi DTO, lấy từ DB theo `studentId`; validate các điều kiện trên trong SP; bắt buộc `LyDo`. |
| USR-06 | Cao | `Controllers/RegistrationController.cs:171-176`; `Frontend-React/src/pages/student/Requests.tsx:17, 48, 103-104` | Frontend gửi `{maToaNha, maPhongYeuCau, ghiChu}`, DTO nhận `MaPhongDeXuat`, `LyDo`, `GhiChu`. `maPhongYeuCau` và `maToaNha` bị bỏ, `MaPhongDeXuat` luôn `NULL`. | Sinh viên chọn phòng nhưng đơn lưu không có phòng đề xuất → luồng đăng ký phòng không đạt mục đích. | Thống nhất tên trường (đổi frontend sang `maPhongDeXuat`, hoặc thêm alias ở DTO); thêm field `lyDo` ở form. |
| GW-04 | Trung bình | `KTX-Gateway/KTX-Gateway/Program.cs:49-91` | `OnAuthenticationFailed` ghi JSON rồi thay `Response.Body` bằng `MemoryStream` (không khôi phục), sau đó `NoResult()` cho request chạy tiếp tới Ocelot. `OnChallenge` không bao giờ chạy (không có `[Authorize]`/challenge ở gateway). Cần xác minh bằng chạy thử. | Với token hết hạn/sai, gateway có thể trả đúng status downstream nhưng thân phản hồi rỗng/mất (stream thật bị thay), và request vẫn được forward. | Bỏ ghi `Response.Body` trong event; chỉ đặt cờ/log, để response xử lý ở một nơi; hoặc dùng `AuthenticationOptions` của Ocelot để chặn đúng chỗ và dùng `OnChallenge` + `WriteAsync`. |
| GW-05 | Trung bình | `KTX-Gateway/KTX-Gateway/UnauthorizedMiddleware.cs:22-48` | Middleware gói toàn bộ response vào `MemoryStream` rồi sao chép lại (mất streaming, tốn RAM với tệp lớn như template Excel); điều kiện chèn JSON `!ContentLength.HasValue` có thể luôn sai vì response downstream rỗng thường mang `Content-Length: 0` (Cần xác minh); chèn thông điệp "Unauthorized" cho cả 403; khối `finally` vẫn ghi dù `_next` ném lỗi. | Có thể không chèn được JSON như kỳ vọng; 403 bị gắn nhãn sai; rò rỉ bộ nhớ cho phản hồi lớn. | Dùng `Response.OnStarting` hoặc `StatusCodePages`/`UseStatusCodePages` ghi JSON theo status; phân biệt 401/403; không buffer toàn bộ body. |
| GW-06 | Trung bình | `KTX-Gateway/KTX-Gateway/ocelot.json:2-24` | Không cấu hình `QoSOptions` (timeout/circuit breaker), `RateLimitOptions`, `LoadBalancerOptions`, `HttpHandlerOptions`; host/port downstream cứng `localhost:8001/8002`, `BaseUrl` cứng. Không có `PATCH`/`HEAD` trong `UpstreamHttpMethod` (hiện chưa controller nào dùng nên chưa lỗi). | Backend treo làm gateway giữ kết nối theo timeout mặc định dài; không chống brute force login; khó triển khai môi trường khác. | Thêm `QoSOptions` (TimeoutValue ~ 10-30s), rate limit cho `/auth/login`; đưa host/port vào cấu hình theo môi trường (`ocelot.{Env}.json`). |
| GW-07 | Trung bình | `Program.cs:13-16` (Gateway); `KTX-NguoiDung/KTX-NguoiDung/Program.cs:45-53`; Admin `Program.cs` (cùng mẫu) | CORS `AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader()` ở cả 3 service; downstream cũng mở trực tiếp cổng 8001/8002. | Mọi origin gọi được API (tuy dùng Bearer, không phải cookie nên rủi ro CSRF thấp, nhưng nên giới hạn); có thể bỏ qua gateway gọi thẳng downstream. | Chỉ cho origin frontend cần thiết; bind downstream vào localhost/mạng nội bộ, chỉ gateway public. |
| GW-08 | Trung bình | `Program.cs:99-137`; `ocelot.json:32-53` | `UseSwaggerForOcelotUI` đặt SAU `await app.UseOcelot()` (Ocelot là terminal, không gọi middleware sau → UI không bao giờ chạy); route không có `SwaggerKey` tương ứng `SwaggerEndPoints`; `/` và `/admin` redirect tới `/admin/swagger` ở mọi môi trường (production → 404); `AddControllers`/`UseRouting` không có `MapControllers`. | Swagger tổng hợp qua gateway không hoạt động; redirect trỏ vào swagger của Admin (có thể redirect nội bộ sai đường dẫn qua proxy). | Đặt `UseSwaggerForOcelotUI` trước `UseOcelot`, thêm `SwaggerKey` cho route, giới hạn redirect trong Development, bỏ phần thừa. |
| USR-07 | Trung bình | `Controllers/*.cs` (vd `BillsController.cs`, `StudentsController.cs:68,160,169,238`); `GetCurrentStudentId` catch (vd `ContractsController.cs:245-248`) | `ex.Message` trả thẳng về client ở ~42 vị trí (12 file); `GetCurrentStudentId` bắt mọi lỗi (kể cả lỗi kết nối SQL) và trả `401 Unauthorized` với `"Lỗi hệ thống: {ex.Message}"`. | Lộ tên server/bảng/ràng buộc DB; lỗi hạ tầng bị báo 401 gây frontend đăng xuất nhầm. | Dùng `ILogger` + thông báo chung; lỗi DB trả 500; thêm exception-handling middleware dùng `ProblemDetails`; riêng `SqlException` số 50000 mới được trả message. |
| USR-08 | Trung bình | `StudentsController.cs:72-171`; `Database/.../05_SP...sql:248-269`; `02_Constraints.sql:41-58` | `UpdateProfile` ghi đè mọi trường bằng giá trị gửi lên (trường thiếu thành `NULL`); chỉ xử lý lỗi `CK_SinhVien_PhoneFormat`, còn `CK_SinhVien_EmailFormat` (SqlException) trả 500 kèm message DB (nhánh `catch (Exception)` dòng 165 không bao giờ tới); không kiểm tra độ dài (`SDT` NVARCHAR(15) → lỗi truncate). Frontend gửi `soDienThoai` còn DTO là `SDT` (Cần xác minh: `Profile.tsx:106`, `apiClient.ts:101`). Bản SP trong module (05) không có `SET NOCOUNT ON` nhưng `CSDL.sql:1856+` có → hai bản SP lệch nhau. | Mất dữ liệu SDT/Email khi lưu hồ sơ; lỗi 500 lộ thông tin; thông điệp "không có thay đổi" sai tùy phiên bản SP. | Validate DTO (`[EmailAddress]`, `[MaxLength]`, regex SĐT); xử lý chung mọi `SqlException` 547 (CHECK); đồng bộ tên trường; thống nhất 1 phiên bản SP. |
| USR-09 | Trung bình | `StudentsController.cs:173-240` (đặc biệt 198-207, 218) | Không có chính sách mật khẩu mới (rỗng/1 ký tự vẫn băm và lưu; frontend chỉ kiểm tra >= 6 ở client); fallback so sánh mật khẩu plaintext cho tài khoản cũ (không constant-time); không giới hạn số lần thử mật khẩu cũ; không thu hồi token cũ. | Mật khẩu yếu; kẻ có token đánh cắp có thể dò mật khẩu cũ; plaintext còn tồn tại trong DB. | Validate độ dài/độ phức tạp ở server; migrate hết plaintext sang BCrypt bằng script một lần rồi bỏ nhánh fallback; giới hạn tốc độ; tăng phiên bản token sau đổi mật khẩu. |
| USR-10 | Trung bình | `Controllers/*.cs` (10 bản sao `GetCurrentStudentId`, vd `BillsController.cs:185-229`, `RoomsController.cs:189-233`) | Hàm trùng lặp ở 10 controller; dùng `connection.Open()`/`ExecuteReader()`/`ExecuteScalar()` đồng bộ trong action async; mỗi request mở thêm 1 kết nối + 2 truy vấn trước khi gọi SP thật; SQL inline `SELECT ... FROM TaiKhoan` thay vì SP; `Convert.ToInt32(userId)` có thể ném FormatException. | Chặn thread pool khi tải cao; khó bảo trì (sửa USR-03 phải sửa 10 nơi). | Trích thành service/filter dùng chung (`IStudentContext`), dùng async, một truy vấn JOIN `TaiKhoan`+`SinhVien`, cache ngắn hạn theo request; có thể đưa `MaSinhVien` vào claim và vẫn xác minh. |
| USR-11 | Trung bình | `BillsController.cs:67-120, 122-185` (dòng 108, 144-149); `NotificationsController.cs:65-115` (dòng 103) | Lấy bản ghi theo `id` bất kỳ rồi mới so sánh chủ sở hữu; trả `403` nếu của người khác và `404` nếu không có → cho phép dò sự tồn tại ID. `HoaDon.MaSinhVien` nullable nhưng đọc `GetInt32` không `IsDBNull` → exception/500 với hóa đơn chưa gán sinh viên. | Rò rỉ sự tồn tại ID, lỗi 500 rò message. | Lọc theo chủ sở hữu ngay trong SP (`WHERE MaHoaDon=@id AND MaSinhVien=@sv`), luôn trả 404 khi không phải của mình. |
| USR-12 | Trung bình | `KTX-NguoiDung/KTX-NguoiDung/Program.cs:59-79` | Không cấu hình `JwtBearerEvents` nên 401/403 từ NguoiDung có thân rỗng (Admin có `OnChallenge` JSON); phụ thuộc middleware của gateway; `Forbid()` trong Bills/Notifications không có body. | Gọi trực tiếp cổng 8002 không có JSON lỗi thống nhất; tiêu thụ không nhất quán giữa 2 service. | Thêm `OnChallenge`/`OnForbidden` ghi JSON như Admin, hoặc dùng `AddProblemDetails`. |
| USR-13 | Trung bình | `ContractsController.cs:121-203`; `Database/StoredProcedures/06_SP_HopDong.sql:391-503` | Xác nhận hợp đồng: kiểm tra chủ sở hữu và trạng thái ở C# nhưng các kiểm tra giường trống/hợp đồng khác trong SP nằm NGOÀI transaction (trước `BEGIN TRAN`, dòng 421-449) → race giữa hai xác nhận đồng thời; không kiểm tra `NgayBatDau/NgayKetThuc`; chỉ `Number == 50000` được trả message, lỗi khác (`THROW` từ CATCH) → 500 kèm message. (Cần xác minh khi chạy đồng thời.) | Hai hợp đồng có thể cùng chiếm một giường; trạng thái giường/phòng không nhất quán. | Chuyển các kiểm tra vào trong transaction với `UPDLOCK, HOLDLOCK` (hoặc `SERIALIZABLE`), thêm `SET XACT_ABORT ON`; thêm ràng buộc unique filtered cho hợp đồng hiệu lực theo giường. |
| GW-09 | Thấp | `Gateway/Program.cs:42`; `NguoiDung/Program.cs:73`; `KTX-Admin/Program.cs:80` | `ValidIssuers` ở Gateway/NguoiDung gồm `KTX-Admin`, `KTX-User` và `Issuer` config (có thể `null`); Admin chỉ `ValidIssuer = config`. Không ai phát hành token với issuer `KTX-User`. | Cấu hình lệch, mở rộng bề mặt chấp nhận issuer không cần thiết. | Thống nhất một `ValidIssuer` từ cấu hình ở cả 3 service. |
| GW-10 | Thấp | `Gateway/appsettings.json:14`; `Program.cs:35,43`; `KTX-Gateway.csproj:10-13` | `AllowedHosts: "*"`, `RequireHttpsMetadata=false`, không `UseHttpsRedirection`/HSTS, log `Information`; phiên bản `Ocelot 18.0.0` với `MMLib.SwaggerForOcelot 6.3.0` cần xác minh tương thích; có `<Target Name="DefineStaticWebAssets" />` trống (workaround). | Cấu hình không sẵn sàng production. | Tách cấu hình theo môi trường; bật HTTPS/HSTS khi triển khai; kiểm tra phiên bản gói. |
| GW-11 | Thấp | `Gateway/Program.cs:18-21` | `AddControllers`, `AddEndpointsApiExplorer`, `AddSwaggerGen` trên gateway không có controller; thừa phụ thuộc. | Phức tạp không cần thiết. | Bỏ phần không dùng. |
| USR-14 | Thấp | `Controllers/*.cs` (vd `RoomsController.cs:48-49`, `ContractsController.cs:49,51-52`); `Database/01_Tables.sql` (cột `TrangThai`, `IsDeleted`, `NgayTao` khai báo `DEFAULT` nhưng không `NOT NULL`) | Đọc `GetString/GetBoolean/GetDateTime` không `IsDBNull` cho cột nullable (`Phong.TrangThai`, `HopDong.TrangThai`, `IsDeleted`, `NgayTao`...). | Nếu có dòng `NULL` (insert tường minh NULL) → `SqlNullValueException` → 500. | Khai báo `NOT NULL` ở DB hoặc đọc an toàn bằng helper `GetNullable`. |
| USR-15 | Thấp | `Controllers/FeesController.cs:21-60`; `Controllers/*.cs` (response có `IsDeleted`, `NguoiTao`, `NguoiCapNhat`); `Controllers/ChangeRequestsController.cs:40-58`; `Frontend-React/.../Requests.tsx:191` | `sp_MucPhi_GetAll` không lọc `TrangThai=1` nên sinh viên thấy cả mức phí ngừng áp dụng; response lộ trường audit (`NguoiTao` = MaTaiKhoan dạng chuỗi); SP trả thêm `PhongHienTaiSo`, `ToaNhaHienTai`, `SoPhong`, `TenToaNha`... nhưng C# bỏ đi, trong khi frontend dùng `tenPhongYeuCau` (không tồn tại). | Hiển thị thiếu/sai tên phòng, lộ trường nội bộ. | Dùng DTO riêng chỉ chứa trường cần thiết, thêm tên phòng/tòa nhà từ SP vào response; lọc `TrangThai`. |
| USR-16 | Thấp | `KTX-NguoiDung/KTX-NguoiDung/Models/Entities.cs:56-96, 113-128`; `KTX-NguoiDung.csproj:12-16`; `Program.cs:92`; `RegistrationController.cs:95` | Model `SinhVien`, `Phong`, `KyLuat` không được dùng; gói `System.IdentityModel.Tokens.Jwt` không dùng (NguoiDung không phát hành token); `UseHttpsRedirection` nhưng profile chỉ có `http://localhost:8002`; `DateTime.Now.Date` (giờ máy chủ) lẫn `DateTime.UtcNow` mặc định ở entity. | Mã chết, cảnh báo "Failed to determine https port", sai lệch múi giờ. | Dọn mã/gói thừa; bỏ `UseHttpsRedirection` ở dev hoặc cấu hình HTTPS; thống nhất UTC hoặc giờ địa phương. |
| USR-17 | Thấp | `KTX-NguoiDung/KTX-NguoiDung/appsettings.json:9` | Connection string cứng tên máy `LAPTOP-98C6K5MS\SQLEXPRESS`, `Integrated Security=True`, `Trust Server Certificate=True`. | Không chạy được trên máy khác; bỏ kiểm tra chứng chỉ TLS. | Dùng `appsettings.Development.json`/biến môi trường; production dùng chứng chỉ hợp lệ. |
| USR-18 | Thấp | `Controllers/NotificationsController.cs:21-115` | Thông báo chỉ có 2 endpoint đọc, không có "đánh dấu đã đọc"; `TrangThai` luôn 'Đã gửi'. (Cần xác minh yêu cầu nghiệp vụ.) | Sinh viên không biết thông báo nào đã xem. | Thêm `PUT my/{id}/read` hoặc cột `DaDoc` nếu cần. |

### Chi tiết các phát hiện Nghiêm trọng / Cao

**GW-01 Đăng ký tài khoản công khai với vai trò tùy ý.** `AuthController` chỉ gắn `[Authorize]` ở từng action cần bảo vệ; action `register` (dòng 114) không có và đọc `VaiTro` từ body:

```csharp
// KTX-Admin/Controllers/AuthController.cs
[HttpPost("register")]                       // không [Authorize]
public async Task<IActionResult> Register([FromBody] RegisterRequest request)
{ ... command.Parameters.AddWithValue("@VaiTro", request.VaiTro); ... }
public class RegisterRequest { public string VaiTro { get; set; } = "Student"; public int? MaSinhVien { get; set; } ... }
```

Gateway chuyển tiếp `/auth/register` (`ocelot.json:17-23`) và `/admin/api/auth/register`. Sửa: `[Authorize(Roles = "Admin")]` cho `register`; nếu cần tự đăng ký thì endpoint riêng luôn ép `VaiTro = "Student"` và xác minh `MaSinhVien`/MSSV (vd phải chưa có tài khoản và khớp thông tin xác thực). Frontend `constants.ts` có `REGISTER: '/auth/register'` nên cần quyết định luồng này trước khi khóa.

**GW-02 Khóa JWT cứng và dùng chung.** Ba `appsettings.json` chứa cùng `JwtSettings:SecretKey` (băm giống nhau), Gateway `Program.cs:25` còn `?? "<literal>"`. Sửa:

```csharp
var secretKey = builder.Configuration["JwtSettings:SecretKey"]
    ?? throw new InvalidOperationException("JwtSettings:SecretKey chưa cấu hình");
```
và cấp khóa qua `dotnet user-secrets` / biến môi trường `JwtSettings__SecretKey`; xoay khóa vì giá trị hiện tại đã nằm trong mã nguồn. Đồng thời bỏ fallback của `GenerateJwtToken` (`AuthController.cs:463-465`).

**GW-03 Gateway không xác thực.** `ocelot.json` mẫu sửa tối thiểu:

```json
{ "UpstreamPathTemplate": "/user/{everything}",
  "AuthenticationOptions": { "AuthenticationProviderKey": "Bearer", "AllowedScopes": [] }, ... }
```
Với JwtBearer đã đăng ký tên scheme mặc định `Bearer`; route công khai (`/auth/login`, `/auth/register` nếu giữ) khai báo riêng không có `AuthenticationOptions`. Xóa `GlobalConfiguration.AuthenticationOptions` (không có tác dụng, cần xác minh theo tài liệu Ocelot 18). Cân nhắc whitelist theo nhóm đường dẫn thay vì `{everything}` để chặn `swagger`.

**USR-01 + USR-02 Đổi mật khẩu sinh viên hỏng hai lớp.** (1) hợp đồng JSON lệch tên; (2) `NOCOUNT`. Sửa:

```csharp
public class ChangePasswordRequest {
    [JsonPropertyName("matKhauCu")]  public string OldPassword { get; set; } = "";
    [JsonPropertyName("matKhauMoi")] public string NewPassword { get; set; } = "";
}
...
await command.ExecuteNonQueryAsync();          // SP đã SET NOCOUNT ON, không dựa vào số dòng
return Ok(new { success = true, message = "Đổi mật khẩu thành công" });
```
Nếu muốn phát hiện không cập nhật được, để SP kết thúc bằng `SELECT @@ROWCOUNT AS Affected` rồi dùng `ExecuteScalarAsync`. Lưu ý `JsonPropertyName` làm mất khả năng bind `OldPassword` (Postman) → cân nhắc `[JsonPropertyName]` kèm thuộc tính alias hoặc đổi frontend sang `oldPassword/newPassword`.

**USR-03 Tài khoản khóa vẫn dùng được.** Sửa truy vấn dùng chung:

```csharp
"SELECT MaSinhVien, VaiTro FROM TaiKhoan WHERE MaTaiKhoan=@MaTaiKhoan AND IsDeleted=0 AND TrangThai=1"
```
và ở `AuthController.Login` từ chối khi `trangThai == false` trước khi phát token. Mỗi `GetCurrentStudentId` hiện còn 10 bản sao nên cần gom thành một service (USR-10).

**USR-04 / USR-05 Nghiệp vụ đăng ký và chuyển phòng.** Chuyển kiểm tra vào SP để atomic:

```sql
IF EXISTS (SELECT 1 FROM DonDangKy WHERE MaSinhVien=@MaSinhVien AND TrangThai=N'Chờ duyệt' AND IsDeleted=0)
    THROW 50001, N'Bạn đã có đơn đăng ký đang chờ duyệt', 1;
IF EXISTS (SELECT 1 FROM HopDong WHERE MaSinhVien=@MaSinhVien AND TrangThai IN (N'Chờ duyệt',N'Có hiệu lực') AND IsDeleted=0)
    THROW 50002, N'Bạn đã có hợp đồng', 1;
```
Với chuyển phòng: `SELECT @PhongHienTai = MaPhong FROM SinhVien WHERE MaSinhVien=@MaSinhVien` (không nhận từ client), yêu cầu `@PhongHienTai IS NOT NULL`, `@PhongMongMuon <> @PhongHienTai`, phòng mong muốn tồn tại/còn chỗ, không có yêu cầu `Chờ duyệt` khác. C# bắt `SqlException.Number` 50001/50002 → 400.

**USR-06 Tên trường đăng ký phòng.** Sửa frontend `Requests.tsx` gửi `{ maPhongDeXuat: newForm.maPhongYeuCau, lyDo, ghiChu }` (hoặc đổi DTO `[JsonPropertyName("maPhongYeuCau")]`). Đồng thời thêm trường `lyDo` vào form vì DTO có `LyDo`.

## 3. Lệch định tuyến Gateway ↔ Backend

Gateway chỉ có 3 route catch-all (`ocelot.json:2-24`); cổng downstream khớp `launchSettings.json` (Admin 8001, NguoiDung 8002, Gateway 8000). Không có route "chết" vì không route nào trỏ tới endpoint cụ thể.

| # | Loại | Chi tiết | Bằng chứng | Mức độ |
|---|---|---|---|---|
| 1 | Route trỏ endpoint không tồn tại | Không có (catch-all). Mọi đường `/admin/api/*` và `/user/api/*` do frontend gọi đều có controller tương ứng; đã đối chiếu toàn bộ endpoint `USER_*` trong `Frontend-React/src/utils/constants.ts:106-157` với 29 endpoint NguoiDung: đều tồn tại, đúng method. | `constants.ts`, Controllers NguoiDung | OK |
| 2 | Endpoint backend không được gateway expose | Không có: catch-all chuyển tiếp mọi đường dẫn. Không có endpoint dùng `PATCH`/`HEAD` (grep `HttpPatch/HttpHead` không có kết quả trong Admin/NguoiDung), nên `UpstreamHttpMethod [GET,POST,PUT,DELETE,OPTIONS]` đủ. | grep Controllers | OK |
| 3 | Sai HTTP method | Không phát hiện. Hằng `USER_CHANGE_REQUESTS: '/user/api/change-requests'` (GET) không dùng cho GET; backend chỉ có `POST` ở đường này, GET dùng `my-requests` (frontend dùng đúng `USER_CHANGE_REQUESTS_MY` tại `Requests.tsx:26`). | `constants.ts:145-146` | OK |
| 4 | Sai cổng downstream | Không: `/admin/*`→8001, `/auth/*`→8001, `/user/*`→8002. | `ocelot.json:8,15,22` | OK |
| 5 | Catch-all lộ endpoint ngoài ý muốn | `/admin/{everything}` và `/user/{everything}` chuyển cả `/admin/swagger*`, `/user/swagger*` (khi downstream ở Development), `/user/api/home`. `/admin/api/auth/register` và `/auth/register` mở công khai (GW-01). `/auth/*` và `/admin/api/auth/*` là hai đường vào cùng controller (trùng lặp). | `ocelot.json:2-24`, Admin `AuthController.cs:114` | Nghiêm trọng (GW-01), Trung bình (GW-03) |
| 6 | Chuẩn hóa `[Authorize]` phía Admin | Mọi controller Admin có `[Authorize(Roles=...)]` mức class (Admin hoặc Admin,Officer; `CauHinhPhi` chỉ Admin); `AuthController` chỉ gắn trên từng action: `login`, `register` không yêu cầu đăng nhập. | grep `[Authorize]` Admin | Xem GW-01 |
| 7 | Gateway không xác thực | Không route nào có `AuthenticationOptions`; xem GW-03. | `ocelot.json` | Cao |
| 8 | Swagger qua gateway | `SwaggerEndPoints` trỏ thẳng `localhost:8001/8002`; route không có `SwaggerKey`; `UseSwaggerForOcelotUI` đặt sau `UseOcelot`. | `ocelot.json:32-53`, `Program.cs:132-136` | Trung bình (GW-08) |

## 4. Lệch C# ↔ Stored Procedure

Đã đối chiếu 30 lời gọi SP (`grep SqlCommand("sp_...")` ↔ `CREATE ... PROCEDURE` trong `Database/StoredProcedures/*.sql`). Tất cả SP đều tồn tại; tên và kiểu tham số khớp; tên cột reader đều có trong SELECT của SP.

| SP | Controller:dòng | Tham số C# ↔ SP | Cột đọc | Lệch / ghi chú |
|---|---|---|---|---|
| sp_HoaDon_GetBySinhVien | Bills:30-32 | `@MaSinhVien` INT ✓ | ✓ | C# bỏ `TenSinhVien/MSSV/SoPhong/TenToaNha` |
| sp_HoaDon_GetById | Bills:76-95, 124-135 | `@MaHoaDon` ✓ | ✓ | `MaSinhVien` nullable đọc `GetInt32` (USR-11); không lọc chủ sở hữu trong SP |
| sp_ChiTietHoaDon_GetByHoaDon | Bills:153-170 | `@MaHoaDon` ✓ | ✓ | OK |
| sp_BienLaiThu_GetBySinhVien | Receipts:33-37 | `@MaSinhVien` ✓ | ✓ | OK |
| sp_ToaNha_GetAll / GetById | Buildings:29, 69 | `@MaToaNha` ✓ | ✓ | OK |
| sp_Phong_GetAll / GetById | Rooms:30, 73 | `@MaPhong` ✓ | ✓ | `Phong.TrangThai` nullable (USR-14) |
| sp_Phong_GetCurrentBySinhVien | Rooms:121 | `@MaSinhVien` ✓ | ✓ | Dựa vào `SinhVien.MaPhong`, không dựa hợp đồng |
| sp_Phong_GetAvailable | Rooms:160 | không tham số ✓ | ✓ | lọc `TrangThai = N'Trống'` |
| sp_SinhVien_GetByTaiKhoan | Students:35, 120 | `@MaTaiKhoan` INT ✓ (SP còn `@TenDangNhap` mặc định NULL) | ✓ | OK |
| sp_SinhVien_UpdateProfile | Students:95-104 | `@MaSinhVien,@HoTen,@NgaySinh DATETIME,@GioiTinh,@SDT NVARCHAR(15),@Email,@DiaChi,@NguoiCapNhat` ✓ | n/a | SP module 05 thiếu `SET NOCOUNT ON`, `CSDL.sql:1856` có → lệch bản; `SDT` 15 ký tự (USR-08) |
| sp_TaiKhoan_ChangePassword | Students:221-234 | `@MaTaiKhoan,@MatKhauMoi NVARCHAR(255),@NguoiCapNhat` ✓ | n/a | **`SET NOCOUNT ON` → `ExecuteNonQuery` = -1** (USR-02) |
| sp_HopDong_GetBySinhVien | Contracts:34, 78 | `@MaSinhVien` ✓ | ✓ | C# bỏ `SoGiuong,SoPhong,TenToaNha` |
| sp_HopDong_GetById | Contracts:163 | `@MaHopDong` ✓ | ✓ | OK |
| sp_HopDong_Confirm | Contracts:154-156 | `@MaHopDong,@NguoiCapNhat NVARCHAR(100)` ✓ | n/a (SP có `SELECT KetQua`, C# dùng NonQuery) | `RAISERROR` → Number 50000 ✓ C# bắt đúng; kiểm tra ngoài transaction (USR-13) |
| sp_DonDangKy_Create | Registration:90-97 | `@MaSinhVien,@MaPhongDeXuat,@LyDo,@NgayDangKy DATE,@GhiChu,@NguoiTao` ✓ (`@TrangThai` mặc định) | `SELECT SCOPE_IDENTITY()` → `Convert.ToInt32` ✓ | SP không kiểm tra nghiệp vụ (USR-04) |
| sp_DonDangKy_GetBySinhVien / GetById | Registration:58, 104 | ✓ | ✓ (`MapRegistration`) | OK |
| sp_YeuCauChuyenPhong_Create | ChangeRequests:81-91 | `@MaSinhVien,@PhongHienTai,@PhongMongMuon,@LyDo NOT NULL,@NgayYeuCau DATE,@GhiChu,@NguoiTao` ✓ | `SCOPE_IDENTITY()` ✓ | SP không kiểm tra nghiệp vụ (USR-05) |
| sp_YeuCauChuyenPhong_GetBySinhVien / GetById | ChangeRequests:34, 97 | ✓ | ✓ | C# bỏ `PhongHienTaiSo, ToaNhaHienTai, PhongMongMuonSo, ToaNhaMongMuon` mà frontend cần (USR-15) |
| sp_KyLuat_GetBySinhVien | Violations:59 | ✓ | ✓ (`MapViolation`) | OK |
| sp_DiemRenLuyen_GetBySinhVien / ...AndMonth | Discipline:33, 81 | `@MaSinhVien,@Thang,@Nam` INT ✓ | ✓ | OK |
| sp_MucPhi_GetAll / GetById / GetByType | Fees:29, 70, 112 | `@MaMucPhi`, `@LoaiPhi NVARCHAR(100)` ✓ | ✓ | `GetAll` không lọc `TrangThai` (USR-15) |
| sp_ThongBaoQuaHan_GetBySinhVien / GetById | Notifications:33, 77 | ✓ | ✓ | GetById không lọc chủ sở hữu (USR-11) |

SQL inline (tham số hóa, không ghép chuỗi): `SELECT MaSinhVien, VaiTro FROM TaiKhoan ...` và `SELECT 1 FROM SinhVien ...` (10 controller), `SELECT MatKhau FROM TaiKhoan ...` (Students:186), `SELECT COUNT(*) FROM SinhVien ...` (Students:109), `SELECT MaHopDong, TrangThai FROM HopDong ...` (Contracts:134).

## 5. Nhất quán JWT giữa 3 service

(Không ghi giá trị khóa.)

| Thuộc tính | Gateway | KTX-NguoiDung | KTX-Admin | Nhất quán |
|---|---|---|---|---|
| SecretKey (appsettings) | có (`appsettings.json:9`) | có (`:12`) | có | Giống nhau (so băm). Gateway còn fallback cứng trong mã (`Program.cs:25`) |
| Cách mã hóa khóa | `Encoding.ASCII` | `Encoding.ASCII` | validate `ASCII`; phát hành `Encoding.UTF8` (`AuthController.cs:468`) | Khớp vì khóa thuần ASCII; nên thống nhất UTF8 |
| Issuer (config) | `KTX-Admin` | `KTX-Admin` | `KTX-Admin` | Giống nhau |
| `ValidIssuers` | `["KTX-Admin","KTX-User",cfg]` | `["KTX-Admin","KTX-User",cfg]` | chỉ `cfg` (`ValidIssuer`) | **Lệch** (GW-09) |
| Audience | `KTX-Clients` | `KTX-Clients` | `KTX-Clients` (phát hành fallback `KTX-Users` nếu thiếu config) | Giống khi có config |
| ValidateLifetime / ClockSkew | true / 0 | true / 0 | true / 0 | Giống; ExpiryInHours=24 (chỉ Admin dùng để phát hành) |
| Role claim | `ClaimTypes.Role` (phát hành `AuthController.cs:478`); NguoiDung `[Authorize(Roles="Student")]`; Admin `Admin,Officer` | | | Khớp (mặc định `RoleClaimType`) |
| Claim định danh | NguoiDung dùng claim tùy biến `MaTaiKhoan` (phát hành tại `AuthController.cs:474`); Admin dùng `ClaimTypes.NameIdentifier` (`GetCurrentUserId`) | | | Khớp, cả hai được phát hành |
| `JwtBearerEvents` | có (dư, GW-04) | không (USR-12) | có `OnChallenge` | **Lệch** |
| `RequireHttpsMetadata` | false | false | false | Giống (nên bật ở production) |

## 6. Kiểm kê (dữ kiện để viết tài liệu)

### Gateway (KTX-Gateway)

- Cổng: `http://localhost:8000` (`Properties/launchSettings.json:9`, profile `KTX-Gateway`; thêm profile IIS Express `49380/44341` không dùng). `.NET 8`, Ocelot 18.0.0.
- Gói NuGet: `Ocelot 18.0.0`, `Microsoft.AspNetCore.Authentication.JwtBearer 8.0.0`, `Swashbuckle.AspNetCore 6.6.2`, `MMLib.SwaggerForOcelot 6.3.0`.
- Cấu hình: `appsettings.json` (`JwtSettings`: SecretKey, Issuer, Audience, ExpiryInHours; `AllowedHosts *`), `ocelot.json` nạp bằng `AddJsonFile(..., reloadOnChange:true)`.
- Route upstream → downstream (`ocelot.json`):

| Upstream | Phương thức | Downstream | Host:Port |
|---|---|---|---|
| `/admin/{everything}` | GET,POST,PUT,DELETE,OPTIONS | `/{everything}` | `localhost:8001` (KTX-Admin) |
| `/user/{everything}` | GET,POST,PUT,DELETE,OPTIONS | `/{everything}` | `localhost:8002` (KTX-NguoiDung) |
| `/auth/{everything}` | GET,POST,PUT,DELETE,OPTIONS | `/api/auth/{everything}` | `localhost:8001` (KTX-Admin) |

- Thứ tự pipeline (`Program.cs:99-137`): Swagger/SwaggerUI (Development) → `UseRouting` → `UseCors("AllowAll")` → `UseAuthentication` → `UseAuthorization` → middleware inline redirect (`/` và `/admin` → `/admin/swagger`, `/user` → `/user/swagger`) → `UseUnauthorizedHandler` (chèn JSON `{success:false,message:"Unauthorized"}` cho 401/403 rỗng) → `UseOcelot` (terminal) → `UseSwaggerForOcelotUI` (không bao giờ tới) → `Run`.
- Xác thực: JwtBearer cấu hình đầy đủ nhưng không áp dụng cho route Ocelot; Gateway không có `QoSOptions`, không rate limit, không retry.

### KTX-NguoiDung

- Cổng: `http://localhost:8002` (`Properties/launchSettings.json:8`), `Development`, `launchBrowser=false`. .NET 8, controller dùng ADO.NET (`Microsoft.Data.SqlClient`) gọi SP, JSON PascalCase (`PropertyNamingPolicy=null`, `PropertyNameCaseInsensitive=true`).
- Gói NuGet: `BCrypt.Net-Next 4.0.3`, `Microsoft.AspNetCore.Authentication.JwtBearer 8.0.0`, `Microsoft.Data.SqlClient 5.2.2`, `Swashbuckle.AspNetCore 6.6.2`, `System.IdentityModel.Tokens.Jwt 7.5.1` (không dùng).
- Cấu hình: `ConnectionStrings:KTX` (SQL Server Express cục bộ, Integrated Security, Trust Server Certificate), `JwtSettings` (SecretKey, Issuer, Audience, ExpiryInHours), CORS `AllowAll`, Swagger (ApiKey scheme `Authorization: Bearer {token}`), `UseHttpsRedirection`, `UseAuthentication`, `UseAuthorization`, `MapControllers`.
- Phân quyền: tất cả controller `[Authorize(Roles="Student")]` trừ `HomeController` (ẩn danh). Định danh sinh viên: claim `MaTaiKhoan` → tra `TaiKhoan` → `MaSinhVien`.
- Danh sách endpoint (29). Đường dẫn gateway = `/user` + đường nội bộ.

| Method | Route qua gateway | Route nội bộ | SP gọi | Mô tả |
|---|---|---|---|---|
| GET | `/user/api/home` | `/api/home` | (không) | Health-check ẩn danh |
| GET | `/user/api/bills/my` | `/api/bills/my` | `sp_HoaDon_GetBySinhVien` | Danh sách hóa đơn của tôi |
| GET | `/user/api/bills/my/{id}` | `/api/bills/my/{id:int}` | `sp_HoaDon_GetById` | Chi tiết 1 hóa đơn (kiểm tra chủ sở hữu) |
| GET | `/user/api/bills/my/{id}/details` | `/api/bills/my/{id:int}/details` | `sp_HoaDon_GetById`, `sp_ChiTietHoaDon_GetByHoaDon` | Chi tiết khoản mục hóa đơn |
| GET | `/user/api/buildings` | `/api/buildings` | `sp_ToaNha_GetAll` | Danh sách tòa nhà |
| GET | `/user/api/buildings/{id}` | `/api/buildings/{id:int}` | `sp_ToaNha_GetById` | Tòa nhà theo id |
| GET | `/user/api/change-requests/my-requests` | `/api/change-requests/my-requests` | `sp_YeuCauChuyenPhong_GetBySinhVien` | Yêu cầu chuyển phòng của tôi |
| POST | `/user/api/change-requests` | `/api/change-requests` | `sp_YeuCauChuyenPhong_Create`, `sp_YeuCauChuyenPhong_GetById` | Gửi yêu cầu chuyển phòng |
| GET | `/user/api/contracts/my` | `/api/contracts/my` | `sp_HopDong_GetBySinhVien` | Hợp đồng của tôi |
| GET | `/user/api/contracts/my/current` | `/api/contracts/my/current` | `sp_HopDong_GetBySinhVien` | Hợp đồng hiệu lực hiện tại |
| PUT | `/user/api/contracts/my/{id}/confirm` | `/api/contracts/my/{id:int}/confirm` | (SQL inline kiểm tra) `sp_HopDong_Confirm`, `sp_HopDong_GetById` | Sinh viên xác nhận hợp đồng "Chờ duyệt" |
| GET | `/user/api/discipline-scores/my-scores` | `/api/discipline-scores/my-scores` | `sp_DiemRenLuyen_GetBySinhVien` | Điểm rèn luyện của tôi |
| GET | `/user/api/discipline-scores/my/{thang}/{nam}` | `/api/discipline-scores/my/{thang:int}/{nam:int}` | `sp_DiemRenLuyen_GetBySinhVienAndMonth` | Điểm rèn luyện theo tháng |
| GET | `/user/api/fees` | `/api/fees` | `sp_MucPhi_GetAll` | Danh sách mức phí |
| GET | `/user/api/fees/{id}` | `/api/fees/{id:int}` | `sp_MucPhi_GetById` | Mức phí theo id |
| GET | `/user/api/fees/by-type/{loaiPhi}` | `/api/fees/by-type/{loaiPhi}` | `sp_MucPhi_GetByType` | Mức phí theo loại |
| GET | `/user/api/notifications/my` | `/api/notifications/my` | `sp_ThongBaoQuaHan_GetBySinhVien` | Thông báo của tôi |
| GET | `/user/api/notifications/my/{id}` | `/api/notifications/my/{id:int}` | `sp_ThongBaoQuaHan_GetById` | Thông báo theo id (kiểm tra chủ sở hữu) |
| GET | `/user/api/receipts/my` | `/api/receipts/my` | `sp_BienLaiThu_GetBySinhVien` | Biên lai của tôi |
| GET | `/user/api/registrations/my-registrations` | `/api/registrations/my-registrations` | `sp_DonDangKy_GetBySinhVien` | Đơn đăng ký của tôi |
| POST | `/user/api/registrations` | `/api/registrations` | `sp_DonDangKy_Create`, `sp_DonDangKy_GetById` | Gửi đơn đăng ký phòng |
| GET | `/user/api/rooms` | `/api/rooms` | `sp_Phong_GetAll` | Danh sách phòng |
| GET | `/user/api/rooms/{id}` | `/api/rooms/{id:int}` | `sp_Phong_GetById` | Phòng theo id |
| GET | `/user/api/rooms/current` | `/api/rooms/current` | `sp_Phong_GetCurrentBySinhVien` | Phòng đang ở |
| GET | `/user/api/rooms/available` | `/api/rooms/available` | `sp_Phong_GetAvailable` | Phòng còn trống |
| GET | `/user/api/students/profile` | `/api/students/profile` | `sp_SinhVien_GetByTaiKhoan` | Hồ sơ cá nhân |
| PUT | `/user/api/students/profile` | `/api/students/profile` | `sp_SinhVien_UpdateProfile`, `sp_SinhVien_GetByTaiKhoan` | Cập nhật hồ sơ |
| POST | `/user/api/students/change-password` | `/api/students/change-password` | `sp_TaiKhoan_ChangePassword` | Đổi mật khẩu |
| GET | `/user/api/violations/my-violations` | `/api/violations/my-violations` | `sp_KyLuat_GetBySinhVien` | Kỷ luật của tôi |

- Ghi chú định dạng phản hồi: `{ success, data, message }`; lỗi `{ success:false, message }`. Auth login/register nằm ở KTX-Admin (`/auth/login` qua gateway), token chứa claim `MaTaiKhoan`, `MaSinhVien`, `ClaimTypes.Role`.
