# Danh mục API

Tài liệu liệt kê toàn bộ endpoint của hệ thống Quản lý Ký túc xá, nhóm theo service rồi theo controller. Nguồn: mã nguồn hiện tại (đã đối chiếu bằng `grep [Route]/[Http*]/[Authorize]` trên 31 controller) và mục "Kiểm kê" của các báo cáo `docs/audit/02`, `03`, `04`. Báo cáo tổng hợp lỗi: [`BAO_CAO_TONG_HOP.md`](BAO_CAO_TONG_HOP.md).

Tài liệu mô tả hành vi **hiện tại của mã nguồn** (kể cả hành vi sai). Nhiều endpoint sẽ đổi khi chuyển mô hình Sinh viên/MSSV sang Khách thuê/CCCD (xem `docs/spec/`).

Quy ước ký hiệu:

- ⚠️ `ID`: endpoint hỏng hoặc có lỗ hổng đã biết. `ID` là mã lỗi trong `docs/audit/*.md`: `DB-xx` = `01`, `ADM1-xx` = `02`, `ADM2-xx` = `03`, `GW-xx` / `USR-xx` = `04`, `FE1-xx` = `05`, `FE2-xx` = `06`.
- Cột **SP** là stored procedure được gọi. "(SQL nội tuyến)" nghĩa là controller tự chạy câu SQL có tham số hóa, không gọi SP.
- Cột **Vai trò** theo thuộc tính `[Authorize]`: "Công khai" là không cần token; "Đã đăng nhập" là mọi vai trò hợp lệ.

## 1. Quy ước chung

### 1.1 Cổng và tiền tố qua Gateway

Frontend và client bên ngoài chỉ nên gọi Gateway (`http://localhost:8000` khi chạy cục bộ). Gateway (Ocelot) có đúng 3 route catch-all, cấu hình ở `KTX-Gateway/KTX-Gateway/ocelot.json`:

| Upstream (qua Gateway) | Phương thức cho phép | Downstream | Service |
|---|---|---|---|
| `/admin/{everything}` | GET, POST, PUT, DELETE, OPTIONS | `http://localhost:8001/{everything}` | KTX-Admin |
| `/user/{everything}` | GET, POST, PUT, DELETE, OPTIONS | `http://localhost:8002/{everything}` | KTX-NguoiDung |
| `/auth/{everything}` | GET, POST, PUT, DELETE, OPTIONS | `http://localhost:8001/api/auth/{everything}` | KTX-Admin (AuthController) |

Hệ quả khi đọc các bảng bên dưới:

- Route nội bộ của Admin là `/api/...`; qua Gateway thành `/admin/api/...`. Ví dụ `GET /admin/api/students` đến `GET http://localhost:8001/api/students`.
- Route nội bộ của NguoiDung là `/api/...`; qua Gateway thành `/user/api/...`.
- Xác thực đi qua `/auth/...` (Frontend dùng đường này, xem `Frontend-React/src/utils/constants.ts`). `/admin/api/auth/...` cũng tới cùng controller, nên có hai đường vào trùng lặp.
- Vì là catch-all, mọi đường dẫn của backend đều lộ ra, kể cả `/admin/swagger*`, `/user/swagger*` (khi service chạy `Development`) và `POST /auth/register` ⚠️ GW-01, GW-03.
- Gateway **không xác thực JWT** trên route Ocelot (không route nào có `AuthenticationOptions`). Bảo mật phụ thuộc hoàn toàn vào `[Authorize]` ở từng controller downstream ⚠️ GW-03.
- Cổng 8001 và 8002 vẫn mở trực tiếp, có thể gọi bỏ qua Gateway ⚠️ GW-07.

Vite dev server (cổng 3000) có proxy cho `/auth`, `/admin/api`, `/user/api` sang `http://localhost:8000` (`Frontend-React/vite.config.ts`). Tuy nhiên `API_BASE_URL` mặc định trong `constants.ts` là `http://localhost:8000` (đổi bằng `VITE_API_BASE_URL`), nên trình duyệt gọi thẳng Gateway.

### 1.2 Xác thực JWT

1. Gọi `POST /auth/login` với `{ "TenDangNhap": "...", "MatKhau": "..." }` (tên trường không phân biệt hoa thường).
2. Phản hồi thành công có `token` (JWT) và `expiresIn`. Token sống 24 giờ, không có refresh token, không bị thu hồi khi khóa hoặc xóa tài khoản ⚠️ ADM1-03.
3. Mọi request cần xác thực gửi header: `Authorization: Bearer <token>`.
4. Claim phát hành: `NameIdentifier`, `MaTaiKhoan`, `Name`, `GivenName`, `Email`, `Role`, `MaSinhVien`, `Jti`, `Iat`. NguoiDung định danh sinh viên bằng claim `MaTaiKhoan` rồi tra `TaiKhoan.MaSinhVien`; không endpoint nào nhận mã sinh viên từ client (rà soát không phát hiện IDOR phía sinh viên).
5. Ba service dùng chung cấu hình JWT (`Issuer`, `Audience`, khóa ký). Khóa ký hiện nằm trong `appsettings.json` đã commit và phải được thay ⚠️ ADM1-02, GW-02. Tài liệu này không ghi giá trị khóa.

Vai trò hợp lệ: `Admin`, `Officer`, `Student` (CHECK trong DB còn cho phép `User`, không dùng). Admin API chấp nhận `Admin` hoặc `Admin,Officer`; NguoiDung chỉ chấp nhận `Student`.

### 1.3 Định dạng response

