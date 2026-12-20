# Báo cáo tổng hợp rà soát mã nguồn — Hệ thống Quản lý KTX

> Ngày rà soát: 2026-12-21 · Phạm vi: toàn bộ `Database/`, `KTX-Gateway/`, `KTX-Admin/`, `KTX-NguoiDung/`, `Frontend-React/`, `Postman/`
> Bối cảnh: bản cải tiến dùng riêng, **sẽ đưa lên Internet**, giữ kiến trúc 3 service.
> Phương pháp: 6 agent rà soát độc lập theo vùng, chỉ đọc mã, không build và không chạy. Báo cáo chi tiết nằm trong [`docs/audit/`](audit/). Tôi đọc tất cả, gộp các phát hiện trùng nhau theo nguyên nhân gốc, và tự kiểm chứng lại các phát hiện nặng nhất (mục 6).

---

## 1. Kết luận nhanh

**Hệ thống CHƯA được phép đưa lên Internet.** Có 3 nhóm lỗi chặn:

1. **Ai cũng chiếm được quyền Admin.** Endpoint `POST /auth/register` không cần đăng nhập và nhận `VaiTro` từ body. Khóa ký JWT nằm cứng trong `appsettings.json` và dùng chung cho cả 3 service.
2. **Tiền tính sai.** Tiền điện nước của cả phòng bị tính cho **từng người**. Giá phòng lấy ngẫu nhiên giữa 2 mức. Bậc giá lệch 1 đơn vị. Biên lai thu được số âm. Hóa đơn phạt làm mất hóa đơn tháng.
3. **Cấp giường sai.** Duyệt chuyển phòng không chiếm giường mới. Duyệt đơn không có transaction. Giường có thể bị cấp trùng.

Ngoài ra, **frontend và backend lệch hợp đồng dữ liệu trên diện rộng**: tên trường camelCase "tưởng tượng" so với PascalCase thật. Hậu quả là nhiều chức năng hỏng âm thầm: request trả 200 nhưng lưu 0 hoặc null. Gồm đổi mật khẩu (cả 3 vai trò), ghi chỉ số điện nước, lập biên lai, điểm rèn luyện, duyệt đơn của cán bộ, dashboard sinh viên. Lỗi không bị phát hiện vì build không chạy `tsc`, script lint hỏng, và không có test nào.

## 2. Số liệu

| Báo cáo | Nghiêm trọng | Cao | Trung bình | Thấp | Tổng |
|---|---:|---:|---:|---:|---:|
| [01 Database](audit/01-database.md) | 4 | 14 | 13 | 6 | 37 |
| [02 Admin: hạ tầng, xác thực, tài chính](audit/02-admin-core-finance.md) | 2 | 10 | 15 | 10 | 37 |
| [03 Admin: cơ sở vật chất, phí, đăng ký, kỷ luật](audit/03-admin-facilities-ops.md) | 3 | 10 | 9 | 6 | 28 |
| [04 NguoiDung & Gateway](audit/04-nguoidung-gateway.md) | 1 | 8 | 12 | 8 | 29 |
| [05 Frontend lõi & Admin](audit/05-frontend-core-admin.md) | 4 | 12 | 14 | 8 | 38 |
| [06 Frontend SV, Cán bộ, Auth, Postman](audit/06-frontend-student-officer.md) | 4 | 11 | 16 | 9 | 40 |
| **Tổng (chưa gộp trùng)** | **18** | **65** | **79** | **47** | **209** |

Nhiều phát hiện là cùng một lỗi nhìn từ các tầng khác nhau. Ví dụ: `register` mở xuất hiện ở ADM1-01, GW-01 và FE2-04. Sau khi gộp còn khoảng **12 nguyên nhân gốc**, trình bày ở mục 3. Có 30 mục được agent đánh dấu "Cần xác minh" khi chạy thật.

## 3. Nguyên nhân gốc và phát hiện liên quan

Ưu tiên: **P0** = chặn việc lên Internet, phải sửa trước tiên · **P1** = sai nghiệp vụ hoặc tiền, sửa trước khi có người dùng thật · **P2** = chất lượng, bảo trì.

