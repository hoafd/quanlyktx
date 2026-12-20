# Phân tích tác động, chuyển đổi dữ liệu & lộ trình

Phạm vi tài liệu: tác động của thay đổi "người thuê là khách (CCCD), tự đăng ký, nhân viên duyệt xếp phòng/giá/dịch vụ, và nhiều biểu giá điện nước gán theo phòng" lên mã nguồn hiện có; chiến lược đổi tên; chuyển đổi dữ liệu và quản lý phiên bản schema; phân loại lỗi audit; lộ trình theo giai đoạn có gói việc song song; chiến lược kiểm thử; rủi ro. Chưa sửa mã ở giai đoạn này.

Không thiết kế lại phần của các spec song song: (a) định danh CCCD và tự đăng ký, (b) xếp phòng, giá, dịch vụ, hóa đơn, (spec 03) biểu giá điện nước. Tài liệu này chỉ nêu giả định chung và điểm phụ thuộc.

Quy ước: mọi đường dẫn tính từ gốc dự án (ví dụ `Database/01_Tables.sql`), không dùng đường dẫn tuyệt đối. Báo cáo audit: [`01-database`](../audit/01-database.md), [`02-admin-core-finance`](../audit/02-admin-core-finance.md), [`03-admin-facilities-ops`](../audit/03-admin-facilities-ops.md), [`04-nguoidung-gateway`](../audit/04-nguoidung-gateway.md), [`05-frontend-core-admin`](../audit/05-frontend-core-admin.md), [`06-frontend-student-officer`](../audit/06-frontend-student-officer.md).

---

## 1. Tóm tắt & khuyến nghị

**Quy mô tác động (đo bằng grep, đếm dòng chứa từ khóa, xem mục 2):**

| Tầng | File chạm | Dòng chạm (gộp 5 từ khóa, không phân biệt hoa thường) |
|---|---|---|
| DB module (00-03, StoredProcedures) | 12 | 491 |
| DB seed (`Database/SeedData`) | 4 | 309 |
| DB bản gộp cũ `Database/CSDL.sql` + báo cáo `.txt` (tài liệu cũ, sẽ bỏ) | 2 | 471 + 194 |
| KTX-Admin | 23 (11 controller, 11 model, 1 service) | 176 |
| KTX-NguoiDung | 15 (12 controller, 3 model) | 243 |
| KTX-Gateway | 0 (route dạng `/{everything}`, không có route theo tên sinh viên) | 0 |
| Frontend-React/src | 37 | 343 |
| Postman | 2 (collection, environment) | 83 |
| *Bổ sung: bậc giá điện nước (từ khóa `BacGia`, `PriceTier`, `price-tiers`, "bậc giá")* | DB module 4 + seed 1; Admin 2; FE 6; Postman 1 | DB 38 + seed 6; Admin 25; FE 29; Postman 20 |

**Quyết định ĐÃ CHỐT bởi chủ dự án** (không còn là câu hỏi mở; các gói việc bên dưới bám theo):

| # | Quyết định đã chốt | Tác động chính tới kế hoạch |
|---|---|---|
| D1 | Giữ 3 service; đưa lên Internet qua **Cloudflare Tunnel** (không mở cổng inbound). | Giai đoạn 5, mục 6.6 |
| D2 | **Đăng ký bằng quét QR CCCD**, giải mã bằng service **"QR Server API"** (Node, tự host, `POST /v1/qr/decode`, cổng mặc định 3717, xác thực `X-API-Key`). Luồng: FE gửi ảnh lên KTX-NguoiDung, KTX-NguoiDung gọi QR Server ở `127.0.0.1`. QR Server **không** đi qua tunnel. Khách **không** được nhập tay các trường CCCD. | Giai đoạn 3 (gói P3-H, P3-B, P3-D), Giai đoạn 5 (gói P5-F), rủi ro R19-R21 |
| D3 | **Đăng nhập và tạo tài khoản bằng số điện thoại (SĐT)**, email tùy chọn. **Không dùng OTP**: chặn bot bằng Turnstile và giới hạn tần suất. Nhân viên xác minh SĐT thủ công qua Zalo (liên kết `zalo.me/<sđt>`) rồi thêm khách vào nhóm Zalo của tòa nhà (mỗi Tòa nhà lưu liên kết nhóm). **Quên mật khẩu: nhân viên đặt lại tại quầy** sau khi đối chiếu CCCD. | Giai đoạn 1 (đăng nhập), Giai đoạn 3 (P3-A, P3-B, P3-C, P3-D, P3-E), Giai đoạn 5 (Turnstile, rate limit) |
| D4 | **Biểu giá điện nước**: nhiều biểu giá, mỗi biểu giá nhiều bậc, gán theo phòng, có hiệu lực theo thời gian (ví dụ miễn 400 số điện đầu). **Hạn mức tính theo PHÒNG.** Đổi biểu giá giữa kỳ thì **áp từ kỳ sau**. Khách chuyển phòng giữa tháng thì **cả tháng tính theo biểu giá phòng cũ**, tháng sau mới theo phòng mới. | Giai đoạn 4 (P4-A2, P4-H) |
| D5 | **Chưa có dữ liệu thật**, hiện chỉ nhận khách mới; không sợ hỏng dữ liệu. | Bỏ backfill/migration dữ liệu cũ, xử lý khách cũ thiếu CCCD, giữ đăng nhập bằng MSSV, chuẩn hóa/loại trùng SĐT cũ, chuyển token `Student`; **mở lại chiến lược đổi tên: khuyến nghị phương án D (dựng lại schema sạch)**; mục 3, 4, Giai đoạn 2 |
| D6 | **Không nhập tay CCCD ở bất kỳ đâu, kể cả nhân viên tại quầy khi QR hỏng**: đăng ký bắt buộc quét hoặc tải ảnh QR lên. | Gỡ endpoint/biểu mẫu tạo khách thủ công (P2-B, P2-E); gỡ "ngoại lệ nhập tay" khỏi R22; câu hỏi cũ 18 bỏ |
| D7 | **Thêm khách vào nhóm Zalo và xin đồng ý hiển thị SĐT do nhân viên tự xử ngoài hệ thống**; hệ thống chỉ cung cấp liên kết và cờ đã vào nhóm. | P3-C, P3-E chỉ làm liên kết + cờ; R25 phần SĐT hiển thị nằm ngoài phạm vi hệ thống; câu hỏi cũ 19 bỏ |
| D8 | **Không lưu ảnh QR**; lưu chuỗi raw đã giải mã và các trường đã tách. | P3-A, P3-B; bảo vệ chuỗi raw CCCD (R3, R26); P5-E không sao lưu thư mục ảnh |
| D9 | **Chỉ khách tự quét hoặc tải ảnh QR khi đăng ký tài khoản; nhân viên không tải ảnh QR hộ.** | P3-B, P3-C, P3-E không có chức năng nhân viên tải ảnh/tạo hồ sơ hộ; R22; câu hỏi 12 cũ bỏ |
| D10 | **Chuỗi raw CCCD giữ thành danh sách lịch sử chỉ thêm, KHÔNG BAO GIỜ XÓA**, mỗi bản ghi kèm ngày đăng ký (bảng kiểu `LichSuQuetCCCD`, không có SP sửa/xóa; **ngoại lệ duy nhất do D11**: khách tự xóa nội dung CCCD). | P3-A, P3-B; 4.4; R26, R27; bỏ phần "thời hạn lưu" của câu 6 |
| D11 | **Sửa D10: khách có quyền tự xóa dữ liệu CCCD.** Khách tự đăng nhập, gửi yêu cầu xóa, dữ liệu CCCD (chuỗi raw và các trường tách) **lập tức thành NULL**, không chờ nhân viên. Có trang hướng dẫn xóa. Dòng lịch sử giữ lại (`NgayDangKy`, thêm `NgayXoaCCCD`), không `DELETE`. Ngoại lệ duy nhất với bảng chỉ thêm: một SP riêng, chỉ chính khách gọi (lấy mã khách từ JWT), nhập lại mật khẩu, nhật ký sự kiện không chứa CCCD. Nhân viên không có đường xóa. | Gói P3-J; 4.4; R27 hạ mức, R28; `SoCCCD` cho phép NULL sau khi xóa; hợp đồng/hóa đơn vẫn lưu cho nhân viên; câu hỏi mở 14 |
| D12 | **Chỉ cho xóa CCCD sau khi trả phòng**: không còn hợp đồng hiệu lực, không đang ở, không có hồ sơ/yêu cầu thuê đang chờ duyệt. | P3-J (điều kiện trong SP); câu hỏi 14 chỉ còn ý tên/địa chỉ trên hợp đồng, hóa đơn cũ |
| D13 | **Khách cũ đã rời đi giữ tài khoản**, đăng nhập lại và gửi yêu cầu thuê lần nữa như lần đầu, dùng lại tài khoản sẵn có (không đăng ký mới, không quét QR lại). | Gói P3-K (endpoint/trang thuê lại, cờ "khách quay lại" ở hàng chờ nhân viên); P3-C, P3-E; ca kiểm thử 7.1b |
| D14 | **Xóa CCCD = xóa tài khoản**: sau khi xóa không đăng nhập được, phiên/JWT vô hiệu; muốn thuê lại phải đăng ký tài khoản mới (quét QR). SĐT và CCCD được giải phóng để đăng ký mới (index duy nhất loại trừ tài khoản đã xóa). | P3-J (vô hiệu hóa tài khoản và token), P3-A (index duy nhất), R28, ca kiểm thử 7.1b |
| D15 | **Xóa CCCD không xóa theo họ tên/SĐT/địa chỉ trên hợp đồng, hóa đơn, biên lai cũ**: các thông tin này được giữ trong lịch sử hợp đồng. Hợp đồng **chụp lại (snapshot)** họ tên, SĐT, địa chỉ lúc lập/kích hoạt; hóa đơn và biên lai hiển thị từ snapshot, **không join sang hồ sơ khách**. **Số CCCD không nằm trong snapshot.** | P2-A (cột snapshot ở baseline `HopDong`), P4-A1 (ghi snapshot, hóa đơn/biên lai đọc từ snapshot), P4-B/C/D/E (hiển thị), 4.4, 7.1b; câu hỏi 14 chỉ còn ý chặn xóa khi còn nợ |

**Các mục dưới đây chỉ là KHUYẾN NGHỊ, chủ dự án CHƯA quyết** (giữ trong mục 9): phương án đổi tên D (dựng lại schema sạch, A là dự phòng), thời điểm đóng băng schema, dùng DbUp, bỏ hẳn `DiemRenLuyen`, giữ tên `DonDangKy`, chọn Caddy/nginx làm origin và tách hai hostname, cách chạy dịch vụ (Windows Service hay Docker).

**Khuyến nghị cốt lõi:**

1. **Chiến lược đổi tên (khuyến nghị, chủ dự án chưa quyết): phương án D, dựng lại schema sạch** (A là dự phòng nếu trước mốc đóng băng phát sinh dữ liệu thật). Vì D5 (chưa có dữ liệu thật), viết lại `Database/` với tên mới ngay từ đầu (`KhachThue`, `MaKhach`, `Tenant`, `SoCCCD`) thay vì `sp_rename` từng bước; không backfill, không alias route `students` (đổi thẳng sang `/api/tenants`), nhân dịp sửa các khiếm khuyết nền ở gốc. Công đổi tên mã nguồn C#/FE/Postman vẫn như cũ. Đề xuất **mốc đóng băng schema** (trước khi bật đăng ký công khai): trước mốc DB được bỏ và dựng lại tự do, sau mốc chỉ migration tiến, idempotent, có sao lưu. Chi tiết ở mục 3 và 4.
2. **Quản lý schema (khuyến nghị): DbUp trong một project console `KTX-Migrator`** (script có phiên bản chạy một lần cho bảng/ràng buộc, script SP chạy mỗi lần dạng `CREATE OR ALTER`), thay cho `Database/00_Master.sql` và `Database/CSDL.sql`. Bỏ `Database/CSDL.sql` (xóa sau khi migrator đạt kiểm thử); nếu cần một file schema để đọc thì sinh ra từ migrator, không sửa tay. Chi tiết ở mục 4.
3. **Thứ tự: nền trước, đổi mô hình sau.** 33 trong 83 phát hiện Nghiêm trọng/Cao phải sửa trước khi đổi mô hình (mục 5): đóng `POST /auth/register`, đưa JWT secret ra khỏi repo, chặn tài khoản khóa, sửa `rowsAffected`/NOCOUNT, chống cấp trùng giường, lập test và toolchain frontend. 27 phát hiện sẽ bị thiết kế mới thay thế (không sửa riêng), trong đó có các lỗi bậc giá. 23 phát hiện độc lập.
4. **JWT:** không có token thật cần giữ (D5), chỉ cần xoay JWT secret ở Giai đoạn 0 (ADM1-02/GW-02); không có xử lý chuyển vai trò `Student` sang `Tenant`.
5. **Biểu giá điện nước nhiều bậc gán theo phòng (đã chốt D4: hạn mức theo phòng, đổi giữa kỳ áp kỳ sau, chuyển phòng giữa tháng tính cả tháng theo phòng cũ) đi cùng gói "tính tiền và hóa đơn mới" ở Giai đoạn 4** (gói P4-A2 cho DB, P4-H cho API và giao diện), vì hàm tính tiền trong `Database/StoredProcedures/13_SP_BusinessLogic.sql` và hóa đơn tháng phải đổi cùng lúc; biểu giá điện/nước mặc định chỉ là dữ liệu seed (mục 4.6).
6. **Hạ tầng Internet qua Cloudflare Tunnel (đã chốt D1; phần còn lại là khuyến nghị):** một origin duy nhất là reverse proxy cục bộ (khuyến nghị Caddy hoặc nginx trong Docker), phục vụ SPA tĩnh và proxy `/admin/api`, `/user/api`, `/auth` tới Gateway `127.0.0.1:8000`; không mở cổng inbound; ba service .NET chỉ nghe `127.0.0.1`. Hai hostname (công khai và nhân viên) với Cloudflare Access cho hostname nhân viên. Turnstile cho đăng nhập/đăng ký công khai. Chi tiết ở Giai đoạn 5 (mục 6.6) và các việc người làm trên dashboard Cloudflare.
7. **Việc nền của Giai đoạn 0 có thêm: loại bỏ đường dẫn cứng** (mục 6.1, gói P0-F).
8. Các skill hữu ích từ kho `mattpocock-skills` (đọc theo mô tả skill, chưa chạy thử): `tdd` (viết test trước cho bugfix SP/API và hàm tính tiền bậc giá), `domain-modeling` (GLOSSARY: khách thuê khác sinh viên, biểu giá, bậc giá; ADR cho quyết định đổi tên và kiến trúc Cloudflare), `codebase-design` (thiết kế module `KTX-Common` dùng chung), `wizard` (sinh script hướng dẫn các bước chỉ người làm được trên dashboard Cloudflare), `code-review` (rà soát theo chuẩn + theo spec sau mỗi giai đoạn), `diagnosing-bugs` (các lỗi nền), `writing-for-agents` (soạn quy tắc sở hữu file cho các agent chạy song song), `grilling` (chất vấn các quyết định mở ở mục 9), `research` (đối chiếu giới hạn gói Cloudflare, Turnstile, Access).

---

## 2. Kiểm kê điểm chạm (theo tầng)

### 2.1 Phương pháp (lệnh/mẫu đã dùng)

Thực hiện bằng `grep -rIcE` trên: `Database`, `KTX-Admin/KTX-Admin`, `KTX-NguoiDung/KTX-NguoiDung`, `KTX-Gateway/KTX-Gateway`, `Frontend-React/src` (+ `index.html`, `package.json`, `vite.config.ts`), `Postman`; loại `bin`, `obj`, `node_modules`, `docs`, `nginx-1.30.9`, các file `README.md`. Đơn vị là **số dòng chứa mẫu** (không phải số lần xuất hiện trong dòng). Đếm có phân biệt hoa thường theo từng biến thể:

| Mẫu | Dòng | File | Ghi chú |
|---|---|---|---|
| `SinhVien` | 1588 | 74 | gồm `MaSinhVien`, `sp_SinhVien_*`, `TenSinhVien`, ... |
| `MaSinhVien` (PascalCase: C#, SQL, JSON backend) | 957 | 56 | khóa ngoại/tham số/cột chính |
| `maSinhVien` (camelCase: FE, JSON sau khi `toCamelCase`) | 189 | 31 | |
| `sinhVien` | 0 | 0 | không dùng |
| `MSSV` | 259 | 35 | cột `SinhVien.MSSV`, DTO, SP |
| `mssv` | 20 | 7 | FE; dạng `mSSV` (đầu ra của `toCamelCase`, xem FE1-12) grep ra 0 trong mã nguồn vì chỉ phát sinh lúc chạy |
| `Student` | 276 | 57 | vai trò `Student`, tên lớp/route, tên component |
| `student` | 168 | 38 | route FE `/student`, thư mục `pages/student`, `student_username` Postman |
| `DonDangKy` | 142 | 13 | bảng + 7 SP + model + response |
| `DiemRenLuyen` | 142 | 13 | bảng + 8 SP + 2 controller + type |

Mẫu bổ sung: `Authorize\(Roles = "Student"\)`, `vaiTro != "Student"` (kiểm vai trò trong controller NguoiDung), `'Student'` (FE), `student/|/student` (route FE), `sp_[A-Za-z_]*SinhVien`, và cho phần bậc giá `BacGia|PriceTier|price-tiers|bậc giá|Bậc giá`. Kết quả: `[Authorize(Roles = "Student")]` ở 12 controller của `KTX-NguoiDung/KTX-NguoiDung/Controllers` (trừ `HomeController`); `vaiTro != "Student"` ở 10 controller; có 20 SP có tên chứa `SinhVien` trong `Database/StoredProcedures` (tổng 142 SP); ở FE mẫu `student/|/student` có 41 dòng/6 file.

Lưu ý khi đọc: số liệu tính tại thời điểm rà soát, không tính các file tài liệu mới do agent khác thêm (`Database/README.md`, `Postman/README.md`).

### 2.2 Bảng điểm chạm theo tầng

Loại thay đổi: **Đổi tên** (đổi định danh cơ học), **Đổi nghĩa** (giữ tên hoặc đổi tên kèm đổi logic/kiểu dữ liệu), **Xóa**, **Giữ**.

#### Tầng DB

| File | Số dòng chạm (SV = `SinhVien`, M = `MSSV`, St = `Student`, DDK = `DonDangKy`, DRL = `DiemRenLuyen`) | Loại | Ghi chú |
|---|---|---|---|
| `Database/01_Tables.sql` | SV 20, M 1, DDK 3, DRL 3 | Đổi tên + đổi nghĩa | Bảng `SinhVien` thành `KhachThue`; 8 bảng có khóa ngoại `MaSinhVien`: `TaiKhoan`, `HopDong`, `HoaDon`, `KyLuat`, `DiemRenLuyen`, `DonDangKy`, `YeuCauChuyenPhong`, `ThongBaoQuaHan`. Cột `MSSV`, `Lop`, `Khoa` hiện `NOT NULL`, phải thành tùy chọn. Cần thêm `SoCCCD`, trạng thái khách, ảnh CCCD (theo spec (a)). Bảng `BacGia` (3 dòng chạm) xem phần bậc giá bên dưới. |
| `Database/02_Constraints.sql` | SV 22, M 5, St 2, DRL 7 | Đổi tên + đổi nghĩa | `CK_SinhVien_*` (4), `IX_SinhVien_Email_Unique`, `IX_TaiKhoan_MaSinhVien_Unique`; `CK_TaiKhoan_VaiTro IN ('Admin','Officer','Student','User')` phải thêm `Tenant`; `CK_SinhVien_MSSVFormat` chuyển thành CHECK có điều kiện NULL. `CK_DiemRenLuyen_*` (3): tùy quyết định ở mục 3.4. |
| `Database/03_Indexes.sql` | SV 16, M 2, DDK 2, DRL 4 | Đổi tên | 7 index `IX_*_SinhVien`, `IX_SinhVien_MSSV` (trùng với UNIQUE, DB-33) |
| `Database/00_Master.sql` | SV 2, St 2, DDK 2, DRL 2 | Xóa | Thay bằng migrator (mục 4.8); hiện dùng 17 lệnh `:r` kèm đường dẫn kiểu Windows |
| `Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql` | SV 63, M 19, St 2 | Đổi tên + đổi nghĩa (viết lại) | 9 SP `sp_SinhVien_*`, `sp_SinhVien_Create` tạo tài khoản mật khẩu = MSSV (DB-08) bị thay thế |
| `.../06_SP_HopDong.sql` | SV 40, M 4 | Đổi tên | `GetBySinhVien`, `GetCurrentBySinhVien`; Create/Update/Confirm phải tham chiếu khách |
| `.../07_SP_HoaDon_BienLaiThu_ChiTiet.sql` | SV 42, M 9 | Đổi tên | `HoaDon_GetBySinhVien`, `BienLaiThu_GetBySinhVien` |
| `.../10_SP_DonDangKy_YeuCauChuyenPhong.sql` | SV 54, M 6, DDK 39 | Đổi nghĩa | `DonDangKy` được giữ làm nguyện vọng ở/hồ sơ; hình dạng cuối do spec (a)/(b) quyết định |
| `.../11_SP_KyLuat_DiemRenLuyen.sql` | SV 54, M 7, DRL 27 | Đổi tên; DRL: đổi nghĩa (khuyến nghị ngừng dùng) | Xem mục 3.4 |
| `.../12_SP_ThongBaoQuaHan.sql` | SV 18, M 3 | Đổi tên | |
| `.../13_SP_BusinessLogic.sql` | SV 22, M 7 (+ 10 dòng bậc giá) | Đổi tên + viết lại (Giai đoạn 4) | Sinh hóa đơn tháng và `sp_TinhTienDien`, `sp_TinhTienNuoc` sẽ do thiết kế (b) và spec 03 thay |
| `.../04_SP_ToaNha_Phong_Giuong.sql` | SV 5 | Đổi tên | `sp_Phong_GetCurrentBySinhVien` và join `SinhVien`; thêm cột gán biểu giá cho phòng (spec 03) |
| `.../08_SP_MucPhi_CauHinhPhi_BacGia.sql` | SV 0; 23 dòng bậc giá | Đổi nghĩa (viết lại phần `sp_BacGia_*`) | Xem phần bậc giá bên dưới |
| `.../09` | 0 | Giữ | |
| `Database/SeedData/16_SeedData_Student.sql` | SV 18, M 1, St 7 | Đổi tên + đổi nghĩa | Tài khoản `student` mặc định; mật khẩu mặc định trong mã (DB-09) |
| `Database/SeedData/17_SeedData_Sample.sql` | SV 257, M 6, St 3, DDK 14, DRL 16 (+ 6 dòng bậc giá) | Đổi tên | Dữ liệu mẫu 60 sinh viên; cần thêm CCCD giả hợp lệ cấu trúc cho dữ liệu demo |
| `Database/SeedData/14, 15` | SV 1, SV 10 | Đổi tên nhẹ | `TaiKhoan` admin/officer, có `MaSinhVien` NULL |
| `Database/CSDL.sql` | SV 355, M 65, St 10, DDK 32, DRL 38 (+ 33 dòng bậc giá) | **Xóa** (bản gộp lệch module, DB-10) | Không đổi tên song song, tránh nhân đôi công việc |
| `Database/BAO_CAO_DATABASE_CHI_TIET.txt` | SV 154, M 74 | Xóa | Tài liệu cũ, thay bằng `docs/` |

Tổng hợp DB module: 12 file, 491 dòng; seed: 4 file, 309 dòng; 20 SP có tên chứa `SinhVien`; khoảng 8 bảng có cột `MaSinhVien`.

#### Tầng KTX-Admin (`KTX-Admin/KTX-Admin/`)

| File | Số dòng chạm | Loại | Ghi chú |
|---|---|---|---|
| `Controllers/StudentsController.cs` | SV 26, M 9, St 14 | Đổi tên + đổi nghĩa | Route `api/students` thành `api/tenants`; DTO thêm `SoCCCD`, bỏ ràng buộc MSSV bắt buộc. Gọi `sp_SinhVien_*`. |
| `Controllers/AuthController.cs` | SV 9, M 1, St 2 | Đổi nghĩa | Claim `MaSinhVien` trong JWT; `RegisterRequest.VaiTro = "Student"` mặc định (dòng 515, 528); `Register` hiện mở cho mọi người (ADM1-01). |
| `Controllers/ContractsController.cs` | SV 11, St 3 | Đổi tên | `contracts/student/{id}/current` thành `contracts/tenant/{id}/current` |
| `Controllers/BillsController.cs` | SV 8 | Đổi tên (+ viết lại ở Giai đoạn 4) | |
| `Controllers/DisciplineScoresController.cs` | SV 8, St 3, DRL 15 | Xóa hoặc ẩn (khuyến nghị) | Mục 3.4; route `by-student` |
| `Controllers/RegistrationController.cs` | SV 4, M 1, DDK 12 | Đổi nghĩa | Hàng đợi duyệt hồ sơ (thay bằng luồng duyệt xếp phòng) |
| `Controllers/ViolationsController.cs` | SV 7, M 1 | Đổi tên | |
| `Controllers/ChangeRequestsController.cs`, `ReceiptsController.cs`, `OverdueController.cs`, `ReportsController.cs` | SV 5, 5, 5, 2 (+ M 2 ở Reports) | Đổi tên | |
| `Controllers/PriceTiersController.cs` | 24 dòng bậc giá | Đổi nghĩa (viết lại) | Xem phần bậc giá bên dưới |
| `Models/*.cs` (11 file, gồm `SinhVien.cs`, `DonDangKy.cs`, `DiemRenLuyen.cs`, `Responses/*`) | tổng 21 | Đổi tên + đổi nghĩa | `SinhVien.cs` thành `KhachThue.cs`, thêm `SoCCCD`; `BacGia.cs` (1 dòng bậc giá) xem phần bậc giá |
| `Services/OverdueBillService.cs` | SV 8, M 5 | Đổi tên | SQL nội tuyến (ADM1-35) cần đổi cùng SP |

Tổng: 23 file, 176 dòng (chưa tính `PriceTiersController.cs` là 24 dòng bậc giá không chứa từ khóa sinh viên).

#### Tầng KTX-NguoiDung (`KTX-NguoiDung/KTX-NguoiDung/`)

| File | Số dòng chạm | Loại | Ghi chú |
|---|---|---|---|
| `Controllers/*.cs` (12 file: Bills, Buildings, ChangeRequests, Contracts, DisciplineScores, Fees, Notifications, Receipts, Registration, Rooms, Students, Violations) | tổng 227 dòng; lớn nhất: Contracts 24, Bills 22, Students 20, DisciplineScores 19 | Đổi tên (vai trò, route, tên cột/tham số) | `[Authorize(Roles = "Student")]` ×12; kiểm `vaiTro != "Student"` ×10; nhận diện khách qua truy vấn `TaiKhoan.MaSinhVien` (mỗi action tra DB). Route `api/students` thành `api/tenants`. |
| `Controllers/RegistrationController.cs` | SV 14, St 11, DDK 6 | Đổi nghĩa | Luồng "đơn đăng ký" của sinh viên đã có tài khoản; đăng ký công khai mới nằm ở đâu do spec (a) |
| `Controllers/HomeController.cs` | 0 | Giữ (viết lại ở FE2-02) | |
| `Models/Entities.cs`, `Models/Responses/*` (3 file) | 16 | Đổi tên + thêm `SoCCCD` | |
| (bậc giá) | 0 | Giữ, nhưng khách thuê nên xem biểu giá áp cho phòng mình | `FeesController.cs` hiện không đọc `BacGia`; thêm endpoint đọc ở Giai đoạn 4 (P4-C) |

Tổng: 15 file, 243 dòng.

#### Tầng Gateway (`KTX-Gateway/KTX-Gateway/`)

0 điểm chạm theo từ khóa (kể cả bậc giá). `ocelot.json` chỉ có 3 route tổng quát (`/admin/{everything}`, `/user/{everything}`, `/auth/{everything}`), nên đổi tên `/user/api/students` thành `/user/api/tenants` hoặc đổi `/admin/api/price-tiers` không cần sửa Gateway. Gateway **sẽ** phải sửa vì lý do khác: thêm `AuthenticationOptions` cho route (GW-03), tách route công khai (đăng ký, đăng nhập) khỏi route cần token, đổi `localhost:800x` cứng thành biến môi trường (mục 6.1 gói P0-F), giới hạn tốc độ, bỏ Swagger ở môi trường thật.

#### Tầng Frontend-React (`Frontend-React/src/`)

| File/nhóm | Số dòng chạm | Loại | Ghi chú |
|---|---|---|---|
| `App.tsx` | St 27 (+ 2 dòng bậc giá) | Đổi tên | Redirect `role === 'Student'`; route `/student/*` (11 trang: dashboard, profile, room, contract, bills, payments, fees, services, requests, discipline-scores, violations) thành `/tenant/*`, có redirect cũ trong một bản phát hành; route admin `students`; route admin `price-tiers` |
| `components/layout/StudentLayout.tsx`, `NotificationDropdown.tsx`, `ProtectedRoute.tsx` (map vai trò thành đường dẫn), `AdminLayout.tsx` | 15, 10, 1, 1 | Đổi tên | Thư mục `pages/student` thành `pages/tenant` |
| `hooks/useStudents.ts`, `useApi.ts`, `useStudentHome.ts`, `useDashboard.ts` | 25, 1, 7, 7 | Đổi tên | `useStudents` thành `useTenants` |
| `utils/constants.ts` | St 11 (+ 3 dòng bậc giá) | Đổi tên | `STUDENTS: '/admin/api/students'`, `USER_PROFILE: '/user/api/students/profile'`; tài khoản demo `student/student@123` hiển thị ở Login (FE2-14) phải xóa; nhãn `Student: 'Sinh viên'` thành `Tenant: 'Khách thuê'`; `PRICE_TIERS*` |
| `types/api.ts` | SV 21, M 6, St 3 (+ 3 dòng bậc giá) | Đổi tên + đổi nghĩa | `Student`, `maSinhVien`, `mssv`; thêm `soCCCD`; sẽ thay bằng type sinh từ OpenAPI |
| `api/apiClient.ts` | SV 5, St 9 (+ 1 dòng bậc giá) | Đổi nghĩa | bảng alias trường (`mssv`) và `toCamelCase` lỗi (FE1-12) |
| `pages/admin/Students.tsx` | M 10, St 23, "sinh viên" 12 | Đổi nghĩa (viết lại) | Cột MSSV thay bằng CCCD (che 8 số giữa với người không phải Admin), thêm trạng thái khách |
| `pages/admin/{Contracts,ChangeRequests,DisciplineScores,Receipts,Registrations,Violations,Reports,Users,Dashboard,Bills,OverdueNotices}.tsx` | tổng khoảng 100 | Đổi tên (một phần viết lại) | `Registrations.tsx` bị thay bằng màn hình duyệt (chọn phòng, giá, dịch vụ) |
| `pages/officer/*` (6 file) | 32 | Đổi tên | trùng mã với trang admin (xem `docs/audit/06-frontend-student-officer.md` mục 3.4) |
| `pages/student/*` (4 file có chạm: Contract, Dashboard, Profile, Room; thêm `.gitkeep`) | 24 | Đổi tên + đổi nghĩa | Profile hiện có trường `cccd` không có trong DB (FE2-13); Room/Dashboard sẽ hiển thị giá chốt và dịch vụ |
| `pages/auth/Login.tsx`, `ChangePassword.tsx` | 3 | Đổi tên | Thêm Turnstile; đổi `Student` thành `Tenant` |
| `components/charts/OccupancyChart.tsx`, `admin.css` | 4 | Đổi tên | |

Tổng: 37 file, 343 dòng (thuộc nhóm đổi tên). Điểm chạm có hệ thống nhất: chuỗi vai trò `'Student'` (6 file FE), route `/student` (6 file), tên trường JSON `maSinhVien`/`mssv` (16 và 6 file).

#### Tầng Postman (`Postman/`)

| File | Số dòng chạm | Loại | Ghi chú |
|---|---|---|---|
| `QuanLyKTX.postman_collection.json` | SV 34, M 15, St 37, "sinh viên" 62 (+ 20 dòng bậc giá) | Đổi tên + thêm request mới | Thư mục "Admin - Students (Sinh Viên)", request "Login Student", "Create/Get/Delete Student", "Get Current Contract by Student", request `Register Account` mở (xóa); thêm request đăng ký công khai, duyệt, xếp phòng, biểu giá |
| `QuanLyKTX.postman_environment.json` | St 7 | Đổi tên | `student_username`, `student_password` thành `tenant_*`; đưa `baseUrl` về biến |

#### Bổ sung: biểu giá điện nước nhiều bậc, gán theo phòng, có hiệu lực theo thời gian

Yêu cầu: tạo nhiều biểu giá điện/nước, mỗi biểu giá gồm các bậc giá (ví dụ phòng được miễn 400 số điện đầu: bậc 1 từ 0 đến 400 số đơn giá 0 đồng, từ 401 trở đi có đơn giá), gán cho từng phòng, có ngày hiệu lực. Thiết kế chi tiết ở spec 03; ở đây chỉ tính tác động. Hiện `BacGia` là bảng phẳng chỉ có `Loai` (điện/nước), `ThuTu`, `TuSo`, `DenSo`, `DonGia`, không có khái niệm biểu giá, không gán phòng, không hiệu lực theo thời gian (`sp_TinhTienDien`/`sp_TinhTienNuoc` bỏ qua `@Thang/@Nam`, DB-36).

| Tầng | File | Số dòng chạm | Loại | Ghi chú |
|---|---|---|---|---|
| DB | `Database/01_Tables.sql` | 3 | Đổi nghĩa | Thêm bảng biểu giá (cha) và đổi `BacGia` thành bảng bậc thuộc biểu giá; thêm cột gán biểu giá vào `Phong` hoặc bảng gán có ngày hiệu lực |
| DB | `Database/StoredProcedures/08_SP_MucPhi_CauHinhPhi_BacGia.sql` | 23 | Đổi nghĩa (viết lại) | 8 SP `sp_BacGia_*` (GetAll, GetById, Create, Update, Delete, GetByLoai, Insert) thay bằng SP biểu giá và bậc; phần `MucPhi`, `CauHinhPhi` trong cùng file giữ |
| DB | `Database/StoredProcedures/13_SP_BusinessLogic.sql` | 10 | Viết lại | `sp_TinhTienDien`, `sp_TinhTienNuoc` và đoạn đọc bậc trong `sp_TaoHoaDonHangThang` đổi sang tính theo biểu giá của phòng vào kỳ tính; phải xử lý ranh giới bậc (DB-07) và bậc 0 đồng |
| DB | `Database/SeedData/17_SeedData_Sample.sql` | 6 | Đổi nghĩa | Seed bậc lệch 1 đơn vị (`TuSo=0, DenSo=50`) thành biểu giá mặc định đúng quy ước |
| DB | `Database/00_Master.sql`, `Database/CSDL.sql` | 2, 33 | Xóa | thay bằng migrator |
| Admin | `KTX-Admin/KTX-Admin/Controllers/PriceTiersController.cs` | 24 | Viết lại (đề xuất `TariffsController`) | Route `api/price-tiers` thành biểu giá + bậc; kiểm tra bậc liên tục, không chồng lấn, bậc cuối `DenSo = NULL`, `TuSo <= DenSo` |
| Admin | `KTX-Admin/KTX-Admin/Models/BacGia.cs` | 1 | Đổi nghĩa | thêm model biểu giá |
| Admin | `KTX-Admin/KTX-Admin/Controllers/RoomsController.cs` | (không chứa từ khóa) | Đổi nghĩa | nhận/ghi mã biểu giá điện, nước cho phòng; form phòng có chọn biểu giá |
| Admin | `KTX-Admin/KTX-Admin/Controllers/BillsController.cs`, `ReportsController.cs`, `MeterReadingsController.cs` | (không chứa từ khóa) | Đổi nghĩa | sinh hóa đơn và báo cáo dùng biểu giá của phòng; chỉ số điện nước kiểm tra theo kỳ |
| FE | `Frontend-React/src/pages/admin/PriceTiers.tsx` | 19 | Viết lại | Màn hình biểu giá (danh sách biểu giá, bậc, ngày hiệu lực, xem trước tiền theo số kWh/m3); hiện lệch tên trường với backend (FE1-05) |
| FE | `Frontend-React/src/pages/admin/Rooms.tsx` | (không chứa từ khóa) | Đổi nghĩa | Form Phòng thêm chọn biểu giá điện/nước; hiện form gửi `loaiPhong: ''` làm mất dữ liệu (FE1-14) |
| FE | `Frontend-React/src/types/api.ts` (3), `utils/constants.ts` (3), `App.tsx` (2), `AdminLayout.tsx` (1), `api/apiClient.ts` (1) | 10 | Đổi nghĩa | Type và hằng route (`PRICE_TIERS`, `PRICE_TIER_BY_ID`, `PRICE_TIERS_BY_TYPE`) |
| Postman | `Postman/QuanLyKTX.postman_collection.json` | 20 | Viết lại | thư mục bậc giá |
| NguoiDung | (không) | 0 | Giữ | Thêm endpoint đọc biểu giá áp cho phòng khách đang ở (P4-C) |
| Gateway | (không) | 0 | Giữ | |

Cộng: DB module 4 file (38 dòng) + seed 1 file (6) ; Admin 2 file (25); FE 6 file (29); Postman 1 file (20) (mẫu `BacGia|PriceTier|price-tiers|bậc giá|Bậc giá`, dòng chứa mẫu).

#### Bổ sung: đăng nhập bằng SĐT, liên kết nhóm Zalo của Tòa nhà, QR Server (đã chốt D2, D3)

Điểm chạm hiện có của SĐT (mẫu `SDT|SoDienThoai|soDienThoai|sDT`, 15 file): DB `Database/01_Tables.sql` (1), `02_Constraints.sql` (3, gồm `CK_SinhVien_PhoneFormat`), `StoredProcedures/05_SP_SinhVien_TaiKhoan.sql` (13), seed 16 và 17 (1 + 1); Admin `Controllers/StudentsController.cs` (8), `Models/SinhVien.cs` (1); NguoiDung `Controllers/StudentsController.cs` (4), `Models/Entities.cs` (1); FE `api/apiClient.ts` (2), `pages/admin/Students.tsx` (6), `pages/admin/Users.tsx` (7), `pages/student/Profile.tsx` (3), `types/api.ts` (2); Postman collection (3). Hiện tên trường lệch giữa `SDT`, `sDT`, `soDienThoai` (FE2-13, lỗi sửa SĐT không lưu).

| Tầng | Thay đổi mới | Loại |
|---|---|---|
| DB | `TaiKhoan.TenDangNhap` của khách mới là SĐT chuẩn hóa (filtered unique `WHERE IsDeleted = 0`); email tùy chọn (filtered unique khi có); cột xác minh SĐT và đã vào nhóm Zalo; bảng/cột hồ sơ đăng ký và dữ liệu CCCD đã giải mã; cột liên kết nhóm Zalo ở `ToaNha` (hiện không có) | Thêm mới (Giai đoạn 3: P3-A, P3-I) |
| KTX-NguoiDung | Thư mục `Services/` mới (`QrServerClient`, `CccdQrParser`, `CccdScanTicket`), `Controllers/PublicRegistrationController.cs` mới, cấu hình `QrServer:BaseUrl`/`ApiKey` | Thêm mới (P3-B) |
| KTX-Admin | `TenantVerificationController.cs` mới (hàng chờ, tạo liên kết `zalo.me/<SĐT>`, xác minh SĐT, duyệt, đặt lại mật khẩu tại quầy), `BuildingsController.cs` và `Models/ToaNha.cs` thêm liên kết nhóm Zalo | Thêm mới + sửa (P3-C, P3-I) |
| Gateway | Route công khai `/user/api/public/*`, rate limit | Sửa (P3-F) |
| FE | `pages/public/**` mới (trang quét QR, đăng ký), `pages/auth/Login.tsx` đổi sang SĐT, `pages/admin/TenantVerification.tsx` mới, `pages/admin/Buildings.tsx` thêm trường liên kết nhóm, nút đặt lại mật khẩu ở trang khách | Thêm mới + sửa (P3-D, P3-E, P3-I) |
| Ngoài repo chính | `tools/qr-server/` (QR Server tự host, Node, `POST /v1/qr/decode`, cổng 3717, `X-API-Key`) | Thêm mới (P3-H) |
| Postman | Request quét QR, đăng ký công khai, xác minh, đặt lại mật khẩu | Thêm mới (P2-F/P3-G) |

#### Điểm chạm ngoài các tầng trên (để biết)

- `JWT claim "MaSinhVien"` ở `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:479`: đổi thành `MaKhach` (hoặc bỏ vì NguoiDung tra DB theo claim `MaTaiKhoan`).
- `docs/_archive_md_2026-12-21/*`, `findings.md`, `progress.md`, `task_plan.md` ở gốc dự án: tài liệu cũ, chứa đường dẫn tuyệt đối kiểu ổ đĩa của máy cũ; xếp vào nhóm "dọn" ở Giai đoạn 0.

---

## 3. Chiến lược đổi tên (so sánh A/B/C/D + khuyến nghị)

### 3.1 Bốn phương án

- **(A) Đổi tên vật lý toàn bộ trên DB hiện có**: `sp_rename` bảng `SinhVien` thành `KhachThue`, cột `MaSinhVien` thành `MaKhach` ở 8 bảng, đổi tên SP (`sp_SinhVien_*` thành `sp_KhachThue_*`), C#, FE, route; làm theo ba bước expand, rename, contract, kèm backfill dữ liệu.
- **(B) Giữ tên bảng cũ, thêm cột, dùng VIEW/alias**: bảng vẫn là `SinhVien`, thêm `SoCCCD`; tạo VIEW `KhachThue` hoặc ngược lại cho mã mới.
- **(C) Tạo mới song song, chuyển dần**: tạo `KhachThue` (và có thể `HopDong` mới), sao chép dữ liệu, chuyển từng SP/controller, cuối cùng bỏ bảng cũ.
- **(D) Dựng lại schema sạch (mới, sau quyết định D5)**: viết lại `Database/` với tên mới ngay từ đầu (`KhachThue`, `MaKhach`, `sp_KhachThue_*`, vai trò `Tenant`, `SoCCCD`), bỏ các bảng thừa, dựng DB bằng migrator trên DB trống, seed demo idempotent; không có bước `sp_rename`, không backfill, không alias route. Phần mã (C#, FE, Postman) vẫn phải đổi tên cơ học như ở A.

### 3.2 So sánh

| Tiêu chí | A: đổi tên vật lý | B: giữ tên + VIEW | C: song song | **D: dựng lại schema sạch** |
|---|---|---|---|---|
| Rủi ro dữ liệu hiện có | Thấp (metadata) nhưng phải diễn tập trên bản sao | Thấp nhất | Trung bình (đồng bộ hai bảng) | **Không có dữ liệu để hỏng (D5)** |
| Rủi ro lỗi chạy | Trung bình: `sp_rename` không sửa nội dung SP, SP cũ lỗi âm thầm | Thấp | Cao | Thấp: mọi SP được viết lại và chạy trên DB trống, test bắt lỗi ngay |
| Công sức | Vừa-lớn: ba migration, backfill, rollback, diễn tập | Thấp lúc đầu, tăng dần | Cao nhất | **Thấp nhất ở phần DB**; phần mã giống A |
| Độ sạch lâu dài | Cao, nhưng thừa hưởng khiếm khuyết cũ (DB-18, DB-19, DB-32, DB-34, DB-35, DB-37) trừ khi sửa thêm | Thấp | Cao sau khi xong | **Cao nhất**: sửa khiếm khuyết ngay trong baseline |
| Tác động Postman/FE | Phá tương thích route/JSON | Không | Không | Phá tương thích route/JSON (không có client thật nên không sao) |
| Điều kiện áp dụng | Khi đã có dữ liệu thật phải giữ | Khi có hệ thống ngoài phụ thuộc tên bảng | Khi không được ngừng dịch vụ | **Chỉ khi chắc chắn chưa có dữ liệu thật** |

### 3.3 Khuyến nghị: D (dựng lại schema sạch), A là phương án dự phòng

**Khuyến nghị (chủ dự án chưa quyết, mục 9 câu 3): phương án D**, vì D5 cho biết hệ thống chưa có dữ liệu thật và chỉ phục vụ khách mới.

Lý do:
1. **Không phải trả giá của A**: không cần expand/rename/contract, backfill trạng thái khách, xử lý khách cũ thiếu CCCD, script đảo ngược, diễn tập trên bản sao, cửa sổ bảo trì, alias route, chuyển vai trò `Student` sang `Tenant`.
2. **`sp_rename` không tiết kiệm công viết lại SP**: dù chọn A hay D, mọi SP chạm `MaSinhVien` vẫn phải được viết lại (A còn thêm rủi ro SP hỏng âm thầm); D chỉ bỏ lớp migration dữ liệu.
3. **Dịp sửa khiếm khuyết ở gốc**: viết baseline mới cho phép áp UNIQUE/CHECK nền (DB-18), filtered unique cho khóa nghiệp vụ (DB-19), bỏ bảng thừa `AdminDefault`/`OfficerDefault` (DB-32), thống nhất `CREATE OR ALTER` (DB-35), tên/kiểu (DB-37) trong một lần; không phải sửa trên bảng đã có dữ liệu.
4. **Đơn giản hóa lộ trình**: Giai đoạn 2 không còn migration dữ liệu (xem 6.3); các câu hỏi về khách cũ biến mất.

Điều kiện và rủi ro của D:
- **Mốc đóng băng schema**: trước mốc này DB được phép bỏ và dựng lại bất kỳ lúc nào, và các migration có thể sửa trực tiếp rồi gộp (squash) thành một `0001_baseline.sql` sạch; **từ mốc này trở đi mọi thay đổi chỉ qua migration mới, chỉ tiến, idempotent** (DbUp vẫn cần cho phần này). Đề xuất mốc: ngay trước khi bật đăng ký công khai ra Internet hoặc khi có hồ sơ thật đầu tiên, cái nào đến trước (mục 9, câu 13).
- Nếu trước mốc đó phát sinh dữ liệu thật cần giữ (ví dụ nhân viên đã nhập hồ sơ thật), dừng áp dụng D và chuyển sang A cho phần dữ liệu đó.
- D không giảm công đổi tên mã nguồn: C# 38 file, FE 37 file, Postman 2 file (mục 2).

Quy tắc kèm theo:
- **Route API đổi thẳng** `api/students` thành `api/tenants` (Admin và NguoiDung), không giữ alias vì không có client thật ngoài Postman và FE cùng repo. Gateway không cần sửa vì route là `/{everything}`.
- **JSON**: đổi `MaSinhVien` thành `MaKhach`, thêm `SoCCCD`; hợp đồng dữ liệu FE↔BE sinh từ OpenAPI (mục 6.2, gói P1-G) để khỏi lệch tên trường như lỗi FE1-xx/FE2-xx.
- **Kiểm chứng đổi tên sạch**: sau Giai đoạn 2, grep `SinhVien|MaSinhVien|'Student'|/student` phải trả 0 ngoài danh sách cho phép (`docs/`, báo cáo audit). Đưa vào CI.
- **Rút gọn bằng công cụ**: script đổi tên với bảng ánh xạ cố định (`MaSinhVien` thành `MaKhach`, `sp_SinhVien_` thành `sp_KhachThue_`, `Student` thành `Tenant`), chạy build/test sau mỗi lô.
- **Biểu giá điện nước không thuộc đổi tên**: là thay đổi mô hình mới, làm ở Giai đoạn 4 (mục 6.5).

### 3.4 Đề xuất cho các khái niệm riêng của sinh viên và bảng bị ảnh hưởng (chủ dự án chưa quyết, trừ điểm ghi rõ)

| Khái niệm | Hiện có | Khuyến nghị | Lý do |
|---|---|---|---|
| `MSSV`, `Lop`, `Khoa` (khoa/ngành) | `NOT NULL` trên `SinhVien` | **Giữ làm tùy chọn** (NULL được), không đổi tên cột | Khách thuê là sinh viên vẫn nhập. Lưu ý trùng chữ: cột `Khoa` (khoa/ngành) khác với trạng thái "Khóa" (bị khóa), nên đặt giá trị trạng thái rõ ràng (ví dụ `BiKhoa`) và ghi vào bảng thuật ngữ. |
| `DiemRenLuyen` (bảng + 8 SP + 2 controller + 3 trang FE) | Điểm rèn luyện 0-100, trừ điểm theo kỷ luật (DB-24) | **Bỏ hẳn khỏi schema và mã** (không có dữ liệu cũ cần giữ nên không cần bước ẩn rồi xóa): không có bảng/SP/controller/trang FE điểm rèn luyện, `sp_KyLuat_Create` không trừ điểm; chủ dự án chưa quyết (mục 9, câu 1) | Khái niệm chỉ có ở trường học; khách thuê ngoài không có. Giữ `KyLuat` (vi phạm nội quy và phạt tiền) vì áp dụng cho mọi khách. Bỏ cũng loại bỏ DB-24, FE1-04, FE2-10, ADM2-13 (một phần). Phương án giữ như tùy chọn bằng cờ cấu hình `Features:ConductScore` chỉ nên chọn nếu vẫn có khách là sinh viên cần điểm. |
| `DonDangKy` | Đơn xin ở của sinh viên đã có tài khoản; admin duyệt tạo hợp đồng "Chờ duyệt" | **Giữ tên, đổi nghĩa** thành hồ sơ/nguyện vọng ở gắn với khách; luồng duyệt do spec (a)/(b) quyết định (quyết định xếp phòng có giá chốt, dịch vụ). Giả định chung. | Giữ tên giảm phạm vi đổi tên; đổi nghĩa ở Giai đoạn 3-4 |
| `YeuCauChuyenPhong`, `ThongBaoQuaHan`, `KyLuat`, `HopDong`, `HoaDon`, `BienLaiThu` | Gắn với `MaSinhVien` | **Giữ**, chỉ đổi cột khóa ngoại thành `MaKhach` | Áp dụng cho mọi khách |
| `BacGia`, `CauHinhPhi`, `MucPhi` | `BacGia` phẳng theo `Loai`; `MucPhi` có 2 dòng "Phí phòng" (DB-05); `CauHinhPhi` chỉ có `MucToiThieu` | **Đổi nghĩa ở Giai đoạn 4**: `BacGia` trở thành bậc con của biểu giá; `MucPhi` phần giá phòng thay bằng giá chốt theo quyết định xếp phòng (spec (b)); `CauHinhPhi` giữ hoặc gộp vào biểu giá, do spec 03 quyết định | Không đổi tên ở Giai đoạn 2 |
| `TaiKhoan.VaiTro = 'Student'` | CHECK cho phép `Admin`, `Officer`, `Student`, `User` | Baseline mới chỉ có `Admin`, `Officer`, `Tenant`; bỏ `User`; mặc định của `sp_TaiKhoan_Insert` và cột là `Tenant` (sửa DB-34 ở gốc) | Theo giả định chung; không có dữ liệu cũ để UPDATE |
| `TaiKhoan.TenDangNhap` | Sinh viên cũ: = MSSV | **Khách mới: SĐT chuẩn hóa (đã chốt D3, D5)**, email tùy chọn, không OTP; không còn đăng nhập bằng MSSV | Chỉ có khách mới; SĐT chuẩn hóa và duy nhất ngay từ baseline |

---

## 4. Chuyển đổi dữ liệu & quản lý phiên bản schema

**Đã chốt D5:** hệ thống chưa có dữ liệu thật, chỉ phục vụ khách mới. Do đó **không có migration dữ liệu cũ**: không backfill trạng thái khách, không xử lý khách cũ thiếu CCCD, không giữ đăng nhập bằng MSSV, không chuẩn hóa/loại trùng SĐT cũ, không giữ lịch sử hợp đồng/hóa đơn, không chuyển vai trò `Student` sang `Tenant`. Phần còn lại của mục này chỉ gồm việc dựng schema sạch, quản lý phiên bản bằng migrator và các quy tắc sau khi có dữ liệu thật.

### 4.1 Điều kiện và kiểm tra

1. **DB hiện có chỉ là DB phát triển/demo**, được bỏ đi và dựng lại bằng migrator. Việc `Database/CSDL.sql` lệch với file module (DB-10) không còn quan trọng về dữ liệu; chỉ cần chốt file module làm nguồn rồi chuyển thành migration.
2. Chọn **collation** cho DB mới ngay từ đầu (cần xác minh giá trị phù hợp cho tiếng Việt, ví dụ giữ mặc định của máy chủ hoặc `Vietnamese_CI_AS`); mọi literal tiếng Việt dùng tiền tố `N'...'` (CSDL.sql thiếu `N` ở 129 chỗ). Test dùng cùng collation.
3. **Xác nhận trước mốc đóng băng** rằng chưa có dữ liệu thật cần giữ (mục 9, câu 13).

### 4.2 Mốc đóng băng schema và sao lưu

**"Đóng băng database" nghĩa là gì:** từ một thời điểm do chủ dự án chọn, ta ngừng coi cấu trúc DB (bảng, cột, SP) là bản nháp có thể xóa đi dựng lại; từ đó DB chứa dữ liệu thật nên không được xóa, và mọi thay đổi cấu trúc chỉ được thêm bằng script migration mới (không sửa script đã chạy), có sao lưu trước. Trước thời điểm đó, nếu sai thì xóa DB và dựng lại từ đầu bằng migrator, không mất gì vì chưa có dữ liệu thật.

| Giai đoạn | Cách làm |
|---|---|
| Trước mốc đóng băng (Giai đoạn 0 đến 4, phát triển) | DB bỏ và dựng lại tự do bằng `KTX-Migrator`; các file migration được sửa trực tiếp |
| **Tại mốc đóng băng** | Gộp (squash) thành một `0001_baseline.sql` sạch, gắn thẻ phiên bản trong git; dựng DB thật bằng baseline này |
| Sau mốc đóng băng | Chỉ thêm migration mới (`0002`, `0003`, ...), chỉ tiến, idempotent; **sao lưu trước mỗi lần chạy** |

```sql
-- Sau mốc đóng băng: chạy trước mỗi migration; đường dẫn lấy từ biến sqlcmd, không ghi cứng
BACKUP DATABASE [$(DbName)] TO DISK = N'$(BackupDir)/$(DbName)_pre_$(Version).bak'
  WITH COPY_ONLY, COMPRESSION, CHECKSUM, STATS = 10;
RESTORE VERIFYONLY FROM DISK = N'$(BackupDir)/$(DbName)_pre_$(Version).bak' WITH CHECKSUM;
```

`BackupDir`, `DbName`, `Version` truyền qua biến môi trường/tham số của migrator.

### 4.3 Cấu trúc migration

| Script | Nội dung | Ghi chú |
|---|---|---|
| `0001_baseline.sql` | Schema sạch với tên mới: `KhachThue`, `MaKhach` ở các bảng con (`TaiKhoan`, `HopDong`, `HoaDon`, `KyLuat`, `DonDangKy`, `YeuCauChuyenPhong`, `ThongBaoQuaHan`, và `DiemRenLuyen` chỉ khi chủ dự án giữ), `SoCCCD CHAR(12)` (NULL được chỉ vì D11; SP đăng ký bắt buộc có), UNIQUE/CHECK nền (DB-18), filtered unique cho khóa nghiệp vụ (DB-19), CHECK vai trò `('Admin','Officer','Tenant')` | Viết lại từ `Database/01_Tables.sql`, `02`, `03`; sửa trực tiếp trước mốc đóng băng |
| Thêm trước mốc | Hồ sơ đăng ký QR, SĐT, nhóm Zalo (Giai đoạn 3); dịch vụ, xếp phòng, hóa đơn, biểu giá (Giai đoạn 4) | Có thể là file riêng khi phát triển rồi gộp vào baseline ở mốc đóng băng |
| Sau mốc | Migration idempotent, chỉ tiến | Ví dụ bên dưới |

```sql
-- Mẫu migration sau mốc đóng băng (idempotent, transaction)
SET XACT_ABORT ON;
BEGIN TRAN;
IF COL_LENGTH('dbo.KhachThue','GhiChuNoiBo') IS NULL
    ALTER TABLE dbo.KhachThue ADD GhiChuNoiBo NVARCHAR(500) NULL;
COMMIT;
```

### 4.4 Khách thuê, CCCD và dữ liệu QR trong schema mới

- `KhachThue.SoCCCD CHAR(12)` **NULL được chỉ vì D11** (khách tự xóa CCCD, mục 4.4 bên dưới); SP đăng ký bắt buộc có giá trị và CHECK/SP chặn tạo khách mới thiếu CCCD; filtered unique index `WHERE SoCCCD IS NOT NULL AND IsDeleted = 0`. Không có khách "dữ liệu cũ", không có cột `NguonTao = 'DuLieuCu'`, không có ngoại lệ thiếu CCCD.
- **Chỉ có một đường tạo khách: quét hoặc tải ảnh QR (D6).** Không có nhập tay số CCCD, kể cả nhân viên tại quầy; gỡ endpoint và biểu mẫu "tạo sinh viên/khách" thủ công (`POST` của `StudentsController` ở Admin, form tạo ở `Students.tsx`, request "Create Student" ở Postman). Tài khoản Admin/Officer vẫn do Admin tạo ở màn hình người dùng (không có CCCD).
- **Lưu dữ liệu từ QR (D8):** **không lưu ảnh QR**; lưu **chuỗi raw giải mã từ QR** và **các trường đã tách** (số CCCD, họ tên, ngày sinh, giới tính, địa chỉ, ngày cấp, số CMND cũ nếu có). Chuỗi raw và dữ liệu tách đều là dữ liệu cá nhân nhạy cảm (xem R3, R26).
- `MSSV`, `Lop`, `Khoa` giữ làm cột tùy chọn (NULL được) trên `KhachThue`; không còn bắt buộc.
- Trạng thái vòng đời theo giả định chung: `ChoXacMinh`, `DaXacMinh`, `DangO`, `DaTraPhong`, `TuChoi`, `Khoa` (đặt giá trị rõ ràng, tránh nhầm với cột khoa/ngành); do spec (a) chốt tên cuối.
- **Lịch sử quét CCCD (D10):** mỗi lần khách đăng ký thành công thì ghi thêm một dòng vào bảng chỉ-thêm kiểu `LichSuQuetCCCD` (khóa, `MaKhach`, `SoCCCD`, `ChuoiRaw`, các trường đã tách, `NgayDangKy`); **không bao giờ xóa dòng** (D10; khách chỉ được làm rỗng nội dung CCCD theo D11). Không có SP sửa/xóa nào khác; service chỉ được `INSERT` và `SELECT` (tài khoản DB bị `DENY UPDATE, DELETE` trên bảng; có thể thêm trigger chặn `UPDATE/DELETE`); không áp quy ước xóa mềm `IsDeleted` cho bảng này; kể cả khi khách bị xóa mềm hoặc `TuChoi`, lịch sử vẫn giữ. Bản dùng hằng ngày là các trường tách trên `KhachThue`; chuỗi raw chỉ nằm ở bảng lịch sử (cả hai về NULL khi khách xóa, D11). **Ngoại lệ D11 (khách tự xóa CCCD):** chỉ một SP riêng (ví dụ `sp_KhachThue_XoaCCCD`) được đặt `NULL` cho chuỗi raw và các trường tách ở `LichSuQuetCCCD` (các dòng của chính khách) và `SoCCCD`, họ tên/ngày sinh/giới tính/địa chỉ/ngày cấp tách từ QR ở `KhachThue` (cột nào là dữ liệu CCCD do spec (a) chốt; họ tên dùng làm tên hiển thị trên hợp đồng/hóa đơn cần quyết định giữ hay không, xem câu 14); ghi `NgayXoaCCCD`; **không `DELETE` dòng nào**. Tài khoản ứng dụng vẫn bị `DENY UPDATE, DELETE` trên bảng; SP chạy với quyền cao hơn bằng ký module (certificate) hoặc `EXECUTE AS OWNER` (**cần xác minh cách làm hoạt động với `DENY` và với quyền tài khoản dịch vụ của SQL Express**). SP chỉ nhận mã khách lấy từ JWT của chính người gọi, không nhận tham số mã khách; yêu cầu nhập lại mật khẩu; ghi nhật ký sự kiện (thời điểm, mã khách, kết quả), **không chứa CCCD**. Nhân viên không có endpoint hay SP xóa/sửa dữ liệu này. **Điều kiện (D12):** SP từ chối nếu khách còn hợp đồng hiệu lực, đang ở, hoặc có hồ sơ/yêu cầu thuê chờ duyệt. **Xóa CCCD = xóa tài khoản (D14):** cùng giao dịch, SP vô hiệu hóa `TaiKhoan` (đặt `IsDeleted = 1`, đặt `TenDangNhap`/SĐT về dạng giải phóng hoặc để index duy nhất loại trừ dòng đã xóa) và tăng `TokenVersion` để mọi JWT/phiên cũ bị từ chối ở lần gọi kế (cơ chế ở 4.5, P1-C); trạng thái khách chuyển sang trạng thái kiểu `DaXoaCCCD`; filtered unique của SĐT, email và CCCD đều loại trừ dòng đã xóa, nhờ đó cùng SĐT/CCCD đăng ký mới được. **Snapshot lịch sử hợp đồng (D15):** hợp đồng lưu bản chụp `HoTenKhach`, `SDTKhach`, `DiaChiKhach` (cột trên `HopDong`, ghi lúc lập/kích hoạt hợp đồng, không sửa theo hồ sơ khách sau đó; **không có số CCCD**); hóa đơn và biên lai lấy họ tên/SĐT/địa chỉ từ hợp đồng (snapshot) khi hiển thị/in, **không join sang `KhachThue`/`TaiKhoan`**, nên xóa CCCD, đổi SĐT hoặc xóa tài khoản không làm đổi hay mất chúng; quy ước tương tự cho `HoaDon`, `BienLaiThu` nếu cần chụp riêng theo spec (b). Hợp đồng, hóa đơn, biên lai giữ nguyên (khóa ngoại `MaKhach`) và chỉ nhân viên xem được; khách đã xóa không đăng nhập nên không xem. Rủi ro pháp lý còn lại: R27.
- Bảo vệ chuỗi raw CCCD: ghi vào bảng lịch sử, quyền đọc chỉ Admin, che số khi hiển thị cho vai trò thấp, mã hóa cột (ví dụ Always Encrypted hoặc `ENCRYPTBYKEY`) hoặc mã hóa đĩa kèm mã hóa bản sao lưu; **TDE không có ở SQL Server Express (cần xác minh phiên bản đang dùng)**.
- SĐT là tên đăng nhập của khách (D3): lưu dạng chuẩn hóa, filtered unique `WHERE IsDeleted = 0`; email tùy chọn, filtered unique khi có giá trị. Không có dữ liệu SĐT cũ cần chuẩn hóa hay loại trùng.

### 4.5 Vai trò và JWT

- CHECK vai trò ngay từ baseline chỉ gồm `Admin`, `Officer`, `Tenant`; **không cần UPDATE `Student` thành `Tenant`** và không có bước `Student`/`User` song song.
- JWT: không có token thật cần xử lý cho việc đổi vai trò. Vẫn **xoay JWT secret** ở Giai đoạn 0 (ADM1-02/GW-02) vì bí mật cũ đã nằm trong repo; token cũ tự mất hiệu lực do secret đổi.
- Để về sau thu hồi được token (ADM1-03): thêm cột `TaiKhoan.TokenVersion` và claim `ver` ngay trong baseline (rẻ khi chưa có dữ liệu), hoặc rút ngắn thời hạn token (30-60 phút) kèm refresh token.

### 4.6 Seed (thay cho backfill)

| Loại | Nội dung | Môi trường |
|---|---|---|
| `Seed/Reference` | Hai biểu giá mặc định (điện, nước) với các bậc đúng quy ước ranh giới và biểu giá gán cho phòng mẫu; danh mục dịch vụ cơ bản; trạng thái/cấu hình cần thiết (chỉ là **seed**, không phải backfill dữ liệu cũ) | Mọi môi trường, idempotent (`MERGE`/`IF NOT EXISTS`) |
| `Seed/Demo` | Tòa nhà, phòng, giường mẫu, vài khách mẫu với CCCD/SĐT **tổng hợp** (không dùng thông tin thật), một biểu giá miễn 400 số điện đầu | Chỉ dev/test |
| Tài khoản quản trị đầu tiên | Tạo qua biến môi trường (mật khẩu ban đầu không nằm trong mã/comment/`PRINT`), buộc đổi mật khẩu ở lần đăng nhập đầu | Mọi môi trường |

Seed không ghi đè mật khẩu và không "khôi phục" bản ghi đã xóa mềm (DB-09, DB-27).

### 4.7 Rollback

| Giai đoạn | Cách |
|---|---|
| Trước mốc đóng băng | Bỏ DB và dựng lại; không cần script đảo ngược |
| Sau mốc đóng băng | Khôi phục bản sao lưu trước migration (đã `VERIFYONLY`); migration rủi ro cao có kèm script đảo ngược viết sẵn và đã thử trên bản sao |

### 4.8 Quản lý phiên bản schema: khuyến nghị DbUp (vẫn cần sau mốc đóng băng và cho test)

**So sánh:**

| | Bảng `SchemaVersion` tự quản + script PowerShell/sqlcmd | **DbUp (khuyến nghị)** |
|---|---|---|
| Công sức dựng | Thấp ban đầu, tự viết runner, băm nội dung, khóa chạy song song | Rất thấp: NuGet, vài dòng cấu hình |
| Phù hợp ADO.NET + SP | Tốt | Tốt: chạy `.sql` thuần, không ORM; hỗ trợ script chạy mỗi lần (`RunAlways`) cho SP `CREATE OR ALTER` |
| Dùng được trong test (Testcontainers) | Phải tự nối | Gọi trực tiếp thư viện, test dùng đúng migrator như môi trường thật |
| Xử lý `GO`, transaction mỗi script | Tự lo | Có sẵn |
| Rủi ro | Bug runner tự viết | Phụ thuộc thư viện (nhỏ, ổn định) |

Khuyến nghị (chờ chủ dự án quyết): **DbUp trong project console `KTX-Migrator`** (ngoài ba service, thư mục riêng):

```
KTX-Migrator/                  # project console (.NET 8), mã sở hữu bởi gói P0-E
Database/
  Migrations/                  # script có phiên bản, chạy đúng một lần, theo thứ tự tên file
    0001_baseline.sql
    ...
  Procedures/                  # toàn bộ SP (CREATE OR ALTER), chạy lại mỗi lần sau Migrations
  Seed/
    Reference/                 # dữ liệu tham chiếu dùng cho mọi môi trường (idempotent)
    Demo/                      # dữ liệu mẫu, chỉ môi trường dev/test
```

- Journal: bảng `dbo.SchemaVersions` do DbUp tạo; không cần bảng thứ hai.
- Chuỗi kết nối, tên DB, thư mục sao lưu: biến môi trường (`KTX_CONNECTION`, ...), không ghi cứng.
- Không cần lệnh "baseline cho DB đang chạy": DB đầu tiên được dựng từ trống.
- Chạy migrator trước khi khởi động service (script triển khai); **không** chạy tự động khi service khởi động ở môi trường thật.

### 4.9 Xử lý `Database/CSDL.sql` và `Database/00_Master.sql`

- **Bỏ `Database/CSDL.sql`**: lưu trữ ngoài đường build, xóa sau khi migrator đạt kiểm thử (mục 7). Lý do: lệch module (15 SP khác logic, 26 SP khác tiền tố `N`, thiếu 3 SP, DB-10).
- Nếu muốn có một file schema tham chiếu để đọc: để migrator/CI **sinh** `docs/schema/schema-snapshot.sql` từ DB trống đã chạy xong migration (`mssql-scripter` hoặc SMO); không sửa tay, không dùng để dựng DB.
- **`Database/00_Master.sql`**: bỏ (thay bằng migrator; xem gói P0-F về đường dẫn `:r`).
- `Database/BAO_CAO_DATABASE_CHI_TIET.txt`: xóa (đã có `docs/audit/01-database.md`).
- Chuẩn hóa SP về `CREATE OR ALTER` (file `10` đang dùng `DROP`+`CREATE`, DB-35).

---

## 5. Phân loại lỗi audit (i)/(ii)/(iii)

Chỉ tính các phát hiện **Nghiêm trọng** và **Cao** trong 6 báo cáo (83 mục): `DB-01..18` (18), `ADM1-01..12` (12), `ADM2-01..13` (13), `GW-01..03` và `USR-01..06` (9), `FE1-01..16` (16), `FE2-01..15` (15). Mỗi ID thuộc đúng một nhóm. Nhiều ID là cùng một lỗi nhìn từ các lớp khác nhau (ví dụ ADM1-01 = GW-01 = FE2-04); các ID trùng lỗi được ghi chung.

Tổng: **(i) 33, (ii) 27, (iii) 23**.

### 5.1 (i) Phải sửa TRƯỚC khi làm thay đổi lớn: 33 mục

| Nhóm | ID | Lý do là nền |
|---|---|---|
| Đóng đăng ký mở | ADM1-01, GW-01, FE2-04 | Đang public Internet, ai cũng tạo được Admin. Đăng ký công khai mới (Giai đoạn 3) sẽ thay endpoint này, nhưng phải **đóng ngay** |
| Bí mật/JWT | ADM1-02, GW-02, DB-09 | Secret trong repo; mật khẩu seed lộ trong comment/`GhiChu`/`PRINT`; xoay khóa cũng là cách vô hiệu JWT cũ (mục 4.5) |
| Xác thực ở Gateway/khóa tài khoản | GW-03, ADM1-03, USR-03, FE2-15 | Luồng `ChoXacMinh/TuChoi/Khoa` của mô hình mới dựa vào việc chặn đăng nhập theo trạng thái |
| Lỗi/rò rỉ thông tin | ADM1-11, ADM2-12 | Trả `ex.Message` ra Internet; luồng nghiệp vụ mới cần ánh xạ lỗi nghiệp vụ thành 400/409 |
| NOCOUNT/`rowsAffected` | ADM1-04, ADM2-04, USR-02 | Mọi thao tác Update/Delete mới (khóa, duyệt, từ chối) sẽ trả sai nếu không sửa quy ước |
| Cấp giường/trạng thái phòng | DB-04, DB-11, DB-12, ADM1-10, DB-01, ADM2-01, DB-18 | Việc xếp phòng của spec (b) xây trên các nguyên thủy này: khóa trong transaction, filtered unique index giường/hợp đồng, trạng thái phòng tính lại, hợp đồng không nhận `@TrangThai` tùy ý, duyệt chuyển phòng đúng |
| Mật khẩu | ADM1-12 (nhánh mật khẩu thuần ở đăng nhập), USR-01, FE2-01, FE1-09, FE2-14 | Internet: bỏ so sánh mật khẩu thuần sau khi migrate; đổi mật khẩu phải chạy được; bỏ reset cố định `123456`; bỏ nút đăng nhập demo (có trong bundle production) |
| Hợp đồng dữ liệu FE↔BE, cache | FE1-12, FE1-13, FE1-07 | `toCamelCase`/DataTable sai làm hỏng mọi trang mới; cache react-query không xóa khi đăng xuất làm lộ dữ liệu người trước (đặc biệt nhạy cảm với CCCD) |
| Toolchain FE | FE1-15, FE1-16 | Không có `tsc`/lint/build đúng thì không có lưới an toàn khi đổi tên hàng loạt |
| Quản lý schema | DB-10 | Phải chốt một nguồn schema trước khi migration có phiên bản |

### 5.2 (ii) Sẽ bị thay thế bởi thiết kế mới, không sửa riêng: 27 mục

| ID | Bị thay bởi |
|---|---|
| DB-08 (`sp_SinhVien_Create` mật khẩu = MSSV), ADM1-06 (sửa sinh viên xóa ảnh, đặt lại trạng thái), DB-17 (phần xóa sinh viên không khóa tài khoản) | Vòng đời khách và tạo tài khoản mới (spec (a)); phần tòa/phòng của xóa mềm thuộc ADM2-11 (nhóm iii) |
| DB-14, ADM2-02 (duyệt đơn đăng ký tạo hợp đồng sai) | Luồng duyệt xếp phòng mới (spec (b)) |
| DB-03, ADM2-03, ADM1-09 (hóa đơn tháng tính điện nước cả phòng cho từng người, giá phòng) | Thiết kế hóa đơn/dịch vụ mới (spec (b)) và hàm tính theo biểu giá của phòng (spec 03). Trong lúc chờ: tắt endpoint sinh hóa đơn hàng loạt (cờ cấu hình) nếu hệ thống đã có người dùng thật |
| DB-05, ADM2-08 (giá phòng lấy từ `MucPhi` hai dòng "Phí phòng") | Giá chốt trong quyết định xếp phòng |
| DB-06, ADM2-06 (hóa đơn phạt trùng tháng) | Cột loại hóa đơn trong thiết kế hóa đơn mới |
| **DB-07, ADM2-07 (bậc giá lệch 1 đơn vị, `DenSo - TuSo + 1`), FE1-05 (trang Bậc giá lệch tên trường `maBacGia/tuKwh/denKwh/giaDonVi` với `MaBac/TuSo/DenSo/DonGia`)** | **Biểu giá điện nước nhiều bậc (spec 03)**: quy ước ranh giới bậc, bậc 0 đồng, gán theo phòng, hiệu lực theo thời gian định nghĩa lại; sửa riêng sẽ bị bỏ đi. (Chuyển từ nhóm (iii) sang (ii) sau khi có yêu cầu mới.) |
| USR-04, USR-06, FE2-09 (đơn đăng ký của sinh viên: trùng đơn, tên trường lệch) | Hồ sơ đăng ký của khách |
| FE1-01, FE2-03, FE2-05 (duyệt/từ chối đơn: lệch body, `maDangKy`) | Màn hình duyệt mới (chọn phòng, giá, dịch vụ) |
| FE1-08 (tạo người dùng qua `POST /auth/users` không tồn tại) | Nhân viên tạo/duyệt tài khoản theo luồng mới |
| FE2-02 (dashboard sinh viên gọi `/user/api/home` rỗng), FE2-08 (trang phòng), FE2-13 (hồ sơ sinh viên) | Giao diện khách thuê mới (hồ sơ CCCD, giá chốt, dịch vụ, biểu giá áp dụng) |
| FE1-04, FE2-10 (điểm rèn luyện) | Bỏ khỏi luồng (mục 3.4); nếu giữ thì chuyển sang nhóm (iii) |

### 5.3 (iii) Độc lập, sửa lúc nào cũng được: 23 mục

Gợi ý thời điểm để khỏi dồn:

| ID | Gợi ý |
|---|---|
| DB-02, ADM2-05 (kỷ luật trả sai mã), ADM1-05 (chi tiết hóa đơn thiếu `@MaHoaDon`) | Giai đoạn 1, gói cuối |
| DB-13, ADM1-07, ADM1-08 (biên lai/hóa đơn: số tiền âm, vượt, không tính lại trạng thái, client gửi `TongTien`) | **Trước Giai đoạn 4** (E2E thanh toán cần đúng) |
| DB-15 (báo cáo công nợ), DB-16 (không có job quá hạn/hết hạn) | Giai đoạn 4 (sau khi cấu trúc hóa đơn mới ổn định) |
| ADM2-09 (Officer sửa/xóa mọi thứ), ADM2-10 (chỉ số điện nước không kiểm: nay còn phải khớp biểu giá theo kỳ), ADM2-11 (xóa mềm tòa/phòng/giường), ADM2-13 (kỷ luật không transaction) | Giai đoạn 4, cùng ma trận quyền mới |
| USR-05 (yêu cầu chuyển phòng) | Giai đoạn 4 |
| FE1-02, FE1-03, FE1-06, FE1-10, FE1-11, FE1-14 (form Phòng làm mất dữ liệu: sửa cùng lúc thêm chọn biểu giá), FE2-06, FE2-07, FE2-11, FE2-12 (lệch tên trường/ý nghĩa ở trang biên lai, chỉ số, cấu hình phí, báo cáo, phòng, hợp đồng, thanh toán, điện nước officer, chuyển phòng) | Gốc rễ (lệch hợp đồng FE↔BE) xử lý một lần ở gói P1-G (sinh type từ OpenAPI); sửa từng trang theo sau, ưu tiên các trang nằm trên luồng E2E |

---

## 6. Lộ trình giai đoạn 0-5 + gói việc song song (file sở hữu)

### 6.0 Nguyên tắc chung

- Mỗi giai đoạn kết thúc ở trạng thái **chạy được và kiểm thử được**; không bắt đầu giai đoạn sau khi tiêu chí hoàn thành của giai đoạn trước chưa đạt.
- **Mỗi gói sở hữu một tập file/thư mục; không gói nào sửa file của gói khác trong cùng giai đoạn.** Nếu hai gói cần cùng một file, gộp thành một gói hoặc chạy tuần tự (ghi "sau").
- Thêm một thư viện dùng chung **`KTX-Common`** (class library, không phải service thứ tư) chứa: cấu hình JWT chung, middleware lỗi toàn cục, ánh xạ `SqlException` sang HTTP, ForwardedHeaders, rate limit, kiểm Turnstile, helper đọc `SqlDataReader`. Mục đích: loại bỏ trùng lặp giữa Admin và NguoiDung và để ba `Program.cs` chỉ gọi vài dòng.
- Ước lượng công sức: S (dưới nửa ngày), M (nửa đến 1,5 ngày), L (nhiều ngày), theo một agent làm việc; số liệu thô, chưa đo.
- Các phần phụ thuộc spec khác ghi "theo spec (a)/(b)/03".

### 6.1 Giai đoạn 0: an toàn và nền tảng

**Mục tiêu:** dọn repo, đưa bí mật ra ngoài, dựng toolchain, test và migrator, loại đường dẫn cứng, để các giai đoạn sau có lưới an toàn. Chưa đổi hành vi nghiệp vụ.

**Danh sách việc:** (trình tự bắt buộc: P0-B trước `git init`, vì không được để bí mật vào lịch sử git)

| Gói | Việc | File/thư mục sở hữu | Công sức | Phụ thuộc |
|---|---|---|---|---|
| **P0-B Bí mật** | Đưa `JwtSettings:SecretKey` và chuỗi kết nối ra biến môi trường (`JwtSettings__SecretKey`, `ConnectionStrings__KTX`) hoặc user-secrets cho dev; xóa giá trị thật và tên máy khỏi file; xóa fallback secret ở `AuthController.GenerateJwtToken`; sinh key mới ≥ 256 bit; một secret chung hoặc cặp khóa; tạo `appsettings.Example.json` và `.env.example`; cập nhật `Frontend-React/.env.example` | `KTX-Admin/KTX-Admin/appsettings*.json`, `KTX-NguoiDung/KTX-NguoiDung/appsettings*.json`, `KTX-Gateway/KTX-Gateway/appsettings*.json`; đọc thêm (sửa nhỏ) phần JWT của 3 `Program.cs` | S | không |
| **P0-A Repo vệ sinh** (sau P0-B) | `git init` ở gốc dự án; `.gitignore` gốc (đã có mẫu Visual Studio; thêm `.env`, `appsettings.*.local.json`, `.vite/`, `*.exe`, thư mục nginx, `Frontend-React/*.log`); xóa **`Frontend-React/nginx-1.30.9/` (7,5 MB, chứa `nginx.exe`)**, `Frontend-React/.vite/`, `build_log.txt`, `lint_log.txt`, `lint.json`, `eslint_report.json` (0 byte), `.eslintrc.cjs` hoặc `eslint.config.js` (giữ một); dọn `findings.md`, `progress.md`, `task_plan.md` ở gốc (đã lỗi thời, chứa đường dẫn cứng) vào `docs/` hoặc xóa; quyết định số phận `.cursor/`, `.kiro/`, `.claude/`, `.vscode/`; commit đầu tiên chỉ sau khi P0-B xong | File cấp gốc dự án, `Frontend-React/` (chỉ file rác ở gốc thư mục, không đụng `src/`, `package.json`) | S | P0-B |
| **P0-C Toolchain FE** | Thêm `typescript`, `@types/node`, `typescript-eslint`, `@eslint/js`, `globals` vào devDependencies; sửa script `lint` (bỏ `--ext`), `build = tsc -b && vite build`; sửa các lỗi `noUnusedLocals`/strict hiện có (FE1-16: Modal, Beds, Rooms, Students, Buildings, ChangeRequests, DisciplineScores, Violations, MeterReadings, ...); thêm Vitest + React Testing Library + MSW (cấu hình, một test mẫu); scripts `test`, `typecheck`; `vite.config.ts` đọc target proxy từ biến môi trường | `Frontend-React/package.json`, `package-lock.json`, `eslint.config.js`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, **và toàn bộ `Frontend-React/src/` trong giai đoạn này** (để sửa lỗi tsc); các gói FE khác chạy **sau** P0-C | M | P0-A |
| **P0-D Test khung .NET** | Tạo `tests/KTX.Tests.Sql` (fixture Testcontainers SQL Server), `tests/KTX.Tests.Api` (xUnit + `WebApplicationFactory`; cần `public partial class Program` ở cả 2 service, **việc sửa dòng này thuộc P1-C/P1-E, ở đây chỉ dựng khung và test khói chạy trên DB trống**) | `tests/` (thư mục mới) | M | P0-E |
| **P0-E Migrator + baseline** | Tạo `KTX-Migrator/` (DbUp), cấu trúc `Database/Migrations`, `Database/Procedures`, `Database/Seed/{Reference,Demo}`; chuyển SP từ `Database/StoredProcedures` thành `Database/Procedures` (giữ nội dung, `git mv`); `0001_baseline.sql` (còn sửa được cho tới mốc đóng băng schema, mục 4.2); script sao lưu (dùng sau mốc đóng băng); xóa `Database/CSDL.sql`, `Database/BAO_CAO_DATABASE_CHI_TIET.txt`, `Database/00_Master.sql`; seed không còn ghi đè mật khẩu và bỏ mật khẩu khỏi comment/`GhiChu`/`PRINT` (DB-09, DB-27 phần cơ bản) | `KTX-Migrator/`, **toàn bộ `Database/`** | L | P0-A |
| **P0-F Loại đường dẫn cứng** | Rà soát và loại mọi đường dẫn cứng trong mã/cấu hình: (1) `Database/00_Master.sql` dùng 17 lệnh `:r "StoredProcedures\..."` kiểu Windows (được thay bằng migrator ở P0-E; nếu chưa kịp, dùng `sqlcmd` với biến và dấu `/`, chạy từ thư mục `Database/`); (2) `localhost:8000/8001/8002` cứng ở `KTX-Gateway/KTX-Gateway/ocelot.json` (3 chỗ), `Properties/launchSettings.json` (3 service), `Frontend-React/vite.config.ts` (3 chỗ), `Frontend-React/src/utils/constants.ts`, `Frontend-React/.env.example`, `Postman/QuanLyKTX.postman_environment.json`, tài liệu README (đổi sang biến/placeholder); (3) tên máy cục bộ (`Data Source=<tên máy>\SQLEXPRESS`) trong chuỗi kết nối của Admin và NguoiDung (đi cùng P0-B); (4) đường dẫn tuyệt đối kiểu ổ đĩa của máy cũ trong `task_plan.md`, `findings.md`, `progress.md`, `.kiro/specs/...`; (5) quét lại bằng grep các mẫu `[A-Za-z]:\\`, `localhost:`, `127.0.0.1`, tên máy. Quy tắc: cấu hình đi qua biến môi trường hoặc đường dẫn tương đối tính từ gốc dự án; địa chỉ downstream của Ocelot lấy từ biến (sinh `ocelot.json` từ mẫu khi triển khai hoặc ghi đè bằng cấu hình/biến môi trường); frontend dùng base URL tương đối (`/admin/api`, ...) | `KTX-Gateway/KTX-Gateway/ocelot.json`, `**/Properties/launchSettings.json`, `Frontend-React/src/utils/constants.ts` và `Frontend-React/.env.example` (P0-C đã xong khi gói này chạy), `Postman/*.json`, các README/tài liệu cũ ở gốc | S-M | P0-B, P0-C |
| **P0-G Tài liệu quy tắc agent** | `AGENTS.md`/`CLAUDE.md` ở gốc: quy ước đặt tên, bảng sở hữu file theo gói, lệnh build/test, cấm đường dẫn tuyệt đối; thuật ngữ (Khách thuê, Tenant, SoCCCD, trạng thái, Biểu giá, Bậc giá) và ADR cho quyết định đổi tên/kiến trúc. Nếu dự án đã có file thuật ngữ ở gốc thì cập nhật file đó, không tạo bản thứ hai | `AGENTS.md`, file thuật ngữ hiện có (hoặc `docs/GLOSSARY.md`), `docs/adr/` | S | không |

**Tiêu chí hoàn thành:**
- `git status` sạch, repo không chứa `nginx.exe`, log, `.vite`; grep secret (`SecretKey`, mật khẩu seed) không còn giá trị thật trong file được theo dõi.
- Dựng DB trống từ `KTX-Migrator` ra đúng schema hiện tại; chạy lần hai không đổi gì; `Database/CSDL.sql` đã rời khỏi đường dẫn chạy.
- `npm run typecheck`, `npm run lint`, `npm run build`, `npm test` chạy được (có thể còn cảnh báo, không còn lỗi).
- `dotnet build` ba service + `dotnet test` (khung) xanh.
- Grep đường dẫn cứng trả 0 ngoài danh sách cho phép; ba service khởi động với cấu hình chỉ từ biến môi trường.

### 6.2 Giai đoạn 1: sửa lỗi nền

**Mục tiêu:** hệ thống hiện tại an toàn hơn và đúng hơn trước khi đổi mô hình; hạ tầng lỗi/xác thực dùng chung.

| Gói | Việc (ID audit) | File sở hữu | Công sức | Phụ thuộc |
|---|---|---|---|---|
| **P1-A DB nền** | NOCOUNT: các SP Update/Delete trả `@@ROWCOUNT` (ADM1-04, ADM2-04, USR-02, DB-29 phần liên quan); cấp giường trong transaction với `UPDLOCK` + filtered unique index `HopDong(MaGiuong)` hoạt động (DB-04); trạng thái phòng tính lại (DB-11); `sp_HopDong_Create/Update` không nhận `@TrangThai` tùy ý (DB-12, ADM1-10); duyệt chuyển phòng đúng và có transaction (DB-01, ADM2-01); UNIQUE/CHECK nền (DB-18); sửa nhẹ (iii): DB-02, ADM1-05 phần SP | `Database/Procedures/**` (hoặc `StoredProcedures` nếu P0-E chưa chuyển), `Database/Migrations/0002_*` | L | P0-E |
| **P1-B KTX-Common + lỗi toàn cục** | Class library `KTX-Common`: JWT chung (đọc từ cấu hình, kiểm `TrangThai`), middleware lỗi toàn cục (log + thông báo chung, ánh xạ `SqlException.Number` 2601/2627/50000 sang 409/400) (ADM1-11, ADM2-12), phản hồi chuẩn `{ success, data, message }`, `OnForbidden` | `KTX-Common/` (thư mục mới) | M | P0-B |
| **P1-C Admin: xác thực** | Đóng `register` (xóa hoặc `[Authorize(Roles="Admin")]` + whitelist vai trò) (ADM1-01); chặn đăng nhập khi `TrangThai = 0`, khóa tạm bằng `SoLanDangNhapSai`/`NgayKhoa`, băm giả khi không thấy tên (ADM1-03, ADM1-36); bỏ nhánh mật khẩu thuần (ADM1-12) kèm script migrate; đổi mật khẩu DTO khớp FE (USR-01, FE2-01 phía Admin); `public partial class Program`; nối `KTX-Common`; claim | `KTX-Admin/KTX-Admin/Controllers/AuthController.cs`, `KTX-Admin/KTX-Admin/Program.cs`, `KTX-Admin/KTX-Admin/Models/TaiKhoan.cs` | M | P1-B |
| **P1-D Admin: controller còn lại** | Dùng `rowsAffected` mới (kết quả `Affected`), bỏ `catch` trả `ex.Message`, đồng nhất response, sửa `PUT /bills/{id}/details/{id}` (ADM1-05), nối `KTX-Common` | `KTX-Admin/KTX-Admin/Controllers/*` **trừ `AuthController.cs`**, `KTX-Admin/KTX-Admin/Models/**` trừ `TaiKhoan.cs`, `KTX-Admin/KTX-Admin/Services/**` | M-L | P1-A, P1-B |
| **P1-E NguoiDung** | `rowsAffected` đổi mật khẩu, kiểm `TrangThai` (USR-02, USR-03), DTO đổi mật khẩu (USR-01), `public partial class Program`, nối `KTX-Common`, `[Authorize]` cho `HomeController` | `KTX-NguoiDung/KTX-NguoiDung/**` | M | P1-A, P1-B |
| **P1-F Gateway** | `AuthenticationOptions` cho từng route (route xác thực công khai tách riêng, còn lại cần token) (GW-03); route `/auth/register` không còn; thêm rate limit (Ocelot `RateLimitOptions`) cho `/auth/login`; tắt Swagger ngoài Development; cấu hình qua biến môi trường | `KTX-Gateway/KTX-Gateway/**` | S-M | P0-B, P0-F |
| **P1-G FE nền** | `queryClient.clear()` khi đăng xuất/401 và khóa query theo user (FE1-07); sửa `toCamelCase` và `DataTable.render` (FE1-12, FE1-13); đổi mật khẩu gửi `oldPassword/newPassword` (FE2-01 phía FE); bỏ nút đăng nhập demo và reset `123456` (FE2-14, FE1-09); **sinh type từ OpenAPI** (`openapi-typescript` từ swagger của Admin và NguoiDung) thành `Frontend-React/src/types/api.generated.ts` và kiểm lệch ở CI, là gốc rễ của họ lỗi lệch hợp đồng | `Frontend-React/src/api/**`, `contexts/**`, `components/**`, `hooks/**`, `types/**`, `pages/auth/**`, `pages/admin/Users.tsx` (các trang còn lại do gói của giai đoạn sau sở hữu) | M-L | P0-C, P1-C |
| **P1-H Test nền** | Test SP (cấp giường song song, rowsAffected, ràng buộc); test API ma trận quyền (mọi endpoint không `AllowAnonymous` phải yêu cầu token; `register` bị đóng); test FE (apiClient, ProtectedRoute, xóa cache) | `tests/**`, `Frontend-React/src/**/*.test.ts(x)` (file test mới) | M | P1-A, P1-C, P1-E, P1-G |

**Tiêu chí hoàn thành:** các phát hiện nhóm (i) mục 5.1 có test hồi quy xanh; không thể tạo tài khoản Admin bằng API công khai (kiểm bằng test); tài khoản `TrangThai = 0` đăng nhập bị từ chối; hai yêu cầu song song cấp cùng một giường chỉ thành công một; xóa id không tồn tại trả 404; JWT secret không còn trong repo; build/test/lint đều xanh. Triển khai được lên môi trường thử.

### 6.3 Giai đoạn 2: đổi mô hình người thuê (dựng lại schema sạch, đổi tên mã nguồn)

**Mục tiêu:** toàn hệ thống dùng `KhachThue`/`MaKhach`/`Tenant`/`SoCCCD`. Theo D5 (chưa có dữ liệu thật) **không có migration dữ liệu**: schema được dựng lại sạch với tên mới (phương án D, khuyến nghị ở mục 3.3); phần việc chính là đổi tên cơ học mã nguồn và gỡ chức năng nhập tay CCCD (D6). Chưa có đăng ký công khai.

| Gói | Việc | File sở hữu | Công sức | Phụ thuộc |
|---|---|---|---|---|
| **P2-A DB dựng lại schema sạch** | Viết lại `0001_baseline.sql` với tên mới (`KhachThue`, `MaKhach`, `SoCCCD` (NULL được chỉ vì D11), trường chuỗi raw QR và các trường tách, `MSSV/Lop/Khoa` tùy chọn, **cột snapshot trên `HopDong` (`HoTenKhach`, `SDTKhach`, `DiaChiKhach`, không có CCCD; D15)**, CHECK vai trò `Admin/Officer/Tenant`, UNIQUE/CHECK nền); đổi tên và viết lại SP theo `MaKhach`; bỏ `sp_SinhVien_Create`, `AdminDefault`, `OfficerDefault` và `DiemRenLuyen` (khuyến nghị, chờ chủ dự án quyết, mục 9 câu 1); seed `Reference` và `Demo` idempotent (CCCD/SĐT tổng hợp); không backfill, không `sp_rename` | **toàn bộ `Database/`** (một gói duy nhất, vì đổi tên chạm gần như mọi file SP) | M-L | Giai đoạn 1; mô hình bảng theo spec (a) |
| **P2-B Admin rename** | Đổi tên cơ học `MaSinhVien`, `MSSV`, `Student`, route `students` thành `tenants` (không alias), model `KhachThue`, thêm `SoCCCD`, DTO; claim JWT; **gỡ endpoint tạo khách thủ công (D6)** | `KTX-Admin/KTX-Admin/**` (sở hữu toàn bộ; có thể chia theo nhóm file rời nhau nếu cần song song: (B1) `Controllers/{Students→Tenants,Auth,Contracts,Bills,Receipts,Overdue,Reports}.cs`, `Models/**`, `Services/**`; (B2) `Controllers/{ChangeRequests,DisciplineScores,Registration,Violations}.cs`) | M | P2-A |
| **P2-C NguoiDung rename** | `[Authorize(Roles = "Tenant")]`, bỏ `vaiTro != "Student"` thành `"Tenant"`, route `tenants`, DTO, `SoCCCD` ở hồ sơ | `KTX-NguoiDung/KTX-NguoiDung/**` | M | P2-A |
| **P2-D FE rename: lõi + khách thuê** | `pages/student` thành `pages/tenant`, `StudentLayout`, `App.tsx`, `ProtectedRoute`, `constants.ts`, `useStudents` thành `useTenants`, nhãn tiếng Việt "Khách thuê" (không cần redirect `/student`: chưa có người dùng thật); type sinh lại từ OpenAPI | `Frontend-React/src/App.tsx`, `components/layout/**`, `pages/student/**` → `pages/tenant/**`, `hooks/**`, `utils/**`, `types/**`, `api/**` | M | P2-B, P2-C (hợp đồng OpenAPI) |
| **P2-E FE rename: admin + officer** | `pages/admin/Students.tsx` thành `Tenants.tsx` (CCCD, trạng thái, che số; **bỏ biểu mẫu tạo/sửa số CCCD thủ công**), các trang admin/officer đổi tên trường; bỏ trang điểm rèn luyện (khuyến nghị, chờ chủ dự án quyết, mục 9 câu 1) | `Frontend-React/src/pages/admin/**`, `pages/officer/**` | M | P2-D (dùng chung type) |
| **P2-F Postman + tài liệu** | Collection/environment đổi tên (`tenant_*`), bỏ request "Create Student"/`Register Account` mở | `Postman/**`, `docs/**` (trừ `docs/spec`, `docs/audit`) | S | P2-B, P2-C |
| **P2-G Test đổi mô hình** | Test dựng DB từ trống bằng migrator và chạy lần hai không đổi gì (idempotent); gọi thử từng SP (bắt SP còn tên cũ); test vai trò (`Student` không còn tồn tại); test grep không còn `SinhVien`/`Student` | `tests/**` | S-M | P2-A..E |

**Tiêu chí hoàn thành:**
- DB trống dựng xong bằng `KTX-Migrator` không lỗi, seed `Demo` chạy được, chạy lại không đổi gì; ba service khởi động và kết nối được.
- Grep `SinhVien|MaSinhVien|'Student'|/student` trả 0 ngoài `docs/`.
- Đăng nhập bằng tài khoản seed vai trò `Tenant`, `Officer`, `Admin` chạy; không còn endpoint hay biểu mẫu nhập tay số CCCD.
- Postman/FE không gọi route `students`.

### 6.4 Giai đoạn 3: đăng ký công khai (quét QR CCCD, SĐT, nhân viên duyệt)

**Mục tiêu:** khách tự đăng ký tài khoản bằng cách **quét QR CCCD** (không nhập tay các trường CCCD) và khai SĐT (bắt buộc), email (tùy chọn), mật khẩu; nhân viên xác minh SĐT thủ công qua Zalo, đối chiếu và duyệt hoặc từ chối; chưa xếp phòng (việc đó ở giai đoạn 4). **Không dùng OTP**: chống bot bằng Turnstile và giới hạn tần suất. **Quên mật khẩu**: nhân viên đặt lại tại quầy sau khi đối chiếu CCCD. (Đã chốt D2, D3.)

Chi tiết nghiệp vụ do spec (a); bảng dưới là phân gói theo tác động mã và kỹ thuật. Luồng kỹ thuật đề xuất (nghiệp vụ cuối cùng theo spec (a)):

```
Trình duyệt khách ──ảnh QR──► KTX-NguoiDung (/user/api/public/cccd/scan, Turnstile + rate limit)
                                   │  raw bytes + header X-API-Key, multi=false
                                   ▼
                          QR Server API (127.0.0.1:3717, KHÔNG qua tunnel)
                                   │  chuỗi QR
                                   ▼
                          CccdQrParser (C#, 7 trường phân cách |)  ──► scanTicket (ký HMAC, hạn ngắn)
Trình duyệt khách ◄── dữ liệu CCCD CHỈ ĐỌC + scanTicket
Trình duyệt khách ──scanTicket + SĐT + email? + mật khẩu + Turnstile──► /user/api/public/register
                          (server lấy dữ liệu CCCD từ ticket, không nhận trường CCCD từ client)
```

Điểm quan trọng: để "khách không nhập tay CCCD" thực sự được cưỡng chế, **máy chủ chỉ tin dữ liệu CCCD đi qua `scanTicket` do chính nó ký**; endpoint đăng ký không nhận họ tên, số CCCD, ngày sinh, địa chỉ từ body.

Quy tắc phân tích chuỗi QR CCCD (mẫu thật đã được chủ dự án xác nhận: **7 trường phân cách bằng `|`, trường thứ 2 để trống**):

| Trường | Ý nghĩa (đề xuất, cần xác minh với mẫu thật) | Kiểm tra |
|---|---|---|
| 1 | Số CCCD | đúng 12 chữ số |
| 2 | Số CMND cũ | **được phép để trống**; nếu có thì 9 chữ số |
| 3 | Họ và tên | chuẩn hóa Unicode NFC, cắt khoảng trắng, độ dài hợp lý, không ký tự điều khiển |
| 4 | Ngày sinh | định dạng ngày nghiêm ngặt (dự kiến `ddMMyyyy`), hợp lệ về lịch, không ở tương lai |
| 5 | Giới tính | `Nam` hoặc `Nữ` (từ chối giá trị khác) |
| 6 | Địa chỉ | có thể chứa dấu phẩy; không chứa `|` |
| 7 | Ngày cấp | định dạng ngày nghiêm ngặt, không ở tương lai |

Phải tách chuỗi **giữ trường rỗng** (`Split('|')`, không dùng `RemoveEmptyEntries`) vì trường 2 trống; từ chối nếu không đúng 7 trường. Test dùng **dữ liệu tổng hợp**, tuyệt đối không đưa số CCCD thật vào repo, test, log hay ảnh mẫu.

| Gói | Việc | File sở hữu | Công sức | Phụ thuộc |
|---|---|---|---|---|
| **P3-H QR Server cục bộ** | Dựng "QR Server API" như một tiến trình cục bộ: đưa mã vào `tools/qr-server/` (cố định phiên bản/commit, `package-lock.json`, **không** commit `node_modules` và `.env`), **rà soát mã bên thứ ba trước khi dùng** (phụ thuộc, `npm audit`, đọc phần xử lý ảnh và cache); cấu hình `.env` từ mẫu: **`HOST=127.0.0.1`** (mẫu mặc định là `0.0.0.0`), `PORT=3717`, **`API_KEYS=<khóa dài ngẫu nhiên>`** (để trống nghĩa là mở toàn bộ API), hạ `MAX_FILE_SIZE_MB`, nâng `RATE_LIMIT_MAX` đủ cho một client duy nhất (xem R21), đặt giới hạn hàng đợi/RAM; chỉ dùng chế độ gửi byte ảnh (multipart hoặc raw), **không dùng chế độ `url`**; chạy như dịch vụ cục bộ (Windows Service hoặc Docker; nếu Docker thì ánh xạ cổng phải là `127.0.0.1:3717:3717`, kiểm tra `docker-compose.yml` của QR Server); script khởi động/kiểm tra sức khỏe; tài liệu vận hành. Đặt khóa API qua biến môi trường/nơi lưu bí mật, không ghi vào repo | `tools/qr-server/**` (mới, không sửa mã nguồn của QR Server nếu không cần; chỉ thêm cấu hình mẫu `.env.example` và script) | M | không (độc lập, có thể làm sớm) |
| **P3-A DB đăng ký + SĐT** | Bảng/cột hồ sơ đăng ký và dữ liệu CCCD đã giải mã (số CCCD, họ tên, ngày sinh, giới tính, địa chỉ, ngày cấp; nhập từ ticket); **chuỗi raw giải mã từ QR và các trường đã tách (D8), không lưu ảnh QR/ảnh CCCD**; **bảng chỉ-thêm `LichSuQuetCCCD` (D10): mỗi lần đăng ký thêm một bản ghi gồm chuỗi raw, trường tách và `NgayDangKy`; không có SP sửa/xóa nào ngoài SP xóa CCCD của khách (D11, gói P3-J), `DENY UPDATE, DELETE` cho tài khoản dịch vụ; cột `NgayXoaCCCD`, chuỗi raw và trường tách NULL được**; quyền đọc hạn chế, bảo vệ theo mục 4.4; **SĐT chuẩn hóa là tên đăng nhập của khách mới** (`TaiKhoan.TenDangNhap` = SĐT dạng chuẩn, filtered unique index `WHERE IsDeleted = 0`, nên tài khoản đã xóa theo D14 giải phóng SĐT), email tùy chọn (filtered unique khi có và `IsDeleted = 0`); cột theo dõi xác minh SĐT (đã xác minh, thời điểm, người xác minh) và cờ đã vào nhóm Zalo (theo spec (a)); cờ buộc đổi mật khẩu; SP đăng ký công khai chống trùng CCCD và trùng SĐT; nhật ký duyệt/đặt lại mật khẩu; migration `0200+` | `Database/Migrations/02xx_*`, `Database/Procedures/*DangKy*` (file SP mới, không sửa file cũ) | M | spec (a) |
| **P3-I Tòa nhà: liên kết nhóm Zalo** | Thêm cột liên kết nhóm Zalo vào `ToaNha` (hiện `ToaNha` có `TenToaNha`, `DiaChi`, `SoTang`, `MoTa`, không có cột này); CRUD ở API và màn hình quản lý Tòa nhà (kiểm tra là URL `https://zalo.me/...`/`https://chat.zalo.me/...` hợp lệ để tránh lưu liên kết tùy ý) | `Database/Procedures/04_SP_ToaNha_Phong_Giuong.sql`, `Database/Migrations/02xx_toanha_zalo.sql`, `KTX-Admin/KTX-Admin/Controllers/BuildingsController.cs`, `KTX-Admin/KTX-Admin/Models/ToaNha.cs`, `Frontend-React/src/pages/admin/Buildings.tsx` | S-M | P3-A (cùng chuỗi migration, đánh số khác) |
| **P3-B API đăng ký công khai + client QR** | Trong NguoiDung (khu vực người dùng): `QrServerClient` (typed `HttpClient`, `BaseAddress` và `X-API-Key` từ cấu hình/biến môi trường `QrServer__BaseUrl`, `QrServer__ApiKey`; timeout ngắn, thử lại có giới hạn khi 503, xử lý 401/429/ảnh không có QR); `CccdQrParser` (bảng quy tắc ở trên); `POST /user/api/public/cccd/scan` (nhận ảnh, kiểm kích thước/loại/magic bytes, gọi QR Server, phân tích, trả dữ liệu chỉ đọc + `scanTicket`); `POST /user/api/public/register` (nhận `scanTicket`, SĐT, email tùy chọn, mật khẩu; Turnstile; rate limit theo IP và theo SĐT); **không lưu ảnh QR** (đã chốt D8: ảnh chỉ nằm trong bộ nhớ khi giải mã, rồi lưu chuỗi raw + trường tách); khi đăng ký thành công chỉ `INSERT` một dòng vào `LichSuQuetCCCD` kèm ngày đăng ký (D10), không có đường sửa/xóa; **chỉ khách tự quét/tải ảnh, không có endpoint nhân viên tải ảnh hộ (D9)**; không log số CCCD/chuỗi QR; thông báo chung để khỏi dò ra CCCD/SĐT đã tồn tại | `KTX-NguoiDung/KTX-NguoiDung/Controllers/PublicRegistrationController.cs`, `KTX-NguoiDung/KTX-NguoiDung/Services/QrServerClient.cs`, `Services/CccdQrParser.cs`, `Services/CccdScanTicket.cs` (đều mới), `KTX-NguoiDung/KTX-NguoiDung/Models/Public*.cs` (mới), `KTX-Common/Turnstile*` | L | P3-A, P3-H, P1-B |
| **P3-C API duyệt và đặt lại mật khẩu (nhân viên)** | Danh sách chờ xác minh; xem dữ liệu CCCD (che số với vai trò thấp; chuỗi raw chỉ Admin); **tạo nhanh liên kết Zalo `https://zalo.me/<SĐT>`** (SĐT chuẩn hóa, cần xác minh định dạng số quốc tế Zalo chấp nhận) để nhân viên xác minh SĐT thủ công; đánh dấu đã xác minh SĐT; hàng chờ có trường `khachQuayLai` (D13, gói P3-K); trả liên kết nhóm Zalo của Tòa nhà và đánh dấu cờ đã vào nhóm (việc thêm khách vào nhóm và xin đồng ý hiển thị SĐT do nhân viên tự xử ngoài hệ thống, đã chốt D7); duyệt/từ chối kèm lý do, trạng thái `ChoXacMinh` sang `DaXacMinh`/`TuChoi`; **đặt lại mật khẩu tại quầy**: chỉ Admin/Officer, sau khi nhân viên xác nhận đã đối chiếu CCCD, sinh mật khẩu tạm ngẫu nhiên (không dùng giá trị cố định như `123456`, FE1-09), hiển thị một lần, buộc đổi ở lần đăng nhập đầu, ghi nhật ký người thực hiện | `KTX-Admin/KTX-Admin/Controllers/TenantVerificationController.cs` (mới), `KTX-Admin/KTX-Admin/Models/Tenant*.cs` (mới); nhánh đặt lại mật khẩu khách trong `TenantsController.cs` chỉ do gói này sửa (sau P2-B) | M | P3-A |
| **P3-D FE đăng ký công khai (quét QR)** | Trang `/register`: chụp/chọn ảnh mã QR trên CCCD (camera cần HTTPS, đã có qua Cloudflare), gửi ảnh lên endpoint quét, hiển thị dữ liệu CCCD **chỉ đọc** (không có ô nhập họ tên/số CCCD/ngày sinh/địa chỉ), form SĐT (bắt buộc, kiểm định dạng), email (tùy chọn), mật khẩu, Turnstile; xử lý lỗi (ảnh mờ, không thấy QR, QR không phải CCCD, QR Server bận); trang theo dõi trạng thái hồ sơ; đăng nhập bằng SĐT (đổi nhãn trường và kiểm định dạng ở `pages/auth/Login.tsx`, đây là việc của gói này trong giai đoạn 3) | `Frontend-React/src/pages/public/**` (mới), `Frontend-React/src/pages/auth/Login.tsx`, `src/utils/phone.ts` (mới), route công khai trong `App.tsx` (trong giai đoạn này chỉ P3-D sửa `App.tsx`; P3-E thêm route qua P3-D) | L | P3-B |
| **P3-E FE duyệt** | Màn hình hàng chờ xác minh cho nhân viên: nút "Mở Zalo" (liên kết `zalo.me/<SĐT>`), nút "Mở nhóm Zalo tòa nhà", đánh dấu đã xác minh SĐT/đã vào nhóm, nhãn "Khách quay lại" (D13), duyệt/từ chối; nút "Đặt lại mật khẩu" (có hộp xác nhận đã đối chiếu CCCD) trên trang khách | `Frontend-React/src/pages/admin/TenantVerification.tsx` (mới), `pages/admin/Tenants.tsx` (sau P2-E), `pages/officer/**` mới liên quan | M | P3-C |
| **P3-F Gateway** | Route công khai (`/user/api/public/*`, `/auth/login`) không cần token, rate limit chặt; mọi route khác cần token | `KTX-Gateway/KTX-Gateway/ocelot.json`, `Program.cs` | S | P3-B |
| **P3-G Test** | Test parser (mục 7.1b); test `QrServerClient` với máy chủ giả; test API đăng ký (CCCD trùng, SĐT trùng, ảnh quá lớn/sai định dạng, thiếu Turnstile, `scanTicket` hết hạn/bị sửa/dùng lại, client gửi trường CCCD thì bị bỏ qua); test luồng duyệt và đặt lại mật khẩu; test FE (trang đăng ký không có ô nhập CCCD, kiểm định dạng SĐT); test khách tự xóa CCCD và khách cũ thuê lại (mục 7.1b, gói P3-J, P3-K) | `tests/**`, `Frontend-React/src/**/*.test.ts(x)` | M | P3-A..E, P3-H |
| **P3-J Khách tự xóa CCCD = xóa tài khoản (D11, D12, D14)** | (1) DB: SP `sp_KhachThue_XoaCCCD` (chạy bằng ký module/`EXECUTE AS`, cần xác minh) trong một giao dịch: **từ chối nếu còn hợp đồng hiệu lực, đang ở hoặc có hồ sơ/yêu cầu thuê chờ duyệt (D12)**; đặt NULL chuỗi raw và các trường tách trong `LichSuQuetCCCD` và `KhachThue`, ghi `NgayXoaCCCD`, không `DELETE`; **vô hiệu hóa tài khoản (D14)**: `TaiKhoan.IsDeleted = 1`, tăng `TokenVersion`, giải phóng SĐT/CCCD qua filtered unique, trạng thái khách `DaXoaCCCD`; nhận mã khách từ JWT, không nhận từ client; nhật ký sự kiện không chứa CCCD. (2) API trong NguoiDung (khu vực khách): `POST /user/api/me/cccd/erase` yêu cầu token vai trò `Tenant`, nhập lại mật khẩu, rate limit chặt, trả kết quả chung; xác thực ở Gateway/dịch vụ kiểm `TokenVersion` nên token cũ bị từ chối ngay; không có endpoint tương ứng ở Admin. (3) FE: trang hướng dẫn xóa (nói rõ: xóa CCCD là xóa tài khoản, không đăng nhập lại được, muốn thuê lại phải đăng ký mới bằng quét QR, hợp đồng/hóa đơn cũ do cơ sở giữ; chỉ xóa được sau khi trả phòng) và nút "Xóa CCCD và tài khoản của tôi" có xác nhận và nhập lại mật khẩu; sau khi xóa đăng xuất ngay; phía nhân viên xử lý khách `DaXoaCCCD` (hiện "đã xóa theo yêu cầu") | `Database/Migrations/02xx_xoa_cccd.sql`, `Database/Procedures/*XoaCCCD*` (file mới); `KTX-NguoiDung/KTX-NguoiDung/Controllers/TenantCccdErasureController.cs`, `Models/CccdErasure*.cs` (mới); `Frontend-React/src/pages/tenant/CccdErasure.tsx`, `pages/tenant/CccdGuide.tsx` (mới; route thêm qua gói sở hữu `App.tsx` ở giai đoạn này) | M | P3-A, P2-C, P2-D, P1-C (kiểm `TokenVersion`) |
| **P3-K Khách cũ thuê lại (D13)** | (1) DB: SP gửi yêu cầu thuê lại cho khách đã `DaTraPhong` và còn tài khoản: tạo hồ sơ/yêu cầu thuê mới như lần đầu (trạng thái do spec (a) quyết, ví dụ `DaTraPhong` sang chờ duyệt), dùng lại `MaKhach`, **không quét QR lại**, từ chối nếu đang ở hoặc đã có yêu cầu chờ; cờ/giá trị dẫn xuất "khách quay lại" (có hợp đồng cũ đã kết thúc) trả cho hàng chờ nhân viên. (2) API NguoiDung: `POST /user/api/me/rental-requests` vai trò `Tenant`, rate limit; hàng chờ phía Admin (trong P3-C) trả thêm trường `khachQuayLai`. (3) FE: trang/nút "Gửi yêu cầu thuê lại" ở khu vực khách khi không còn hợp đồng hiệu lực; nhãn "Khách quay lại" ở hàng chờ duyệt của nhân viên (P3-E). Luồng duyệt/xếp phòng/giá/dịch vụ dùng lại của spec (a)/(b) | `Database/Migrations/02xx_thue_lai.sql`, `Database/Procedures/*ThueLai*` (mới); `KTX-NguoiDung/KTX-NguoiDung/Controllers/RentalRequestsController.cs` (mới); `Frontend-React/src/pages/tenant/RentAgain.tsx` (mới); nhãn trong `pages/admin/TenantVerification.tsx` do P3-E sửa | M | P3-A, P3-C, P2-D |

**Tiêu chí hoàn thành:**
- Khách quét QR, thấy dữ liệu chỉ đọc, đăng ký bằng SĐT; không có ô nhập tay các trường CCCD và máy chủ từ chối dữ liệu CCCD không đi qua `scanTicket`.
- QR Server chỉ nghe `127.0.0.1`, bắt buộc `X-API-Key`; từ máy khác trong mạng hoặc từ Internet không gọi được cổng 3717; QR Server không có route nào trên tunnel/proxy.
- Nhân viên thấy hồ sơ, mở Zalo bằng liên kết tạo sẵn, đánh dấu xác minh SĐT, duyệt/từ chối; khách chưa duyệt hoặc bị từ chối không dùng được chức năng khách.
- Đặt lại mật khẩu tại quầy chạy được, ghi nhật ký, buộc đổi mật khẩu lần đầu; không còn mật khẩu cố định.
- Turnstile bắt buộc ở môi trường thật (khóa thử nghiệm cho dev/CI); test tự động xanh; không thể tự gán vai trò từ phía client; parser có test cho mẫu 7 trường, trường 2 trống.

### 6.5 Giai đoạn 4: xếp phòng, dịch vụ, biểu giá điện nước, hóa đơn mới

**Mục tiêu:** nhân viên duyệt khách vào phòng nào, giá chốt bao nhiêu, dùng dịch vụ gì; điện nước tính theo **biểu giá gán cho từng phòng** (nhiều biểu giá, mỗi biểu giá nhiều bậc, có hiệu lực theo thời gian, hỗ trợ bậc miễn phí như 400 số đầu 0 đồng); hóa đơn và thanh toán đúng theo thiết kế (b); thay các luồng bị thay thế ở nhóm (ii); sửa nhóm (iii) trên luồng E2E.

Biểu giá và tính tiền là **cùng gói với "tính tiền và hóa đơn mới"**: hàm tính tiền trong `Database/StoredProcedures/13_SP_BusinessLogic.sql` và `sp_TaoHoaDonHangThang` phải đổi cùng lúc với thiết kế bậc, và chi tiết hóa đơn phải lưu từng bậc đã tính. Để tránh hai agent cùng sửa file SQL, tách DB thành hai gói có giao diện rõ: P4-A2 (biểu giá và hàm tính tiền, phát hành giao diện trước) rồi P4-A1 (xếp phòng, dịch vụ, hóa đơn gọi hàm của A2).

| Gói | Việc | File sở hữu | Công sức | Phụ thuộc |
|---|---|---|---|---|
| **P4-A2 DB biểu giá điện nước** | Bảng biểu giá (cha) + bậc (con) + gán biểu giá cho phòng có ngày hiệu lực; SP CRUD biểu giá/bậc có kiểm tra liên tục, không chồng lấn, bậc cuối `DenSo = NULL`, `TuSo <= DenSo`; SP tính tiền `sp_TinhTienDienNuoc(@MaPhong, @Loai, @Ky, @SoTieuThu)` trả danh sách từng bậc đã tính (hỗ trợ bậc 0 đồng); quy ước ranh giới bậc cố định (sửa DB-07); **quy tắc đã chốt D4: hạn mức tính theo PHÒNG (bậc cộng dồn theo tháng của phòng, rồi chia cho khách theo thiết kế (b)); đổi biểu giá giữa kỳ thì áp từ kỳ sau; khách chuyển phòng giữa tháng thì cả tháng tính theo biểu giá phòng cũ, tháng sau mới theo phòng mới (cần lưu phòng tính cước của kỳ vào chi tiết hóa đơn/kỳ cước)**; seed biểu giá mặc định (mục 4.6, chỉ là seed); seed demo gồm một biểu giá miễn 400 số đầu; unit test SP với dữ liệu ranh giới (399, 400, 401), nhiều bậc, đổi hiệu lực theo kỳ, hai phòng hai biểu giá | `Database/Migrations/03xx_bieugia_*`, `Database/Procedures/` file mới `BieuGia*`; **sở hữu `08_SP_MucPhi_CauHinhPhi_BacGia.sql` (cả file, gồm `MucPhi`, `CauHinhPhi`)**; `Database/Seed/**` phần biểu giá | L | spec 03; P4-A1 chờ giao diện này |
| **P4-A1 DB xếp phòng, dịch vụ, hóa đơn** | Danh mục dịch vụ, quyết định xếp phòng (giá chốt, dịch vụ), **ghi snapshot họ tên/SĐT/địa chỉ vào `HopDong` lúc lập/kích hoạt và không cập nhật theo hồ sơ khách (D15); SP đọc hóa đơn/biên lai lấy các trường này từ hợp đồng, không join `KhachThue`/`TaiKhoan`**, thiết kế hóa đơn mới (loại hóa đơn, chia điện nước theo người ở/hợp đồng, chi tiết lưu từng bậc), gỡ `sp_TinhTienDien`/`sp_TinhTienNuoc` khỏi `13_SP_BusinessLogic.sql` và gọi hàm của A2; sửa DB-13, DB-15, DB-16 (job quá hạn/hết hạn) | `Database/Migrations/03xx_xepphong_*`, `Database/Procedures/` các file hóa đơn, xếp phòng, `13_SP_BusinessLogic.sql`, `07_SP_HoaDon_BienLaiThu_ChiTiet.sql` (**chỉ gói này sửa**) | L | spec (b), P4-A2 (giao diện), Giai đoạn 3 |
| **P4-B Admin API** | Endpoint duyệt xếp phòng, quản lý danh mục dịch vụ, hóa đơn mới, biên lai (số tiền hợp lệ, tính lại trạng thái; DTO hóa đơn/biên lai/hợp đồng hiển thị họ tên/SĐT/địa chỉ từ snapshot, không có số CCCD, D15), phân quyền theo hành động (ADM2-09, ADM1-14), `BackgroundService` đánh dấu quá hạn | `KTX-Admin/KTX-Admin/Controllers/{Allocation,Services,Bills,Receipts,Overdue,Reports}*.cs`, `Services/**`, models mới | L | P4-A1 |
| **P4-H Admin API + FE biểu giá điện nước** | **API:** thay `PriceTiersController.cs` bằng controller biểu giá (đề xuất `TariffsController.cs`: CRUD biểu giá, bậc, gán phòng, xem trước tiền theo số tiêu thụ); `Models/BacGia.cs` thành model biểu giá + bậc; sửa `RoomsController.cs` chỉ phần nhận/ghi mã biểu giá điện, nước (xem ghi chú ranh giới bên dưới). **FE:** viết lại `pages/admin/PriceTiers.tsx` (đề xuất đổi tên `Tariffs.tsx`: danh sách biểu giá, bảng bậc, ngày hiệu lực, công cụ xem trước, ví dụ "miễn 400 số đầu"), thêm lựa chọn biểu giá vào **form Phòng** trong `pages/admin/Rooms.tsx`; cập nhật route/hằng (`PRICE_TIERS*`) | API: `KTX-Admin/KTX-Admin/Controllers/PriceTiersController.cs` (→ `TariffsController.cs`), `KTX-Admin/KTX-Admin/Models/BacGia.cs` (+ model mới `Tariff*.cs`), phần biểu giá của `RoomsController.cs`. FE: `Frontend-React/src/pages/admin/PriceTiers.tsx` (→ `Tariffs.tsx`), `Frontend-React/src/pages/admin/Rooms.tsx`, mục `PRICE_TIERS*` trong `utils/constants.ts`, route `price-tiers` trong `App.tsx` và mục menu trong `AdminLayout.tsx` | M-L | P4-A2 |
| **P4-C NguoiDung API** | Khách xem phòng, giá chốt, dịch vụ, **biểu giá điện nước áp cho phòng mình**, hóa đơn (chi tiết từng bậc) và lịch sử thanh toán (thông tin khách từ snapshot hợp đồng, D15); thay `HomeController` có dữ liệu thật (FE2-02) | `KTX-NguoiDung/KTX-NguoiDung/**` | M | P4-A1, P4-A2 |
| **P4-D FE nhân viên** | Màn hình duyệt xếp phòng (chọn phòng, giá, dịch vụ), danh mục dịch vụ, hóa đơn, biên lai (hiển thị/in họ tên, SĐT, địa chỉ từ snapshot hợp đồng, không hiện CCCD, kể cả khách đã xóa CCCD; D15); sửa các trang nhóm (iii) trên luồng này (FE1-02, FE1-06, FE1-10, FE1-11); **không sửa `PriceTiers.tsx`/`Tariffs.tsx` và `Rooms.tsx` (thuộc P4-H)**; nếu màn duyệt xếp phòng cần chọn phòng thì gọi qua component dùng chung, không sửa `Rooms.tsx` | `Frontend-React/src/pages/admin/**` (trừ `PriceTiers.tsx`, `Tariffs.tsx`, `Rooms.tsx`), `pages/officer/**` | L | P4-B |
| **P4-E FE khách thuê** | Phòng của tôi (giá chốt, dịch vụ, biểu giá điện nước), hóa đơn có chi tiết từng bậc, thanh toán; sửa FE2-06, FE2-07 | `Frontend-React/src/pages/tenant/**` | M | P4-C |
| **P4-F E2E** | Kịch bản đăng ký, duyệt, xếp phòng, hóa đơn, thanh toán, gồm hai phòng hai biểu giá (mục 7.5) | `tests/e2e/**` | M | P4-B..E, P4-H |
| **P4-G Dọn nợ** | Bỏ `TrangThai BIT` cũ nếu còn, bỏ bảng/SP không dùng (gồm `sp_BacGia_*` cũ) | `Database/Migrations/09xx_*`, các file được liệt kê ở từng tầng | S-M | P4-A..E, P4-H |

Ghi chú ranh giới P4-H và P4-B: `RoomsController.cs` chỉ do P4-H sửa phần biểu giá; P4-B không chạm file này (trạng thái phòng, giường ở Giai đoạn 1 đã xong). Nếu P4-B cần đổi `RoomsController.cs` thì gộp phần biểu giá vào P4-B và P4-H chỉ giữ controller biểu giá.

**Tiêu chí hoàn thành:** kịch bản E2E xanh trên môi trường thử; hóa đơn của khách mới đúng; hai phòng có hai biểu giá khác nhau (một phòng miễn 400 số điện đầu, một phòng tính đủ) cho kết quả đúng theo ranh giới 400/401; đổi hiệu lực biểu giá không tính lại hóa đơn cũ; không còn endpoint nhận `TongTien`/`TrangThai` tùy ý từ client; Officer không sửa/xóa chứng từ tài chính nếu quy định cấm; mọi phát hiện nhóm (ii) (gồm DB-07, ADM2-07, FE1-05) đã được thay thế và đóng.

### 6.6 Giai đoạn 5: triển khai Internet qua Cloudflare Tunnel

**Bối cảnh chốt:** chủ dự án đưa hệ thống lên Internet qua **Cloudflare Tunnel (`cloudflared`)**, không mở cổng inbound.

**Mục tiêu:** chỉ Cloudflare tới được hệ thống; ba service .NET không bao giờ lộ ra ngoài `127.0.0.1`; có lớp chống lạm dụng ở rìa (WAF, rate limit, Turnstile, Access) và lớp ở origin; có backup và giám sát.

#### a) Chọn origin cho tunnel: so sánh hai cách

| Tiêu chí | **(1) Một origin là reverse proxy cục bộ** (SPA tĩnh + proxy `/admin/api`, `/user/api`, `/auth` tới Gateway `127.0.0.1:8000`) | **(2) Tunnel ingress chia theo path** (cloudflared định tuyến `^/(admin\|user)/api` và `/auth` tới Gateway, còn lại tới một máy chủ tĩnh) |
|---|---|---|
| Số thành phần | Proxy + Gateway + 2 service + cloudflared | Cloudflared + Gateway + 2 service + vẫn **cần** một máy chủ tĩnh cho SPA (cloudflared không phục vụ file tĩnh) |
| Cùng một origin trình duyệt (không CORS) | Có | Có (cùng hostname, khác path) |
| Header bảo mật, nén, cache tĩnh, giới hạn kích thước body, chặn path | Làm ở proxy, tập trung | Không có chỗ đặt; phải làm ở từng nơi |
| Chặn route nhạy cảm theo hostname (ví dụ không cho `/admin/api` ở hostname công khai) | Dễ (hai khối server) | Khó (ingress theo path không phân biệt người dùng) |
| Độ phức tạp cấu hình | Một file proxy | Quy tắc ingress dạng regex dễ sai, thứ tự quan trọng |
| Chạy trên Windows | Caddy hoặc nginx trong Docker (không nên dùng `nginx.exe` bản Windows: một worker, reload kém) | Vẫn cần máy chủ tĩnh |

**Khuyến nghị: (1)**, origin duy nhất là reverse proxy cục bộ, cloudflared trỏ vào `http://127.0.0.1:<cổng proxy>`. Dùng **Caddy** (một file nhị phân, cấu hình ngắn, chạy như dịch vụ Windows) hoặc **nginx trong Docker Compose**. Cấu hình proxy (mẫu để agent viết): `deploy/proxy/Caddyfile` hoặc `deploy/proxy/nginx.conf`.

Cấu trúc hostname đề xuất: **hai hostname, cùng một SPA build, đều dùng base URL tương đối**:

- `ktx.<tên miền>`: công khai (khách thuê). Proxy chỉ cho `/` (SPA), `/user/api/**`, `/auth/login`, `/auth/refresh` và đường dẫn đăng ký công khai; **chặn `/admin/api/**`**.
- `staff.<tên miền>`: nhân viên. Đặt sau **Cloudflare Access** (Zero Trust; email OTP hoặc nhà cung cấp danh tính); proxy cho phép toàn bộ.
- Có thể làm một hostname trước (bỏ Access, dùng đăng nhập JWT) và tách sau.

#### b) Yêu cầu kỹ thuật ở origin

- **Chỉ nghe loopback**: `Gateway` `127.0.0.1:8000`, `Admin` `127.0.0.1:8001`, `NguoiDung` `127.0.0.1:8002`, proxy `127.0.0.1:<cổng>`; cấu hình `ASPNETCORE_URLS`/`Kestrel:Endpoints` bằng biến môi trường. Không mở cổng nào trên tường lửa Windows; không có NAT/port-forward. SQL Server không nghe ngoài loopback (kiểm tra TCP/IP của SQL Express).
- **Frontend dùng base URL tương đối** (`/admin/api`, `/user/api`, `/auth`): bỏ `VITE_API_BASE_URL=http://localhost:8000`; build một lần chạy ở mọi hostname.
- **CORS**: do cùng origin nên mặc định không cần CORS; thay `AllowAnyOrigin` (ADM1-13) bằng danh sách hostname thật lấy từ cấu hình, hoặc tắt CORS hoàn toàn. `AllowedHosts` đặt đúng hostname thật.
- **IP thật cho rate limit và log**: cloudflared kết nối vào origin qua loopback, nên mọi hop đều thấy `127.0.0.1`. Proxy đặt `X-Forwarded-For` từ header `CF-Connecting-IP` (Cloudflare gắn). Ở ASP.NET Core (Gateway, Admin, NguoiDung) bật `UseForwardedHeaders` với `ForwardedHeaders = XForwardedFor | XForwardedProto`, `KnownProxies`/`KnownNetworks` chỉ chứa loopback (`127.0.0.1`, `::1`) để **chỉ tin header từ localhost**; không bao giờ tin `CF-Connecting-IP`/`X-Forwarded-For` nếu kết nối không đến từ loopback. Phương án thay thế: đọc thẳng `CF-Connecting-IP` có điều kiện nguồn là loopback. Việc cài đặt nằm trong `KTX-Common` (một chỗ). Cần xác minh Ocelot chuyển tiếp `X-Forwarded-For` đúng tới service downstream.
- **HTTPS**: Cloudflare kết thúc TLS tại rìa, đoạn tunnel được mã hóa, origin dùng HTTP loopback. **Bỏ `UseHttpsRedirection()`** ở các service (ADM1-30) để khỏi vòng lặp chuyển hướng; đặt "Always Use HTTPS", TLS tối thiểu 1.2, HSTS trên Cloudflare.
- **Giới hạn tốc độ nhiều lớp**: (1) Cloudflare WAF và Rate Limiting làm lớp đầu (đăng nhập, đăng ký công khai, upload); (2) `RateLimitOptions` ở Gateway hoặc `AddRateLimiter` của ASP.NET theo IP thật; (3) khóa tài khoản theo `SoLanDangNhapSai` (ADM1-03). Giới hạn kích thước body ở proxy và `Kestrel:Limits:MaxRequestBodySize`.
- **Turnstile** cho đăng nhập và đăng ký công khai: widget ở FE (site key công khai trong cấu hình build), **xác minh token phía server** qua API `siteverify` của Cloudflare với secret key lấy từ biến môi trường (module `KTX-Common/TurnstileValidator`); dev và CI dùng khóa thử nghiệm do Cloudflare cung cấp; từ chối mặc định khi không xác minh được ở môi trường thật.
- **Cloudflare Access** cho hostname nhân viên; bổ sung kiểm tra JWT Cloudflare Access (`Cf-Access-Jwt-Assertion`) ở proxy hoặc Gateway nếu muốn khẳng định không đi vòng (tùy chọn).
- **Ghi log và giám sát**: Serilog ghi file xoay vòng, có `CorrelationId`; **không ghi số CCCD, mật khẩu, header `Authorization`**; endpoint `/healthz` chỉ trên loopback, giám sát bằng Cloudflare Health Check/Notifications hoặc dịch vụ ngoài; cảnh báo khi tunnel xuống.
- **Swagger** tắt ngoài Development (Gateway hiện lộ Swagger của Admin và NguoiDung).
- **QR Server (đã chốt D2)**: chỉ nghe `127.0.0.1:3717`, `API_KEYS` bắt buộc, khóa nằm ở biến môi trường của dịch vụ KTX-NguoiDung và của QR Server (không trong repo); **không có route nào của proxy/tunnel/Gateway dẫn tới QR Server**; chỉ KTX-NguoiDung gọi nó. Chạy như dịch vụ riêng, khởi động trước KTX-NguoiDung, có health/readiness check ở `/healthz`, `/readyz` (xem gói P5-F).
- **Sao lưu DB**: tác vụ định kỳ (Task Scheduler + `sqlcmd` hoặc PowerShell, vì SQL Express không có SQL Agent) chạy `BACKUP DATABASE ... WITH COMPRESSION, CHECKSUM`, lưu theo lịch (hằng ngày, giữ 14 ngày), **bản sao ra ngoài máy** (đám mây có mã hóa), kiểm tra `RESTORE VERIFYONLY` hằng ngày, diễn tập khôi phục hằng tháng. Thư mục sao lưu lấy từ biến môi trường. Sao lưu DB đã gồm chuỗi raw CCCD (D8): bản sao lưu phải mã hóa, không có thư mục ảnh để sao lưu.
- **Chạy dịch vụ**: ba service .NET là Windows Service (`UseWindowsService()`/NSSM) vì DB hiện dùng `Integrated Security=True` với `SQLEXPRESS` trên máy chủ; proxy (Caddy) và `cloudflared` cũng là dịch vụ Windows. **Docker Compose** hợp lý cho: proxy, cloudflared, và môi trường dev/test (SQL Server container). Chuyển cả ba service .NET vào container Linux đòi đổi sang SQL authentication hoặc SQL Server trong container; chọn hướng này chỉ khi chủ dự án muốn (mục 9, câu 4). Trong Compose: mạng nội bộ riêng; chỉ `cloudflared` có đường ra Internet; không `ports:` ra host ngoài `127.0.0.1`.
- **Lưu secret tunnel**: token tunnel (remotely-managed tunnel) nằm trong biến môi trường/Docker secret/`.env` không theo dõi bởi git, quyền đọc chỉ tài khoản chạy dịch vụ; khi cài `cloudflared service install` token nằm trong cấu hình dịch vụ nên giới hạn quyền quản trị máy; xoay token khi nghi ngờ lộ.

#### c) Gói việc

Các việc **[NGƯỜI LÀM]** là bước chủ dự án phải tự thao tác trên dashboard Cloudflare hoặc trên máy; agent không làm thay. Đánh dấu rõ để sau này dựng script hướng dẫn dạng wizard (skill `mattpocock-skills:wizard` sinh script bash hướng dẫn từng bước và chờ xác nhận).

| Gói | Việc | File sở hữu | Công sức |
|---|---|---|---|
| **P5-A Proxy + SPA** | Cấu hình reverse proxy hai hostname, header bảo mật (CSP, X-Content-Type-Options, Referrer-Policy), nén, cache tĩnh, fallback SPA, proxy ba tiền tố, chặn `/admin/api` ở hostname công khai, **không định tuyến bất kỳ đường dẫn nào tới QR Server (cổng 3717)**, giới hạn body (đủ cho ảnh QR); cấu hình tunnel ingress mẫu | `deploy/proxy/**` (mới) | M |
| **P5-B Origin ASP.NET** | `UseForwardedHeaders` + known proxies loopback, `AddRateLimiter`, Turnstile validator, CORS theo cấu hình, bỏ `UseHttpsRedirection`, `AllowedHosts`, Serilog, health check, tắt Swagger, bind `127.0.0.1` | `KTX-Common/**`, 3 `Program.cs` (**sau P1-C/P1-E/P1-F**), `appsettings.Production.Example.json` | M |
| **P5-C Frontend** | Base URL tương đối, widget Turnstile ở Login và Register, biến `VITE_TURNSTILE_SITE_KEY`, bỏ mọi `localhost` | `Frontend-React/src/api/**`, `pages/auth/**`, `pages/public/**`, `.env.example` | S |
| **P5-D Dịch vụ & Compose** | Script cài dịch vụ Windows (PowerShell) cho 3 service, proxy, cloudflared **và QR Server (khởi động trước KTX-NguoiDung, đặt phụ thuộc dịch vụ, tự khởi động lại)**; `docker-compose.yml` (proxy + cloudflared + dev SQL tùy chọn) và `docker-compose.test.yml` cho E2E | `deploy/windows/**`, `deploy/docker/**` | M |
| **P5-E Backup** | Script sao lưu DB (mã hóa), xoay vòng, kiểm tra `VERIFYONLY`, tác vụ lên lịch, kịch bản khôi phục | `deploy/backup/**` | M |
| **P5-F Giám sát/log** | Cấu hình log, health, quy tắc cảnh báo; **health check và giám sát QR Server (đã chốt D2)**: kiểm `GET /healthz` và `GET /readyz` của QR Server ở `127.0.0.1` theo lịch (các endpoint này mở, chỉ truy cập được từ loopback), đọc `GET /metrics` (Prometheus: hàng đợi worker, cache, yêu cầu) hoặc `GET /v1/stats` (cần khóa) để cảnh báo khi hàng đợi/RAM cao hoặc dịch vụ ngừng; health check của KTX-NguoiDung có kiểm tra phụ thuộc QR Server; cảnh báo khi QR Server xuống (đăng ký sẽ ngừng); log của QR Server xoay vòng và không chứa chuỗi QR/CCCD | `KTX-Common/Logging*`, `KTX-NguoiDung/KTX-NguoiDung/Services/QrServerHealthCheck.cs` (mới), `deploy/monitoring/**` | S-M |
| **P5-G Kiểm thử triển khai** | Quét cổng (không cổng lạ nghe ngoài loopback; **cổng 3717 của QR Server không truy cập được từ máy khác hay từ Internet**), thử gọi trực tiếp `127.0.0.1:8001` từ máy khác (phải thất bại), thử header `CF-Connecting-IP` giả từ ngoài loopback (phải bị bỏ qua), kiểm tra giới hạn tốc độ, Turnstile bắt buộc, `/admin/api` bị chặn ở hostname công khai, **không có đường dẫn công khai nào tới QR Server (`/docs`, `/guide`, `/metrics`, `/healthz`, `/v1/*`)**, gọi QR Server không có `X-API-Key` bị từ chối; ZAP baseline tùy chọn | `tests/deploy/**` | M |
| **P5-H [NGƯỜI LÀM] Hạ tầng Cloudflare** | (1) đưa tên miền vào Cloudflare (DNS); (2) Zero Trust, Networks, Tunnels: tạo tunnel `cloudflared`, lấy token; (3) khai báo Public Hostname `ktx.<miền>` và `staff.<miền>` trỏ dịch vụ `http://127.0.0.1:<cổng proxy>`; (4) tạo Turnstile widget (lấy site key và secret key, khai báo hostname cho phép); (5) tạo Access application cho `staff.<miền>` với chính sách (email được phép, thời gian phiên); (6) WAF custom rules và Rate Limiting rules cho `/auth/login`, đường dẫn đăng ký, upload (giới hạn số quy tắc tùy gói Cloudflare, **cần xác minh theo gói đang dùng**), bật Bot Fight Mode; (7) SSL/TLS: Always Use HTTPS, TLS tối thiểu 1.2, HSTS; (8) Cache rules: bỏ qua cache cho `/admin/api`, `/user/api`, `/auth`, cache cho tài nguyên tĩnh; (9) bật Notifications khi tunnel xuống; (10) chuẩn bị nơi lưu sao lưu ngoài máy và khóa truy cập; (11) lưu token tunnel và secret Turnstile vào nơi cấu hình dịch vụ trên máy chủ | không (dashboard); agent chỉ viết hướng dẫn/wizard `deploy/wizard/**` | N/A (người làm) |

**Tiêu chí hoàn thành:**
- Từ Internet chỉ tới được qua hostname Cloudflare; quét cổng máy chủ không thấy cổng ứng dụng nào mở ra ngoài loopback.
- `ktx.<miền>` không gọi được `/admin/api/**`; `staff.<miền>` buộc qua Access.
- Đăng nhập/đăng ký công khai yêu cầu Turnstile hợp lệ; vượt ngưỡng tốc độ bị chặn (Cloudflare hoặc origin) và log ghi đúng IP thật.
- Header `X-Forwarded-For`/`CF-Connecting-IP` giả từ nguồn không phải loopback không ảnh hưởng IP ghi log/giới hạn tốc độ.
- Bản sao lưu chạy theo lịch, khôi phục thử thành công trên máy khác.
- Không còn `localhost`/đường dẫn tuyệt đối trong cấu hình đã triển khai; secret chỉ nằm ở biến môi trường/nơi lưu bí mật.

### 6.7 Sơ đồ phụ thuộc và song song hóa

```
P0-B → P0-A → P0-C ─┐
        └──→ P0-E → P0-D        P0-G (độc lập)
P0-B, P0-C → P0-F
Giai đoạn 0 xong →
  P1-A ∥ P1-B → (P1-C ∥ P1-D ∥ P1-E ∥ P1-F) → P1-G → P1-H
Giai đoạn 1 xong →
  P2-A → (P2-B ∥ P2-C) → (P2-D → P2-E) ∥ P2-F → P2-G
Giai đoạn 2 xong →
  P3-H ∥ P3-A → P3-I
  (P3-A, P3-H) → P3-B ∥ P3-C ∥ P3-F → (P3-D ∥ P3-E) → P3-G
Giai đoạn 3 xong →
  P4-A2 (giao diện hàm tính tiền) → P4-A1
  P4-A2 → P4-H                       (biểu giá: API + FE, song song với P4-A1)
  P4-A1 → (P4-B ∥ P4-C) → (P4-D ∥ P4-E)
  → P4-F (E2E, cần cả P4-H) → P4-G
Giai đoạn 4 (hoặc sớm hơn, sau Giai đoạn 1) →
  (P5-A ∥ P5-B ∥ P5-C ∥ P5-D ∥ P5-E ∥ P5-F) ∥ P5-H (người làm) → P5-G
```

Ghi chú:
- Có thể **kéo sớm** các phần không phụ thuộc mô hình của Giai đoạn 5 (P5-A, P5-B, P5-D, P5-E, P5-H) ngay sau Giai đoạn 1, vì hệ thống đã ở trạng thái đủ an toàn để bắt đầu phơi ra Internet có kiểm soát (chỉ cho người dùng tin cậy) và Cloudflare Access làm lớp ngoài. Không phơi công khai trước khi xong P1-C (đóng `register`) và P0-B (secret).
- Ma trận xung đột file chính phải tránh: `Database/**` (một gói ghi mỗi thư mục con mỗi giai đoạn: P0-E, P1-A, P2-A, P3-A, rồi P4-A2 và P4-A1 có danh sách file riêng, A2 trước), `Frontend-React/src/App.tsx` (P2-D, P3-D, P4-H chỉ sửa dòng route biểu giá sau khi các gói trước xong; không song song), `Frontend-React/src/pages/admin/Rooms.tsx` (chỉ P4-H trong Giai đoạn 4), `Program.cs` ×3 (P1-C/P1-E/P1-F rồi P5-B, không song song), `Frontend-React/package.json` (chỉ P0-C, thư viện mới ở các giai đoạn sau đi qua gói FE có ghi rõ).

---

## 7. Chiến lược kiểm thử

Hiện chưa có test nào. Mục tiêu: lưới an toàn đủ cho đổi tên hàng loạt và cho các luồng tiền/giường/biểu giá.

### 7.1 Test stored procedure

**Khuyến nghị: test tích hợp C# với SQL Server thật bằng Testcontainers (`Testcontainers.MsSql`), không dùng tSQLt làm chính.**

| | tSQLt | **Test C# + Testcontainers (khuyến nghị)** | LocalDB |
|---|---|---|---|
| Phù hợp dự án ADO.NET + SP | Tốt về mặt SP | Tốt: cùng ngôn ngữ, gọi SP như ứng dụng thật, test cả ánh xạ cột sang C# | Chỉ Windows, khác SQL Server thật ở một số tính năng |
| Cài đặt | Cần bật CLR, cài tSQLt vào DB, kém thân thiện CI | Cần Docker (đã có trên máy) | Có sẵn với Visual Studio |
| Test đồng thời (cấp giường) | Khó | Dễ (nhiều task song song) | Có thể |
| Dùng lại migrator để dựng schema | Phải nối | Có: fixture chạy `KTX-Migrator` | Có |

Nội dung:
- Fixture dựng một container SQL Server, chạy `KTX-Migrator`, nạp `Seed/Reference` (và `Seed/Demo` khi cần).
- **Test dựng DB từ trống (thay test nâng cấp, D5)**: Testcontainers dựng SQL Server trống, chạy `KTX-Migrator` đến hết, nạp seed `Demo`, chạy migrator lần hai không đổi gì (idempotent), gọi thử từng SP. **Test nâng cấp từ phiên bản trước** (khôi phục bản chụp rồi chạy migration mới) chỉ áp dụng **sau mốc đóng băng schema** (mục 4.2).
- **Test nền**: hai yêu cầu song song cấp cùng giường (đúng một thành công), hóa đơn/biên lai không âm, `rowsAffected` đúng, ràng buộc UNIQUE/CHECK.
- **Test biểu giá điện nước** (theo bảng ví dụ, viết trước theo kiểu `tdd`; thêm các ca đã chốt D4: hạn mức tính theo phòng; đổi biểu giá giữa kỳ thì kỳ hiện tại vẫn theo biểu giá cũ, kỳ sau theo biểu giá mới; khách chuyển phòng ngày 15 thì cả tháng đó theo biểu giá phòng cũ và tháng sau theo phòng mới): biểu giá "miễn 400 số đầu": 0 số, 399, 400 → 0 đồng; 401 → tính 1 số ở bậc 2; 500 → 100 số ở bậc 2; nhiều bậc nối nhau không hở không chồng; bậc cuối không giới hạn; hai phòng hai biểu giá cho hai kết quả khác nhau với cùng số tiêu thụ; biểu giá đổi hiệu lực giữa hai kỳ chọn đúng biểu giá theo kỳ; phòng chưa gán biểu giá dùng biểu giá mặc định hoặc báo lỗi rõ ràng (câu hỏi mở 11); từ chối bậc chồng lấn/`TuSo > DenSo`; hóa đơn lưu chi tiết từng bậc và tổng khớp; đổi biểu giá không đổi hóa đơn đã phát hành.
- **Test SP còn tên cũ**: duyệt `sys.sql_expression_dependencies`, grep `MaSinhVien|SinhVien` trong `Database/`, và gọi thử từng SP để bắt SP sót tên cũ.
- Dùng cùng collation với môi trường thật (xem mục 4.1).

### 7.1b Test đăng ký bằng QR CCCD và QR Server (đã chốt D2)

- **Parser `CccdQrParser`** (test đơn vị, viết trước): chuỗi hợp lệ 7 trường với **trường 2 trống**; trường 2 có 9 chữ số; thiếu hoặc thừa trường (6, 8) bị từ chối; số CCCD không đủ 12 chữ số hoặc có ký tự lạ; ngày sinh/ngày cấp sai định dạng, ngày không tồn tại, ngày ở tương lai; giới tính ngoài `Nam`/`Nữ`; họ tên Unicode dạng NFC và NFD cho cùng kết quả sau chuẩn hóa; địa chỉ có dấu phẩy; khoảng trắng đầu/cuối; chuỗi chứa ký tự điều khiển; chuỗi rất dài. Dữ liệu là **tổng hợp**, không dùng thông tin thật.
- **`QrServerClient`** (test với `HttpMessageHandler` giả hoặc máy chủ giả): thành công; thiếu/sai `X-API-Key` (401) báo lỗi cấu hình, không lộ khóa; 429 và 503 có `Retry-After` thì thử lại có giới hạn rồi báo "thử lại sau"; hết thời gian chờ; không tìm thấy mã QR; nhiều mã QR trong một ảnh (dùng `multi=false`); ảnh quá lớn; QR Server không chạy.
- **`scanTicket`**: hết hạn, bị sửa, dùng lại, gắn sai IP/phiên đều bị từ chối; endpoint đăng ký bỏ qua mọi trường CCCD do client gửi.
- **Tích hợp với QR Server thật** (container hoặc tiến trình cục bộ trong CI): tạo ảnh QR từ chuỗi tổng hợp bằng thư viện sinh QR trong test, gửi qua endpoint quét, kiểm dữ liệu trả về; kiểm cổng chỉ phục vụ trên loopback.
- **Khách tự xóa CCCD = xóa tài khoản (D11, D12, D14, gói P3-J):** khách A đã trả phòng, đăng nhập, nhập đúng mật khẩu, xóa: chuỗi raw và mọi trường tách ở `LichSuQuetCCCD` và `KhachThue` thành NULL ngay, `NgayXoaCCCD` được ghi, số dòng lịch sử không giảm (không `DELETE`); **sau xóa không đăng nhập được, token cũ bị từ chối ở lần gọi kế (kể cả gọi bằng token đang còn hạn), phiên bị đăng xuất; cùng SĐT và cùng CCCD đăng ký tài khoản mới (quét QR) được và không trùng khóa**; **bị từ chối khi còn hợp đồng hiệu lực, đang ở, hoặc có yêu cầu thuê chờ duyệt (D12)**; khách B không xóa được dữ liệu của A (mã khách chỉ lấy từ JWT, mã khác trong thân yêu cầu bị bỏ qua); sai mật khẩu bị chặn và đếm vào giới hạn thử; không token hoặc token vai trò khác bị từ chối; hợp đồng, hóa đơn, biên lai của khách đã xóa vẫn xem được **ở phía nhân viên**; nhân viên (Admin/Officer) không có endpoint hay SP nào xóa/sửa CCCD của khách (kiểm tra cả ma trận quyền và `DENY UPDATE/DELETE` ở tài khoản ứng dụng); xóa lần hai bị từ chối an toàn (tài khoản đã xóa); nhật ký sự kiện không chứa CCCD.
- **Khách cũ thuê lại (D13, gói P3-K):** khách đã `DaTraPhong` đăng nhập lại bằng tài khoản cũ (không quét QR), gửi yêu cầu thuê lại, xuất hiện ở hàng chờ nhân viên với nhãn "khách quay lại"; gửi lần hai khi đang chờ hoặc đang ở bị từ chối; khách chưa trả phòng không thấy nút thuê lại; khách đã xóa CCCD không đăng nhập được nên không thể thuê lại (phải đăng ký mới); yêu cầu thuê lại qua cùng luồng duyệt xếp phòng/giá/dịch vụ như lần đầu.
- **Snapshot hợp đồng (D15, gói P2-A/P4-A1):** hợp đồng lập xong lưu họ tên, SĐT, địa chỉ của khách tại thời điểm đó; sau khi khách **xóa CCCD** (D11, D14), hợp đồng, hóa đơn và biên lai cũ vẫn hiện họ tên, SĐT, địa chỉ và **không hiện số CCCD** (kiểm cả API Admin lẫn FE/bản in); **đổi SĐT hoặc địa chỉ ở hồ sơ khách không đổi hợp đồng, hóa đơn, biên lai cũ**; hợp đồng mới của cùng khách lấy snapshot mới; test cấm join: SP đọc hóa đơn/biên lai không tham chiếu `KhachThue`/`TaiKhoan` (kiểm `sys.sql_expression_dependencies` hoặc grep).

### 7.2 Test API

- **xUnit + `WebApplicationFactory<Program>`** cho Admin và NguoiDung (cần `public partial class Program`, DB lấy từ container, JWT test do helper ký bằng secret của test).
- **Ma trận quyền** sinh từ phản chiếu: mọi endpoint không `AllowAnonymous` phải trả 401 khi thiếu token, 403 khi sai vai trò; `register` phải bị đóng; vai trò `Student` không còn được chấp nhận.
- Hợp đồng: snapshot `swagger.json` (so sánh khác biệt) để phát hiện đổi tên trường; kiểm lỗi nghiệp vụ trả 400/409 (không 500, không `ex.Message`).
- API biểu giá: tạo biểu giá/bậc hợp lệ và không hợp lệ, gán cho phòng, endpoint xem trước tiền khớp SP, Officer so với Admin theo ma trận quyền.
- Test Gateway: route, `AuthenticationOptions`, rate limit (`WebApplicationFactory` với downstream giả).

### 7.3 Test frontend

- **Vitest + React Testing Library + MSW** (dựng ở P0-C).
- Ưu tiên: `apiClient` (chuyển camelCase, alias), `ProtectedRoute` và redirect theo vai trò (`Tenant`), xóa cache khi đăng xuất, `DataTable.render`, tiện ích `phone.ts` (chuẩn hóa và kiểm SĐT), che số CCCD, trang đăng ký (không có ô nhập các trường CCCD, hiển thị dữ liệu chỉ đọc, xử lý lỗi Turnstile và lỗi quét QR như ảnh mờ hoặc QR Server bận), trang đăng nhập bằng SĐT, form biểu giá (xác thực bậc liên tục, xem trước tiền) và chọn biểu giá trong form Phòng.
- CI: `tsc`, `eslint`, `vitest`, và bước **sinh lại type từ OpenAPI rồi `git diff --exit-code`** để phát hiện lệch hợp đồng.

### 7.4 Test hợp đồng và đổi tên

- Một job CI chạy grep đảm bảo không còn `SinhVien|MaSinhVien|'Student'|/student` ngoài danh sách cho phép; một job quét đường dẫn cứng (`[A-Za-z]:\\`, `localhost:` trong mã/cấu hình triển khai).
- Postman collection chuyển thành **smoke test chạy bằng Newman** sau Giai đoạn 2 (đã đổi tên).

### 7.5 Kịch bản E2E tối thiểu (Playwright, chạy trên môi trường thử)

Luồng chính, một test theo kịch bản:

1. Khách mở trang đăng ký công khai, tải lên ảnh mã QR CCCD (ảnh QR **tổng hợp** sinh từ dữ liệu thử), thấy dữ liệu CCCD chỉ đọc (không có ô nhập tay), nhập SĐT, email tùy chọn, mật khẩu, vượt Turnstile (khóa thử nghiệm), gửi; trạng thái `ChoXacMinh`.
2. Nhân viên đăng nhập (hostname nhân viên hoặc môi trường thử không có Access), mở hàng chờ, thấy liên kết `zalo.me/<SĐT>` được tạo đúng (không gọi Zalo thật), đánh dấu đã xác minh SĐT, duyệt; trạng thái `DaXacMinh`. Khách đăng nhập bằng SĐT.
3. Nhân viên xếp phòng: chọn phòng, giá chốt, dịch vụ; trạng thái `DangO`; giường chuyển "Đã có người".
4. Khách đăng nhập, thấy phòng, giá chốt, dịch vụ, biểu giá điện nước áp cho phòng mình đúng.
5. Nhân viên ghi chỉ số điện/nước, sinh hóa đơn tháng; số tiền khớp công thức biểu giá (ví dụ phòng miễn 400 số đầu, tiêu thụ 450 số, chỉ tính 50 số ở bậc 2) và thiết kế (b); khách thấy hóa đơn có chi tiết từng bậc.
6. Nhân viên ghi biên lai (một phần, rồi đủ); hóa đơn chuyển "Đã thanh toán"; khách thấy lịch sử.

Kịch bản âm: CCCD trùng; SĐT trùng; client gửi thêm trường họ tên/số CCCD trong yêu cầu đăng ký thì bị bỏ qua (kết quả theo dữ liệu từ `scanTicket`); `scanTicket` hết hạn hoặc bị sửa; ảnh không có QR; QR Server tắt (đăng ký báo lỗi rõ ràng, hệ thống khác vẫn chạy); quên mật khẩu: nhân viên đặt lại tại quầy, khách đăng nhập bằng mật khẩu tạm và bị buộc đổi, mật khẩu tạm dùng lại không được; ảnh sai định dạng/quá lớn; khách `ChoXacMinh` không đăng nhập vào khu vực khách; khách bị `TuChoi`/`Khoa`; `POST /auth/register` không tạo được Admin; hai nhân viên cùng xếp một giường; không có endpoint tạo khách thủ công (mọi đường tạo khách đều phải qua `scanTicket`, D6): gọi thử `POST` tạo khách với số CCCD tự nhập nhận 404/405 hoặc bị từ chối; truy cập `/admin/api` từ hostname công khai bị chặn; tạo biểu giá bậc chồng lấn bị từ chối.

### 7.6 Tích hợp liên tục

GitHub Actions trên runner Linux (Testcontainers cần Docker): `dotnet build/test` (3 service + `KTX-Common` + `KTX-Migrator` + tests), `npm ci`, `typecheck`, `lint`, `vitest`, kiểm tra type sinh, grep đổi tên/đường dẫn cứng; E2E chạy theo lịch hoặc trước khi hợp nhất vào nhánh chính. Dùng skill `tdd` (sửa lỗi nền theo "viết test đỏ trước", đặc biệt hàm tính tiền biểu giá) và `code-review` (đối chiếu spec) sau mỗi giai đoạn.

---

## 8. Rủi ro & giảm thiểu

| # | Rủi ro | Mức | Giảm thiểu |
|---|---|---|---|
| R1 | Đổi tên bỏ sót chỗ trong C#/FE/Postman/SP (lỗi chỉ lộ khi chạy) | Cao | Script đổi tên với bảng ánh xạ cố định; grep `SinhVien\|MaSinhVien\|'Student'\|/student` ở CI; test dựng DB từ trống và gọi từng SP; test hợp đồng OpenAPI (mục 7.4) |
| R2 | *(bỏ do D5: chưa có dữ liệu thật, không còn rủi ro DB thật dựng từ `CSDL.sql`)* | - | - |
| R3 | Lộ dữ liệu cá nhân (số CCCD, chuỗi raw QR, họ tên, địa chỉ) khi đã ở Internet; không còn ảnh CCCD vì không lưu ảnh (D8) | Cao | Che số; chuỗi raw chỉ Admin đọc; không log; phân quyền; chỉ-thêm, khách tự xóa nội dung (D10, D11, xem R27, R28); mã hóa cột/đĩa và backup (xem R26); xem xét Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân (cần xác minh nghĩa vụ cụ thể: thông báo và sự đồng ý của khách) |
| R4 | Phơi Internet trước khi đóng lỗ hổng nền (`register` mở, secret lộ, tài khoản khóa vẫn đăng nhập) | Cao | Cổng kiểm tra: không công khai khi chưa xong P0-B, P1-C; Cloudflare Access cho toàn bộ trong thời gian chuyển tiếp |
| R5 | Tin nhầm `CF-Connecting-IP`/`X-Forwarded-For` từ nguồn không phải Cloudflare/loopback, dẫn tới giả IP và vượt rate limit | Trung bình | Chỉ tin từ loopback (`KnownProxies`); chỉ nghe `127.0.0.1`; không có đường vào origin ngoài tunnel; kiểm thử ở P5-G |
| R6 | Nhiều agent sửa cùng file, xung đột và hồi quy | Trung bình | Bảng sở hữu file ở mục 6; gộp hoặc xếp tuần tự gói dùng chung `Database/**`, `App.tsx`, `Program.cs`, `Rooms.tsx`, `RoomsController.cs`; mỗi gói chạy test trước khi bàn giao |
| R7 | Công việc dùng chung `KTX-Common` làm cả ba service gãy cùng lúc | Trung bình | Thêm dần, có test; giữ `Program.cs` mỏng; phát hành theo từng service |
| R8 | *(bỏ do D5: không có người dùng cũ bị đăng xuất khi xoay secret/đổi vai trò)* | - | - |
| R9 | *(bỏ do D5: không có khách cũ thiếu CCCD)* | - | - |
| R10 | Đăng ký công khai bị lạm dụng (spam, quét CCCD, tạo hàng loạt) | Cao | Turnstile + WAF + rate limit nhiều lớp; phản hồi chung không lộ CCCD tồn tại; hàng chờ duyệt thủ công; giới hạn số hồ sơ chờ theo IP/ngày |
| R11 | Ảnh QR độc hại/quá lớn gửi lên endpoint quét (ảnh không được lưu, D8) | Trung bình | Kiểm magic bytes, định dạng/kích thước/số điểm ảnh, giới hạn tần suất, xử lý trong bộ nhớ rồi hủy, QR Server ít quyền (R19) |
| R12 | Dự án chạy trên một máy cá nhân: mất điện, hỏng đĩa, mất tunnel | Trung bình | Backup ngoài máy kèm diễn tập khôi phục; dịch vụ tự khởi động; cảnh báo khi tunnel xuống; tài liệu khôi phục |
| R13 | Tên và giá trị trạng thái `Khoa` (khoa/ngành) và trạng thái khóa gây nhầm | Thấp | Đặt giá trị trạng thái rõ ràng (ví dụ `BiKhoa`), ghi trong file thuật ngữ |
| R14 | Giới hạn gói Cloudflare miễn phí (số quy tắc WAF/rate limit, Access) ảnh hưởng thiết kế | Thấp | Cần xác minh theo gói thực tế; nếu thiếu quy tắc, ưu tiên bảo vệ đăng nhập và đăng ký, phần còn lại làm ở origin |
| R15 | Mất đồng bộ giữa tài liệu spec (a)/(b)/03 và kế hoạch này | Trung bình | Tên cột/trạng thái ở đây là giả định chung; sau khi các spec chốt, rà soát lại mục 4 (migration) và các gói P3-P4 trước khi giao |
| R16 | Các phát hiện nhóm (ii) bị bỏ quên khi thiết kế mới triển khai thiếu (ví dụ chưa có hóa đơn mới nhưng đã tắt sinh hóa đơn cũ) | Trung bình | Tắt tính năng theo cờ cấu hình, không xóa; checklist đóng từng ID ở Giai đoạn 4 |
| R17 | Biểu giá nhiều bậc tính sai tiền (ranh giới bậc, bậc 0 đồng, phòng chưa gán biểu giá, đổi hiệu lực giữa kỳ) và đổi biểu giá làm lệch hóa đơn cũ | Cao | Chốt quy ước ranh giới một lần ở spec 03; test bảng ví dụ viết trước (mục 7.1); hóa đơn lưu chi tiết từng bậc đã tính (không tính lại); biểu giá mặc định có sẵn từ seed; cảnh báo ở giao diện khi sửa biểu giá đang được dùng |
| R18 | Gói biểu giá (P4-A2, P4-H) chạm chung file với gói hóa đơn/phòng và bị xung đột | Trung bình | Phân tách file rõ ở mục 6.5 (A2 sở hữu `08_*`, A1 sở hữu `13_*` và `07_*`; P4-H sở hữu `PriceTiers*`, `Rooms.tsx`, phần biểu giá của `RoomsController.cs`); A2 phát hành giao diện hàm tính tiền trước |
| R19 | **QR Server là mã bên thứ ba** (Node, nhiều thư viện giải mã ảnh gồm WASM/native), chưa được rà soát; một lỗ hổng ở đây xử lý ảnh do người lạ gửi lên | Cao | Rà soát trước khi bật đăng ký công khai (P3-H): ghim phiên bản và `package-lock.json`, `npm audit`, kiểm giấy phép, đọc phần nhận file/giải mã; chạy bằng tài khoản dịch vụ ít quyền; giới hạn kích thước/số điểm ảnh; chỉ nhận byte ảnh từ NguoiDung (không dùng chế độ `url`); cập nhật định kỳ |
| R20 | QR Server **mặc định mở và nghe mọi địa chỉ** (`HOST=0.0.0.0`, `API_KEYS` để trống thì cả API mở); `/docs`, `/guide`, `/metrics`, `/healthz` luôn mở không cần khóa | Cao | `HOST=127.0.0.1`, `API_KEYS` bắt buộc, không route nào qua proxy/tunnel tới QR Server, tường lửa chặn cổng 3717 ngoài loopback, kiểm thử ở P5-G |
| R21 | QR Server **lưu cache trong RAM** (LRU theo SHA-256 ảnh, trả `cached`) nên dữ liệu CCCD đã giải mã còn nằm trong bộ nhớ tiến trình tới khi bị đẩy ra hoặc khởi động lại; `GET /v1/stats` lộ thống kê; **giới hạn tần suất theo IP**: mọi lời gọi từ NguoiDung đến từ `127.0.0.1` nên dùng chung một xô (mặc định 120 yêu cầu/60 giây) làm đăng ký nghẽn cho mọi người, và hàng đợi worker nhỏ trả 503 khi bận | Trung bình | Giảm/tắt cache nếu cấu hình hỗ trợ (cần xác minh biến cấu hình), khởi động lại định kỳ, không dump bộ nhớ vào log; nâng `RATE_LIMIT_MAX` vừa đủ và đặt giới hạn thật ở NguoiDung/Cloudflare (theo IP khách); NguoiDung xử lý 503 bằng thông báo thử lại, giới hạn đồng thời |
| R22 | QR Server là điểm phụ thuộc đơn: ngừng chạy thì không đăng ký được | Trung bình | Dịch vụ tự khởi động lại, health/readiness check và cảnh báo (P5-F), thứ tự khởi động trước NguoiDung, không có ngoại lệ nhập tay (D6) và nhân viên không tải ảnh hộ (D9); khi QR Server hỏng khách chờ và thử lại sau |
| R23 | QR CCCD **không chứng minh người đăng ký là chủ thẻ** (ai có ảnh thẻ cũng quét được); không có OTP nên SĐT có thể là của người khác hoặc bị đăng ký trước ("chiếm" SĐT làm tên đăng nhập) | Cao | Tài khoản `ChoXacMinh` không dùng được chức năng khách; nhân viên xác minh SĐT thủ công qua Zalo và đối chiếu thẻ gốc khi bàn giao phòng; nhân viên có quyền từ chối/giải phóng SĐT đã bị đăng ký bậy; Turnstile + rate limit theo IP và theo SĐT; phản hồi chung không lộ SĐT/CCCD đã tồn tại |
| R24 | Quên mật khẩu xử lý tại quầy phụ thuộc quy trình người: nhân viên đặt lại sai người, mật khẩu tạm lộ | Trung bình | Bắt buộc xác nhận đã đối chiếu CCCD, mật khẩu tạm ngẫu nhiên hiển thị một lần, buộc đổi lần đầu, nhật ký người thực hiện, chỉ vai trò được phép; không đặt lại hộ qua kênh chat |
| R25 | Số CCCD thật lọt vào repo, test, log hoặc ảnh chụp màn hình. *Phần SĐT hiển thị cho thành viên nhóm Zalo và xin đồng ý nằm ngoài phạm vi hệ thống (D7): nhân viên tự xử.* | Trung bình | Test dùng dữ liệu tổng hợp; quét repo tìm chuỗi 12 chữ số trước khi commit; không log chuỗi QR/CCCD |
| R26 | Lưu chuỗi raw QR và số CCCD trong DB (D8), **giữ dòng lịch sử vĩnh viễn và tích lũy thành danh sách (D10), nội dung CCCD do khách tự xóa được (D11)** làm CSDL và bản sao lưu thành mục tiêu giá trị cao | Cao | Mã hóa cột (Always Encrypted hoặc `ENCRYPTBYKEY`) hoặc ít nhất mã hóa đĩa (BitLocker) và bản sao lưu; TDE không có ở SQL Server Express (cần xác minh); chỉ Admin đọc chuỗi raw, UI luôn che số; không log; tài khoản DB riêng cho từng service với quyền tối thiểu; kiểm thử khôi phục bản sao lưu đã mã hóa; không đưa dữ liệu thật vào seed/test |
| R27 | Quyền yêu cầu xóa dữ liệu cá nhân: D11 đã cho khách tự xóa CCCD lập tức (sau khi trả phòng, D12). **Còn lại (cần xác minh pháp lý): nghĩa vụ lưu hồ sơ đăng ký tạm trú/lưu trú theo quy định có thể buộc cơ sở lưu thông tin CCCD trong thời hạn nhất định** kể cả sau khi khách rời đi, nên cho xóa ngay sau trả phòng có thể mâu thuẫn; dữ liệu đã nằm trong bản sao lưu cũ vẫn còn | Trung bình | Xác minh quy định về lưu trú/tạm trú với cơ quan có thẩm quyền hoặc tư vấn pháp lý; thông báo cho khách ở trang hướng dẫn; bản sao lưu có vòng đời hữu hạn (xoay vòng 14 ngày) để dữ liệu đã xóa biến mất khỏi sao lưu theo thời gian |
| R28 | SP xóa CCCD là ngoại lệ duy nhất với bảng chỉ thêm, chạy với quyền cao hơn tài khoản ứng dụng, và nay đồng thời **xóa tài khoản (D14)**: lạm dụng, chiếm tài khoản khách rồi xóa dấu vết, SP bị gọi với mã khách của người khác, token cũ còn dùng được sau khi xóa, xóa nhầm không khôi phục được, hoặc tái sử dụng SĐT/CCCD đã giải phóng để đăng ký lại và đánh lừa quy trình duyệt | Trung bình | SP chỉ lấy mã khách từ JWT; nhập lại mật khẩu; chỉ cho xóa sau khi trả phòng (D12); tăng `TokenVersion` và kiểm ở mỗi yêu cầu để token cũ bị từ chối; rate limit; nhật ký sự kiện không chứa CCCD; không có đường nhân viên; trang hướng dẫn nói rõ không hoàn tác; đăng ký mới sau khi xóa vẫn qua quét QR, Turnstile và nhân viên duyệt như lần đầu; test ma trận quyền (7.1b); xác minh cách ký module/`EXECUTE AS` không mở rộng quyền ngoài phạm vi SP |
| R29 | Snapshot hợp đồng (D15) bị bỏ sót hoặc lệch: SP hóa đơn/biên lai/API còn join hồ sơ khách nên hiện NULL hoặc mất tên sau khi xóa CCCD, hoặc snapshot vô tình chứa số CCCD | Trung bình | Cột snapshot do SP lập/kích hoạt ghi, SP đọc không join hồ sơ khách (test 7.1b); DTO không có trường CCCD; rà soát FE/in ấn; thêm vào checklist P4 |

---

## 9. Câu hỏi cần chủ dự án quyết định

### 9.1 Đã chốt (không còn là câu hỏi mở)

- **D1** Giữ 3 service; đưa lên Internet qua Cloudflare Tunnel. (Câu hỏi cũ "có dùng Cloudflare không" bỏ.)
- **D2** Đăng ký bằng quét QR CCCD qua QR Server API (khách không nhập tay trường CCCD; NguoiDung gọi QR Server ở `127.0.0.1`; QR Server không đi qua tunnel).
- **D3** Đăng nhập và tạo tài khoản bằng SĐT, email tùy chọn, không OTP; nhân viên xác minh SĐT thủ công qua Zalo và thêm vào nhóm Zalo của tòa nhà; quên mật khẩu thì nhân viên đặt lại tại quầy sau khi đối chiếu CCCD. (Câu hỏi cũ "tên đăng nhập của khách mới" bỏ.)
- **D4** Biểu giá điện nước: hạn mức tính theo phòng; đổi biểu giá giữa kỳ áp từ kỳ sau; chuyển phòng giữa tháng thì cả tháng tính theo biểu giá phòng cũ. (Chỉ còn ý "phòng chưa gán biểu giá" ở câu 11.)
- **D5** Chưa có dữ liệu thật, chỉ nhận khách mới. Các câu hỏi cũ **bỏ**: dữ liệu hiện có là thật hay demo; DB dựng từ `CSDL.sql` hay file module; khách cũ thiếu CCCD; tương thích route cũ (alias `students`); cửa sổ bảo trì và xoay secret làm mọi người đăng nhập lại; sinh viên cũ đăng nhập bằng MSSV (câu 17 cũ).
- **D6** Không nhập tay CCCD ở bất kỳ đâu, kể cả nhân viên tại quầy khi QR hỏng; đăng ký bắt buộc quét hoặc tải ảnh QR. (Câu hỏi cũ 18 bỏ.)
- **D7** Việc thêm khách vào nhóm Zalo và xin đồng ý hiển thị SĐT do nhân viên tự xử ngoài hệ thống; hệ thống chỉ cung cấp liên kết và cờ. (Câu hỏi cũ 19 bỏ.)
- **D8** Không lưu ảnh QR; lưu chuỗi raw đã giải mã và các trường tách. (Phần "có lưu ảnh không" của câu hỏi cũ 11 bỏ; còn câu 6 về bảo vệ.)
- **D9** Chỉ khách tự quét/tải ảnh QR khi đăng ký; nhân viên không tải ảnh QR hộ. (Câu hỏi 12 cũ bỏ.)
- **D10** Chuỗi raw CCCD giữ thành danh sách lịch sử chỉ thêm, không bao giờ xóa, mỗi bản ghi kèm ngày đăng ký (bảng kiểu `LichSuQuetCCCD`, không có SP sửa/xóa). Phần "thời hạn lưu" của câu 6 bỏ; rủi ro pháp lý ghi ở R27 (cần xác minh).
- **D11** (sửa D10) Khách có quyền tự xóa dữ liệu CCCD: khách tự đăng nhập, gửi yêu cầu xóa, chuỗi raw và các trường tách thành NULL ngay, không chờ nhân viên; có trang hướng dẫn; dòng lịch sử giữ lại (`NgayDangKy`, `NgayXoaCCCD`), không `DELETE`; một SP riêng (quyền cao hơn, cần xác minh), chỉ chính khách gọi, nhập lại mật khẩu; nhân viên không có đường xóa.
- **D12** Chỉ cho xóa CCCD sau khi trả phòng (không còn hợp đồng hiệu lực, không đang ở, không có hồ sơ/yêu cầu thuê đang chờ duyệt). Ý "cho xóa khi đang ở" của câu 14 cũ bỏ.
- **D13** Khách cũ đã rời đi giữ tài khoản, đăng nhập lại và gửi yêu cầu thuê lần nữa như lần đầu bằng tài khoản sẵn có; nhân viên thấy cờ "khách quay lại".
- **D14** Xóa CCCD = xóa tài khoản: không đăng nhập được, JWT vô hiệu; muốn thuê lại phải đăng ký tài khoản mới bằng quét QR; SĐT và CCCD được giải phóng để đăng ký mới.
- **D15** Khi khách xóa CCCD, họ tên/SĐT/địa chỉ trên hợp đồng, hóa đơn, biên lai cũ không bị xóa theo mà giữ trong lịch sử hợp đồng; hợp đồng snapshot các trường này lúc lập/kích hoạt, hóa đơn/biên lai hiển thị từ snapshot (không join hồ sơ khách); số CCCD không nằm trong snapshot. (Ý "tên/địa chỉ có xóa theo không" của câu 14 cũ bỏ.)

### 9.2 Chưa quyết (khuyến nghị kèm theo)

1. **Điểm rèn luyện (`DiemRenLuyen`)**: *khuyến nghị* bỏ hẳn khỏi schema và mã (không có dữ liệu cũ, khái niệm chỉ có ở trường học); phương án khác: giữ như tính năng tùy chọn cho khách là sinh viên.
2. **Giữ tên `DonDangKy`** và đổi nghĩa thành hồ sơ/nguyện vọng ở (*khuyến nghị*), hay thay bằng tên mới khi spec (a)/(b) chốt mô hình?
3. **Chiến lược đổi tên**: *khuyến nghị* phương án D (dựng lại schema sạch, mục 3.3) hay phương án A (`sp_rename` từng bước, dùng nếu trước mốc đóng băng phát sinh dữ liệu thật)?
4. **Cách chạy hạ tầng**: *khuyến nghị* chạy ba service .NET và QR Server (Node) như dịch vụ Windows (giữ `Integrated Security`), proxy và `cloudflared` cũng là dịch vụ; hay đưa vào Docker (cần SQL authentication hoặc SQL Server trong container, và ánh xạ cổng QR Server `127.0.0.1:3717:3717`)? Máy chủ có chạy 24/7 không, có nguồn dự phòng?
5. **Cloudflare**: một hay hai hostname (*khuyến nghị* tách `staff.` sau Access)? Gói Cloudflare nào (ảnh hưởng số quy tắc WAF/rate limit)? Nhân viên có dùng được email/nhà cung cấp danh tính cho Access không? Tên miền đã ở Cloudflare chưa?
6. **Bảo vệ chuỗi raw CCCD (D8, D10)**: mã hóa cột (Always Encrypted/`ENCRYPTBYKEY`) hay mã hóa đĩa và bản sao lưu là đủ? Có ảnh khác nào cần lưu không (*mặc định* không có)? Chủ dự án biết rằng giữ vĩnh viễn (D10) có thể mâu thuẫn quyền yêu cầu xóa của chủ thể dữ liệu (R27, cần xác minh với tư vấn pháp lý nếu hoạt động có tính thương mại)?
7. **Phân quyền**: Officer được duyệt hồ sơ, xác minh SĐT, đặt lại mật khẩu tại quầy, xếp phòng, đặt giá, sửa biểu giá, hay chỉ Admin? (ảnh hưởng ADM2-09, ADM1-14 và P3-C, P4-B, P4-H.)
8. **Công cụ migration**: *khuyến nghị* DbUp trong `KTX-Migrator`; hay bảng `SchemaVersion` tự quản?
9. **Thứ tự phơi Internet**: chỉ phơi sau Giai đoạn 1 hoặc 2 (đã đóng lỗ hổng nền) hay chờ đủ tới Giai đoạn 3? Có chấp nhận bật Cloudflare Access cho toàn bộ trong thời gian chưa có đăng ký công khai?
10. **Giữ hay dọn** các thư mục công cụ (`.cursor/`, `.kiro/`, `.claude/`, `.vscode/`) và các file ghi chú cũ ở gốc (`findings.md`, `progress.md`, `task_plan.md`) khi `git init`?
11. **Biểu giá điện nước (spec 03, chốt trước khi giao P4-A2)**: phòng chưa được gán biểu giá thì xử lý thế nào: dùng biểu giá mặc định hay chặn sinh hóa đơn kèm báo lỗi rõ ràng?
12. **QR Server (mã bên thứ ba)**: đưa mã vào `tools/qr-server/` (ghim phiên bản) hay để ngoài repo? Ai rà soát mã (phụ thuộc, giấy phép, xử lý ảnh, cache) và khi nào (trước khi bật đăng ký công khai)? Chấp nhận tắt hoặc giảm cache trong RAM nếu cấu hình cho phép?
13. **Thời điểm đóng băng schema** (mục 4.2): *khuyến nghị* ngay trước khi bật đăng ký công khai hoặc khi có hồ sơ thật đầu tiên, cái nào đến trước. Chủ dự án xác nhận chưa có dữ liệu thật cần giữ tại mốc đó?
14. **Chặn xóa CCCD khi còn hóa đơn chưa thanh toán (D11, D12)**: *khuyến nghị* chặn (nợ chưa thu thì chưa cho xóa tài khoản, tránh mất đầu mối thu nợ); hay cho xóa và nhân viên tự thu nợ theo snapshot hợp đồng? Cần xác minh nghĩa vụ lưu hồ sơ tạm trú (R27).