Dạng chung: `{ "success": true|false, "data": ..., "message": "..." }`. JSON giữ PascalCase (`PropertyNamingPolicy = null`); khi nhận request thì không phân biệt hoa thường.

| Tình huống | Hình dạng thực tế |
|---|---|
| Thành công (đa số) | `{ success: true, data: ..., message? }` |
| Tạo mới | HTTP 201 kèm `Location` ở đa số controller, nhưng 200 ở một số nơi ⚠️ ADM1-22 |
| Lỗi nghiệp vụ / không thấy | `{ success: false, message }` với 400 / 404 / 409 |
| Lỗi server | HTTP 500 `{ success: false, message: "Lỗi server: <ex.Message>" }`, lộ thông điệp ngoại lệ ⚠️ ADM1-11, USR-07 |
| 401 từ Admin | `{"success":false,"message":"Unauthorized"}` |
| 401 / 403 từ NguoiDung | Thân rỗng khi gọi thẳng cổng 8002 ⚠️ USR-12. Qua Gateway có middleware chèn JSON `Unauthorized` (kể cả 403) ⚠️ GW-05 |
| Lỗi validate của `[ApiController]` | `ProblemDetails`, không theo dạng chung ⚠️ ADM1-22 |

Ngoại lệ đã biết:

- `POST /auth/login` trả `{ success, message, user, token, expiresIn }`, **không có** `data`.
- `POST /auth/register` trả `MaTaiKhoan` ở gốc, không có `data`.
- `POST /admin/api/meter-readings` trả model trần, không bọc `{ success, data }` ⚠️ ADM2-22.

### 1.4 Hành vi chung đã biết là sai

Áp dụng cho các bảng bên dưới, không lặp lại ở từng dòng:

- **PUT/DELETE trên id không tồn tại vẫn trả 200 "thành công"** (riêng `DELETE /students/{id}` luôn 404) vì mọi SP đều `SET NOCOUNT ON` làm `ExecuteNonQuery` trả -1 ⚠️ ADM1-04, ADM2-04.
- **Officer có quyền ghi và xóa gần như toàn bộ** controller `Admin,Officer`, kể cả sửa tiền, xóa biên lai, xóa tòa/phòng/giường ⚠️ ADM1-14, ADM2-09. Chỉ `fee-configs` giới hạn `Admin`.
- **Tài khoản bị khóa vẫn đăng nhập và dùng token đến khi hết hạn** ⚠️ ADM1-03, USR-03.
- **`NguoiTao`/`NguoiCapNhat` lấy từ body hoặc để NULL** ở nhiều controller, nhật ký thao tác không đáng tin ⚠️ ADM1-17, ADM2-15.
- **CORS cho mọi origin** ở cả 3 service ⚠️ ADM1-13, GW-07.
- **Tên trường Frontend lệch backend** ở nhiều trang (biên lai, chỉ số điện nước, điểm rèn luyện, bậc giá, đổi mật khẩu...): request vẫn trả 200 nhưng lưu 0/NULL ⚠️ FE1-02 và các mục FE trong `docs/audit/05`, `06`.
- Xóa là **xóa mềm** (`IsDeleted = 1`), không kiểm tra phụ thuộc ⚠️ DB-17, ADM2-11.

## 2. Service KTX-Admin (cổng 8001; qua Gateway: `/admin/api/...` và `/auth/...`)

Tổng cộng 114 endpoint trong 18 controller. Cột "Route qua Gateway" là đường dẫn client gọi.

### 2.1 AuthController (`/api/auth`, qua Gateway `/auth`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| POST | `/auth/login` | Công khai | (SQL nội tuyến) | Đăng nhập, trả JWT. Tự nâng mật khẩu plaintext cũ lên BCrypt. ⚠️ ADM1-03 (không kiểm `TrangThai`), ADM1-36 (không rate limit) |
| POST | `/auth/register` | **Công khai** | `sp_TaiKhoan_Insert` | Tạo tài khoản; `VaiTro` và `MaSinhVien` do client chọn. ⚠️ ADM1-01 / GW-01 (Nghiêm trọng: ai cũng tạo được Admin) |
| GET | `/auth/users` | Admin | `sp_TaiKhoan_GetAll` | Danh sách tài khoản |
| GET | `/auth/users/{id}` | Admin | `sp_TaiKhoan_GetById` | Chi tiết tài khoản |
| PUT | `/auth/users/{id}` | Admin | `sp_TaiKhoan_GetById`, `sp_TaiKhoan_Update` | Sửa tài khoản. ⚠️ ADM1-18 (đổi được vai trò/trạng thái tài khoản hệ thống) |
| DELETE | `/auth/users/{id}` | Admin | (SQL nội tuyến) | Xóa mềm; chặn xóa `admin`/`officer` theo tên. ⚠️ ADM1-18 (tự xóa chính mình được) |
| PUT | `/auth/users/{id}/reset-password` | Admin | (SQL nội tuyến) | Đặt lại mật khẩu. Frontend hiện cố định `123456` ⚠️ FE1-09 |
| PUT | `/auth/users/{id}/lock` | Admin | (SQL nội tuyến) | Khóa/mở khóa. ⚠️ ADM1-03 (khóa không có hiệu lực vì login không kiểm tra) |
| POST | `/auth/change-password` | Đã đăng nhập | (SQL nội tuyến) | Đổi mật khẩu của chính mình. ⚠️ USR-01: backend nhận `OldPassword`/`NewPassword`, Frontend gửi `matKhauCu`/`matKhauMoi` nên luôn báo mật khẩu cũ sai |