### RC-1 · Xác thực và phân quyền thủng — **P0**
| Vấn đề | ID |
|---|---|
| `POST /auth/register` ẩn danh, nhận `VaiTro` (tạo Admin), nhận `MaSinhVien` (chiếm hồ sơ người khác); expose qua `/auth/register` và `/admin/api/auth/register` | ADM1-01, GW-01, FE2-04 |
| JWT SecretKey hard-code, cùng giá trị ở 3 service, có thêm secret fallback trong mã (`AuthController.cs:463`, Gateway `Program.cs:25`) | ADM1-02, GW-02 |
| Gateway chỉ chuyển tiếp, không route nào có `AuthenticationOptions`; 3 route catch-all `{everything}` làm lộ mọi endpoint, kể cả swagger | GW-03 |
| Login không kiểm tra `TrangThai` nên tài khoản bị khóa vẫn đăng nhập; không giới hạn số lần sai; JWT sống 24h, không thu hồi được | ADM1-03, USR-03, FE2-15 |
| Mật khẩu mặc định của sinh viên = MSSV, lưu plaintext, API trả mật khẩu trong response; NguoiDung còn nhánh so sánh plaintext (`StudentsController.cs:206`) | ADM1-12, DB-08 |
| Seed ghi mật khẩu thật vào comment, `GhiChu` và `PRINT`, ghi đè mật khẩu mỗi lần chạy lại; trang Login có nút tự điền `admin/admin@123`; reset mật khẩu cố định `123456` | DB-09, FE2-14, FE1-09 |
| Officer được POST/PUT/DELETE tòa, phòng, giường, mức phí, bậc giá; phân quyền theo class chứ không theo hành động | ADM2-09, FE2-23 |
| Cache React Query không bị xóa khi logout, người sau thấy dữ liệu người trước | FE1-07 |

**Hướng sửa:** xóa `register` công khai, chỉ Admin tạo tài khoản nhân viên; luồng khách tự đăng ký sẽ thiết kế lại theo [`docs/spec/02`](spec/). Đưa secret ra biến môi trường hoặc user-secrets, mỗi môi trường một key, rồi xoay key. Gateway validate JWT, bỏ catch-all, khai báo route tường minh. Login kiểm tra khóa, đếm số lần sai, rate limit. Dùng access token ngắn hạn, kèm cơ chế thu hồi (cột `TokenVersion` hoặc `SecurityStamp`). Xây ma trận quyền theo từng hành động.

### RC-2 · Lộ thông tin lỗi, không có log — **P0**
54 chỗ trong KTX-Admin phần 1, cùng toàn bộ 11 controller phần 2 và NguoiDung, `catch (Exception ex)` rồi trả `ex.Message` ra client. Thông tin lộ ra gồm tên server SQL, tên SP, bảng và constraint. Lỗi nghiệp vụ `RAISERROR` của SP bị trả thành HTTP 500. Không có log để điều tra. (ADM1-11, ADM2-12)
**Hướng sửa:** thêm middleware xử lý lỗi toàn cục, dùng ProblemDetails. Ánh xạ `SqlException` có số lỗi ≥ 50000 (lỗi nghiệp vụ) thành 400/409 kèm thông điệp an toàn; còn lại trả 500 kèm mã tương quan và ghi log có cấu trúc.

### RC-3 · `SET NOCOUNT ON` làm `ExecuteNonQuery` luôn trả -1 — **P1** (sửa một lần, có lợi ở mọi nơi)
Mọi SP đều `SET NOCOUNT ON`, nhưng C# lại kiểm tra `rows > 0` hoặc `rows == 0`. Hậu quả:
- `DELETE /students/{id}` luôn trả 404 dù đã xóa.
- Đổi mật khẩu sinh viên luôn báo lỗi dù đã đổi.
- PUT/DELETE với id không tồn tại vẫn báo "thành công"; Update còn trả dữ liệu giả `data = model`.
(ADM1-04, ADM2-04, USR-02)
**Hướng sửa:** mỗi SP ghi dữ liệu trả `SELECT @@ROWCOUNT AS Affected`, hoặc dùng OUTPUT param hay `THROW` khi không tìm thấy. C# đọc bằng `ExecuteScalar`. Thống nhất quy ước này trong một helper dùng chung.