Endpoint Frontend gọi nhưng không tồn tại: `POST /auth/users` ⚠️ FE1-08.

### 2.2 StudentsController (`/api/students`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/students` | Admin, Officer | `sp_SinhVien_GetAll` | Danh sách sinh viên (lọc trong bộ nhớ, không phân trang ⚠️ ADM1-27) |
| GET | `/admin/api/students/{id}` | Admin, Officer | `sp_SinhVien_GetById` | Chi tiết sinh viên |
| POST | `/admin/api/students` | Admin, Officer | `sp_SinhVien_Create` | Tạo sinh viên và tài khoản có mật khẩu = MSSV (plaintext). ⚠️ ADM1-12, DB-08 |
| PUT | `/admin/api/students/{id}` | Admin, Officer | `sp_SinhVien_Update`, `sp_SinhVien_GetById` | Sửa sinh viên. ⚠️ ADM1-06 (xóa ảnh đại diện, bật lại `TrangThai`) |
| DELETE | `/admin/api/students/{id}` | Admin, Officer | `sp_SinhVien_Delete` | Xóa mềm. ⚠️ ADM1-04 (luôn trả 404 dù đã xóa), ADM1-23 (không khóa tài khoản liên kết) |
| GET | `/admin/api/students/by-room/{maPhong}` | Admin, Officer | `sp_SinhVien_GetByPhong` | Sinh viên theo phòng |

### 2.3 ContractsController (`/api/contracts`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/contracts` | Admin, Officer | `sp_HopDong_GetAll` | Danh sách hợp đồng |
| GET | `/admin/api/contracts/{id}` | Admin, Officer | `sp_HopDong_GetById` | Chi tiết hợp đồng |
| POST | `/admin/api/contracts` | Admin, Officer | `sp_HopDong_Insert` | Tạo hợp đồng. ⚠️ ADM1-10 (nhận `TrangThai` tùy ý, bỏ qua bước xác nhận giường), DB-04, DB-12 |
| PUT | `/admin/api/contracts/{id}` | Admin, Officer | `sp_HopDong_Update`, `sp_HopDong_GetById` | Sửa hợp đồng. ⚠️ ADM1-10, DB-12 |
| DELETE | `/admin/api/contracts/{id}` | Admin, Officer | `sp_HopDong_Delete` | Xóa mềm hợp đồng |
| GET | `/admin/api/contracts/student/{studentId}/current` | Admin, Officer | `sp_HopDong_GetCurrentBySinhVien` | Hợp đồng hiện hành. ⚠️ ADM1-31 (ngày cuối hợp đồng bị loại) |
| POST | `/admin/api/contracts/{id}/extend` | Admin, Officer | `sp_HopDong_GetById`, `sp_HopDong_Update` | Gia hạn thêm N tháng. ⚠️ ADM1-10 (không gọi `sp_HopDong_Extend`, cho số âm/0 và hợp đồng đã hủy) |

Admin API **không có** endpoint xác nhận hợp đồng (`sp_HopDong_Confirm` chỉ được NguoiDung gọi) ⚠️ ADM1-10.

### 2.4 BillsController (`/api/bills`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/bills` | Admin, Officer | `sp_HoaDon_GetAll` | Danh sách; lọc `maSinhVien`, `thang`, `nam`, `trangThai` trong bộ nhớ |
| GET | `/admin/api/bills/{id}` | Admin, Officer | `sp_HoaDon_GetById` | Chi tiết hóa đơn |
| POST | `/admin/api/bills` | Admin, Officer | `sp_HoaDon_Insert` | Tạo hóa đơn thủ công. ⚠️ ADM1-08 (tiền, trạng thái do client gửi), ADM1-25 |
| PUT | `/admin/api/bills/{id}` | Admin, Officer | `sp_HoaDon_Update`, `sp_HoaDon_GetById` | Sửa hóa đơn. ⚠️ ADM1-08 (Officer đặt "Đã thanh toán" không cần biên lai) |
| DELETE | `/admin/api/bills/{id}` | Admin, Officer | `sp_HoaDon_Delete` | Xóa mềm hóa đơn |
| POST | `/admin/api/bills/calculate-monthly?thang=&nam=` | Admin, Officer | `sp_HoaDon_GenerateMonthly` | Sinh hóa đơn tháng. ⚠️ ADM1-09 / ADM2-03 (điện nước tính đủ cả phòng cho từng người), DB-05, DB-06; trùng chức năng với `reports/generate-monthly-bills` |
| GET | `/admin/api/bills/{id}/details` | Admin, Officer | `sp_ChiTietHoaDon_GetByHoaDon` | Chi tiết khoản mục |
| POST | `/admin/api/bills/{id}/details` | Admin, Officer | `sp_ChiTietHoaDon_Create` | Thêm dòng chi tiết. ⚠️ ADM1-08 (không cập nhật `TongTien`) |
| PUT | `/admin/api/bills/{id}/details/{detailId}` | Admin, Officer | `sp_ChiTietHoaDon_Update` | Sửa dòng chi tiết. ⚠️ ADM1-05 (**luôn lỗi 500**: thiếu tham số `@MaHoaDon`) |
| DELETE | `/admin/api/bills/{id}/details/{detailId}` | Admin, Officer | `sp_ChiTietHoaDon_Delete` | Xóa dòng chi tiết. ⚠️ ADM1-05 (không kiểm `detailId` thuộc `id`) |