### RC-4 · Cấp giường và vòng đời hợp đồng không toàn vẹn — **P1**
| Vấn đề | ID |
|---|---|
| Duyệt chuyển phòng: không chiếm giường mới; không transaction; phòng cũ giữ trạng thái "Đã đầy"; vẫn gửi thông báo khi không chuyển được. Bản trong `CSDL.sql` có bước chiếm giường, tức bản module là **hồi quy** | DB-01, ADM2-01 |
| Duyệt đơn đăng ký: đặt "Đã duyệt" trước, ngoài transaction; hết giường vẫn commit; chọn giường không khóa | DB-14, ADM2-02 |
| Cấp giường kiểu "check rồi act", hợp đồng "Chờ duyệt" không giữ chỗ, không có unique index trên giường đang có hợp đồng hiệu lực, nên cấp trùng được | DB-04 |
| Hợp đồng nhận `TrangThai` từ client, bỏ qua `sp_HopDong_Confirm`; gia hạn gọi `Update` thay vì `sp_HopDong_Extend` | DB-12, ADM1-10 |
| Từ vựng trạng thái phòng không nhất quán; xóa mềm không kiểm tra phụ thuộc (xóa phòng đang có người, xóa sinh viên không kết thúc hợp đồng) | DB-11, DB-17, ADM2-11 |
| Sinh viên gửi đơn trùng; yêu cầu chuyển phòng tin `PhongHienTai` do client gửi | USR-04, USR-05 |
| Duyệt hoặc từ chối gửi `PUT {trangThai}` một phần trong khi SP cập nhật toàn bộ cột, nên `MaSinhVien`/`PhongHienTai` bị ghi thành 0 | FE1-01, FE2-05 |

**Hướng sửa:** tách endpoint hành động (`POST .../approve`, `.../reject`) khỏi CRUD. Mọi thao tác cấp giường đặt trong một transaction với `UPDLOCK, HOLDLOCK`. Thêm filtered unique index `HopDong(MaGiuong) WHERE TrangThai IN (...)`. Máy trạng thái chỉ đổi qua SP nghiệp vụ. Phần này sẽ được thiết kế lại trong [`docs/spec/03`](spec/).

### RC-5 · Tính tiền và hóa đơn sai — **P1**
| Vấn đề | ID |
|---|---|
| `sp_TaoHoaDonHangThang` tính toàn bộ điện nước của phòng cho **mỗi** sinh viên; thiếu chỉ số tháng trước thì tính cả chỉ số tích lũy | DB-03, ADM2-03, ADM1-09 |
| Giá phòng lấy từ `MucPhi 'Phí phòng'` có 2 dòng active (500.000 và 300.000), nên chọn dòng nào là tùy ý; không dùng `HopDong.GiaPhong` | DB-05, ADM2-08 |
| Bậc giá `DenSo - TuSo + 1` cộng seed `0..50` nên bậc 1 thành 51 đơn vị | DB-07, ADM2-07 |
| Hóa đơn phạt cùng tháng làm hóa đơn tháng bị bỏ qua, vì không có `LoaiHoaDon` | DB-06, ADM2-06 |
| Biên lai: cho phép số âm, thu vượt, thu cho hóa đơn đã thanh toán; sửa hay xóa biên lai không tính lại trạng thái hóa đơn | DB-13, ADM1-07 |
| `TongTien`, `TrangThai`, `ThanhTien` của hóa đơn do client gửi, không khớp với chi tiết | ADM1-08 |
| `PUT /bills/{id}/details/{detailId}` luôn trả 500 vì thiếu `@MaHoaDon`, và không kiểm tra chi tiết có thuộc hóa đơn đó không | ADM1-05 |
| Báo cáo công nợ lọc `Thang <= @Thang AND Nam <= @Nam` (sai) và không trừ phần đã thu | DB-15 |
| Không có cơ chế chuyển "Quá hạn" cho hóa đơn hay "Hết hạn" cho hợp đồng; `OverdueBillService` chỉ tạo thông báo | DB-16, ADM1-21 |
| Chỉ số điện nước nhập qua API không kiểm tra trùng hay số giảm, không có unique index | ADM2-10 |
| `sp_KyLuat_Create` trả 2 result set nên C# lấy nhầm mã hóa đơn làm mã kỷ luật; tạo kỷ luật 4 bước không transaction; sửa hay xóa không hoàn tác | DB-02, ADM2-05, ADM2-13 |

**Hướng sửa:** thiết kế lại theo [`docs/spec/03`](spec/): chia điện nước theo người và theo ngày ở, giá chốt theo hợp đồng, `LoaiHoaDon`, trạng thái hóa đơn tự tính từ tổng biên lai, khóa sổ kỳ, hóa đơn điều chỉnh thay vì sửa, nhật ký kiểm toán cho mọi thay đổi về tiền.