### 2.5 ReceiptsController (`/api/receipts`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/receipts?maSinhVien=&maHoaDon=&ngay=` | Admin, Officer | `sp_BienLaiThu_GetAll` hoặc `sp_BienLaiThu_GetBySinhVien` | Danh sách biên lai (lọc `maHoaDon`, `ngay` trong bộ nhớ) |
| GET | `/admin/api/receipts/{id}` | Admin, Officer | `sp_BienLaiThu_GetById` | Chi tiết biên lai |
| POST | `/admin/api/receipts` | Admin, Officer | `sp_BienLaiThu_Insert` | Lập biên lai, cập nhật trạng thái hóa đơn. ⚠️ ADM1-07 / DB-13 (số tiền âm hoặc vượt nợ vẫn nhận, không transaction); FE1-02 (Frontend gửi sai tên trường) |
| PUT | `/admin/api/receipts/{id}` | Admin, Officer | `sp_BienLaiThu_Update`, `sp_BienLaiThu_GetById` | Sửa biên lai. ⚠️ ADM1-07 (không tính lại trạng thái hóa đơn) |
| DELETE | `/admin/api/receipts/{id}` | Admin, Officer | `sp_BienLaiThu_Delete` | Xóa mềm. ⚠️ ADM1-07 (hóa đơn vẫn "Đã thanh toán") |

### 2.6 OverdueController (`/api/overdue-notices`, class `Admin,Officer`)

Ngoài API, service nền `OverdueBillService` chạy khi khởi động rồi mỗi 24 giờ, chèn thông báo quá hạn nhưng không đổi `HoaDon.TrangThai` ⚠️ ADM1-21, DB-16.

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/overdue-notices` | Admin, Officer | `sp_ThongBaoQuaHan_GetAll` | Danh sách thông báo |
| GET | `/admin/api/overdue-notices/{id}` | Admin, Officer | `sp_ThongBaoQuaHan_GetById` | Chi tiết thông báo |
| POST | `/admin/api/overdue-notices` | Admin, Officer | `sp_ThongBaoQuaHan_Insert` | Tạo thông báo thủ công |
| PUT | `/admin/api/overdue-notices/{id}` | Admin, Officer | `sp_ThongBaoQuaHan_Update`, `sp_ThongBaoQuaHan_GetById` | Sửa thông báo |
| DELETE | `/admin/api/overdue-notices/{id}` | Admin, Officer | `sp_ThongBaoQuaHan_Delete` | Xóa mềm thông báo |

### 2.7 ReportsController (`/api/reports`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/reports/occupancy-rate?thang=&nam=` | Admin, Officer | `sp_BaoCaoTyLeLapDay` | Tỷ lệ lấp đầy theo tòa. ⚠️ ADM1-20 / DB-20 (số liệu sai, có thể > 100%) |
| GET | `/admin/api/reports/revenue?thang=&nam=` | Admin, Officer | `sp_BaoCaoDoanhThu` | Doanh thu tháng. ⚠️ DB-21 (bỏ "Quá hạn", tính theo hóa đơn) |
| GET | `/admin/api/reports/debt?thang=&nam=` | Admin, Officer | `sp_BaoCaoCongNo` | Công nợ. ⚠️ ADM1-19 / DB-15 (lọc tháng/năm sai, không trừ phần đã thu) |
| GET | `/admin/api/reports/electricity-water?thang=&nam=` | Admin, Officer | `sp_BaoCaoDienNuoc` | Điện nước theo tòa. ⚠️ ADM1-20 / DB-21 (cộng chỉ số tích lũy thay vì tiêu thụ) |
| GET | `/admin/api/reports/violations?thang=&nam=` | Admin, Officer | `sp_BaoCaoKyLuat` | Báo cáo kỷ luật tháng |
| POST | `/admin/api/reports/generate-monthly-bills?thang=&nam=` | Admin, Officer | `sp_TaoHoaDonHangThang` | Sinh hóa đơn tháng. ⚠️ ADM1-09, ADM2-03 (trùng `bills/calculate-monthly`; `thang = 0` gây 500) |
| POST | `/admin/api/reports/calculate-electricity?soKwh=&thang=&nam=` | Admin, Officer | `sp_TinhTienDien` | Tính tiền điện theo bậc giá. ⚠️ ADM2-07 (lệch bậc 1 đơn vị), không validate số âm |
| POST | `/admin/api/reports/calculate-water?soKhoi=&thang=&nam=` | Admin, Officer | `sp_TinhTienNuoc` | Tính tiền nước theo bậc giá. ⚠️ ADM2-07 |

### 2.8 BuildingsController (`/api/buildings`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/buildings` | Admin, Officer | `sp_ToaNha_GetAll` | Danh sách tòa nhà |
| GET | `/admin/api/buildings/{id}` | Admin, Officer | `sp_ToaNha_GetById` | Chi tiết tòa nhà |
| POST | `/admin/api/buildings` | Admin, Officer | `sp_ToaNha_Insert` | Tạo tòa nhà |
| PUT | `/admin/api/buildings/{id}` | Admin, Officer | `sp_ToaNha_Update`, `sp_ToaNha_GetById` | Sửa tòa nhà. ⚠️ ADM2-16 (mỗi lần sửa đặt lại `TrangThai = 1`) |
| DELETE | `/admin/api/buildings/{id}` | Admin, Officer | `sp_ToaNha_Delete` | Xóa mềm. ⚠️ ADM2-11 (không kiểm phòng đang dùng) |

### 2.9 RoomsController (`/api/rooms`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/rooms` | Admin, Officer | `sp_Phong_GetAll` | Danh sách phòng kèm tên tòa |
| GET | `/admin/api/rooms/{id}` | Admin, Officer | `sp_Phong_GetById` | Chi tiết phòng |
| GET | `/admin/api/rooms/empty` | Admin, Officer | `sp_Phong_GetEmpty` | Phòng trạng thái "Trống" kèm số giường trống. ⚠️ DB-11 (trạng thái phòng không đồng bộ với giường) |
| POST | `/admin/api/rooms` | Admin, Officer | `sp_Phong_Insert` | Tạo phòng |
| PUT | `/admin/api/rooms/{id}` | Admin, Officer | `sp_Phong_Update`, `sp_Phong_GetById` | Sửa phòng. ⚠️ ADM2-11 (sửa tay trạng thái) |
| DELETE | `/admin/api/rooms/{id}` | Admin, Officer | `sp_Phong_Delete` | Xóa mềm. ⚠️ ADM2-11 |

### 2.10 BedsController (`/api/beds`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/beds` | Admin, Officer | `sp_Giuong_GetAll` | Danh sách giường |
| GET | `/admin/api/beds/{id}` | Admin, Officer | `sp_Giuong_GetById` | Chi tiết giường |
| POST | `/admin/api/beds` | Admin, Officer | `sp_Giuong_Insert` | Tạo giường |
| PUT | `/admin/api/beds/{id}` | Admin, Officer | `sp_Giuong_Update`, `sp_Giuong_GetById` | Sửa giường. ⚠️ ADM2-11 (sửa tay trạng thái) |
| DELETE | `/admin/api/beds/{id}` | Admin, Officer | `sp_Giuong_Delete` | Xóa mềm. ⚠️ ADM2-11 |

### 2.11 FeesController (`/api/fees`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/fees` | Admin, Officer | `sp_MucPhi_GetAll` | Danh sách mức phí |
| GET | `/admin/api/fees/{id}` | Admin, Officer | `sp_MucPhi_GetById` | Chi tiết mức phí |
| GET | `/admin/api/fees/by-type/{loaiPhi}` | Admin, Officer | `sp_MucPhi_GetByLoaiPhi` | Mức phí theo loại |
| POST | `/admin/api/fees` | Admin, Officer | `sp_MucPhi_Insert` | Tạo mức phí. ⚠️ ADM2-08 (seed có 2 dòng "Phí phòng" cùng hoạt động) |
| PUT | `/admin/api/fees/{id}` | Admin, Officer | `sp_MucPhi_Update`, `sp_MucPhi_GetById` | Sửa mức phí. Officer đổi được giá ⚠️ ADM2-09 |
| DELETE | `/admin/api/fees/{id}` | Admin, Officer | `sp_MucPhi_Delete` | Xóa mềm mức phí |

### 2.12 CauHinhPhiController (`/api/fee-configs`, class `Admin`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/fee-configs` | Admin | `sp_CauHinhPhi_GetAll` | Cấu hình phí (mức tối thiểu điện/nước) |
| GET | `/admin/api/fee-configs/{id}` | Admin | `sp_CauHinhPhi_GetById` | Chi tiết cấu hình |
| GET | `/admin/api/fee-configs/by-type/{loai}` | Admin | `sp_CauHinhPhi_GetByLoai` | Cấu hình theo loại |
| POST | `/admin/api/fee-configs` | Admin | `sp_CauHinhPhi_Insert` | Tạo cấu hình |
| PUT | `/admin/api/fee-configs/{id}` | Admin | `sp_CauHinhPhi_Update`, `sp_CauHinhPhi_GetById` | Sửa cấu hình |
| DELETE | `/admin/api/fee-configs/{id}` | Admin | `sp_CauHinhPhi_Delete` | Xóa mềm cấu hình |

### 2.13 PriceTiersController (`/api/price-tiers`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/price-tiers` | Admin, Officer | `sp_BacGia_GetAll` | Danh sách bậc giá điện nước |
| GET | `/admin/api/price-tiers/{id}` | Admin, Officer | `sp_BacGia_GetById` | Chi tiết bậc giá |
| GET | `/admin/api/price-tiers/by-type/{loai}` | Admin, Officer | `sp_BacGia_GetByLoaiPhi` | Bậc giá theo loại (Điện/Nước), sắp theo `ThuTu` |
| POST | `/admin/api/price-tiers` | Admin, Officer | `sp_BacGia_Insert` | Tạo bậc giá. ⚠️ ADM2-07 / DB-07 (không validate chồng/hở bậc; seed lệch 1 đơn vị) |
| PUT | `/admin/api/price-tiers/{id}` | Admin, Officer | `sp_BacGia_Update`, `sp_BacGia_GetById` | Sửa bậc giá. ⚠️ ADM2-07 |
| DELETE | `/admin/api/price-tiers/{id}` | Admin, Officer | `sp_BacGia_Delete` | Xóa mềm bậc giá |