### RC-6 · Frontend lệch hợp đồng dữ liệu với Backend — **P1**
Backend serialize PascalCase (`PropertyNamingPolicy = null`). Frontend có hàm `toCamelCase` tự viết, chỉ hạ chữ cái đầu (`MSSV` thành `mSSV`), rồi dùng các tên trường không tồn tại ở backend.
- **Ghi dữ liệu hỏng âm thầm:** biên lai (`soTien` thay vì `SoTienThu`, FE1-02, FE2-07); chỉ số điện nước (`chiSoCu/chiSoMoi` thay vì `ChiSoDien/ChiSoNuoc`, FE1-03, FE2-11); điểm rèn luyện (FE1-04, và thang 0-10 so với 0-100 ở FE2-10); bậc giá (FE1-05); cấu hình phí (FE1-06); sửa phòng làm mất loại phòng (FE1-14); đăng ký phòng mất phòng đề xuất (USR-06, FE2-09); hồ sơ không lưu được SĐT (FE2-13).
- **Chức năng hỏng hẳn:** đổi mật khẩu cả 3 vai trò (`matKhauCu` thay vì `OldPassword`, FE2-01, USR-01); cán bộ duyệt đơn gọi `/registrations/undefined` (FE2-03); dashboard sinh viên đọc endpoint stub (FE2-02); xác nhận hợp đồng sai method và sai trạng thái (FE2-06); thêm user gọi endpoint không tồn tại (FE1-08); báo cáo vi phạm luôn rỗng (FE1-10); tỷ lệ lấp đầy nhân 100 hai lần (FE1-11); cột trạng thái luôn hiện "Ngừng" (FE1-13); nhiều cột hiển thị trống (FE1-12, FE2-08, FE2-12).

**Hướng sửa:** chọn một quy ước, khuyến nghị đặt `JsonNamingPolicy.CamelCase` ở backend và bỏ hàm `toCamelCase`. Sinh type TS từ OpenAPI (ví dụ `openapi-typescript`) để lệch tên trường thành lỗi biên dịch. Sửa theo từng trang.

### RC-7 · Toolchain frontend không có lưới an toàn — **P1**
`package.json` thiếu `typescript`, `typescript-eslint`, `@eslint/js`, `globals`, `@types/node`. `npm run lint` lỗi vì cờ `--ext` không hợp lệ với flat config, đồng thời tồn tại 2 file cấu hình ESLint. `build = vite build` không chạy `tsc`. Đọc mã cho thấy dự đoán có hàng chục lỗi kiểu. (FE1-15, FE1-16, FE2-24)
**Hướng sửa:** thêm devDependencies, đặt `build = tsc -b && vite build`, xóa `.eslintrc.cjs`, sửa script lint. Bật CI chạy `tsc` và lint.

### RC-8 · Database khó tái lập — **P1/P2**
- `CSDL.sql` đã lệch các file module: 15 SP khác logic, 26 SP thiếu tiền tố `N`, thiếu 3 SP hợp đồng, `sp_MucPhi_GetByType` khai báo 2 lần. (DB-10)
- 15 SP (14 SP trong file 10 và `sp_ChiSoDienNuoc_Insert` trong file 09) dùng kiểu `IF EXISTS DROP` rồi `CREATE`. Chạy lại không lỗi nhưng mất các GRANT (DB-35); nên đổi sang `CREATE OR ALTER`.
- Seed không idempotent: chạy lại sẽ khôi phục bản ghi đã xóa mềm và ghi đè mật khẩu (DB-09, DB-27). **Không chạy lại seed trên môi trường Internet.**
- `00_Master.sql` dùng `:r` nên cần SQLCMD mode, và không tạo database (DB-26). Hướng dẫn chi tiết xem [`Database/README.md`](../Database/README.md).
- Thiếu UNIQUE/CHECK nghiệp vụ: hóa đơn theo kỳ, chỉ số theo phòng-kỳ, số phòng trong tòa, số giường trong phòng, giường có hợp đồng hiệu lực, miền giá trị `TrangThai`. (DB-18)
- SP ghi nhiều bảng mà không có transaction.

**Hướng sửa:** chốt các file module là nguồn duy nhất, bỏ hoặc tự sinh `CSDL.sql`. Thêm cơ chế migration có version. Thêm constraint sau khi làm sạch dữ liệu.

### RC-9 · Gateway, triển khai và vệ sinh repo — **P0 khi lên Internet**
- Cấu hình nginx trong `Frontend-React/nginx-1.30.9/` là bản mặc định: không có SPA fallback, không proxy. Frontend hard-code `http://localhost:8000`.
- Repo chứa `nginx.exe`, log build/lint, `eslint_report.json`, `.vite/`.
- Thư mục chưa phải repo git. Không có test nào.

**Hướng sửa:** dùng reverse proxy có HTTPS và chỉ expose gateway, còn Admin và NguoiDung chỉ nghe `127.0.0.1`. Đặt base URL API tương đối. Bật CORS chặt, rate limit, backup DB. Gỡ file rác, `git init` kèm `.gitignore` đúng.