### 2.14 MeterReadingsController (`/api/meter-readings`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/meter-readings` | Admin, Officer | `sp_ChiSoDienNuoc_GetAll` | Tất cả chỉ số |
| GET | `/admin/api/meter-readings/{id}` | Admin, Officer | `sp_ChiSoDienNuoc_GetById` | Chi tiết một chỉ số |
| GET | `/admin/api/meter-readings/by-room/{maPhong}` | Admin, Officer | `sp_ChiSoDienNuoc_GetByPhong` | Chỉ số theo phòng |
| GET | `/admin/api/meter-readings/by-month/{thang}/{nam}` | Admin, Officer | `sp_ChiSoDienNuoc_GetByThangNam` | Chỉ số theo tháng/năm |
| POST | `/admin/api/meter-readings` | Admin, Officer | `sp_ChiSoDienNuoc_Create` | Nhập một chỉ số. ⚠️ ADM2-10 (không chặn chỉ số giảm), ADM2-22 (response không bọc `data`) |
| PUT | `/admin/api/meter-readings/{id}` | Admin, Officer | `sp_ChiSoDienNuoc_Update`, `sp_ChiSoDienNuoc_GetById` | Sửa chỉ số. ⚠️ ADM2-10 |
| DELETE | `/admin/api/meter-readings/{id}` | Admin, Officer | `sp_ChiSoDienNuoc_Delete` | Xóa mềm chỉ số |
| POST | `/admin/api/meter-readings/import-excel` | Admin, Officer | `sp_ChiSoDienNuoc_Insert` + 2 `SELECT COUNT(*)` (nội tuyến) | Import `.xlsx/.xls` (multipart, trường `file`; cột `MaPhong, Thang, Nam, ChiSoDien, ChiSoNuoc, NguoiGhi`). ⚠️ ADM2-14 (không giới hạn kích thước/số dòng), FE2-26 |
| GET | `/admin/api/meter-readings/template` | Admin, Officer | (không có) | Tải file Excel mẫu (EPPlus) |

### 2.15 RegistrationController (`/api/registrations`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/registrations` | Admin, Officer | `sp_DonDangKy_GetAll` | Danh sách đơn đăng ký |
| GET | `/admin/api/registrations/{id}` | Admin, Officer | `sp_DonDangKy_GetById` | Chi tiết đơn |
| POST | `/admin/api/registrations` | Admin, Officer | `sp_DonDangKy_Create`, `sp_DonDangKy_GetById` | Tạo đơn. ⚠️ ADM2-19 (nhận `TrangThai` từ body) |
| PUT | `/admin/api/registrations/{id}` | Admin, Officer | `sp_DonDangKy_Update`, `sp_DonDangKy_GetById` | Sửa/duyệt đơn; "Đã duyệt" tự tạo hợp đồng "Chờ duyệt". ⚠️ ADM2-02 / DB-14 (đơn vẫn "Đã duyệt" khi không có giường), ADM2-12; Frontend chỉ gửi `{ trangThai }` nên ghi đè dữ liệu ⚠️ FE1-01, FE2-05 |
| DELETE | `/admin/api/registrations/{id}` | Admin, Officer | `sp_DonDangKy_Delete` | Xóa mềm đơn |

### 2.16 ChangeRequestsController (`/api/change-requests`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/change-requests` | Admin, Officer | `sp_YeuCauChuyenPhong_GetAll` | Danh sách yêu cầu chuyển phòng |
| GET | `/admin/api/change-requests/{id}` | Admin, Officer | `sp_YeuCauChuyenPhong_GetById` | Chi tiết yêu cầu |
| POST | `/admin/api/change-requests` | Admin, Officer | `sp_YeuCauChuyenPhong_Insert` | Tạo yêu cầu. ⚠️ ADM2-19 |
| PUT | `/admin/api/change-requests/{id}` | Admin, Officer | `sp_YeuCauChuyenPhong_Update`, `sp_YeuCauChuyenPhong_GetById` | Sửa/duyệt; duyệt thì chuyển giường, phòng, thông báo. ⚠️ ADM2-01 / DB-01 (Nghiêm trọng: giường mới không được đánh dấu "Đã có người", không transaction); FE1-01 |
| DELETE | `/admin/api/change-requests/{id}` | Admin, Officer | `sp_YeuCauChuyenPhong_Delete` | Xóa mềm yêu cầu |

### 2.17 ViolationsController (`/api/violations`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/violations?maSinhVien=&loaiViPham=` | Admin, Officer | `sp_KyLuat_GetAll` | Danh sách kỷ luật (lọc trong bộ nhớ) |
| GET | `/admin/api/violations/{id}` | Admin, Officer | `sp_KyLuat_GetById` | Chi tiết kỷ luật |
| POST | `/admin/api/violations` | Admin, Officer | `sp_KyLuat_Insert` (gọi `sp_KyLuat_Create`), `sp_KyLuat_GetById` | Ghi nhận kỷ luật, trừ điểm, tạo hóa đơn phạt, thông báo. ⚠️ ADM2-05 / DB-02 (khi có tiền phạt trả nhầm mã hóa đơn thay vì mã kỷ luật), ADM2-06 / DB-06, ADM2-13 |
| PUT | `/admin/api/violations/{id}` | Admin, Officer | `sp_KyLuat_Update`, `sp_KyLuat_GetById` | Sửa kỷ luật. ⚠️ ADM2-13 (không tính lại điểm, hóa đơn phạt) |
| DELETE | `/admin/api/violations/{id}` | Admin, Officer | `sp_KyLuat_Delete` | Xóa mềm. ⚠️ ADM2-13 (không hoàn điểm) |

### 2.18 DisciplineScoresController (`/api/discipline-scores`, class `Admin,Officer`)

| Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/discipline-scores` | Admin, Officer | `sp_DiemRenLuyen_GetAll` | Danh sách điểm rèn luyện |
| GET | `/admin/api/discipline-scores/{id}` | Admin, Officer | `sp_DiemRenLuyen_GetById` | Chi tiết điểm |
| GET | `/admin/api/discipline-scores/by-student/{studentId}` | Admin, Officer | `sp_DiemRenLuyen_GetBySinhVien` | Điểm theo sinh viên |
| POST | `/admin/api/discipline-scores` | Admin, Officer | `sp_DiemRenLuyen_Insert` | Nhập điểm. ⚠️ ADM2-18 (`XepLoai` do client gửi), DB-18 (thiếu UNIQUE sinh viên-tháng-năm) |
| PUT | `/admin/api/discipline-scores/{id}` | Admin, Officer | `sp_DiemRenLuyen_Update`, `sp_DiemRenLuyen_GetById` | Sửa điểm. ⚠️ ADM2-18 |
| DELETE | `/admin/api/discipline-scores/{id}` | Admin, Officer | `sp_DiemRenLuyen_Delete` | Xóa mềm điểm |

## 3. Service KTX-NguoiDung (cổng 8002; qua Gateway: `/user/api/...`)

Tổng cộng 29 endpoint trong 13 controller. Mọi controller yêu cầu vai trò `Student`, trừ `HomeController` (ẩn danh). Hàm `GetCurrentStudentId` lặp ở 10 controller và chỉ lọc `IsDeleted = 0`, không kiểm tra `TrangThai` ⚠️ USR-03, USR-10.

| Controller | Method | Route qua Gateway | Vai trò | SP | Mô tả |
|---|---|---|---|---|---|
| Home | GET | `/user/api/home` | Công khai | (không có) | Health-check ẩn danh. ⚠️ FE2-02 (Dashboard sinh viên đọc dữ liệu từ endpoint này nhưng nó chỉ là stub) |
| Bills | GET | `/user/api/bills/my` | Student | `sp_HoaDon_GetBySinhVien` | Hóa đơn của tôi |
| Bills | GET | `/user/api/bills/my/{id}` | Student | `sp_HoaDon_GetById` | Một hóa đơn (kiểm chủ sở hữu). ⚠️ USR-11 (403 vs 404 lộ sự tồn tại của id) |
| Bills | GET | `/user/api/bills/my/{id}/details` | Student | `sp_HoaDon_GetById`, `sp_ChiTietHoaDon_GetByHoaDon` | Khoản mục hóa đơn |
| Buildings | GET | `/user/api/buildings` | Student | `sp_ToaNha_GetAll` | Danh sách tòa nhà |
| Buildings | GET | `/user/api/buildings/{id}` | Student | `sp_ToaNha_GetById` | Tòa nhà theo id |
| ChangeRequests | GET | `/user/api/change-requests/my-requests` | Student | `sp_YeuCauChuyenPhong_GetBySinhVien` | Yêu cầu chuyển phòng của tôi. ⚠️ USR-15 (C# bỏ tên phòng, tòa nhà mà Frontend cần) |
| ChangeRequests | POST | `/user/api/change-requests` | Student | `sp_YeuCauChuyenPhong_Create`, `sp_YeuCauChuyenPhong_GetById` | Gửi yêu cầu chuyển phòng. ⚠️ USR-05 (`PhongHienTai` lấy từ body, thiếu kiểm tra nghiệp vụ) |
| Contracts | GET | `/user/api/contracts/my` | Student | `sp_HopDong_GetBySinhVien` | Hợp đồng của tôi |
| Contracts | GET | `/user/api/contracts/my/current` | Student | `sp_HopDong_GetBySinhVien` | Hợp đồng hiệu lực hiện tại |
| Contracts | PUT | `/user/api/contracts/my/{id}/confirm` | Student | `sp_HopDong_GetById`, `sp_HopDong_Confirm` | Xác nhận hợp đồng "Chờ duyệt". ⚠️ USR-13 / DB-04 (race giường), FE2-06 (Frontend gọi `POST` nên nhận 405) |
| DisciplineScores | GET | `/user/api/discipline-scores/my-scores` | Student | `sp_DiemRenLuyen_GetBySinhVien` | Điểm rèn luyện của tôi |
| DisciplineScores | GET | `/user/api/discipline-scores/my/{thang}/{nam}` | Student | `sp_DiemRenLuyen_GetBySinhVienAndMonth` | Điểm theo tháng |
| Fees | GET | `/user/api/fees` | Student | `sp_MucPhi_GetAll` | Danh sách mức phí. ⚠️ USR-15 (không lọc `TrangThai`) |
| Fees | GET | `/user/api/fees/{id}` | Student | `sp_MucPhi_GetById` | Mức phí theo id |
| Fees | GET | `/user/api/fees/by-type/{loaiPhi}` | Student | `sp_MucPhi_GetByType` | Mức phí theo loại. ⚠️ DB-10 (bản `CSDL.sql` của SP này lệch module) |
| Notifications | GET | `/user/api/notifications/my` | Student | `sp_ThongBaoQuaHan_GetBySinhVien` | Thông báo của tôi (chưa có "đánh dấu đã đọc" ⚠️ USR-18) |
| Notifications | GET | `/user/api/notifications/my/{id}` | Student | `sp_ThongBaoQuaHan_GetById` | Thông báo theo id (kiểm chủ sở hữu). ⚠️ USR-11 |
| Receipts | GET | `/user/api/receipts/my` | Student | `sp_BienLaiThu_GetBySinhVien` | Biên lai của tôi. Frontend đọc sai tên trường ⚠️ FE2-07 |
| Registration | GET | `/user/api/registrations/my-registrations` | Student | `sp_DonDangKy_GetBySinhVien` | Đơn đăng ký của tôi |
| Registration | POST | `/user/api/registrations` | Student | `sp_DonDangKy_Create`, `sp_DonDangKy_GetById` | Gửi đơn đăng ký phòng. ⚠️ USR-04 (không chặn đơn trùng hay đã có hợp đồng), USR-06 (Frontend gửi `maPhongYeuCau`, backend nhận `MaPhongDeXuat` nên mất phòng đề xuất) |
| Rooms | GET | `/user/api/rooms` | Student | `sp_Phong_GetAll` | Danh sách phòng |
| Rooms | GET | `/user/api/rooms/{id}` | Student | `sp_Phong_GetById` | Phòng theo id |
| Rooms | GET | `/user/api/rooms/current` | Student | `sp_Phong_GetCurrentBySinhVien` | Phòng đang ở (dựa `SinhVien.MaPhong`, không dựa hợp đồng ⚠️ DB-30) |
| Rooms | GET | `/user/api/rooms/available` | Student | `sp_Phong_GetAvailable` | Phòng còn trống. ⚠️ DB-11 |
| Students | GET | `/user/api/students/profile` | Student | `sp_SinhVien_GetByTaiKhoan` | Hồ sơ cá nhân |
| Students | PUT | `/user/api/students/profile` | Student | `sp_SinhVien_UpdateProfile`, `sp_SinhVien_GetByTaiKhoan` | Cập nhật hồ sơ. ⚠️ USR-08 (ghi đè trường thiếu thành NULL, lỗi CHECK email trả 500) |
| Students | POST | `/user/api/students/change-password` | Student | `sp_TaiKhoan_ChangePassword` | Đổi mật khẩu. ⚠️ USR-01 (sai tên trường JSON), USR-02 (`NOCOUNT` làm API báo lỗi dù đã đổi), USR-09 |
| Violations | GET | `/user/api/violations/my-violations` | Student | `sp_KyLuat_GetBySinhVien` | Kỷ luật của tôi |

## 4. Gateway (KTX-Gateway, cổng 8000)

Gateway không có controller riêng. Ngoài 3 route catch-all ở mục 1.1, có các điểm sau:

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/`, `/admin` | Redirect sang `/admin/swagger` ở mọi môi trường ⚠️ GW-08 |
| GET | `/user` | Redirect sang `/user/swagger` |
| GET | `/swagger` | Swagger của Gateway, chỉ khi `Development`. Swagger tổng hợp qua `MMLib.SwaggerForOcelot` hiện không hoạt động vì `UseSwaggerForOcelotUI` đặt sau `UseOcelot` ⚠️ GW-08 |

Swagger UI của từng service (chỉ khi `ASPNETCORE_ENVIRONMENT=Development`): `http://localhost:8001/swagger` (Admin), `http://localhost:8002/swagger` (NguoiDung). Có định nghĩa bảo mật Bearer để thử endpoint.

## 5. Tổng hợp endpoint đã biết là hỏng

Chỉ liệt kê các endpoint hỏng chức năng hoặc nguy hiểm hơn mức thông thường. Danh sách đầy đủ và mức độ: xem `BAO_CAO_TONG_HOP.md` và `docs/audit/`.

| Endpoint | Hiện tượng | ID |
|---|---|---|
| `POST /auth/register` | Công khai, tự chọn `VaiTro = Admin`; có thể gắn `MaSinhVien` của người khác | ADM1-01, GW-01 (Nghiêm trọng) |
| `POST /auth/login`, `PUT /auth/users/{id}/lock` | Tài khoản khóa vẫn đăng nhập; JWT 24 giờ không thu hồi | ADM1-03, USR-03 |
| `POST /auth/change-password`, `POST /user/api/students/change-password` | Đổi mật khẩu không thể thành công (sai tên trường; NOCOUNT) | USR-01, USR-02 |
| `DELETE /admin/api/students/{id}` | Luôn 404 dù đã xóa | ADM1-04 |
| `PUT /admin/api/students/{id}` | Xóa ảnh đại diện, bật lại `TrangThai` | ADM1-06 |
| `PUT /admin/api/bills/{id}/details/{detailId}` | Luôn 500 (thiếu `@MaHoaDon`) | ADM1-05 |
| `POST /admin/api/bills/calculate-monthly`, `POST /admin/api/reports/generate-monthly-bills` | Tính điện nước nhân theo số người; phí phòng lấy sai nguồn | ADM1-09, ADM2-03, DB-03, DB-05 |
| `POST/PUT/DELETE /admin/api/receipts` | Số tiền âm/vượt nợ; trạng thái hóa đơn không tính lại | ADM1-07, DB-13 |
| `POST /admin/api/contracts`, `PUT /admin/api/contracts/{id}`, `POST /admin/api/contracts/{id}/extend` | Bỏ qua xác nhận giường; gia hạn số âm | ADM1-10 |
| `PUT /admin/api/change-requests/{id}` (duyệt) | Giường mới không bị chiếm, thông báo sai sự thật | ADM2-01, DB-01 (Nghiêm trọng) |
| `PUT /admin/api/registrations/{id}` (duyệt) | Đơn "Đã duyệt" không có hợp đồng | ADM2-02, DB-14 (Nghiêm trọng) |
| `POST /admin/api/violations` | Trả nhầm mã hóa đơn thay vì mã kỷ luật | ADM2-05, DB-02 (Nghiêm trọng) |
| `PUT /user/api/contracts/my/{id}/confirm` | Race: hai hợp đồng cùng một giường; Frontend gọi sai method | USR-13, DB-04, FE2-06 |
| `POST /user/api/registrations` | Mất phòng đề xuất; không chặn đơn trùng | USR-06, USR-04 |
| `GET /user/api/home` | Stub, Dashboard sinh viên luôn rỗng | FE2-02 |
| `GET /admin/api/reports/debt`, `occupancy-rate`, `electricity-water` | Số liệu báo cáo sai | ADM1-19, ADM1-20, DB-15, DB-20, DB-21 |