### RC-10 · Postman — **P2**
Request phá dữ liệu (xóa, khóa, reset user 1) chạy theo thứ tự chữ cái. Cả 3 vai trò dùng chung biến `token`. Mật khẩu demo nằm trong env. Collection thiếu 4 endpoint. (PM-01 đến PM-07)

### RC-11 · Chất lượng mã — **P2**
Mã ánh xạ `SqlDataReader` lặp ở mọi controller. Format response không đồng nhất. Trang Officer và Admin trùng nhau 70-85%. `DataTable` đoán chữ ký `render` bằng `fn.length`. CSS thiếu nhiều class đang dùng trong JSX. Chi tiết xem các mục Trung bình/Thấp trong từng báo cáo.

### RC-12 · Điểm tốt (không cần sửa)
- **Không phát hiện SQL injection.** Mọi SQL inline đều tham số hóa.
- **Không có IDOR phía sinh viên.** `MaSinhVien` luôn lấy từ JWT rồi tra DB, và có kiểm tra quyền sở hữu hóa đơn, thông báo.
- Tên SP và tham số C# khớp định nghĩa SP ở hầu hết lời gọi. Ngoại lệ là ADM1-05, ADM1-06, và các tham số audit `@NguoiTao`/`@NguoiCapNhat` bị bỏ sót.
- Connection, command và reader đều có `using`. Async/await dùng đúng.
- Cổng downstream của gateway đúng.

## 4. Thứ tự sửa đề xuất

Lộ trình chi tiết cùng cách chia gói việc song song nằm ở [`docs/spec/04-tac-dong-va-lo-trinh.md`](spec/) (đang soạn). Thứ tự tổng quát:

1. **Nền tảng:** `git init`, gỡ file rác, đưa secret ra biến môi trường, sửa toolchain FE, dựng bộ test tối thiểu.
2. **P0 bảo mật:** RC-1, RC-2, RC-9.
3. **Lỗi nền dùng chung:** RC-3 (NOCOUNT), RC-6 (thống nhất camelCase + sinh type), RC-8 (migration).
4. **Thay đổi mô hình người thuê** (Khách thuê/CCCD). RC-4 và RC-5 nên được **thiết kế lại** cùng đợt này thay vì vá riêng, vì phần lớn SP liên quan sẽ phải viết lại.

## 5. Các mục cần xác minh khi chạy thật

Chưa thể chạy vì `node_modules` chưa cài và không có SQL Server trong phiên rà soát. Các mục cần kiểm tra khi dựng được môi trường:
- Collation của DB và ảnh hưởng của literal tiếng Việt không có `N` (DB-10).
- Giá trị `AuthenticationOptions` trong `GlobalConfiguration` của Ocelot (GW-03), cùng GW-04 và GW-05.
- Import Excel `.xls` có cần đăng ký encoding provider không.
- Số lỗi `tsc` thực tế (FE1-16).
- Mật khẩu seed thật của `student` (`123456` hay `student@123`).
- FE2-05: PUT một phần vi phạm FK hay ghi 0.

## 6. Kiểm chứng của tôi

Tôi tự đọc mã và xác nhận các phát hiện sau đúng:

| ID | Kiểm chứng |
|---|---|
| ADM1-01 | `AuthController.cs:114` có `[HttpPost("register")]` không kèm `[Authorize]`; dòng 134 truyền `request.VaiTro` vào SP |
| ADM1-04 | `sp_SinhVien_Delete` (`05_SP_SinhVien_TaiKhoan.sql:165-176`) có `SET NOCOUNT ON`; `StudentsController.cs:244-245` kiểm tra `affectedRows > 0` |
| ADM2-01 / DB-01 | `sp_YeuCauChuyenPhong_Update` (`10_...sql:395-521`) không có `BEGIN TRAN`, chỉ đặt giường cũ về "Trống", không đặt giường mới |
| USR-01 / FE2-01 | `ChangePassword.tsx:41-47` gửi `matKhauCu/matKhauMoi`; `KTX-NguoiDung/.../StudentsController.cs:301` và `KTX-Admin/.../AuthController.cs:520` nhận `OldPassword`; phát hiện thêm nhánh so sánh plaintext ở `StudentsController.cs:206` |
| DB-02 / ADM2-05 | `sp_HoaDon_Create` có `SELECT SCOPE_IDENTITY() AS MaHoaDon` trước `SELECT @MaKyLuat`; `ViolationsController.cs:117` dùng `ExecuteScalarAsync` |
