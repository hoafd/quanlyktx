# Đặc tả nghiệp vụ hiện tại & lỗ hổng nghiệp vụ

> **Loại tài liệu**: đặc tả "as-is" kèm đánh giá rủi ro nghiệp vụ và bảo mật nghiệp vụ.
> **Phạm vi hệ thống**: Gateway Ocelot (cổng 8000), KTX-Admin (8001), KTX-NguoiDung (8002), SQL Server (nghiệp vụ nằm chủ yếu trong stored procedure), Frontend React + Vite + TypeScript.
> **Phương pháp**: đọc mã theo chuỗi FE -> Gateway -> Controller -> Stored Procedure -> bảng. Không chạy cơ sở dữ liệu, không sửa mã nguồn.
> **Ngoài phạm vi**: thiết kế mô hình mới ("người thuê = khách định danh bằng CCCD"). Tài liệu này chỉ mô tả và đánh giá hiện trạng để làm nền cho phần thiết kế đó.

**Quy ước đọc**

- Mọi tham chiếu `đường dẫn:dòng` là đường dẫn tương đối tính từ gốc dự án; số dòng là dòng đã đọc trực tiếp trong mã.
- Cụm **"Cần xác minh khi chạy"** nghĩa là kết luận suy ra từ đọc mã, chưa được kiểm chứng bằng thực thi (ví dụ hành vi đồng thời, hành vi của ADO.NET khi `SET NOCOUNT ON`, dữ liệu thật trong DB đang chạy).
- Mã `BIZ-xx` là lỗ hổng/rủi ro nghiệp vụ của tài liệu này. Tài liệu không lặp lại các lỗi thuần kỹ thuật (tên trường, lint, cấu hình) đã có trong [01-database](../audit/01-database.md), [02-admin-core-finance](../audit/02-admin-core-finance.md), [03-admin-facilities-ops](../audit/03-admin-facilities-ops.md), [04-nguoidung-gateway](../audit/04-nguoidung-gateway.md), [05-frontend-core-admin](../audit/05-frontend-core-admin.md), [06-frontend-student-officer](../audit/06-frontend-student-officer.md); chỉ dẫn chiếu khi cần.
- Tập script DB được phân tích là các file module theo `Database/00_Master.sql:31-109` (`Database/01_Tables.sql` ... `Database/SeedData/17_SeedData_Sample.sql`). `Database/CSDL.sql` là bản gộp cũ "giữ để đối chiếu" (`Database/00_Master.sql:18,127`) và đã lệch với bản module (xem BIZ-32).
- Giá trị trạng thái được trích nguyên văn tiếng Việt như trong DB/mã. Không có mật khẩu, khóa bí mật hay thông tin đăng nhập mặc định nào được chép vào tài liệu này.
- Trong cùng một gạch đầu dòng hoặc ô bảng, dạng rút gọn `:dòng` đứng ngay sau một đường dẫn đầy đủ là số dòng của chính tệp đó.
- Bối cảnh từ chủ dự án: hệ thống chưa có dữ liệu thật (chỉ dữ liệu demo) và chỉ phục vụ khách mới. Vì vậy mức độ lỗ hổng không bị hạ theo hướng "phải bảo toàn dữ liệu cũ"; mọi lỗi vẫn được ghi nhận đầy đủ vì sẽ xảy ra với dữ liệu mới.

---

## 1. Tóm tắt điều hành

1. **Bức tranh chung**: nghiệp vụ lõi (cấp giường, hợp đồng, hóa đơn, thu tiền, kỷ luật) nằm trong stored procedure; C# controller chủ yếu chuyển tiếp tham số. Cơ sở dữ liệu gần như không có ràng buộc nghiệp vụ: không CHECK cho bất kỳ cột `TrangThai` nào, không UNIQUE cho khóa nghiệp vụ (giường-hợp đồng, người-hợp đồng, người-tháng-hóa đơn, phòng-tháng-chỉ số) (`Database/02_Constraints.sql`, `Database/03_Indexes.sql`). Các "máy trạng thái" chỉ là quy ước rải rác trong vài SP, còn các SP `*_Update` ghi đè trạng thái theo tham số do client gửi.
2. **Vòng đời chính bị gãy trên giao diện**: đăng ký -> duyệt -> hợp đồng `Chờ duyệt` -> người thuê xác nhận -> `Có hiệu lực`. Nút Duyệt của FE gửi body thiếu trường (controller Admin ghi đè `MaSinhVien=0`; trang Officer gửi id `undefined`); người thuê không thấy và không bấm được "xác nhận" (FE chỉ nạp hợp đồng `Có hiệu lực`, đòi trạng thái `Chờ xác nhận` không tồn tại, gọi POST trong khi API là PUT). Theo mã, trạng thái `Có hiệu lực` chỉ đạt được khi gọi API trực tiếp (**Cần xác minh khi chạy**).
3. **Kho giường/phòng không đáng tin**: duyệt chuyển phòng không đánh dấu giường mới là "Đã có người" và không chạy trong giao dịch; duyệt đơn không giữ chỗ; mọi kiểm tra "giường trống" nằm ngoài giao dịch/khóa; phòng "Đã đầy" không mở lại khi trả một phần giường. Kết quả: trùng giường, vượt sức chứa, phòng còn chỗ bị ẩn (BIZ-02, 06, 07, 18).
4. **Tính tiền sai về cấu trúc**: hóa đơn tháng thu *toàn bộ* điện/nước của phòng từ *mỗi* người; giá phòng lấy từ một trong hai dòng `MucPhi` (500.000 và 300.000) trong khi chi tiết ghi cả hai; tính theo `SinhVien.MaPhong` chứ không theo hợp đồng, không prorate, `MaHopDong` luôn NULL; hóa đơn phạt hoặc hóa đơn lập sớm chặn hóa đơn tháng (BIZ-03, 11, 12).
5. **Thu tiền không có đối soát**: biên lai không kiểm tra số tiền dương/vượt hóa đơn, không giao dịch; trạng thái `Đã thanh toán` "dính"; hóa đơn/biên lai sửa-xóa tùy ý, người thu do client khai, không có bảng nhật ký kiểm toán (BIZ-04, 10, 15).
6. **Phân quyền**: `POST /auth/register` ẩn danh cho phép tự chọn vai trò Admin (BIZ-01). Officer có gần như toàn bộ quyền của Admin ở tầng API (giá, hạ tầng, hợp đồng, hóa đơn, biên lai, hồ sơ); giao diện chỉ che bớt menu (BIZ-14).
7. **Tài khoản khi đưa lên Internet**: mật khẩu khởi tạo của người thuê trùng MSSV; không khóa/giới hạn đăng nhập (cờ khóa bị bỏ qua, `SoLanDangNhapSai` không bao giờ được dùng); JWT 24 giờ không thu hồi được (BIZ-05, 16, 17).
8. **Thiếu hẳn**: tiền cọc/hoàn cọc, chấm dứt hợp đồng - trả phòng - quyết toán, hết hạn tự động, phí trễ hạn, khóa sổ kỳ, hủy/hoàn tiền, xuất hóa đơn/biên lai, đăng ký dịch vụ theo người thuê (có danh mục `Dịch vụ` nhưng không bao giờ được tính tiền) (mục 6).
9. **Báo cáo sai số**: "tỷ lệ lấp đầy" đếm sinh viên chứ không đếm giường (có thể vượt 100%); công nợ lọc `Thang<=@Thang AND Nam<=@Nam` và bỏ qua thu một phần; doanh thu tính theo tháng hóa đơn chứ không theo ngày thu (BIZ-23).
10. **Điểm chạm cứng với "sinh viên/MSSV"** cần xử lý khi đổi sang khách/CCCD: `SinhVien.MSSV UNIQUE`, `Lop/Khoa NOT NULL`, `TaiKhoan.MaSinhVien`, claim `MaSinhVien`, vai trò `Student` hard-code ở mọi controller người dùng, mật khẩu mặc định = MSSV, `SinhVien.MaPhong` là nguồn sự thật cho hóa đơn. Chưa có CCCD, giới tính phòng, giá theo loại, dịch vụ theo người thuê (mục 3.4).
11. **Thống kê phát hiện**: 34 mục BIZ: **5 Nghiêm trọng, 12 Cao, 15 Trung bình, 2 Thấp** (mục 5).
12. **Ưu tiên** (chi tiết ở mục 7.4): trước khi mở tunnel là BIZ-01, 05, 14, 16, 17 (chiếm quyền, lộ dữ liệu); trước khi nhận khách thật là BIZ-02, 04, 03 cùng các bất biến cưỡng chế ở DB và nhật ký kiểm toán. Vì chưa có dữ liệu thật (chỉ dữ liệu demo), có thể thêm ràng buộc và đổi lược đồ ngay mà không cần di trú dữ liệu.

---

## 2. Tác nhân & phân quyền thực tế

### 2.1 Tác nhân

| Tác nhân | Cách vào hệ thống | Ghi chú thực tế |
|---|---|---|
| Khách vãng lai (ẩn danh) | `POST /auth/login`, `POST /auth/register` qua Gateway (`KTX-Gateway/KTX-Gateway/ocelot.json:17-23` chuyển `/auth/{everything}` sang `/api/auth/{everything}` của KTX-Admin) | `register` không có `[Authorize]` (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:114`) và `AddAuthorization()` không đặt FallbackPolicy (`KTX-Admin/KTX-Admin/Program.cs:106`) nên là công khai. Giao diện không có trang đăng ký (`Frontend-React/src/App.tsx:70`). |
| Admin | JWT `Role=Admin`; API `/admin/api/*` và `/auth/users/*` | Được tạo từ seed hoặc tự đăng ký (BIZ-01). |
| Officer ("Nhân viên") | JWT `Role=Officer`; API `/admin/api/*` | Cùng bộ controller với Admin (`[Authorize(Roles = "Admin,Officer")]` ở cấp lớp). Giao diện Officer chỉ có 8 trang (kể cả bảng điều khiển và đổi mật khẩu; `Frontend-React/src/App.tsx:137-145`). |
| Student ("Sinh viên", người thuê hiện tại) | JWT `Role=Student`; API `/user/api/*` của KTX-NguoiDung | Danh tính suy từ claim `MaTaiKhoan` -> `TaiKhoan.MaSinhVien` (ví dụ `KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:124-168`). |
| Vai trò `User` | Có trong CHECK (`Database/02_Constraints.sql:115`) và là DEFAULT của cột (`Database/01_Tables.sql:111`) | Không có endpoint nào cho phép `User` (controller Admin: `Admin,Officer`; controller người dùng: `Student`); chỉ đăng nhập và đổi mật khẩu được. Vai trò "chết". |
| Hệ thống (job nền) | `OverdueBillService` chạy hằng ngày | Ghi `ThongBaoQuaHan` với `NguoiTao='System'` (`KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:53-77`). |

### 2.2 Ma trận vai trò x chức năng (thực tế ở tầng API; ghi chú giao diện nếu khác)

| Chức năng | Ẩn danh | Student | Officer | Admin | Lệch so với hợp lý / ghi chú |
|---|---|---|---|---|---|
| Đăng nhập `POST /auth/login` | Có | Có | Có | Có | Không giới hạn số lần thử; cờ khóa bị bỏ qua (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:48,83-97`) |
| Tự đăng ký `POST /auth/register` | **Có, tự chọn vai trò** | Có | Có | Có | **Nghiêm trọng** (BIZ-01, BIZ-16); API công khai dù FE không có trang |
| Đổi mật khẩu của chính mình | Không | Có (`KTX-NguoiDung/KTX-NguoiDung/Controllers/StudentsController.cs:173-240`) | Có (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:212-249`) | Có | Không thu hồi token cũ; endpoint Student báo lỗi dù đã đổi (xem 4.9) |
| Xem/sửa/khóa/reset/xóa tài khoản | Không | Không | Không | Có | Đúng vai trò, nhưng bảo vệ chỉ theo tên `admin`/`officer` (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:363`) (BIZ-31) |
| Tòa/phòng/giường: xem | Không | Có (tòa, phòng, phòng trống, phòng hiện tại) | Có | Có | |
| Tòa/phòng/giường: thêm/sửa/xóa | Không | Không | **Có** | Có | Officer nên không cấu hình hạ tầng; FE Officer không có trang nhưng API cho phép (`KTX-Admin/KTX-Admin/Controllers/BuildingsController.cs:11`, `KTX-Admin/KTX-Admin/Controllers/RoomsController.cs:11`, `KTX-Admin/KTX-Admin/Controllers/BedsController.cs:11`) |
| Hồ sơ người thuê: thêm/sửa/xóa (kèm tạo tài khoản mặc định) | Không | Chỉ sửa hồ sơ của mình (HoTen, NgaySinh, GioiTinh, SDT, Email, DiaChi) | **Có** | Có | Người thuê tự đổi họ tên/ngày sinh/giới tính (BIZ-30) |
| Đơn đăng ký ở KTX: tạo | Không | Có (của mình) | Có (nhập hộ) | Có | Không giới hạn số đơn (BIZ-28) |
| Đơn đăng ký: duyệt/từ chối/xóa | Không | Không | Có | Có | Duyệt tự sinh hợp đồng; trang Officer lỗi `maDangKy` vs `maDon` |
| Yêu cầu chuyển phòng: tạo | Không | Có (chỉ qua API; FE không có form) | Có | Có | `PhongHienTai` do client khai (BIZ-28) |
| Yêu cầu chuyển phòng: duyệt (tự động chuyển) | Không | Không | Có | Có | Không ghi người duyệt (BIZ-15) |
| Hợp đồng: tạo/sửa/xóa/gia hạn | Không | Không | **Có** | Có | Trạng thái và giá do client gửi (BIZ-08) |
| Hợp đồng: xác nhận (kích hoạt) | Không | **Có (chủ hợp đồng tự xác nhận)** | Không có endpoint | Không có endpoint | Người thuê tự kích hoạt hợp đồng của mình (BIZ-21) |
| Hợp đồng: chấm dứt/trả phòng | Không có luồng | Không có | Không có | Không có | Chỉ "mô phỏng" bằng sửa trạng thái (BIZ-09) |
| Chỉ số điện nước: nhập/sửa/xóa/nhập Excel | Không | Không | Có (FE Officer có trang) | Có | Không khóa sau khi lập hóa đơn (BIZ-25, 26) |
| Lập hóa đơn tháng (2 endpoint tương đương) | Không | Không | **Có** | Có | FE chỉ Admin; cả hai endpoint gọi cùng SP (xem 4.6) |
| Hóa đơn: tạo tay/sửa/xóa/chi tiết | Không | Chỉ xem của mình | **Có** | Có | Sửa hóa đơn đã thu không kiểm soát (BIZ-04, 13) |
| Biên lai thu tiền: tạo/sửa/xóa | Không | Chỉ xem của mình | **Có** | Có | BIZ-04, 10 |
| Mức phí (`MucPhi`) và bậc giá (`BacGia`) | Không | Xem mức phí | **Có** | Có | Officer tự đổi giá (`KTX-Admin/KTX-Admin/Controllers/FeesController.cs:11`, `KTX-Admin/KTX-Admin/Controllers/PriceTiersController.cs:11`) |
| Cấu hình phí tối thiểu (`CauHinhPhi`) | Không | Không | Không | Có | Admin-only (`KTX-Admin/KTX-Admin/Controllers/CauHinhPhiController.cs:11`): không nhất quán với `MucPhi`/`BacGia` |
| Kỷ luật & điểm rèn luyện | Không | Xem của mình | Có | Có | Phạt tiền do một nhân viên tự đặt (BIZ-29) |
| Thông báo quá hạn | Không | Xem của mình | Tạo/sửa/xóa | Tạo/sửa/xóa | Nhân viên đổi người nhận/nội dung tùy ý (BIZ-33) |
| Báo cáo thống kê | Không | Không | Có | Có | Số liệu sai (BIZ-23) |

### 2.3 Cách hệ thống xác định danh tính và "người thực hiện"

- **Student**: mọi controller của `KTX-NguoiDung` lấy `MaSinhVien` từ DB theo claim `MaTaiKhoan`, kiểm tra tài khoản và hồ sơ chưa bị xóa nhưng **không kiểm tra cờ khóa `TaiKhoan.TrangThai`** (ví dụ `KTX-NguoiDung/KTX-NguoiDung/Controllers/BillsController.cs:197-216`). Quyền sở hữu hóa đơn được kiểm tra đúng (`KTX-NguoiDung/KTX-NguoiDung/Controllers/BillsController.cs:105-109,147-150`).
- **Admin/Officer**: không tra lại DB; chấp nhận token trong 24 giờ.
- **Cột người tạo/sửa (`NguoiTao`, `NguoiCapNhat`, `NguoiThu`)** có bốn nguồn khác nhau: (a) claim `MaTaiKhoan` dạng số (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:264`); (b) `User.Identity?.Name` tức tên đăng nhập (`KTX-Admin/KTX-Admin/Controllers/ReportsController.cs:234`, `KTX-Admin/KTX-Admin/Controllers/ChangeRequestsController.cs:111`); (c) **do client tự khai trong body** (`KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:135-158,160-208`, `KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:96-172`, `KTX-Admin/KTX-Admin/Controllers/RegistrationController.cs:100-145`); (d) chuỗi cố định `"System"`, `"Admin"`, `"Student"` (`KTX-NguoiDung/KTX-NguoiDung/Controllers/ContractsController.cs:156`). Không có nơi nào lưu lịch sử thay đổi (BIZ-15).

---

## 3. Mô hình dữ liệu nghiệp vụ

### 3.1 Sơ đồ thực thể (rút gọn)

```mermaid
erDiagram
    ToaNha ||--o{ Phong : "MaToaNha"
    Phong ||--o{ Giuong : "MaPhong"
    Phong |o--o{ SinhVien : "MaPhong (nguồn sự thật thứ hai)"
    SinhVien ||--o{ HopDong : "MaSinhVien"
    Giuong ||--o{ HopDong : "MaGiuong"
    SinhVien |o--o| TaiKhoan : "MaSinhVien (filtered unique)"
    SinhVien ||--o{ HoaDon : "MaSinhVien"
    Phong |o--o{ HoaDon : "MaPhong (nullable)"
    HopDong |o--o{ HoaDon : "MaHopDong (nullable, thực tế luôn NULL)"
    HoaDon ||--o{ ChiTietHoaDon : "MaHoaDon"
    HoaDon ||--o{ BienLaiThu : "MaHoaDon"
    Phong ||--o{ ChiSoDienNuoc : "MaPhong (không UNIQUE theo tháng)"
    SinhVien ||--o{ DonDangKy : "MaSinhVien"
    Phong |o--o{ DonDangKy : "MaPhongDeXuat"
    SinhVien ||--o{ YeuCauChuyenPhong : "MaSinhVien"
    Phong ||--o{ YeuCauChuyenPhong : "PhongHienTai (client khai)"
    Phong |o--o{ YeuCauChuyenPhong : "PhongMongMuon"
    SinhVien ||--o{ KyLuat : "MaSinhVien"
    SinhVien ||--o{ DiemRenLuyen : "MaSinhVien"
    SinhVien ||--o{ ThongBaoQuaHan : "MaSinhVien"
    HoaDon |o--o{ ThongBaoQuaHan : "MaHoaDon (nullable)"

    ToaNha {
        int MaToaNha PK
        string TenToaNha
        int SoTang
    }
    Phong {
        int MaPhong PK
        int MaToaNha FK
        string SoPhong
        int SoGiuong
        string LoaiPhong
        decimal GiaPhong
        string TrangThai
    }
    Giuong {
        int MaGiuong PK
        int MaPhong FK
        string SoGiuong
        string TrangThai
    }
    SinhVien {
        int MaSinhVien PK
        string MSSV UK
        string HoTen
        string Lop
        string Khoa
        string GioiTinh
        int MaPhong FK
    }
    TaiKhoan {
        int MaTaiKhoan PK
        string TenDangNhap UK
        string VaiTro
        bool TrangThai
        int MaSinhVien FK
    }
    HopDong {
        int MaHopDong PK
        int MaSinhVien FK
        int MaGiuong FK
        date NgayBatDau
        date NgayKetThuc
        decimal GiaPhong
        string TrangThai
    }
    HoaDon {
        int MaHoaDon PK
        int MaSinhVien FK
        int MaPhong FK
        int MaHopDong FK
        int Thang
        int Nam
        decimal TongTien
        string TrangThai
        date HanThanhToan
    }
    ChiTietHoaDon {
        int MaChiTiet PK
        int MaHoaDon FK
        string LoaiChiPhi
        int SoLuong
        decimal DonGia
        decimal ThanhTien
    }
    BienLaiThu {
        int MaBienLai PK
        int MaHoaDon FK
        decimal SoTienThu
        date NgayThu
        string PhuongThucThanhToan
        string NguoiThu
    }
    ChiSoDienNuoc {
        int MaChiSo PK
        int MaPhong FK
        int Thang
        int Nam
        int ChiSoDien
        int ChiSoNuoc
    }
    DonDangKy {
        int MaDon PK
        int MaSinhVien FK
        int MaPhongDeXuat FK
        string TrangThai
    }
    YeuCauChuyenPhong {
        int MaYeuCau PK
        int MaSinhVien FK
        int PhongHienTai FK
        int PhongMongMuon FK
        string TrangThai
    }
    KyLuat {
        int MaKyLuat PK
        int MaSinhVien FK
        string LoaiViPham
        decimal MucPhat
        string TrangThai
    }
    DiemRenLuyen {
        int MaDiem PK
        int MaSinhVien FK
        int Thang
        int Nam
        decimal DiemSo
        string XepLoai
    }
    ThongBaoQuaHan {
        int MaThongBao PK
        int MaSinhVien FK
        int MaHoaDon FK
        string NoiDung
        string TrangThai
    }
    MucPhi {
        int MaMucPhi PK
        string LoaiPhi
        decimal GiaTien
        string DonVi
    }
    CauHinhPhi {
        int MaCauHinh PK
        string Loai
        decimal MucToiThieu
    }
    BacGia {
        int MaBac PK
        string Loai
        int ThuTu
        int TuSo
        int DenSo
        decimal DonGia
    }
```

Nguồn định nghĩa bảng: `Database/01_Tables.sql:18-405` (ToaNha 18, Phong 37, Giuong 59, SinhVien 78, TaiKhoan 105, MucPhi 129, CauHinhPhi 149, BacGia 166, HopDong 186, HoaDon 209, BienLaiThu 236, KyLuat 257, DiemRenLuyen 279, DonDangKy 300, YeuCauChuyenPhong 322, ChiSoDienNuoc 346, ChiTietHoaDon 369, ThongBaoQuaHan 390). Ba bảng cấu hình `MucPhi`, `CauHinhPhi`, `BacGia` không có khóa ngoại tới bất kỳ chứng từ nào (giá không được "đóng băng" vào hóa đơn, xem BIZ-24). Mọi bảng có xóa mềm `IsDeleted` và bốn cột dấu vết (`NgayTao`, `NguoiTao`, `NgayCapNhat`, `NguoiCapNhat`).

### 3.2 Ràng buộc DB thực sự tồn tại

| Loại | Có | Không có |
|---|---|---|
| UNIQUE/Index duy nhất | `SinhVien.MSSV` (`Database/01_Tables.sql:81`, tính cả bản ghi đã xóa mềm), `TaiKhoan.TenDangNhap` (`Database/01_Tables.sql:107`), filtered unique `SinhVien.Email`, `TaiKhoan.Email`, `TaiKhoan.MaSinhVien` (`Database/02_Constraints.sql:175,184,222`) | Hợp đồng theo giường/theo người; hóa đơn theo (người, tháng, năm); chỉ số theo (phòng, tháng, năm); số phòng/số giường trong tòa/phòng; điểm rèn luyện theo (người, tháng, năm); số hiệu biên lai |
| CHECK | Ngày kết thúc hợp đồng > bắt đầu (`Database/02_Constraints.sql:26`), tháng/năm hóa đơn (`Database/02_Constraints.sql:34`), chỉ số >= 0, điểm 0-100 (`Database/02_Constraints.sql:166`), độ dài MSSV 5-20 (`Database/02_Constraints.sql:71`), độ dài mật khẩu >= 6 (`Database/02_Constraints.sql:99`), `VaiTro` thuộc `Admin, Officer, Student, User` (`Database/02_Constraints.sql:115`), `HopDong.GiaPhong >= 0` (`Database/02_Constraints.sql:124`), định dạng email/điện thoại | **Mọi cột `TrangThai`**; `SoTienThu > 0`; `TongTien >= 0`; `SoGiuong` khớp số giường; `DonGia`, `ThanhTien` >= 0 |
| Khóa ngoại | Mọi quan hệ ở sơ đồ 3.1 | `KyLuat` <-> `HoaDon` (hóa đơn phạt không liên kết kỷ luật); `HoaDon.MaHopDong` được khai nhưng không bao giờ được điền khi lập hàng tháng |
| Index | Chỉ index tra cứu/FK thông thường (`Database/03_Indexes.sql`) | Không có index duy nhất nghiệp vụ nào |

### 3.3 Từ vựng trạng thái thực tế

Các số dòng dạng `:n` ở cột "Mặc định" là dòng trong `Database/01_Tables.sql`.

| Thực thể.cột | Mặc định | Giá trị do mã thực sự đặt | Giá trị chỉ có ở seed hoặc FE | Ai đặt / kiểm soát |
|---|---|---|---|---|
| `HopDong.TrangThai` | `Chờ duyệt` (`Database/01_Tables.sql:193`) | `Chờ duyệt`; `Có hiệu lực` (`Database/StoredProcedures/06_SP_HopDong.sql:457`); chuỗi **tùy ý** do client gửi qua `sp_HopDong_Create/Update` | Seed: `Đã hết hạn` (`Database/SeedData/17_SeedData_Sample.sql:597`). Form Admin: `Đã xác nhận`, `Đã hủy`, `Hết hạn` (`Frontend-React/src/pages/admin/Contracts.tsx:198-203`). FE người thuê: `Chờ xác nhận` (`Frontend-React/src/pages/student/Contract.tsx:42`) | Không CHECK; không mã nào tự đặt "hết hạn" |
| `Giuong.TrangThai` | `Trống` (`:63`) | `Trống`, `Đã có người` | | `sp_Giuong_Update` ghi đè tùy ý (`Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:388-407`) |
| `Phong.TrangThai` | `Trống` (`:45`) | `Trống`, `Đã đầy` | Seed: `Đã có người` (`Database/SeedData/17_SeedData_Sample.sql:77-78`) | `sp_Phong_Update` ghi đè tùy ý (`Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:197-222`) |
| `DonDangKy.TrangThai` | `Chờ duyệt` (`:306`) | `Chờ duyệt`, `Đã duyệt`, `Từ chối` (tự động từ chối: `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:163-164`) | | Client gửi tự do |
| `YeuCauChuyenPhong.TrangThai` | `Chờ duyệt` (`:329`) | `Chờ duyệt`, `Đã duyệt`, `Từ chối` | | Client gửi tự do |
| `HoaDon.TrangThai` | `Chưa thanh toán` (`:217`) | `Chưa thanh toán`, `Đã thanh toán` | `Quá hạn` chỉ nằm trong comment (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:315`); FE tô đỏ mọi giá trị khác (`Frontend-React/src/pages/admin/Bills.tsx:30`) | Client gửi tự do khi tạo/sửa tay |
| `KyLuat.TrangThai` | `Chưa xử lý` (`:264`) | `Chưa xử lý`; `Đã xử lý` (chỉ khi sửa tay) | | Không gắn với việc nộp phạt |
| `ChiSoDienNuoc.TrangThai` | `Đã ghi` (`:354`) | `Đã ghi` | | |
| `ThongBaoQuaHan.TrangThai` | `Đã gửi` (`:396`) | `Đã gửi` | | Không có "đã đọc" |
| `TaiKhoan.VaiTro` | `User` (`:111`) | `Admin`, `Officer`, `Student` | `User` | CHECK (`Database/02_Constraints.sql:115`) |
| `TaiKhoan.TrangThai` (bit) | 1 (`:112`) | 1/0 qua endpoint khóa | | **Đăng nhập bỏ qua** (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:48`) |

### 3.4 Dữ liệu dư thừa (nguồn sự thật kép) và điểm chạm với khái niệm "sinh viên"

**Dữ liệu dư thừa gây trôi dữ liệu:**

| Dữ kiện | Nguồn 1 | Nguồn 2 | Nguồn 3 | Hậu quả |
|---|---|---|---|---|
| Người đang ở phòng nào | `SinhVien.MaPhong` (`Database/01_Tables.sql:91`) | `HopDong.MaGiuong` -> `Giuong.MaPhong` | | Hóa đơn tháng dùng nguồn 1 (`Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132`); `StudentsController` cho đặt `MaPhong` trực tiếp (`KTX-Admin/KTX-Admin/Controllers/StudentsController.cs:181`) nên người không có hợp đồng vẫn bị tính tiền |
| Giá phòng | `MucPhi` loại `Phí phòng` (2 dòng: 500.000 và 300.000, `Database/SeedData/17_SeedData_Sample.sql:517-518`) | `Phong.GiaPhong` (`Database/01_Tables.sql:43`) | `HopDong.GiaPhong` (`:192`) | Hóa đơn chỉ dùng nguồn 1; hợp đồng ghi nguồn 2 (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:181,193`) hoặc do client gửi |
| Giường/phòng có người hay không | `Giuong.TrangThai`, `Phong.TrangThai` (lưu sẵn) | Suy ra từ hợp đồng `Có hiệu lực` | | Nhiều đường ghi, không đường nào đủ (BIZ-02, 08, 18) |
| Sức chứa phòng | `Phong.SoGiuong` | Số dòng `Giuong` của phòng | | Không ràng buộc (BIZ-18) |
| Tổng tiền hóa đơn | `HoaDon.TongTien` | Tổng `ChiTietHoaDon.ThanhTien` | | Không ràng buộc; chi tiết do client nhập (BIZ-13) |
| Đã thanh toán? | `HoaDon.TrangThai`, `NgayThanhToan` | Tổng `BienLaiThu.SoTienThu` | | Có thể lệch cả hai chiều (BIZ-04, 10) |
| Giá điện/nước | `MucPhi` loại `Phí điện`, `Phí nước` (3.500 và 15.000) | `BacGia` theo bậc | `CauHinhPhi.MucToiThieu` | Công thức chỉ dùng `BacGia` và `CauHinhPhi` (`Database/StoredProcedures/13_SP_BusinessLogic.sql:183-202`); sửa `MucPhi` điện/nước không có tác dụng |

**Điểm chạm cứng với "người thuê = sinh viên (MSSV)"** (liệt kê để agent thiết kế mô hình mới nắm; không đề xuất thiết kế ở đây):

- `SinhVien.MSSV NVARCHAR(20) NOT NULL UNIQUE` (`Database/01_Tables.sql:81`) cùng CHECK độ dài 5-20 (`Database/02_Constraints.sql:71`); `Lop`, `Khoa` là `NOT NULL` (`Database/01_Tables.sql:82-83`); không có cột CCCD/quốc tịch/quê quán/ảnh giấy tờ; `GioiTinh` là chuỗi tự do (`:85`).
- `TaiKhoan.MaSinhVien` + filtered unique (`Database/02_Constraints.sql:222`); JWT mang claim `MaSinhVien`; vai trò chuỗi `Student` được hard-code trong mọi `[Authorize(Roles = "Student")]` của KTX-NguoiDung và trong `GetCurrentStudentId` (ví dụ `KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:143-145`).
- Tài khoản mặc định cho người thuê mới có `TenDangNhap = MatKhau = MSSV` (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:114-117`): định danh công khai được dùng làm bí mật.
- `SinhVien.MaPhong` là nguồn sự thật cho việc "ai bị tính tiền" (`Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132`); báo cáo công nợ và kỷ luật xuất `MSSV`, `Lop`, `Khoa` (`Database/StoredProcedures/13_SP_BusinessLogic.sql:431-446`, `Database/StoredProcedures/13_SP_BusinessLogic.sql:491-511`).
- Không có thuộc tính giới tính ở phòng/giường (`Database/01_Tables.sql:37-71`), không có loại người thuê, không có bảng dịch vụ đăng ký theo người thuê, không có tiền cọc.
- Tên route/endpoint/FE hard-code khái niệm sinh viên: `/students`, `students/profile`, `Frontend-React/src/App.tsx:104-126` (nhóm `/student`).

---

## 4. Đặc tả từng luồng

Mỗi luồng gồm: tác nhân, tiền điều kiện, các bước (FE -> Gateway -> Controller -> SP -> bảng), máy trạng thái thực, bảng "quy tắc nào được cưỡng chế ở đâu", dữ liệu sinh ra. Mọi yêu cầu từ FE đi qua Gateway theo ba route catch-all không có xác thực riêng (`KTX-Gateway/KTX-Gateway/ocelot.json:3-23`): `/admin/{everything}` -> KTX-Admin:8001, `/user/{everything}` -> KTX-NguoiDung:8002, `/auth/{everything}` -> KTX-Admin:8001 `/api/auth/...`. Gateway không có AuthenticationOptions theo route, không giới hạn tần suất, không QoS; toàn bộ kiểm soát truy cập nằm ở hai service phía sau.

### 4.1 Tòa nhà - Phòng - Giường và trạng thái

**Tác nhân**: Admin, Officer (API); giao diện chỉ Admin (`Frontend-React/src/App.tsx:83-85`). Student chỉ đọc (`KTX-NguoiDung/KTX-NguoiDung/Controllers/RoomsController.cs:22-200`).
**Tiền điều kiện**: không.

**Các bước**
1. FE `Frontend-React/src/pages/admin/Buildings.tsx`, `Frontend-React/src/pages/admin/Rooms.tsx`, `Frontend-React/src/pages/admin/Beds.tsx` gọi `/admin/api/buildings|rooms|beds` (`Frontend-React/src/utils/constants.ts:17-30`).
2. Controller `KTX-Admin/KTX-Admin/Controllers/BuildingsController.cs`, `KTX-Admin/KTX-Admin/Controllers/RoomsController.cs`, `KTX-Admin/KTX-Admin/Controllers/BedsController.cs` gọi `sp_ToaNha_*`, `sp_Phong_*`, `sp_Giuong_*`; các tên `*_Insert` là alias của `*_Create` (`Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:428-460`).
3. Bảng `ToaNha`, `Phong` (`SoGiuong`, `LoaiPhong`, `GiaPhong`, `TrangThai`), `Giuong` (`TrangThai`) (`Database/01_Tables.sql:18-71`).
4. Người thuê xem phòng trống qua `sp_Phong_GetAvailable` (`Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:240-259`) và `sp_Phong_GetEmpty` (`:285-312`), phòng hiện tại qua `SinhVien.MaPhong` (`:262-282`).

**Máy trạng thái thực**

```mermaid
stateDiagram-v2
    state "Trống" as PT
    state "Đã đầy" as PD
    [*] --> PT : tạo phòng, mặc định
    PT --> PT : có người vào nhưng còn giường Trống
    PT --> PD : sp_HopDong_Confirm khi hết giường Trống
    PD --> PT : chỉ khi mọi giường đều Trống
    PD --> PD : một giường được trả nhưng còn người ở, KHÔNG mở lại
    PT --> PD : sp_Phong_Update ghi đè tùy ý
    PD --> PT : sp_Phong_Update ghi đè tùy ý
```

```mermaid
stateDiagram-v2
    state "Trống" as GT
    state "Đã có người" as GC
    [*] --> GT : tạo giường, mặc định
    GT --> GC : sp_HopDong_Confirm
    GC --> GT : hợp đồng rời Có hiệu lực hoặc bị xóa
    GC --> GT : chuyển phòng giải phóng giường cũ
    GT --> GT : chuyển phòng KHÔNG đánh dấu giường mới là Đã có người
    GT --> GC : sp_Giuong_Update ghi đè tùy ý
    GC --> GT : sp_Giuong_Update ghi đè tùy ý
```

Nơi đặt trạng thái: phòng `Đã đầy` ở `Database/StoredProcedures/06_SP_HopDong.sql:475-483` (và `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:494-502`, nhánh không bao giờ đúng, xem 4.4); phòng về `Trống` ở `Database/StoredProcedures/06_SP_HopDong.sql:186-194`, `Database/StoredProcedures/06_SP_HopDong.sql:257-265`, `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:483-491`; giường `Đã có người` chỉ ở `Database/StoredProcedures/06_SP_HopDong.sql:465-469`.

**Quy tắc nghiệp vụ và nơi cưỡng chế**

| Quy tắc | Cưỡng chế ở đâu | Bằng chứng |
|---|---|---|
| Sức chứa phòng bằng `SoGiuong` | **KHÔNG ai cưỡng chế**: `Phong.SoGiuong` độc lập với số dòng `Giuong`, không CHECK/trigger | `Database/01_Tables.sql:41,59-71` |
| Số phòng duy nhất trong tòa; số giường duy nhất trong phòng | **KHÔNG** (không UNIQUE) | `Database/01_Tables.sql:37-71`, `Database/02_Constraints.sql`, `Database/03_Indexes.sql` |
| Không xóa tòa/phòng/giường khi còn người ở hoặc còn hợp đồng | **KHÔNG** (chỉ đặt `IsDeleted=1`) | `Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:104-116,225-237,410-422` |
| Trạng thái phòng/giường chỉ nhận giá trị hợp lệ | **KHÔNG** (không CHECK; `sp_Phong_Update`, `sp_Giuong_Update` ghi đè bằng tham số) | `Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:197-222,388-407` |
| Chỉ chào phòng còn chỗ cho người thuê | SP, nhưng bằng cờ `Phong.TrangThai='Trống'` chứ không đếm giường trống | `Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:256,307` |
| Phân phòng theo giới tính/loại | **KHÔNG** (phòng không có thuộc tính giới tính) | `Database/01_Tables.sql:37-52` |

**Dữ liệu sinh ra**: các dòng `ToaNha`, `Phong`, `Giuong` (xóa mềm). Cột người tạo/sửa phụ thuộc controller (xem 2.3).

### 4.2 Đăng ký (đơn) -> duyệt -> hợp đồng -> cấp giường

**Tác nhân**: Student (tạo đơn, xác nhận hợp đồng), Officer/Admin (duyệt/từ chối).
**Tiền điều kiện**: tài khoản `Student` gắn `MaSinhVien`; phải còn giường `Trống` trong hệ thống để SP sinh hợp đồng.

**Các bước (theo mã)**
1. Student: FE `Frontend-React/src/pages/student/Requests.tsx:44-58` gửi `POST /user/api/registrations` với `{maToaNha, maPhongYeuCau, ghiChu}` (`Frontend-React/src/pages/student/Requests.tsx:17`); API chỉ đọc `MaPhongDeXuat`, `LyDo`, `GhiChu` (`KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:171-176`), nên phòng người thuê chọn bị mất, `MaPhongDeXuat=NULL` (**Cần xác minh khi chạy**: bộ bind JSON bỏ qua trường lạ).
2. API xác định `MaSinhVien` từ token (`KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:83-85,124-168`) và gọi `sp_DonDangKy_Create` (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:91-106`) với `@NgayDangKy = DateTime.Now.Date` (`KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:95`), trạng thái mặc định `Chờ duyệt` (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:96`). Không kiểm tra đơn đang chờ, hợp đồng hiện có hay giới hạn số đơn.
3. Nhân viên duyệt: Admin FE `PUT {trangThai:'Đã duyệt'}` (`Frontend-React/src/pages/admin/Registrations.tsx:102`); Officer FE dùng `r.maDangKy` (`Frontend-React/src/pages/officer/Registrations.tsx:97-120`) trong khi API trả `maDon` (`Frontend-React/src/pages/admin/Registrations.tsx:33`) nên id không xác định.
4. `RegistrationController.Update` ghi đè **toàn bộ** đơn bằng body (`KTX-Admin/KTX-Admin/Controllers/RegistrationController.cs:130-164`); model mặc định `MaSinhVien=0`, `NgayDangKy=UtcNow` (`KTX-Admin/KTX-Admin/Models/DonDangKy.cs:6-10`), `NguoiCapNhat` lấy từ body (`KTX-Admin/KTX-Admin/Controllers/RegistrationController.cs:145`); kiểm `rows == 0` (`:147`) không bao giờ kích hoạt vì SP có `SET NOCOUNT ON`. Với body một phần của FE, SP sẽ cập nhật `MaSinhVien=0` và vi phạm khóa ngoại (**Cần xác minh khi chạy**): nút Duyệt trên FE nhiều khả năng lỗi, luồng chỉ chạy khi client gửi đủ body.
5. `sp_DonDangKy_Update` (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:113-224`):
   - ghi đè đơn (`:140-149`) **trước** khi mở giao dịch;
   - nếu trạng thái mới `Đã duyệt` và cũ khác `Đã duyệt` (`:152`): nếu người đó đã có hợp đồng `Có hiệu lực` thì đặt đơn `Từ chối` rồi RAISERROR (`:155-172`);
   - BEGIN TRAN (`:174`); chọn giường `Trống` đầu tiên của phòng đề xuất (`:178-188`), nếu không có thì giường `Trống` bất kỳ ở phòng chưa `Đã đầy` có giá thấp nhất (`:190-201`) - bỏ qua tòa/phòng người thuê muốn, không xét giới tính;
   - nếu có giường: INSERT `HopDong` bắt đầu hôm nay, kết thúc +6 tháng (`:131-132`), `GiaPhong = Phong.GiaPhong`, trạng thái `Chờ duyệt`, `NguoiTao = @NguoiCapNhat` (`:204-215`); giường **vẫn `Trống`** (comment `:212`);
   - COMMIT cả khi không tìm được giường (`:217`): đơn vẫn `Đã duyệt` nhưng không có hợp đồng, không thông báo, không lỗi.
6. Người thuê xác nhận: `PUT /user/api/contracts/my/{id}/confirm` (`KTX-NguoiDung/KTX-NguoiDung/Controllers/ContractsController.cs:121-203`) -> `sp_HopDong_Confirm` (`Database/StoredProcedures/06_SP_HopDong.sql:391-503`): kiểm hợp đồng `Chờ duyệt` (`:408-419`), giường vẫn `Trống` (`:426-436`), người đó chưa có hợp đồng `Có hiệu lực` khác (`:438-449`) - **ngoài giao dịch, không khóa**; sau đó trong BEGIN TRAN (`:452-502`): hợp đồng -> `Có hiệu lực`, giường -> `Đã có người`, phòng -> `Đã đầy` nếu hết giường `Trống`, `SinhVien.MaPhong` = phòng của giường. Không kiểm tra ngày.
7. FE người thuê: `Frontend-React/src/pages/student/Contract.tsx:19` nạp `/my/current`, nhưng API chỉ trả hợp đồng `Có hiệu lực` còn trong hạn (`KTX-NguoiDung/KTX-NguoiDung/Controllers/ContractsController.cs:66-119`, điều kiện `:91`); nút xác nhận chỉ hiện khi `trangThai === 'Chờ xác nhận'` (`Frontend-React/src/pages/student/Contract.tsx:42`) và gọi `POST` (`Frontend-React/src/pages/student/Contract.tsx:32`) trong khi API là `PUT` (`KTX-NguoiDung/KTX-NguoiDung/Controllers/ContractsController.cs:121`). Theo mã, người thuê không thể xác nhận bằng giao diện (**Cần xác minh khi chạy**).
8. Đường tắt của nhân viên: `POST /admin/api/contracts` (`KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:96-120`) -> `sp_HopDong_Create` (`Database/StoredProcedures/06_SP_HopDong.sql:84-131`): giường phải `Trống` (`:97-113`), người đó không có hợp đồng `Có hiệu lực` (`:116-125`) (không xét `Chờ duyệt`); nhận `@TrangThai`, `@GiaPhong`, `NguoiTao` từ client; không chiếm giường.

**Máy trạng thái - đơn đăng ký (và yêu cầu chuyển phòng có cùng ba giá trị)**

```mermaid
stateDiagram-v2
    state "Chờ duyệt" as DK_CD
    state "Đã duyệt" as DK_DD
    state "Từ chối" as DK_TC
    [*] --> DK_CD : tạo đơn, Student hoặc nhân viên
    DK_CD --> DK_DD : PUT trangThai Đã duyệt, SP tạo hợp đồng Chờ duyệt
    DK_CD --> DK_TC : PUT trangThai Từ chối
    DK_CD --> DK_TC : SP tự từ chối nếu người đó đã có hợp đồng Có hiệu lực
    DK_DD --> DK_CD : PUT bất kỳ, không bị chặn
    DK_DD --> DK_TC : PUT bất kỳ, không bị chặn
    DK_TC --> DK_CD : PUT bất kỳ, không bị chặn
    DK_TC --> DK_DD : PUT Đã duyệt, lại tạo hợp đồng
```

**Máy trạng thái - hợp đồng**

```mermaid
stateDiagram-v2
    state "Chờ duyệt" as HD_CD
    state "Có hiệu lực" as HD_HL
    state "Chuỗi tự do" as HD_TD
    [*] --> HD_CD : sinh từ duyệt đơn hoặc sp_HopDong_Create mặc định
    [*] --> HD_TD : sp_HopDong_Create nhận TrangThai từ client
    HD_CD --> HD_HL : sp_HopDong_Confirm do chính người thuê gọi
    HD_CD --> HD_HL : sp_HopDong_Update đặt Có hiệu lực, không chiếm giường
    HD_TD --> HD_HL : sp_HopDong_Update đặt Có hiệu lực, không chiếm giường
    HD_HL --> HD_TD : sp_HopDong_Update sang chuỗi khác, giải phóng giường
    HD_HL --> [*] : sp_HopDong_Delete xóa mềm, giải phóng giường
```

`Chuỗi tự do` gồm cả `Đã hết hạn` (seed), `Đã xác nhận`, `Đã hủy`, `Hết hạn` (form Admin: `Frontend-React/src/pages/admin/Contracts.tsx:198-203`) và bất cứ chuỗi nào client gửi: không SP nào nhận biết các giá trị đó ngoài việc "rời khỏi `Có hiệu lực`".

**Quy tắc nghiệp vụ và nơi cưỡng chế**

| Quy tắc | Cưỡng chế ở đâu | Bằng chứng |
|---|---|---|
| Người thuê chỉ tạo đơn cho chính mình | C# (danh tính từ token -> DB) | `KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:83-85,124-168` |
| Mỗi người một đơn đang chờ / giới hạn số đơn | **KHÔNG** | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:91-106` |
| Không duyệt khi đã có hợp đồng hiệu lực | SP (EXISTS, không khóa) | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:155-172` |
| Giường phải trống khi tạo hợp đồng | SP (đọc rồi ghi, không giữ chỗ) | `Database/StoredProcedures/06_SP_HopDong.sql:97-113` |
| Một giường không có hai hợp đồng hiệu lực | Chỉ lúc `Confirm`, ngoài giao dịch; DB **không** ràng buộc | `Database/StoredProcedures/06_SP_HopDong.sql:421-436`; `Database/02_Constraints.sql`; `Database/03_Indexes.sql` |
| Một người một hợp đồng hiệu lực | SP kiểm ở ba nơi; DB **không** unique | `Database/StoredProcedures/06_SP_HopDong.sql:116-125,438-449`; `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:155-160` |
| Hợp đồng không chồng thời gian | **KHÔNG** (chỉ CHECK kết thúc > bắt đầu) | `Database/02_Constraints.sql:26` |
| Phòng/tòa người thuê đề xuất được tôn trọng | **KHÔNG** (rơi về phòng rẻ nhất) | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:190-201` |
| Giới tính / loại người thuê phù hợp phòng | **KHÔNG** | `Database/01_Tables.sql:37-71` |
| Ngày hợp đồng khớp ngày vào ở | **KHÔNG** (bắt đầu = ngày duyệt, cố định 6 tháng) | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:131-132` |
| Duyệt chỉ sinh hợp đồng một lần cho mỗi đơn | **KHÔNG** (điều kiện dựa trên việc đổi trạng thái; bật/tắt sẽ sinh hợp đồng mới) | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:152,213-214` |
| Giá hợp đồng theo bảng giá | **KHÔNG** (`Phong.GiaPhong` hoặc client; hóa đơn lại dùng `MucPhi`) | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:181,193`; `KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:96-120` |

**Dữ liệu sinh ra**: `DonDangKy`; `HopDong` (`Chờ duyệt`); sau xác nhận: cập nhật `HopDong`, `Giuong`, `Phong`, `SinhVien.MaPhong`. Duyệt đơn không tạo thông báo cho người thuê.

### 4.3 Hợp đồng: xác nhận, gia hạn, chấm dứt, trả phòng

- **Xác nhận**: xem 4.2 bước 6-7; chỉ người thuê tự thực hiện, không có endpoint cho nhân viên (`KTX-Admin/KTX-Admin/Controllers/ContractsController.cs` không gọi `sp_HopDong_Confirm`).
- **Sửa hợp đồng** (`PUT /admin/api/contracts/{id}`): `KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:122-172` -> `sp_HopDong_Update` (`Database/StoredProcedures/06_SP_HopDong.sql:135-209`) ghi đè người thuê, giường, ngày, giá, trạng thái, ghi chú bằng tham số (`:198-208`). Nếu trạng thái cũ là `Có hiệu lực` và mới khác (`:159`): `SinhVien.MaPhong = NULL` theo **tham số** `@MaSinhVien` (`:167-171`), giường cũ -> `Trống` (`:176-180`), phòng -> `Trống` chỉ khi không còn giường nào khác `Trống` (`:186-194`), còn lại giữ nguyên. Chiều ngược lại (vào `Có hiệu lực` qua `Update`) **không** đặt giường `Đã có người`, không đặt `SinhVien.MaPhong`, không kiểm giường trống.
- **Gia hạn** (`POST /admin/api/contracts/{id}/extend`): `KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:231-305` đọc hợp đồng, cộng `AddMonths(request.SoThangGiaHan)`, ghi lại qua `sp_HopDong_Update`; không kiểm `SoThangGiaHan > 0`, trạng thái, chồng lấn, không tính phí/giá mới; `NguoiCapNhat` lấy từ claim (`:270`). `sp_HopDong_Extend` (`Database/StoredProcedures/06_SP_HopDong.sql:353-387`) tồn tại nhưng không được controller Admin gọi. FE hook gửi `{ngayKetThuc}` (`Frontend-React/src/hooks/useContracts.ts:16`) khác với trường API đọc (**Cần xác minh khi chạy**).
- **Chấm dứt/trả phòng**: không có endpoint, SP hay trang giao diện. Hai cách "mô phỏng": (1) sửa trạng thái hợp đồng sang chuỗi khác `Có hiệu lực` (form Admin cho `Đã hủy`, `Hết hạn`) kích hoạt nhánh giải phóng ở `Database/StoredProcedures/06_SP_HopDong.sql:157-196`; (2) xóa mềm `sp_HopDong_Delete` (`Database/StoredProcedures/06_SP_HopDong.sql:213-274`) với cùng logic giải phóng. Không có: ngày trả phòng thực tế, chốt chỉ số điện nước, hóa đơn cuối kỳ, đối trừ cọc, biên bản bàn giao, kiểm tra công nợ trước khi trả.
- **Hết hạn tự động**: không có mã nào đặt hợp đồng sang hết hạn; trạng thái `Đã hết hạn` chỉ có ở seed (`Database/SeedData/17_SeedData_Sample.sql:597`); job nền duy nhất chỉ xử lý hóa đơn (`KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:53-77`). Người thuê giữ giường và `SinhVien.MaPhong` vô thời hạn và tiếp tục bị lập hóa đơn tháng (`Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132`).

| Quy tắc | Cưỡng chế ở đâu | Bằng chứng |
|---|---|---|
| Hợp đồng đang hiệu lực phải còn trong hạn | Chỉ ở màn hình người thuê (`my/current`); không ở SP lập hóa đơn hay SP giường | `KTX-NguoiDung/KTX-NguoiDung/Controllers/ContractsController.cs:91`; `Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132` |
| Chấm dứt phải trả giường/phòng đúng người | SP, nhưng dựa vào tham số `@MaSinhVien` do client gửi và không giao dịch | `Database/StoredProcedures/06_SP_HopDong.sql:157-196` |
| Không chấm dứt khi còn nợ | **KHÔNG** | (không có mã) |
| Gia hạn có giới hạn/phí | **KHÔNG** | `KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:231-305` |

### 4.4 Chuyển phòng

**Tác nhân**: Student (tạo qua API), Officer/Admin (tạo hộ, duyệt).

**Các bước (theo mã)**
1. Tạo yêu cầu: `POST /user/api/change-requests` (`KTX-NguoiDung/KTX-NguoiDung/Controllers/ChangeRequestsController.cs:69-129`), trong đó `PhongHienTai` **do client gửi** (`:84`, DTO `:178-184`), `PhongMongMuon` tùy chọn; `sp_YeuCauChuyenPhong_Create` (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:372-388`) không kiểm gì. Giao diện người thuê chỉ liệt kê yêu cầu (`Frontend-React/src/pages/student/Requests.tsx:26`), không có form tạo; nhân viên tạo hộ ở `Frontend-React/src/pages/admin/ChangeRequests.tsx:95`.
2. Duyệt: FE gửi `PUT {trangThai:'Đã duyệt'}` (`Frontend-React/src/pages/admin/ChangeRequests.tsx:106`; Officer: `Frontend-React/src/pages/officer/ChangeRequests.tsx:32`) -> `ChangeRequestsController.Update` (`KTX-Admin/KTX-Admin/Controllers/ChangeRequestsController.cs:122-171`, **không truyền `NguoiCapNhat`**) -> `sp_YeuCauChuyenPhong_Update` (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:395-521`). Cùng vấn đề body một phần như 4.2 bước 4 (`PhongHienTai` mặc định 0 vi phạm khóa ngoại; **Cần xác minh khi chạy**).
3. SP ghi trạng thái mới **trước** (`:420-430`). Nếu `Đã duyệt` mới và `@PhongMongMuon` không NULL (`:433`): lấy giường `Trống` đầu tiên của phòng mong muốn (`:436-440`); nếu có: tìm hợp đồng `Có hiệu lực` còn trong hạn (`:445-451`); giải phóng giường cũ (`:456-460`); đổi `HopDong.MaGiuong` và `SinhVien.MaPhong` (`:464-480`) **chỉ khi tìm được hợp đồng**; phòng cũ -> `Trống` nếu hết người, tính theo `@PhongHienTai` do client (`:483-491`); phòng mới -> `Đã đầy` nếu hết giường trống (`:494-502`); chèn thông báo "đã được chuyển" (`:517-518`) kể cả khi không di chuyển được gì. Nếu phòng mong muốn không còn giường `Trống`: đơn vẫn `Đã duyệt`, không báo lỗi, không thông báo.
4. **Không có lệnh nào đánh dấu giường mới là `Đã có người`** (trong `:442-519` chỉ có một UPDATE `Giuong`, ở `:456-460`, đặt giường cũ `Trống`); không có giao dịch; `HopDong.GiaPhong` không đổi theo phòng mới (`:466-471`). Hệ quả: nhánh "phòng mới -> Đã đầy" ở `:494-502` không bao giờ đúng, giường mới vẫn bị coi là trống (BIZ-02).

| Quy tắc | Cưỡng chế ở đâu | Bằng chứng |
|---|---|---|
| Phòng hiện tại là phòng thực của người thuê | **KHÔNG** (client khai; SP dùng giá trị đó để cập nhật trạng thái phòng) | `KTX-NguoiDung/KTX-NguoiDung/Controllers/ChangeRequestsController.cs:84`; `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:483-491` |
| Phòng mong muốn khác phòng hiện tại, còn chỗ, hợp giới tính | **KHÔNG** (chỉ kiểm có giường `Trống` lúc duyệt) | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:436-442` |
| Phải có hợp đồng hiệu lực mới được chuyển | **KHÔNG** (không có hợp đồng thì chỉ gửi thông báo sai lệch) | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:445-480,517-518` |
| Tính nguyên tử (giường cũ, giường mới, hợp đồng, phòng) | **KHÔNG** (không BEGIN TRAN) | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:395-521` |
| Ghi nhận người duyệt | **KHÔNG** (controller không truyền `NguoiCapNhat`) | `KTX-Admin/KTX-Admin/Controllers/ChangeRequestsController.cs:122-171` |
| Giới hạn tần suất/số lần chuyển, phí chuyển | **KHÔNG** | (không có mã) |

### 4.5 Mức phí, cấu hình phí, bậc giá điện nước

- **`MucPhi`** (danh mục): `Phí phòng 4 người` 500.000, `Phí phòng 2 người` 300.000 (cùng `LoaiPhi='Phí phòng'`), `Phí điện` 3.500, `Phí nước` 15.000, `Phí dịch vụ` 50.000 và `Phí bảo trì` 20.000 (cùng `LoaiPhi='Dịch vụ'`) (`Database/SeedData/17_SeedData_Sample.sql:516-522`). Chỉ các dòng `Phí phòng` được hóa đơn sử dụng (`Database/StoredProcedures/13_SP_BusinessLogic.sql:148-150,335-338`). Các dòng `Dịch vụ` chỉ được hiển thị cho người thuê (`Frontend-React/src/pages/student/Services.tsx:17`) và không SP nào tính tiền (không có chuỗi `Dịch vụ` trong `Database/StoredProcedures/13_SP_BusinessLogic.sql`).
- **`CauHinhPhi`**: mức tiêu thụ tối thiểu cho `Điện`/`Nước`, seed đều 0 (`Database/SeedData/17_SeedData_Sample.sql:531-533`); được áp dụng ở `Database/StoredProcedures/13_SP_BusinessLogic.sql:183-189,252-258`. Chỉ Admin sửa được (`KTX-Admin/KTX-Admin/Controllers/CauHinhPhiController.cs:11`).
- **`BacGia`**: bậc theo `Loai` (`Điện`/`Nước`), `ThuTu`, `TuSo`..`DenSo`, `DonGia`. Số đơn vị trong bậc = `DenSo - TuSo + 1` (`Database/StoredProcedures/13_SP_BusinessLogic.sql:44-45`), nên bậc điện 1 seed `0..50` có 51 kWh còn bậc 2 `51..100` có 50 kWh (`Database/SeedData/17_SeedData_Sample.sql:544-545`). Không kiểm tra bậc liền kề/không chồng nhau.
- **Xem trước**: `POST /admin/api/reports/calculate-electricity|water` (`KTX-Admin/KTX-Admin/Controllers/ReportsController.cs:255-320`) -> `sp_TinhTienDien`/`sp_TinhTienNuoc` (`Database/StoredProcedures/13_SP_BusinessLogic.sql:20-108`).
- **Sửa giá**: Admin và Officer (`MucPhi`: `KTX-Admin/KTX-Admin/Controllers/FeesController.cs:11`; `BacGia`: `KTX-Admin/KTX-Admin/Controllers/PriceTiersController.cs:11`); các SP không có kiểm tra nào (không có RAISERROR/THROW/IF EXISTS/BEGIN TRAN/CHECK trong `Database/StoredProcedures/08_SP_MucPhi_CauHinhPhi_BacGia.sql`).

| Quy tắc | Cưỡng chế ở đâu | Bằng chứng |
|---|---|---|
| Một loại phí phòng đang hiệu lực | **KHÔNG** (seed có hai dòng `Phí phòng` đang bật) | `Database/SeedData/17_SeedData_Sample.sql:517-518` |
| Giá có ngày hiệu lực / lưu phiên bản | **KHÔNG** (sửa giá áp dụng ngay cho lần lập hóa đơn kế tiếp) | `Database/01_Tables.sql:129-179` |
| Bậc giá liên tục, không chồng nhau, bậc cuối vô hạn | **KHÔNG** | `Database/StoredProcedures/08_SP_MucPhi_CauHinhPhi_BacGia.sql` |
| Chỉ người có quyền cao đổi giá | **KHÔNG** (Officer đổi được giá và bậc giá) | `KTX-Admin/KTX-Admin/Controllers/FeesController.cs:11`; `KTX-Admin/KTX-Admin/Controllers/PriceTiersController.cs:11` |

### 4.6 Chỉ số điện nước -> tính tiền -> hóa đơn tháng -> chi tiết hóa đơn

**Tác nhân**: Officer/Admin nhập chỉ số; Officer/Admin (API) lập hóa đơn; Student xem.

**Các bước (theo mã)**
1. Nhập chỉ số tích lũy theo (phòng, tháng, năm): `POST /admin/api/meter-readings` (`KTX-Admin/KTX-Admin/Controllers/MeterReadingsController.cs:68-99`) -> `sp_ChiSoDienNuoc_Create` (`Database/StoredProcedures/09_SP_ChiSoDienNuoc.sql:76-124`). Chỉ có CHECK `>= 0` và tháng/năm hợp lệ (`Database/02_Constraints.sql`); không unique theo (phòng, tháng, năm), không so với tháng trước, `NguoiTao` từ body, sửa được bất cứ lúc nào kể cả sau khi đã lập hóa đơn.
2. Lập hóa đơn tháng: `POST /admin/api/bills/calculate-monthly?thang&nam` (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:250-285`; FE `Frontend-React/src/pages/admin/Bills.tsx:87`) **hoặc** `POST /admin/api/reports/generate-monthly-bills` (`KTX-Admin/KTX-Admin/Controllers/ReportsController.cs:220-253`; FE `Frontend-React/src/hooks/useBills.ts:17`). Cả hai gọi cùng `sp_TaoHoaDonHangThang` (`Database/StoredProcedures/13_SP_BusinessLogic.sql:112-362`; alias `sp_HoaDon_GenerateMonthly` ở `:519-530`). Không kiểm tra `thang` 1-12, năm hợp lý hay kỳ đã khóa; người gọi được ghi theo hai cách khác nhau (claim `MaTaiKhoan` so với `Identity.Name`).
3. Bên trong SP, với mỗi `SinhVien` chưa xóa **có `MaPhong`** (`Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132`, không xét hợp đồng):
   - tiền phòng = `GiaTien` của dòng `MucPhi` `LoaiPhi='Phí phòng'` đang bật (`:148-150`); nếu có nhiều dòng, câu `SELECT @biến = ...` lấy một dòng không xác định;
   - tiền điện = (chỉ số điện tháng này - tháng trước) **của phòng** (`:170-180`), thiếu dòng chỉ số nào thì coi bằng 0; áp mức tối thiểu `CauHinhPhi` kể cả khi không có chỉ số (`:183-189`); tính theo bậc `BacGia` (`:192-227`); chênh lệch âm cho kết quả 0 lặng lẽ (`:192`);
   - tiền nước tương tự (`:234-301`);
   - `TongTien = phòng + điện + nước` (`:303`) - **không chia cho số người ở**;
   - nếu đã có hóa đơn **bất kỳ loại nào** cho (người, tháng, năm) thì bỏ qua (`:305-312`);
   - INSERT `HoaDon` không có `MaHopDong`, hạn thanh toán = cuối tháng + 7 ngày (`:315-318`); chèn `ThongBaoQuaHan` "Hóa đơn tháng ... đã được tạo" (`:323-330`);
   - chi tiết: **tất cả** dòng `Phí phòng` đang bật (`:335-338`), `Điện` và `Nước` với `DonGia=0` và `ThanhTien` = tổng (`:341-351`).
4. SP trả `SoLuongHoaDon`; không giao dịch, không idempotency; lỗi giữa chừng để lại tập hóa đơn dở dang.
5. Hóa đơn tạo tay: `POST /admin/api/bills` (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:125-156`) nhận `TongTien`, `TrangThai` từ client; chi tiết hóa đơn (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:332-418`) nhận `ThanhTien` từ client, không cập nhật `TongTien`, `sp_ChiTietHoaDon_Update` khai báo tham số bắt buộc `@MaHoaDon` (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:493`) nhưng lệnh gọi ở `KTX-Admin/KTX-Admin/Controllers/BillsController.cs:375-380` không truyền, nên sửa dòng chi tiết nhiều khả năng luôn lỗi (**Cần xác minh khi chạy**); nếu gọi được, SP chỉ lọc theo `MaChiTiet` (`:512`) và cho đổi cả `MaHoaDon` lẫn `ThanhTien` (`:503-511`).
6. Người thuê xem hóa đơn và chi tiết của mình (`KTX-NguoiDung/KTX-NguoiDung/Controllers/BillsController.cs:21-160`).

**Máy trạng thái - hóa đơn**

```mermaid
stateDiagram-v2
    state "Chưa thanh toán" as HDN_CTT
    state "Đã thanh toán" as HDN_DTT
    [*] --> HDN_CTT : lập hóa đơn tháng, hóa đơn phạt, tạo tay
    [*] --> HDN_DTT : tạo tay với TrangThai do client gửi
    HDN_CTT --> HDN_CTT : thu một phần, không có trạng thái riêng
    HDN_CTT --> HDN_DTT : tổng biên lai lớn hơn hoặc bằng TongTien
    HDN_CTT --> HDN_DTT : sp_HoaDon_Update sửa tay
    HDN_DTT --> HDN_CTT : sp_HoaDon_Update sửa tay
    HDN_DTT --> HDN_DTT : xóa hoặc sửa biên lai, trạng thái không tự đảo lại
```

`Quá hạn` chỉ xuất hiện trong một comment (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:315`) và không bao giờ được gán.

**Quy tắc nghiệp vụ và nơi cưỡng chế**

| Quy tắc | Cưỡng chế ở đâu | Bằng chứng |
|---|---|---|
| Mỗi người một hóa đơn mỗi tháng | SP kiểm COUNT theo (người, tháng, năm) mà không phân loại; DB **không** unique | `Database/StoredProcedures/13_SP_BusinessLogic.sql:305-312` |
| Chỉ tính cho người có hợp đồng hiệu lực | **KHÔNG** (theo `SinhVien.MaPhong`) | `Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132` |
| Chia điện nước theo số người ở | **KHÔNG** (mỗi người nhận toàn bộ) | `Database/StoredProcedures/13_SP_BusinessLogic.sql:170-177,239-246,303` |
| Giá phòng theo hợp đồng/loại phòng | **KHÔNG** (một dòng `MucPhi` bất kỳ) | `Database/StoredProcedures/13_SP_BusinessLogic.sql:148-150` |
| Tính theo ngày ở thực tế (prorate) | **KHÔNG** | `Database/StoredProcedures/13_SP_BusinessLogic.sql:303` |
| Có chỉ số tháng trước/tháng này mới lập | **KHÔNG** (thiếu thì coi bằng 0; tháng đầu tính dồn toàn bộ số công tơ) | `Database/StoredProcedures/13_SP_BusinessLogic.sql:153-189` |
| `TongTien` bằng tổng chi tiết | **KHÔNG** (chi tiết `Phí phòng` có thể chứa hai dòng, `Điện/Nước` đơn giá 0) | `Database/StoredProcedures/13_SP_BusinessLogic.sql:335-351` |
| Khóa chỉ số/giá sau khi lập hóa đơn; khóa kỳ | **KHÔNG** | `Database/StoredProcedures/09_SP_ChiSoDienNuoc.sql:76-124` |
| Toàn vẹn khi lập hàng loạt | **KHÔNG** (không giao dịch, không idempotency) | `Database/StoredProcedures/13_SP_BusinessLogic.sql:112-362` |

### 4.7 Thu tiền -> công nợ -> quá hạn -> thông báo

**Tác nhân**: Officer/Admin (thu tiền, API); hệ thống (nhắc quá hạn); Student (xem).

**Các bước (theo mã)**
1. Nhập biên lai: `POST /admin/api/receipts` (`KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:135-158`; `NguoiThu`, `NguoiTao`, `NgayThu`, `SoTienThu` đều từ body) -> `sp_BienLaiThu_Create` (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:264-323`): đọc `TongTien` (`:281-283`), INSERT biên lai (`:292-293`), tính tổng đã thu (`:298-300`); nếu tổng `>= TongTien`: hóa đơn `Đã thanh toán`, `NgayThanhToan = NgayThu` (`:303-311`); nếu chưa đủ: chỉ cập nhật `NgayCapNhat` (`:313-319`), trạng thái giữ `Chưa thanh toán`.
2. Sửa biên lai (đổi được cả `MaHoaDon`, `SoTienThu`): `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:327-349`; xóa mềm: `:353-364`. Cả hai **không tính lại** trạng thái hóa đơn.
3. Nhắc quá hạn: `OverdueBillService` (`KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:53-77`) hằng ngày chèn `ThongBaoQuaHan` cho hóa đơn `Chưa thanh toán` có `HanThanhToan` đã qua (tối đa một thông báo mỗi hóa đơn mỗi ngày nhờ `NOT EXISTS` ở `:71-77`, lặp lại vô thời hạn); nội dung dùng `TongTien` đầy đủ (không trừ phần đã thu) và nhắc "tránh bị xử lý kỷ luật" (`:130-133`) dù không có quy tắc kỷ luật tự động nào; không đặt `Quá hạn`, không tính phí trễ hạn, không khóa dịch vụ.
4. Người thuê xem hóa đơn, biên lai, thông báo của mình (`KTX-NguoiDung/KTX-NguoiDung/Controllers/BillsController.cs`, `KTX-NguoiDung/KTX-NguoiDung/Controllers/ReceiptsController.cs`, `KTX-NguoiDung/KTX-NguoiDung/Controllers/NotificationsController.cs`); không có thanh toán trực tuyến, không có xác nhận chuyển khoản.
5. Công nợ: `sp_BaoCaoCongNo` (xem 4.10).

| Quy tắc | Cưỡng chế ở đâu | Bằng chứng |
|---|---|---|
| `SoTienThu > 0` | **KHÔNG** | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:264-323`; `Database/01_Tables.sql:239` |
| Tổng thu không vượt `TongTien` | **KHÔNG** (chỉ so `>=` để đổi trạng thái) | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:303` |
| Trạng thái hóa đơn luôn khớp tổng biên lai | **KHÔNG** (chỉ tính lúc tạo biên lai, một chiều) | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:303-319,327-364` |
| Người thu là người đăng nhập | **KHÔNG** (`NguoiThu` từ body) | `KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:135-158` |
| Biên lai bất biến sau khi lập | **KHÔNG** (sửa/xóa tùy ý, đổi hóa đơn) | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:327-364` |
| Tính nguyên tử khi hai người cùng thu | **KHÔNG** (không giao dịch/khóa) | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:264-323` |
| Số hiệu biên lai duy nhất, chống nhập trùng | **KHÔNG** (khóa duy nhất là `MaBienLai` tự tăng) | `Database/01_Tables.sql:236-250` |
| Hóa đơn quá hạn đổi trạng thái / chịu phí / bị chặn dịch vụ | **KHÔNG** (chỉ thông báo) | `KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:53-77` |

### 4.8 Kỷ luật -> phạt -> hóa đơn phạt; điểm rèn luyện

**Tác nhân**: Officer/Admin; Student xem.

**Các bước (theo mã)**
1. `POST /admin/api/violations` (`KTX-Admin/KTX-Admin/Controllers/ViolationsController.cs:102-138`, không truyền `NguoiTao`) -> `sp_KyLuat_Create` (`Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:84-195`):
   - INSERT `KyLuat` `Chưa xử lý` (`:103-104`);
   - số điểm trừ suy ra từ **từ khóa trong `LoaiViPham`** (`:110-117`): "nội quy" 5, "mất trật tự"/"gây rối" 10, "hư hỏng"/"phá hoại" 15, còn lại 5;
   - trừ `DiemRenLuyen` của tháng vi phạm **chỉ nếu dòng điểm đã tồn tại** (`:120-137`), xếp loại lại theo ngưỡng 90/80/70/60; nếu có hai dòng cho cùng tháng thì trừ cả hai;
   - nếu `MucPhat > 0`: gọi `sp_HoaDon_Create` tạo hóa đơn phạt (`Thang/Nam` của ngày vi phạm, `MaHopDong NULL`, hạn = ngày vi phạm + 7, ghi chú "Hóa đơn phí phạt kỷ luật: ...") (`:141-165`), rồi tìm lại mã hóa đơn bằng `LIKE` trên ghi chú (`:168-175`);
   - chèn `ThongBaoQuaHan` cho người bị phạt (`:178-192`); trả `MaKyLuat` (`:194`).
2. C# dùng `ExecuteScalar` nên khi `MucPhat > 0` đọc được **mã hóa đơn phạt** (kết quả đầu tiên đến từ `sp_HoaDon_Create`) thay vì `MaKyLuat` (`KTX-Admin/KTX-Admin/Controllers/ViolationsController.cs:117-118`), dẫn tới trả về sai bản ghi sau khi tạo.
3. Sửa/xóa kỷ luật (`Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:198-238`) không đảo điểm, không đụng hóa đơn; đổi được `MaSinhVien`.
4. Điểm rèn luyện: thêm/sửa tay (`Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:347-389`); `XepLoai` do client gửi; không có tiến trình tạo dòng điểm hằng tháng; không unique theo (người, tháng, năm); CHECK điểm 0-100 (`Database/02_Constraints.sql:166`).
5. Trạng thái `Đã xử lý` chỉ đặt tay; việc thanh toán hóa đơn phạt không cập nhật `KyLuat` (không có khóa ngoại giữa hai bảng).
6. Điểm và kỷ luật không tác động tới đăng ký, gia hạn hay chuyển phòng: `DiemRenLuyen|KyLuat` chỉ xuất hiện trong `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql` và báo cáo `sp_BaoCaoKyLuat` (`Database/StoredProcedures/13_SP_BusinessLogic.sql:480-511`).

| Quy tắc | Cưỡng chế ở đâu | Bằng chứng |
|---|---|---|
| Loại vi phạm theo danh mục chuẩn | **KHÔNG** (khớp từ khóa tự do) | `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:110-117` |
| Mức phạt có trần, cần phê duyệt | **KHÔNG** | `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:141-165` |
| Điểm bị trừ khi chưa có dòng điểm | **KHÔNG** (bỏ qua lặng lẽ) | `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:120-137` |
| Kỷ luật liên kết hóa đơn phạt | **KHÔNG** (dò bằng `LIKE`, dễ nhầm khi đồng thời) | `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:168-175` |
| Khiếu nại/miễn giảm/hủy phạt có đảo bút toán | **KHÔNG** | `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:198-238` |

### 4.9 Tài khoản, vai trò, khóa/mở khóa, đổi/đặt lại mật khẩu

**Các bước và quy tắc (theo mã)**
- **Tạo tài khoản**: (1) tự động khi tạo hồ sơ người thuê: `sp_SinhVien_Create` (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:85-124`) tạo `TaiKhoan` với `TenDangNhap = MatKhau = MSSV` (lưu rõ) nếu chưa có `TenDangNhap` đó (`:114-117`), không giao dịch; `StudentsController.Create` báo "username/password = MSSV" (`KTX-Admin/KTX-Admin/Controllers/StudentsController.cs:122-156`, đặc biệt `:150`); (2) `POST /auth/register` ẩn danh (BIZ-01); (3) Admin qua `sp_TaiKhoan_Create/Insert` (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:335-351,466-479`).
- **Đăng nhập** (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:28-112`): tra theo `TenDangNhap` và `IsDeleted=0` (`:36`); sai tên hoặc sai mật khẩu cùng một thông điệp (`:41,84`); mật khẩu BCrypt, hoặc nếu còn là chuỗi rõ thì so sánh và nâng cấp lên BCrypt (`:52-81`); **`TrangThai` được đọc (`:48`) nhưng không kiểm trước khi cấp token**; không đếm lần sai (`SoLanDangNhapSai`, `NgayKhoa` chỉ xuất hiện ở model `KTX-Admin/KTX-Admin/Models/TaiKhoan.cs:17-18`, không bao giờ được cập nhật hay kiểm); token 24 giờ (`:105`).
- **Đổi mật khẩu bản thân**: Admin service `POST /auth/change-password` `[Authorize]` (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:212-249`); người thuê dùng `KTX-NguoiDung/KTX-NguoiDung/Controllers/StudentsController.cs:173-240`: kiểm mật khẩu cũ (`:194-215`), băm BCrypt rồi gọi `sp_TaiKhoan_ChangePassword` (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:396-409`, có `SET NOCOUNT ON`) và coi `result > 0` là thành công (`:229`). **Cần xác minh khi chạy**: nếu `ExecuteNonQuery` trả -1, endpoint trả "Không thể đổi mật khẩu" (400) dù mật khẩu đã được đổi.
- **Quản trị (Admin-only)**: danh sách (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:171`), sửa vai trò/trạng thái/`MaSinhVien` (`:291-338`; `sp_TaiKhoan_Update` nhận mọi giá trị, `Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:355-378`), xóa mềm (`:340-381`, chỉ chặn hai tên `admin`/`officer` ở `:363`, vẫn cho tự xóa hoặc xóa Admin khác), đặt lại mật khẩu tùy ý không buộc đổi (`:383-415`), khóa/mở khóa (`:417-458`, chặn theo tên; vô hiệu vì đăng nhập bỏ qua `TrangThai`). Tất cả trong `KTX-Admin/KTX-Admin/Controllers/AuthController.cs`.
- **Thu hồi quyền**: không có. Token khóa/xóa vẫn dùng được API Admin tới khi hết hạn; API người dùng kiểm `IsDeleted` mỗi lần nhưng không kiểm `TrangThai` (`KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:136`).

| Trạng thái tài khoản | Cách đặt | Tác dụng thực tế |
|---|---|---|
| `IsDeleted = 1` | `DELETE /auth/users/{id}` | Chặn đăng nhập mới và API người dùng; token Admin/Officer cũ vẫn sống tới 24 giờ |
| `TrangThai = 0` (khóa) | `PUT /auth/users/{id}/lock` | **Không có tác dụng** với đăng nhập hay API (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:48`; `KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:136` không kiểm) |
| Đổi `VaiTro` | `PUT /auth/users/{id}` | Có hiệu lực ở lần đăng nhập kế tiếp; không vô hiệu token cũ |

### 4.10 Báo cáo thống kê

Các endpoint ở `KTX-Admin/KTX-Admin/Controllers/ReportsController.cs` (`[Authorize(Roles = "Admin,Officer")]`, dòng 11) gọi các SP ở `Database/StoredProcedures/13_SP_BusinessLogic.sql`:

| Báo cáo | SP | Công thức thực tế | Sai lệch so với tên gọi |
|---|---|---|---|
| Tỷ lệ lấp đầy | `sp_BaoCaoTyLeLapDay` (`:366-392`) | Đếm **sinh viên** nối theo `SinhVien.MaPhong` rồi chia cho số phòng (`:380-388`) | Cột `SoPhongCoSinhVien` thực là số sinh viên; có thể vượt 100%; không dựa số giường; tham số tháng/năm được gán nhưng không dùng (`:373-374`) |
| Doanh thu | `sp_BaoCaoDoanhThu` (`:396-417`) | Gom theo tháng/năm của **hóa đơn**; "đã thu" = hóa đơn trạng thái `Đã thanh toán` đủ số tiền (`:411`) | Không theo ngày thu thực tế; thu một phần không được tính; hóa đơn phạt lẫn vào |
| Công nợ | `sp_BaoCaoCongNo` (`:421-449`) | `Thang <= @Thang AND Nam <= @Nam` và trạng thái `Chưa thanh toán`, cộng `TongTien` (`:444-445`) | Loại các tháng của năm trước nếu tháng lọc nhỏ hơn tháng đó; bỏ qua thu một phần; không có phân tuổi nợ |
| Điện nước | `sp_BaoCaoDienNuoc` (`:453-477`) | `SUM/AVG` của chỉ số tích lũy theo tòa (`:467-470`) | Không phải lượng tiêu thụ |
| Kỷ luật | `sp_BaoCaoKyLuat` (`:480-511`) | Liệt kê theo tháng của ngày vi phạm | Tương đối đúng |

---

## 5. Lỗ hổng nghiệp vụ

Thang mức độ: **Nghiêm trọng** (chiếm quyền hệ thống, hoặc làm sai tiền/kho chỗ ở trong luồng thông thường, hoặc gian lận không truy vết); **Cao** (sai lệch dữ liệu/tiền khai thác được bởi người trong hệ thống hoặc xảy ra ở luồng phổ biến); **Trung bình** (cần điều kiện đặc biệt hoặc tác động hạn chế); **Thấp**. "Lớp sửa" là nơi nên cưỡng chế quy tắc (mục 7). Vì chưa có dữ liệu thật, mức độ không bị hạ với lý do bảo toàn dữ liệu cũ; các lỗi dưới đây sẽ xảy ra với dữ liệu mới.

### 5.1 Bảng tổng hợp

| ID | Mức | Lỗ hổng | Bằng chứng chính | Lớp sửa |
|---|---|---|---|---|
| BIZ-01 | Nghiêm trọng | Tự đăng ký ẩn danh với vai trò tùy chọn (kể cả Admin) | `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:114-139`; `KTX-Gateway/KTX-Gateway/ocelot.json:17-23` | C#, Gateway, SP |
| BIZ-02 | Nghiêm trọng | Duyệt chuyển phòng không chiếm giường mới, không giao dịch | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:433-520` | SP, DB |
| BIZ-03 | Nghiêm trọng | Hóa đơn tháng thu toàn bộ điện nước của phòng từ mỗi người | `Database/StoredProcedures/13_SP_BusinessLogic.sql:170-177,303` | SP |
| BIZ-04 | Nghiêm trọng | Sửa/xóa hóa đơn và biên lai đã thu, không kiểm soát, không dấu vết | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:108-154,327-364` | SP, C#, DB |
| BIZ-05 | Nghiêm trọng | Mật khẩu khởi tạo đoán được, không giới hạn thử, khóa tài khoản vô hiệu | `Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:114-117`; `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:48` | C#, Gateway, SP |
| BIZ-06 | Cao | Cấp giường không giữ chỗ, kiểm tra ngoài giao dịch, không UNIQUE | `Database/StoredProcedures/06_SP_HopDong.sql:97-125,421-452` | SP, DB |
| BIZ-07 | Cao | Duyệt đơn lặp sinh nhiều hợp đồng; duyệt "thành công" không có giường; bỏ qua phòng yêu cầu | `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:152,190-217` | SP |
| BIZ-08 | Cao | `sp_HopDong_Update` sửa tự do; từ vựng trạng thái lệch FE-SP-seed | `Database/StoredProcedures/06_SP_HopDong.sql:135-209`; `Frontend-React/src/pages/admin/Contracts.tsx:198-203` | SP, C#, FE |
| BIZ-09 | Cao | Không có chấm dứt, trả phòng, hết hạn tự động | `Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132`; `KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:53-77` | SP, C# (job) |
| BIZ-10 | Cao | Biên lai không ràng buộc số tiền, không giao dịch, "đã thanh toán" dính, người thu do client khai | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:264-323` | SP, DB |
| BIZ-11 | Cao | Hai nguồn giá phòng; `MucPhi` có hai dòng `Phí phòng` nên tổng khác chi tiết | `Database/StoredProcedures/13_SP_BusinessLogic.sql:148-150,335-338` | SP, DB |
| BIZ-12 | Cao | Lập hóa đơn theo `MaPhong` thay vì hợp đồng; không prorate; hóa đơn phạt/lập sớm chặn hóa đơn tháng | `Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132,305-318` | SP, DB |
| BIZ-13 | Cao | Hóa đơn và chi tiết tạo tay do client định (`TongTien`, `ThanhTien`, `TrangThai`) | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:86-139,472-529` | SP, C# |
| BIZ-14 | Cao | Officer có quyền Admin ở tầng API (giá, hạ tầng, hợp đồng, hóa đơn, biên lai) | `KTX-Admin/KTX-Admin/Controllers/PriceTiersController.cs:11`; `KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:12` | C# |
| BIZ-15 | Cao | Không có nhật ký kiểm toán; cột người thực hiện thiếu hoặc do client khai | `KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:135-158`; `KTX-Admin/KTX-Admin/Controllers/ChangeRequestsController.cs:122-171` | DB, C#, SP |
| BIZ-16 | Cao | Chiếm danh tính qua `register` với `MaSinhVien` hoặc tên đăng nhập đoán trước | `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:134-135`; `Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:114` | C#, SP |
| BIZ-17 | Cao | Rò rỉ PII và thông tin nội bộ (lỗi chi tiết, JWT trong localStorage, tài khoản demo, CORS mở) | `Frontend-React/src/pages/auth/Login.tsx:82-102`; `Frontend-React/src/api/apiClient.ts:157` | C#, FE, Gateway |
| BIZ-18 | Trung bình | Trạng thái phòng không phản ánh sức chứa; phòng đầy không mở lại | `Database/StoredProcedures/06_SP_HopDong.sql:186-194`; `Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:256` | SP, DB |
| BIZ-19 | Trung bình | Xóa mềm tạo bản ghi mồ côi; biên lai biến mất khi xóa hóa đơn | `Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql:104-116,225-237,410-422`; `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:221` | SP |
| BIZ-20 | Trung bình | Không có quy tắc giới tính/loại phòng khi xếp chỗ | `Database/01_Tables.sql:37-52,85` | DB, SP |
| BIZ-21 | Trung bình | Người thuê tự kích hoạt hợp đồng, không kiểm thời hạn, cọc, xác minh | `KTX-NguoiDung/KTX-NguoiDung/Controllers/ContractsController.cs:121-203`; `Database/StoredProcedures/06_SP_HopDong.sql:391-503` | SP, C# |
| BIZ-22 | Trung bình | Quá hạn chỉ là thông báo; không trạng thái, không phí trễ hạn | `KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:53-77,130-133` | SP, C# (job) |
| BIZ-23 | Trung bình | Báo cáo sai (lấp đầy, doanh thu, công nợ, điện nước) | `Database/StoredProcedures/13_SP_BusinessLogic.sql:376-391,411-412,440-445,467-470` | SP |
| BIZ-24 | Trung bình | Giá đổi hồi tố, không phiên bản; chi tiết điện/nước đơn giá 0 | `Database/StoredProcedures/13_SP_BusinessLogic.sql:343-350`; `Database/StoredProcedures/08_SP_MucPhi_CauHinhPhi_BacGia.sql` | DB, SP |
| BIZ-25 | Trung bình | Không khóa sổ kỳ; lập hóa đơn cho tháng bất kỳ; sửa chỉ số sau khi lập | `KTX-Admin/KTX-Admin/Controllers/ReportsController.cs:220-234`; `Database/StoredProcedures/09_SP_ChiSoDienNuoc.sql:76-124` | DB, SP |
| BIZ-26 | Trung bình | Chỉ số điện nước: trùng, thiếu tháng trước tính dồn, giảm thành 0, bậc 1 lệch 1 đơn vị | `Database/StoredProcedures/13_SP_BusinessLogic.sql:44-45,153-192` | SP, DB |
| BIZ-27 | Trung bình | Không idempotency/chống đua (lập hóa đơn song song, biên lai trùng, đơn trùng) | `Database/StoredProcedures/13_SP_BusinessLogic.sql:305-318` | SP, DB |
| BIZ-28 | Trung bình | Đơn đăng ký/chuyển phòng: spam, `PhongHienTai` do client, trường FE-API lệch | `KTX-NguoiDung/KTX-NguoiDung/Controllers/ChangeRequestsController.cs:84`; `Frontend-React/src/pages/student/Requests.tsx:17` | C#, SP |
| BIZ-29 | Trung bình | Chuỗi kỷ luật - phạt - hóa đơn rời rạc | `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:141-175,198-238` | SP, DB |
| BIZ-30 | Trung bình | Hồ sơ người thuê: tự sửa họ tên/ngày sinh/giới tính; tạo hồ sơ với `MaPhong` tự do | `Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:85-124,248-270` | SP, C# |
| BIZ-31 | Trung bình | Quản trị tài khoản: bảo vệ theo tên, tự khóa/xóa, đổi vai trò, đặt lại mật khẩu tùy ý | `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:291-458` | C# |
| BIZ-32 | Trung bình | Hai bộ script DB lệch nhau (`Database/CSDL.sql` và bản module) | `Database/CSDL.sql:4546,4724`; `Database/StoredProcedures/13_SP_BusinessLogic.sql:150,338` | DB (quy trình) |
| BIZ-33 | Thấp | Bảng thông báo kiêm nhật ký, không trạng thái đã đọc, nhân viên sửa tùy ý | `Database/01_Tables.sql:390-405`; `KTX-Admin/KTX-Admin/Controllers/OverdueController.cs:64-92,137-160` | SP, C# |
| BIZ-34 | Thấp | Điểm rèn luyện: xếp loại do client, nhiều dòng mỗi tháng, không tác động nghiệp vụ | `Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:347-389` | SP, DB |

### 5.2 Thống kê

| Mức | Số lượng | Mã |
|---|---|---|
| Nghiêm trọng | 5 | BIZ-01 đến BIZ-05 |
| Cao | 12 | BIZ-06 đến BIZ-17 |
| Trung bình | 15 | BIZ-18 đến BIZ-32 |
| Thấp | 2 | BIZ-33, BIZ-34 |
| **Tổng** | **34** | |

### 5.3 Chi tiết các mục Nghiêm trọng và Cao

#### BIZ-01 (Nghiêm trọng) - Tự đăng ký ẩn danh với vai trò tùy chọn

- **Bằng chứng**: action `register` không có `[Authorize]` (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:114`); `VaiTro` và `MaSinhVien` lấy trực tiếp từ body (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:134-135`), mật khẩu chỉ được băm (`:120`); `AddAuthorization()` không có FallbackPolicy (`KTX-Admin/KTX-Admin/Program.cs:106`); Gateway chuyển `/auth/{everything}` không xác thực (`KTX-Gateway/KTX-Gateway/ocelot.json:17-23`); `sp_TaiKhoan_Create` chèn nguyên giá trị (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:335-351`); CHECK cho phép `Admin` (`Database/02_Constraints.sql:115`).
- **Kịch bản khai thác**: (1) kẻ tấn công không có tài khoản gửi yêu cầu đăng ký tới Gateway với `vaiTro = Admin` cùng tên đăng nhập và mật khẩu tùy ý; (2) nhận về mã tài khoản mới; (3) đăng nhập bằng thông tin vừa tạo và nhận JWT mang `Role=Admin`; (4) dùng token gọi mọi API quản trị: đặt lại mật khẩu mọi tài khoản, sửa giá, xóa biên lai, đọc toàn bộ dữ liệu cá nhân.
- **Tác động**: chiếm toàn quyền hệ thống mà không cần bất kỳ thông tin nào; khi mở ra Internet có thể bị khai thác tự động ngay sau khi mở cổng.
- **Lớp sửa**: C# (bỏ endpoint hoặc buộc vai trò do server quyết định, không nhận `MaSinhVien`, tài khoản mới ở trạng thái chờ duyệt), SP (whitelist vai trò trong `sp_TaiKhoan_Create`), Gateway (chặn route nếu không dùng).

#### BIZ-02 (Nghiêm trọng) - Duyệt chuyển phòng không chiếm giường mới

- **Bằng chứng**: `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:436-440` chọn `@GiuongMoi`; `:456-460` giải phóng giường cũ; không có UPDATE nào đặt `@GiuongMoi` thành `Đã có người` (khoảng `:442-519`); `:464-480` trỏ hợp đồng và `SinhVien.MaPhong` sang phòng mới; toàn thủ tục không có BEGIN TRAN. Tạo hợp đồng chỉ cần giường `Trống` (`Database/StoredProcedures/06_SP_HopDong.sql:109-113`) và `sp_HopDong_Confirm` cũng chỉ cần giường `Trống` (`Database/StoredProcedures/06_SP_HopDong.sql:432-436`). Bước chuyển chỉ tìm hợp đồng `Có hiệu lực` còn trong khoảng ngày (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:445-451`); nếu không có, phần hợp đồng và `MaPhong` (`:464-480`) bị bỏ qua nhưng đơn đã được ghi `Đã duyệt` từ trước (`:420-430`), phòng cũ và phòng mới vẫn bị cập nhật theo `@PhongHienTai` do client gửi (`:483-502`) và thông báo "đã được chuyển" vẫn được tạo (`:517-518`).
- **Kịch bản khai thác**: (1) A đang ở phòng P1 (hợp đồng hiệu lực), yêu cầu chuyển sang P2 được duyệt: SP chọn giường b của P2, trả giường cũ, trỏ hợp đồng A sang b nhưng b vẫn `Trống`; (2) nhân viên duyệt đơn của B vào P2 (hoặc tự tạo hợp đồng): thủ tục thấy b `Trống` và dùng b; (3) B xác nhận, `sp_HopDong_Confirm` thấy b `Trống`, đặt b `Đã có người`; (4) kết quả: A và B cùng có hợp đồng `Có hiệu lực` trên giường b, giường cũ của A hiển thị `Trống` dù đã chuyển.
- **Tác động**: trùng giường, vượt sức chứa, tranh chấp chỗ ở, số liệu lấp đầy sai; lặp lại ở mỗi lần chuyển phòng (đối chiếu DB-01 trong [01-database](../audit/01-database.md)).
- **Lớp sửa**: SP (một giao dịch, khóa dòng giường, đặt giường mới `Đã có người`, kiểm tra lại giường mới trong giao dịch), DB (unique có điều kiện: một giường một hợp đồng đang hiệu lực).

#### BIZ-03 (Nghiêm trọng) - Hóa đơn tháng thu toàn bộ điện nước của phòng từ mỗi người

- **Bằng chứng**: một hóa đơn cho mỗi sinh viên (`Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132`), chỉ số theo `MaPhong` (`:170-177`, `:239-246`), `TongTien = phòng + điện + nước` không chia (`:303`), chi tiết `Điện`/`Nước` có `DonGia = 0` (`:341-351`).
- **Kịch bản khai thác**: phòng 4 người, công tơ điện của phòng tăng 200 kWh và tiền điện theo bậc là X. Nhân viên chạy "lập hóa đơn tháng": cả bốn sinh viên nhận hóa đơn có tiền điện X (và tiền nước nguyên phòng), tức phòng bị thu 4X. Người thuê khiếu nại; nhân viên phải sửa tay từng hóa đơn (kéo theo BIZ-04).
- **Tác động**: thu thừa theo hệ số bằng số người ở mỗi kỳ; hoặc, nếu chủ ý chia đều, hiện chưa có logic chia. Cần chủ dự án quyết chính sách phân bổ (mục 8, câu 4).
- **Lớp sửa**: SP (tính tổng theo phòng, phân bổ theo số người hoặc số ngày ở trong kỳ, lưu hệ số phân bổ trong chi tiết).

#### BIZ-04 (Nghiêm trọng) - Sửa/xóa hóa đơn và biên lai đã thu, không kiểm soát, không dấu vết

- **Bằng chứng**: `sp_HoaDon_Update` ghi đè `TongTien`, `TrangThai`, `NgayThanhToan`, `MaSinhVien` của mọi hóa đơn kể cả đã thanh toán (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:108-139`); `sp_HoaDon_Delete` xóa mềm không kiểm biên lai (`:143-154`); sửa/xóa biên lai không tính lại trạng thái, đổi được `MaHoaDon` (`:327-364`); các danh sách biên lai nối `INNER JOIN HoaDon ... IsDeleted = 0` nên biên lai của hóa đơn đã xóa biến mất khỏi mọi màn hình (`:221,255,392`); `BillsController.Update` không truyền `@NguoiCapNhat` (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:166-180`) nên `sp_HoaDon_Update` ghi NULL đè lên cột người sửa; controller biên lai nhận `NguoiThu`, `NguoiTao`, `NguoiCapNhat` từ body (`KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:147,149,175`); cả hai controller mở cho `Admin,Officer` (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:11`, `KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:12`).
- **Kịch bản khai thác**: (1) nhân viên thu 3.000.000 tiền mặt và lập biên lai; (2) sau đó xóa mềm biên lai, hoặc xóa mềm hóa đơn, hoặc sửa hóa đơn về `Chưa thanh toán` rồi thu lại bằng chứng từ khác; (3) hóa đơn vẫn `Đã thanh toán` (trạng thái không tự đảo) hoặc biên lai biến khỏi mọi màn hình; (4) không có bản ghi lịch sử, cột `NguoiCapNhat` chỉ giữ giá trị cuối và có thể là NULL hoặc do chính nhân viên khai; khoản chênh bị giữ lại không dấu vết.
- **Tác động**: gian lận nội bộ và sai số doanh thu không truy vết được; người thuê mất chứng từ.
- **Lớp sửa**: SP (trạng thái hóa đơn dẫn xuất từ biên lai; chặn sửa/xóa hóa đơn đã có biên lai; "hủy biên lai" bằng bút toán đảo có lý do, không xóa), DB (bảng nhật ký chỉ ghi thêm; tổng chi tiết bằng tổng tiền), C# (người thực hiện lấy từ claim, không từ body).

#### BIZ-05 (Nghiêm trọng) - Mật khẩu khởi tạo đoán được, không giới hạn thử, khóa tài khoản vô hiệu

- **Bằng chứng**: `sp_SinhVien_Create` tạo tài khoản `TenDangNhap = MatKhau = MSSV` dạng rõ (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:114-117`); đăng nhập chấp nhận mật khẩu rõ rồi nâng cấp lên BCrypt (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:66-81`); không đếm lần sai (`SoLanDangNhapSai`, `NgayKhoa` chỉ có ở model `KTX-Admin/KTX-Admin/Models/TaiKhoan.cs:17-18`); cờ khóa không được kiểm (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:48`); không có `AddRateLimiter` ở `KTX-Gateway/KTX-Gateway/Program.cs`, `KTX-Admin/KTX-Admin/Program.cs` hay `KTX-NguoiDung/KTX-NguoiDung/Program.cs` và `KTX-Gateway/KTX-Gateway/ocelot.json` không có `RateLimitOptions`; giao diện đăng nhập có nút điền sẵn tài khoản demo (`Frontend-React/src/pages/auth/Login.tsx:27,82-102`).
- **Kịch bản khai thác**: (1) kẻ tấn công thu thập MSSV (in trên thẻ, danh sách lớp); (2) gọi liên tục `POST /auth/login` với tên đăng nhập = mật khẩu = MSSV, không bị chặn hay làm chậm; (3) mọi người thuê chưa đổi mật khẩu bị chiếm tài khoản, đọc hóa đơn, biên lai, kỷ luật, thông tin cá nhân và (qua BIZ-21) xác nhận hợp đồng; (4) áp dụng cùng cách thử mật khẩu yếu với tài khoản Officer/Admin; (5) token đã cấp không bị thu hồi: tài khoản Admin/Officer bị khóa hoặc xóa vẫn dùng được token cũ tới 24 giờ; tài khoản người thuê bị khóa (không phải bị xóa) vẫn qua được kiểm tra vì chỉ lọc `IsDeleted = 0` (`KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:136`).
- **Tác động**: chiếm tài khoản hàng loạt khi mở Internet (đường hầm Cloudflare không thay thế được giới hạn đăng nhập ở tầng ứng dụng); nếu mô hình mới dùng CCCD làm mật khẩu khởi tạo thì còn tệ hơn vì CCCD là dữ liệu cá nhân.
- **Lớp sửa**: C# (mật khẩu khởi tạo ngẫu nhiên dùng một lần và buộc đổi, kiểm cờ khóa, đếm sai và khóa tạm, token ngắn hạn kèm cơ chế thu hồi), Gateway (rate limit theo IP và theo tên đăng nhập), SP (không lưu mật khẩu rõ).

#### BIZ-06 (Cao) - Cấp giường không giữ chỗ, kiểm tra ngoài giao dịch, không UNIQUE

- **Bằng chứng**: `Database/StoredProcedures/06_SP_HopDong.sql:97-113` (giường `Trống` chỉ để cho phép tạo, không giữ chỗ), `:116-125` (chỉ chặn khi đã có hợp đồng `Có hiệu lực`, không xét `Chờ duyệt`), `:421-449` (kiểm tra trước `BEGIN TRAN` ở `:452`, không UPDLOCK); `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:178-188` (cùng một giường được chọn cho nhiều đơn vì chưa bị giữ); không có UNIQUE theo giường hay theo người (`Database/02_Constraints.sql`, `Database/03_Indexes.sql`).
- **Kịch bản khai thác**: (A, xác định) nhân viên duyệt ba đơn vào cùng một phòng liên tiếp: SP chọn cùng giường `Trống` đầu tiên và sinh ba hợp đồng `Chờ duyệt`; chỉ người xác nhận trước có giường, hai người còn lại nhận lỗi "Giường đã được nhận" dù đơn đã `Đã duyệt`. (B, đồng thời) hai người cùng xác nhận hợp đồng của cùng một giường trong cùng giây: cả hai qua kiểm tra trước giao dịch rồi cùng ghi `Có hiệu lực` (**Cần xác minh khi chạy**). (C) một người có nhiều hợp đồng `Chờ duyệt` ở nhiều giường rồi xác nhận song song để có hai hợp đồng hiệu lực.
- **Tác động**: hứa hẹn trùng giường, trùng hợp đồng, vượt sức chứa; dữ liệu sai không thể chặn bằng ràng buộc DB.
- **Lớp sửa**: SP (giao dịch cùng `UPDLOCK, HOLDLOCK` hoặc `sp_getapplock`; trạng thái giữ chỗ có hạn), DB (unique có điều kiện: một giường một hợp đồng đang hiệu lực/giữ chỗ; một người một hợp đồng đang hiệu lực).

#### BIZ-07 (Cao) - Duyệt đơn lặp, duyệt không có giường, bỏ qua phòng yêu cầu

- **Bằng chứng**: điều kiện sinh hợp đồng dựa trên đổi trạng thái `@TrangThai = 'Đã duyệt' AND @TrangThaiCu != 'Đã duyệt'` (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:152`) nên mỗi chu kỳ đổi qua lại sinh hợp đồng mới (`:213-214`); nếu không tìm được giường vẫn COMMIT, đơn ở `Đã duyệt` mà không có hợp đồng và không thông báo (`:204-217`); phòng đề xuất bị bỏ qua khi hết giường (`:190-201`); hợp đồng bắt đầu ngay ngày duyệt, kéo dài 6 tháng (`:131-132`); giá lấy `Phong.GiaPhong` (`:181,193`).
- **Kịch bản khai thác**: nhân viên duyệt nhầm, đổi lại `Chờ duyệt` rồi duyệt lần nữa: có hai hợp đồng `Chờ duyệt` cho cùng một người. Hoặc duyệt khi mọi phòng đã đầy: đơn hiện "Đã duyệt" nhưng người thuê không có gì. Hoặc người thuê muốn phòng 2 người nhưng bị xếp vào phòng rẻ nhất còn chỗ, giá khác kỳ vọng.
- **Tác động**: hợp đồng trùng, người thuê bị xếp sai phòng/giá, khiếu nại; sáu tháng hợp đồng tính từ ngày duyệt thay vì ngày vào ở.
- **Lớp sửa**: SP (đơn chỉ đi `Chờ duyệt` -> `Đã duyệt`/`Từ chối`, không quay lại; báo lỗi khi không có chỗ; ngày vào ở do nhân viên nhập).

#### BIZ-08 (Cao) - `sp_HopDong_Update` sửa tự do và từ vựng trạng thái lệch

- **Bằng chứng**: nhận mọi trạng thái, giường, người, giá (`Database/StoredProcedures/06_SP_HopDong.sql:135-209`); đặt `Có hiệu lực` qua `Update` không chiếm giường (không có UPDATE giường trong nhánh vào `Có hiệu lực`); rời `Có hiệu lực` dùng tham số `@MaSinhVien` để bỏ `MaPhong` (`:167-171`) và chỉ mở phòng khi mọi giường trống (`:186-194`); form Admin chỉ có `Chờ duyệt`, `Đã xác nhận`, `Đã hủy`, `Hết hạn` (`Frontend-React/src/pages/admin/Contracts.tsx:198-203`); controller lấy `TrangThai`, `GiaPhong`, `NguoiTao`, `NguoiCapNhat` từ body (`KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:96-172`); phía Admin chỉ gọi `sp_HopDong_Insert`, `sp_HopDong_Update`, `sp_HopDong_Delete` (`KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:103,129,181,261`), còn `sp_HopDong_Confirm` (đường kích hoạt đúng) chỉ được gọi từ dịch vụ người thuê (`KTX-NguoiDung/KTX-NguoiDung/Controllers/ContractsController.cs:154`).
- **Kịch bản khai thác**: (1) nhân viên chọn "Đã xác nhận" cho hợp đồng chờ: chuỗi được lưu nhưng giường vẫn `Trống`, người thuê không có phòng, không SP nào nhận diện giá trị này; giường có thể giao cho người khác; (2) nhân viên sửa `MaGiuong` của hợp đồng đang `Có hiệu lực` (đổi giường): bản ghi hợp đồng đổi nhưng giường cũ vẫn `Đã có người` (mồ côi) và giường mới vẫn `Trống`, vì chỉ có UPDATE hợp đồng (`Database/StoredProcedures/06_SP_HopDong.sql:198-208`), cùng dạng lỗi với BIZ-02; nếu đồng thời đổi `MaSinhVien` rồi đặt `Đã hủy`, SP xóa `MaPhong` của người trong tham số mới chứ không phải người đang ở (`:159-171`); (3) gọi API trực tiếp đặt `Có hiệu lực` mà không qua `Confirm`: hai hợp đồng hiệu lực cùng giường, và vì `SinhVien.MaPhong` không được đặt nên người đó cũng không được lập hóa đơn tháng (BIZ-12).
- **Tác động**: lệch dữ liệu giường/phòng/người, tính tiền sai người, mất kiểm soát vòng đời hợp đồng.
- **Lớp sửa**: SP (thủ tục chuyển trạng thái riêng cho từng bước, bảng trạng thái hợp lệ), C# (DTO riêng, bỏ trường trạng thái khỏi sửa chung), FE (dùng một danh sách trạng thái chung).

#### BIZ-09 (Cao) - Không có chấm dứt, trả phòng, hết hạn tự động

- **Bằng chứng**: không có endpoint, SP hay trang giao diện; chỉ "mô phỏng" bằng sửa trạng thái hoặc xóa mềm (`Database/StoredProcedures/06_SP_HopDong.sql:157-196,213-274`); không mã nào đặt hợp đồng sang hết hạn (`Đã hết hạn` chỉ có ở `Database/SeedData/17_SeedData_Sample.sql:597`); job nền chỉ xử lý hóa đơn (`KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:53-77`); hóa đơn tháng vẫn tính theo `SinhVien.MaPhong` (`Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132`).
- **Kịch bản khai thác**: hợp đồng 6 tháng hết hạn; người thuê vẫn giữ giường và `MaPhong`, tiếp tục nhận hóa đơn hàng tháng. Ngược lại, người thuê rời đi mà không ai đóng hợp đồng: giường vẫn "Đã có người", không giao được cho người mới.
- **Tác động**: giường bị khóa, hóa đơn sai, không có quyết toán khi trả phòng (cọc, điện nước cuối kỳ, hư hại).
- **Lớp sửa**: SP (thủ tục kết thúc hợp đồng nguyên tử: chốt chỉ số, lập hóa đơn cuối, đối trừ cọc, giải phóng giường), C# job (đánh dấu hết hạn và cảnh báo trước hạn).

#### BIZ-10 (Cao) - Biên lai không ràng buộc số tiền, không giao dịch, "đã thanh toán" dính, người thu do client khai

- **Bằng chứng**: `sp_BienLaiThu_Create` chỉ kiểm tra hóa đơn tồn tại (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:280-289`), chèn biên lai không kiểm `SoTienThu > 0` hay giới hạn theo số còn nợ (`:291-293`), cộng tổng rồi chỉ chuyển `Đã thanh toán` khi tổng >= `TongTien` (`:297-312`), không có giao dịch; cột `SoTienThu` không có CHECK (`Database/01_Tables.sql:239`; `Database/02_Constraints.sql` không có ràng buộc nào cho bảng này); `sp_BienLaiThu_Update`/`Delete` không tính lại trạng thái hóa đơn (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:327-364`); controller nhận `NgayThu`, `NguoiThu`, `NguoiTao` từ body (`KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:145,147,149`); `sp_BienLaiThu_Insert` chỉ là bí danh gọi `sp_BienLaiThu_Create` (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:599-611`).
- **Kịch bản khai thác**: (1) thu 1.000.000 cho hóa đơn 1.000.000 nhưng thao tác bị lặp (bấm hai lần, mạng chậm, thử lại): có hai biên lai, tổng thu 2.000.000; hóa đơn `Đã thanh toán`, phần dư không được ghi nhận là khoản phải hoàn; (2) nhập số tiền 0 hoặc âm vẫn được lưu; biên lai âm đến sau khi hóa đơn đã đóng không mở lại hóa đơn; (3) thu một phần: hóa đơn vẫn `Chưa thanh toán` (không có trạng thái "đã thu một phần") nên job nhắc nợ nhắc theo toàn bộ `TongTien` (`KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:130-133`); (4) `NguoiThu` do người gọi tự khai nên có thể ghi tên đồng nghiệp.
- **Tác động**: sai sổ thu, không đối soát được tiền mặt, tranh chấp với người thuê.
- **Lớp sửa**: SP (giao dịch, `UPDLOCK` trên hóa đơn, `SoTienThu > 0` và không vượt số còn nợ, trạng thái dẫn xuất từ biên lai), DB (CHECK `SoTienThu > 0`), C# (người thu lấy từ claim).

#### BIZ-11 (Cao) - Hai nguồn giá phòng; tổng hóa đơn khác tổng chi tiết

- **Bằng chứng**: dữ liệu mẫu có hai dòng `MucPhi` cùng `LoaiPhi = Phí phòng` đang áp dụng, 500.000 và 300.000 (`Database/SeedData/17_SeedData_Sample.sql:517-518`); `sp_TaoHoaDonHangThang` gán `@TongTienPhong` bằng truy vấn nhiều dòng không có ORDER BY (`Database/StoredProcedures/13_SP_BusinessLogic.sql:148-150`) nhưng chèn chi tiết cho mọi dòng thỏa điều kiện (`:333-339`); giá hợp đồng lấy từ `Phong.GiaPhong` (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:181,193,213-214`) và không được dùng khi lập hóa đơn; `MucPhi` còn có "Phí điện" 3.500/kWh và "Phí nước" 15.000/m3 (`Database/SeedData/17_SeedData_Sample.sql:519-520`) trong khi tiền điện nước thực tế tính theo bậc `BacGia` (1.800 đến 3.500 và 10.000 đến 20.000; `:544-553`); hai mục `Dịch vụ` (`:521-522`) không được tính ở SP nào (không có tham chiếu trong `Database/StoredProcedures/`).
- **Kịch bản khai thác**: (1) chạy "lập hóa đơn tháng": mỗi hóa đơn có hai dòng "Phí phòng" (cộng 800.000) nhưng `TongTien` chỉ chứa một mức (thường là dòng quét sau cùng; **Cần xác minh khi chạy**); người ở phòng 4 người có thể bị tính giá phòng 2 người hoặc ngược lại vì giá không gắn với phòng hay hợp đồng; (2) chủ sửa `Phong.GiaPhong` hoặc `HopDong.GiaPhong` mà hóa đơn không đổi; chỉ sửa `MucPhi` mới đổi hóa đơn của mọi người cùng lúc; (3) người thuê xem trang phí thấy giá điện phẳng nhưng hóa đơn tính theo bậc.
- **Tác động**: sai doanh thu, không giải thích được hóa đơn, khiếu nại; muốn giá theo loại phòng hay theo giường phải chốt nguồn giá duy nhất (mục 8, câu 1).
- **Lớp sửa**: SP (giá thuê chốt trong hợp đồng, hóa đơn đọc từ hợp đồng), DB (bảng giá có hiệu lực theo ngày, UNIQUE có điều kiện theo loại).

#### BIZ-12 (Cao) - Hóa đơn theo `SinhVien.MaPhong` thay vì hợp đồng; không prorate; hóa đơn phạt hoặc hóa đơn lập sớm chặn hóa đơn tháng

- **Bằng chứng**: vòng lặp lấy mọi hồ sơ chưa xóa có `MaPhong` khác NULL, không xét hợp đồng, trạng thái hồ sơ hay ngày (`Database/StoredProcedures/13_SP_BusinessLogic.sql:127-132`); chỉ kiểm tra "đã có hóa đơn" theo `(MaSinhVien, Thang, Nam)` bất kể loại (`:305-312`); `INSERT` không ghi `MaHopDong` (`:317-318`); tiền phòng là mức cố định cả tháng (`:148-150,303`); hóa đơn phạt do `sp_KyLuat_Create` tạo cùng `(Thang, Nam)` của ngày vi phạm, không đánh dấu loại, `MaHopDong = NULL` (`Database/StoredProcedures/11_SP_KyLuat_DiemRenLuyen.sql:99-100,155-165`); thông báo kết quả của API giả định "sinh viên có hợp đồng đã được xác nhận" (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:277`) khác với điều SP thực làm; `MaPhong` đặt được bằng ba đường: xác nhận hợp đồng, duyệt chuyển phòng và sửa/tạo hồ sơ trực tiếp (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:97,106-107`; `KTX-Admin/KTX-Admin/Controllers/StudentsController.cs:181`).
- **Kịch bản khai thác**: (1) người thuê vào ngày 28: tháng đó vẫn bị tính đủ tiền phòng, không prorate; nếu thiếu chỉ số tháng trước còn bị tính cả chỉ số tích lũy (BIZ-26); (2) hợp đồng đã hết hạn hoặc bị hủy bằng cách chỉnh trạng thái nhưng `MaPhong` còn nguyên (BIZ-08, BIZ-09): vẫn nhận hóa đơn; (3) nhân viên đặt hợp đồng `Có hiệu lực` bằng `Update` (không đặt `MaPhong`): người đó không bao giờ được lập hóa đơn; (4) nhân viên ghi một kỷ luật có phạt trước khi chạy hóa đơn tháng: SP thấy đã có hóa đơn `(người, tháng, năm)` và bỏ qua toàn bộ tiền phòng, điện, nước của người đó trong tháng; (5) hóa đơn tạo tay (BIZ-13) gây hiệu ứng tương tự.
- **Tác động**: thất thu, thu sai, hóa đơn không truy được về hợp đồng.
- **Lớp sửa**: SP (lập theo hợp đồng đang hiệu lực trong kỳ, prorate theo số ngày, lưu `MaHopDong`), DB (cột `LoaiHoaDon`, UNIQUE có điều kiện theo `(người thuê, loại, tháng, năm)` cho loại định kỳ). Đối chiếu DB-06 trong [01-database](../audit/01-database.md).

#### BIZ-13 (Cao) - Hóa đơn và chi tiết hóa đơn tạo tay do client định đoạt

- **Bằng chứng**: `sp_HoaDon_Create`/`Update` nhận nguyên `TongTien`, `TrangThai`, `MaSinhVien`, `MaPhong`, `MaHopDong`, `Thang`, `Nam`, `NgayThanhToan` mà không kiểm tra (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:86-139`); controller truyền đúng các giá trị từ body (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:137-145,171-180`); `sp_ChiTietHoaDon_Create/Update/Delete` nhận `ThanhTien` độc lập với `SoLuong * DonGia` và không cập nhật `HoaDon.TongTien` (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:472-529`; `KTX-Admin/KTX-Admin/Controllers/BillsController.cs:332-418`); lệnh cập nhật chi tiết không truyền tham số bắt buộc `@MaHoaDon` (`Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:493` so với `KTX-Admin/KTX-Admin/Controllers/BillsController.cs:375-380`) nên thao tác này có thể luôn lỗi (**Cần xác minh khi chạy**).
- **Kịch bản khai thác**: (1) nhân viên tạo hóa đơn với `TrangThai = Đã thanh toán` cho một người quen mà không có biên lai: báo cáo doanh thu tính "đã thu" theo trạng thái hóa đơn (`Database/StoredProcedures/13_SP_BusinessLogic.sql:411`) nên số liệu phình ra mà không có tiền; (2) hạ `TongTien` của một hóa đơn về 0 hoặc số nhỏ trong khi các dòng chi tiết vẫn hiện số cũ; (3) thêm dòng chi tiết "phụ thu" mà tổng không đổi: người thuê thấy chi tiết không khớp tổng.
- **Tác động**: gian lận nội bộ và sổ sách không khớp; không có nguồn sự thật duy nhất cho số tiền phải thu.
- **Lớp sửa**: SP (`TongTien` luôn bằng tổng chi tiết; trạng thái chỉ do biên lai quyết định; hóa đơn đã phát hành không sửa, chỉ điều chỉnh bằng hóa đơn hoặc bút toán ghi có), C# (DTO riêng, bỏ `TrangThai` và `TongTien` khỏi body của thao tác thường).

#### BIZ-14 (Cao) - Officer có quyền Admin ở tầng API

- **Bằng chứng**: 16 trong 17 controller nghiệp vụ của KTX-Admin dùng `[Authorize(Roles = "Admin,Officer")]` ở cấp lớp, gồm `Beds`, `Bills`, `Buildings`, `ChangeRequests`, `Contracts`, `DisciplineScores`, `Fees`, `MeterReadings`, `Overdue`, `PriceTiers`, `Receipts`, `Registration`, `Reports`, `Rooms`, `Students`, `Violations` (dòng 11-13 của từng file trong `KTX-Admin/KTX-Admin/Controllers/`, ví dụ `KTX-Admin/KTX-Admin/Controllers/FeesController.cs:11`, `KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:12`); chỉ `KTX-Admin/KTX-Admin/Controllers/CauHinhPhiController.cs:11` và các action quản lý tài khoản (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:172,252,292,341,384,418`) giới hạn cho Admin. Các controller trên đều có POST/PUT/DELETE (ví dụ `KTX-Admin/KTX-Admin/Controllers/FeesController.cs:107,138,198`, `KTX-Admin/KTX-Admin/Controllers/PriceTiersController.cs:96,126,180`, `KTX-Admin/KTX-Admin/Controllers/RoomsController.cs:110,142,204`). Giao diện Officer chỉ có 8 trang (`Frontend-React/src/App.tsx:137-145`) và việc kiểm tra vai trò chỉ ở phía client (`Frontend-React/src/components/layout/ProtectedRoute.tsx:11-30`).
- **Kịch bản khai thác**: (1) nhân viên Officer dùng công cụ gọi API (không cần giao diện) đổi `GiaPhong` của một phòng, sửa mức phí `MucPhi`, sửa bậc giá điện nước hoặc xóa biên lai; (2) cũng bằng cách đó sửa hóa đơn hoặc hợp đồng của chính mình hay của người quen; (3) nếu tài khoản Officer bị chiếm (BIZ-05, BIZ-01), kẻ tấn công có gần như toàn quyền dữ liệu.
- **Tác động**: không có phân tách nhiệm vụ; mọi nhân viên đều là "quản trị dữ liệu".
- **Lớp sửa**: C# (chính sách theo hành động: Officer chỉ đọc và thao tác vận hành được giao; ghi giá, hạ tầng, xóa chỉ Admin; hủy biên lai hoặc giảm giá cần người thứ hai), Gateway (chặn theo vai trò ở biên nếu cần).

#### BIZ-15 (Cao) - Không có nhật ký kiểm toán; cột người thực hiện thiếu, giả hoặc không nhất quán

- **Bằng chứng**: hệ thống có 20 bảng, không có bảng nhật ký hay lịch sử (`Database/01_Tables.sql`, các dòng `CREATE TABLE` 18-429; tìm các từ khóa `Audit`, `NhatKy`, `LichSu` trong `Database/0*.sql` không có kết quả); chỉ có cột `NgayCapNhat`/`NguoiCapNhat` giữ giá trị sau cùng. Nguồn của các cột `Nguoi*` không nhất quán: body do client gửi (`KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:147,149,175`; `KTX-Admin/KTX-Admin/Controllers/RegistrationController.cs:145`), số `MaTaiKhoan` dạng chuỗi (`KTX-Admin/KTX-Admin/Controllers/BillsController.cs:264`), tên đăng nhập (`KTX-Admin/KTX-Admin/Controllers/ReportsController.cs:234`; `KTX-Admin/KTX-Admin/Controllers/ChangeRequestsController.cs:111`, mặc định chuỗi "Admin" nếu không có tên), hoặc không truyền nên là NULL: `KTX-Admin/KTX-Admin/Controllers/ChangeRequestsController.cs:129-137` và `KTX-Admin/KTX-Admin/Controllers/BillsController.cs:166-180`. Riêng duyệt chuyển phòng, NULL này còn lan sang giường, hợp đồng, hồ sơ và phòng bị cập nhật theo (`Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:456-479,483-502`).
- **Kịch bản khai thác**: (1) nhân viên sửa hoặc xóa một hóa đơn rồi thu lại bằng chứng từ khác: không còn dấu vết giá trị cũ; (2) duyệt chuyển phòng làm đổi giường, hợp đồng, phòng nhưng cột `NguoiCapNhat` của mọi bản ghi đó là NULL: không biết ai duyệt; (3) người dùng đặt `NguoiThu` thành tên người khác.
- **Tác động**: không truy vết được, không giải quyết được tranh chấp, không đủ cơ sở xử lý gian lận.
- **Lớp sửa**: DB (bảng nhật ký chỉ ghi thêm), SP (ghi nhật ký cùng giao dịch với thay đổi; danh tính do controller lấy từ claim và truyền vào), C# (một hàm dùng chung lấy người thực hiện từ claim `MaTaiKhoan`).

#### BIZ-16 (Cao) - Chiếm danh tính qua `register`: gán `MaSinhVien`, chiếm tên đăng nhập trùng MSSV, token không thu hồi

- **Bằng chứng**: `register` nhận `TenDangNhap` và `MaSinhVien` tùy ý (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:130,135`); chỉ mục UNIQUE có lọc `IsDeleted = 0` cho phép gán lại `MaSinhVien` khi tài khoản cũ đã xóa mềm (`Database/02_Constraints.sql:220-224`); `sp_SinhVien_Create` tạo hồ sơ rồi chỉ tạo tài khoản nếu tên đăng nhập chưa tồn tại, nếu tên bị chiếm thì im lặng bỏ qua, không dùng giao dịch (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:100-123`); dịch vụ người thuê tin `TaiKhoan.MaSinhVien` để xác định chủ dữ liệu (`KTX-NguoiDung/KTX-NguoiDung/Controllers/RegistrationController.cs:136,147-150`); JWT chỉ kiểm chữ ký và hạn dùng (`KTX-Admin/KTX-Admin/Program.cs:83-84`; không có `OnTokenValidated` ở `KTX-Gateway/KTX-Gateway/Program.cs`, `KTX-Admin/KTX-Admin/Program.cs` hay `KTX-NguoiDung/KTX-NguoiDung/Program.cs`), `GetCurrentStudentId` không xét cờ khóa (đối chiếu USR-03 trong [04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)).
- **Kịch bản khai thác**: (1) chiếm tên đăng nhập: kẻ tấn công đăng ký sẵn tên trùng MSSV sắp được nhập; khi nhân viên tạo hồ sơ, SP bỏ qua việc tạo tài khoản nên người thật không có tài khoản, trong khi tên đăng nhập "đúng MSSV" thuộc kẻ tấn công; (2) liên kết hồ sơ: gửi `register` với `MaSinhVien` của hồ sơ chưa có tài khoản hoạt động (ví dụ tài khoản cũ đã xóa mềm): tài khoản mới đọc hóa đơn, kỷ luật và xác nhận hợp đồng thay người đó; nếu `MaSinhVien` đã gắn với tài khoản khác thì thông báo lỗi trả lại giá trị khóa trùng (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:144-160`, **Cần xác minh khi chạy** nội dung thông báo); (3) tài khoản Admin/Officer bị khóa hoặc xóa vẫn dùng được token đã cấp tới khi hết hạn (24 giờ).
- **Tác động**: lấy dữ liệu và thao tác nhân danh người khác; nhầm lẫn danh tính tài khoản.
- **Lớp sửa**: C# (bỏ nhận `MaSinhVien` từ client, việc liên kết do nhân viên thực hiện; token ngắn hạn kèm kiểm tra khóa hoặc thu hồi), SP (tạo hồ sơ và tài khoản trong một giao dịch, báo lỗi rõ khi tên bị chiếm).

#### BIZ-17 (Cao) - Rò rỉ thông tin cá nhân và thông tin nội bộ khi mở Internet

- **Bằng chứng**: (a) mọi `catch` của controller trả `ex.Message` cho client: 119 dòng trong 18 file của KTX-Admin và 42 dòng trong 12 file của KTX-NguoiDung (đếm bằng grep `ex.Message`/`sqlEx.Message`; ví dụ `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:110,163,167`); (b) `register` trả lại giá trị khóa trùng nên dùng được để dò sự tồn tại của tên đăng nhập (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:147-160`); (c) giao diện đăng nhập có nút điền sẵn tài khoản demo cùng mật khẩu (`Frontend-React/src/pages/auth/Login.tsx:27,82-102`; giá trị không được chép vào tài liệu này); (d) token và vai trò lưu trong `localStorage` (`Frontend-React/src/api/apiClient.ts:157`, `Frontend-React/src/contexts/AuthContext.tsx:47,100-101`); mã giao diện không dùng `dangerouslySetInnerHTML`/`innerHTML`/`eval` (grep không có kết quả) nên rủi ro XSS từ chính mã FE thấp, nhưng một thư viện bên thứ ba bị chèn mã vẫn đọc được token; (e) CORS cho mọi nguồn ở cả 3 dịch vụ (`KTX-Gateway/KTX-Gateway/Program.cs:13-16`, `KTX-Admin/KTX-Admin/Program.cs:52-60`); (f) danh sách hồ sơ trả đủ họ tên, ngày sinh, giới tính, điện thoại, email, địa chỉ, ảnh đại diện cho mọi Officer (`KTX-Admin/KTX-Admin/Controllers/StudentsController.cs:21-70`); (g) cổng 8001/8002 mở trực tiếp bên cạnh Gateway (đối chiếu GW-07 trong [04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)).
- **Kịch bản khai thác**: (1) kẻ tấn công cố ý gửi dữ liệu sai định dạng để nhận thông báo lỗi SQL (tên bảng, ràng buộc) làm cơ sở tấn công tiếp; (2) dò danh sách tên đăng nhập hoặc mã hồ sơ qua `register`; (3) người đọc mã giao diện (công khai khi mở Internet) thấy sẵn nút tài khoản demo và thử trên máy chủ thật nếu seed chưa bị xóa; (4) một tài khoản Officer bị chiếm tải toàn bộ danh sách hồ sơ qua một lời gọi.
- **Tác động**: lộ thông tin cá nhân của người thuê và cấu trúc hệ thống. Theo thông tin chủ dự án cung cấp, mô hình mới sẽ lưu CCCD nguyên bản (không lưu mã QR) nên mức nhạy cảm của mọi điểm rò rỉ trên tăng lên.
- **Lớp sửa**: C# (middleware lỗi chung trả mã tham chiếu, chi tiết chỉ ghi log; DTO không trả trường thừa; che bớt dữ liệu nhạy cảm trong danh sách), FE (không đưa tài khoản demo vào bản build; cân nhắc cookie `HttpOnly`), Gateway (CORS theo origin cụ thể, chặn cổng trực tiếp, ẩn Swagger).

### 5.4 Đối chiếu với audit kỹ thuật (không lặp lại chi tiết)

| BIZ | Mục audit liên quan |
|---|---|
| BIZ-01 | GW-01 ([04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)) |
| BIZ-02 | DB-01, DB-22 ([01-database](../audit/01-database.md)) |
| BIZ-05 | USR-02, USR-03, GW-06 ([04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)) |
| BIZ-06, BIZ-21 | USR-13 ([04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)) |
| BIZ-07 | DB-14 ([01-database](../audit/01-database.md)) |
| BIZ-09 | DB-22, DB-25 ([01-database](../audit/01-database.md)) |
| BIZ-12 | DB-06, DB-30 ([01-database](../audit/01-database.md)) |
| BIZ-17 | USR-07, GW-03, GW-07 ([04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)) |
| BIZ-23 | DB-15, DB-20, DB-21 ([01-database](../audit/01-database.md)) |
| BIZ-28 | USR-04, USR-05, USR-06 ([04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)) |
| BIZ-30 | USR-08 ([04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)); DB-19, DB-30 ([01-database](../audit/01-database.md)) |
| BIZ-31 | DB-31 ([01-database](../audit/01-database.md)) |
| BIZ-32 | DB-10 ([01-database](../audit/01-database.md)) |
| BIZ-33 | USR-18 ([04-nguoidung-gateway](../audit/04-nguoidung-gateway.md)) |

---

## 6. Khoảng trống nghiệp vụ

Các chức năng dưới đây không có trong mã hoặc CSDL hiện tại (đã đối chiếu `Database/01_Tables.sql`, các SP và controller). Cột "Ưu tiên" xét cho hệ thống sẽ mở ra Internet và chỉ phục vụ khách mới.

| Mã | Khoảng trống | Hiện trạng (bằng chứng) | Hệ quả khi thiếu | Ưu tiên |
|---|---|---|---|---|
| G-01 | Tiền cọc và hoàn cọc | `HopDong` không có cột cọc (`Database/01_Tables.sql:186-202`); không bảng, SP hay màn hình liên quan | Không có bảo đảm cho hư hại hoặc nợ; không có căn cứ hoàn trả | Cao |
| G-02 | Trả phòng (check-out) và quyết toán | Không endpoint, SP hay trang; chỉ "mô phỏng" bằng chỉnh trạng thái hoặc xóa mềm (`Database/StoredProcedures/06_SP_HopDong.sql:157-196,213-274`); hợp đồng không có cột ngày trả phòng thực tế | Không chốt chỉ số cuối kỳ, không có hóa đơn cuối, không đối trừ cọc, giường bị khóa (BIZ-09) | Cao |
| G-03 | Hết hạn, gia hạn, nhắc trước hạn hợp đồng | Không mã nào đặt hợp đồng sang hết hạn; `sp_HopDong_Extend` (`Database/StoredProcedures/06_SP_HopDong.sql:353-387`) không được controller nào gọi, Admin gia hạn bằng `sp_HopDong_Update` (`KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:231-305`) | Hợp đồng quá hạn vẫn hiệu lực và vẫn bị lập hóa đơn | Trung bình |
| G-04 | Phí trễ hạn, ân hạn, nhắc nợ nhiều cấp | Chỉ thông báo hằng ngày theo hóa đơn, không phí, không trạng thái `Quá hạn` (`KTX-Admin/KTX-Admin/Services/OverdueBillService.cs:53-77,130-133`) | Không có công cụ thúc nợ hợp lệ; nhắc lặp vô hạn bằng toàn bộ số tiền | Trung bình |
| G-05 | Nhật ký kiểm toán | Không bảng nhật ký (BIZ-15) | Không truy vết gian lận hoặc nhầm lẫn | Cao |
| G-06 | Hủy biên lai, hoàn tiền, ghi có, hóa đơn điều chỉnh | Chỉ có sửa và xóa mềm trực tiếp (BIZ-04, BIZ-10) | Sửa sai nhưng mất dấu vết; thu vượt không có chỗ ghi nhận | Cao |
| G-07 | Khóa sổ kỳ | Lập hóa đơn và sửa chỉ số cho tháng bất kỳ (BIZ-25) | Số liệu quá khứ đổi được; kỳ tương lai bị lập sớm | Trung bình |
| G-08 | Xuất, in hóa đơn và biên lai; đánh số chứng từ | Chỉ xuất mẫu Excel cho chỉ số điện nước (`KTX-Admin/KTX-Admin/Controllers/MeterReadingsController.cs:327`); không có số chứng từ ngoài khóa tự tăng | Người thuê không có chứng từ; khó đối chiếu | Trung bình |
| G-09 | Đăng ký và tính phí dịch vụ theo từng người thuê | `MucPhi` loại `Dịch vụ` chỉ để xem (`Frontend-React/src/pages/student/Services.tsx:17`); không bảng đăng ký dịch vụ; không SP nào tính (BIZ-11) | Không ghi nhận "khách dùng dịch vụ gì", không thu được tiền dịch vụ | Cao (mô hình mới) |
| G-10 | Tính tiền theo ngày ở thực tế (prorate) | Không có (BIZ-12) | Vào/ra giữa tháng bị tính sai | Cao |
| G-11 | Bảng giá có hiệu lực theo ngày; giá theo loại phòng hoặc theo giường; chốt giá vào hợp đồng và hóa đơn | `Phong.LoaiPhong` chỉ là chuỗi (`Database/01_Tables.sql:42`) không dẫn tới giá; giá đổi hồi tố (BIZ-11, BIZ-24) | Không giải thích được giá đã thu; khó mở rộng loại phòng | Cao |
| G-12 | Giữ chỗ có thời hạn, danh sách chờ | Thông báo lỗi nhắc "đang được giữ chỗ" nhưng không có cơ chế giữ chỗ (`Database/StoredProcedures/06_SP_HopDong.sql:111`; BIZ-06) | Hứa chỗ trùng; không xếp hàng được | Trung bình |
| G-13 | Trạng thái bảo trì, hỏng của phòng và giường | Chỉ `Trống`, `Đã có người`, `Đã đầy` (mục 3.3) | Phòng đang sửa vẫn được cấp | Thấp |
| G-14 | Quy tắc giới tính, loại khách, loại phòng khi xếp chỗ | `GioiTinh` chỉ xuất hiện trong SP hồ sơ (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql`), `LoaiPhong` chỉ trong SP phòng (`Database/StoredProcedures/04_SP_ToaNha_Phong_Giuong.sql`); không SP cấp giường nào dùng cả hai (BIZ-20) | Xếp nam nữ hoặc khách khác loại vào cùng phòng | Cao (khi khách không chỉ là sinh viên) |
| G-15 | Thanh toán trực tuyến và đối soát chuyển khoản | Chỉ ghi tay biên lai; `PhuongThucThanhToan` là chuỗi tự do (`Database/01_Tables.sql:241`) | Phụ thuộc nhân viên nhập đúng; khó đối chiếu ngân hàng | Trung bình |
| G-16 | Kênh thông báo ra ngoài và trạng thái đã đọc | `ThongBaoQuaHan` chỉ là bảng lưu, không có cờ đã đọc, không gửi email hay tin nhắn (BIZ-33). Việc thêm khách vào nhóm Zalo do nhân viên tự xử lý ngoài hệ thống (theo chủ dự án) | Không biết khách đã nhận tin hay chưa | Thấp |
| G-17 | Khiếu nại, miễn giảm kỷ luật và phạt có căn cứ | Không có (BIZ-29) | Phạt sai không có đường sửa có kiểm soát | Thấp |
| G-18 | Báo cáo theo ngày thu thực tế, tuổi nợ, đối chiếu quỹ | Báo cáo theo tháng hóa đơn và trạng thái (BIZ-23) | Không đối chiếu được tiền mặt | Trung bình |
| G-19 | Phân quyền theo hành động và người lập khác người duyệt | Hai vai trò thô, Officer gần bằng Admin (BIZ-14) | Một người làm được mọi bước | Cao |
| G-20 | Bảo vệ dữ liệu cá nhân (đặc biệt CCCD): xem theo quyền, che số trong danh sách, thời hạn lưu, xóa hoặc ẩn danh, nhật ký truy cập | Danh sách hồ sơ trả đủ trường cho mọi Officer (BIZ-17); chưa có chính sách lưu giữ. Chủ dự án chọn lưu CCCD nguyên bản | Rủi ro pháp lý và uy tín khi rò rỉ | Cao (khi lưu CCCD) |
| G-21 | Chống spam và lạm dụng: giới hạn số đơn mở theo người, CAPTCHA, xác minh email hoặc điện thoại, giới hạn tốc độ | Không có `AddRateLimiter`; đơn đăng ký không giới hạn (BIZ-05, BIZ-28) | Đầy rác hoặc bị dò mật khẩu khi mở Internet | Cao |
| G-22 | Sao lưu, khôi phục, giám sát vận hành | Không thấy trong mã (**Cần xác minh ngoài mã nguồn**) | Mất dữ liệu không khôi phục được | Trung bình |
| G-23 | Hợp đồng nhiều người, người bảo lãnh, người đại diện thanh toán | Hợp đồng hiện là một người - một giường (`Database/01_Tables.sql:186-202`) | Gia đình hoặc nhóm thuê chung không mô tả được | Do chủ dự án quyết (mục 8) |
| G-24 | Định danh bằng giấy tờ (CCCD) và dữ liệu phục vụ khai báo tạm trú | `SinhVien` chỉ có MSSV, Lớp, Khoa (`Database/01_Tables.sql:78-98`); không cột, bảng hay SP cho giấy tờ định danh | Chưa hỗ trợ mô hình khách | Thuộc thiết kế mô hình mới |

---

## 7. Khuyến nghị: bất biến cần cưỡng chế, phân tầng quy tắc

Mục này không thiết kế mô hình mới. Nó nêu các bất biến phải đúng bất kể định danh người thuê là sinh viên hay khách CCCD, và nơi nên cưỡng chế từng loại quy tắc. Vì hệ thống chưa có dữ liệu thật (chỉ dữ liệu demo) và sẽ chỉ phục vụ khách mới, có thể thêm UNIQUE, CHECK, NOT NULL, FK và đổi lược đồ ngay mà không phải dọn dữ liệu lịch sử (chỉ cần sửa dữ liệu mẫu, ví dụ hai dòng `MucPhi` cùng loại `Phí phòng`); nên làm trước khi nhập dữ liệu thật đầu tiên. Dữ liệu demo và tài khoản seed vẫn phải được xóa trước khi mở Internet.

### 7.1 Bất biến cần cưỡng chế

| # | Bất biến (luôn đúng) | Cưỡng chế bằng | Khắc phục |
|---|---|---|---|
| I-01 | Một giường thuộc tối đa một hợp đồng đang giữ chỗ hoặc đang hiệu lực | UNIQUE có lọc trên `HopDong(MaGiuong)` theo trạng thái (giữ chỗ, hiệu lực) và `IsDeleted = 0`; SP cấp giường khóa dòng giường (`UPDLOCK, HOLDLOCK`) và kiểm tra lại trong giao dịch | BIZ-02, 06, 07 |
| I-02 | Một người thuê có tối đa một hợp đồng đang giữ chỗ hoặc đang hiệu lực | UNIQUE có lọc trên khóa người thuê (khi mô hình mới chốt khóa này) | BIZ-06, 07 |
| I-03 | Hợp đồng có ngày kết thúc sau ngày bắt đầu; không chồng lấn trên cùng giường nếu cho đặt trước | CHECK đã có (`Database/02_Constraints.sql:24-26`); chống chồng lấn kiểm tra trong SP (SQL Server không có ràng buộc loại trừ) | BIZ-08, 09 |
| I-04 | Sức chứa phòng bằng số giường chưa xóa; trạng thái giường và phòng là dữ liệu dẫn xuất | Không lưu `Phong.SoGiuong` thành nguồn thứ hai (hoặc CHECK/trigger đồng bộ); trạng thái chỉ đổi trong SP hợp đồng, không UPDATE trực tiếp từ controller; cân nhắc view "còn trống" | BIZ-18 |
| I-05 | Mọi cột trạng thái có tập giá trị đóng | Bảng danh mục kèm FK hoặc CHECK; FE lấy hằng số từ một nguồn duy nhất | BIZ-08, 32 |
| I-06 | Trạng thái chỉ đổi theo máy trạng thái đã định (từ - đến) | SP riêng cho từng bước (duyệt, xác nhận, chấm dứt, hủy); bỏ API PUT ghi đè `TrangThai` | BIZ-07, 08, 21 |
| I-07 | Biên lai: `SoTienThu > 0`; tổng biên lai hiệu lực không vượt `TongTien`; biên lai không sửa, không xóa | CHECK và SP có `UPDLOCK` trên hóa đơn; "hủy biên lai" là bút toán đảo có lý do và người duyệt | BIZ-04, 10 |
| I-08 | Trạng thái thanh toán của hóa đơn dẫn xuất từ biên lai và hạn thanh toán | Cột tính toán hoặc view: `Đã thanh toán` khi tổng thu >= tổng tiền; `Quá hạn` khi còn nợ và quá hạn; không có API ghi trực tiếp | BIZ-10, 13, 22 |
| I-09 | `TongTien` bằng tổng `ThanhTien` các dòng chi tiết; chi tiết không sửa sau khi phát hành | SP lập hóa đơn tính tổng; điều chỉnh bằng hóa đơn điều chỉnh hoặc ghi có | BIZ-13 |
| I-10 | Mỗi (người thuê, loại hóa đơn, tháng, năm) định kỳ chỉ có một hóa đơn | Thêm cột `LoaiHoaDon`; UNIQUE có lọc `IsDeleted = 0` | BIZ-12, 27 |
| I-11 | Hóa đơn định kỳ lập theo hợp đồng và số ngày ở trong kỳ | SP lập hóa đơn đọc hợp đồng, lưu `MaHopDong` và kỳ tính phí | BIZ-09, 12 |
| I-12 | Chỉ số điện nước mỗi phòng và tháng có đúng một dòng, không nhỏ hơn kỳ trước (trừ khi ghi nhận thay công tơ) | UNIQUE `(MaPhong, Thang, Nam)` có lọc `IsDeleted = 0`; kiểm tra đơn điệu trong SP; cờ "thay công tơ" | BIZ-25, 26 |
| I-13 | Tiền điện nước của phòng được phân bổ, không nhân lên cho từng người | SP phân bổ theo quy tắc đã chọn (mục 8, câu 2); lưu hệ số phân bổ trong chi tiết | BIZ-03 |
| I-14 | Giá áp dụng được chốt vào hợp đồng và hóa đơn; đổi giá không làm đổi hóa đơn cũ | Bảng giá có hiệu lực theo ngày; sao chép đơn giá và bậc vào dòng chi tiết | BIZ-11, 24 |
| I-15 | Mọi thay đổi về tiền, chỗ ở và quyền để lại nhật ký chỉ ghi thêm; danh tính lấy từ máy chủ | Bảng nhật ký ghi trong cùng giao dịch; tài khoản ứng dụng không có quyền UPDATE/DELETE bảng này | BIZ-04, 15 |
| I-16 | Không ghi vào kỳ đã khóa sổ | Bảng kỳ kế toán; SP kiểm tra (chỉ số, hóa đơn, biên lai có ngày thu trong kỳ) | BIZ-25 |
| I-17 | Hồ sơ người thuê và tài khoản được tạo cùng nhau hoặc không tạo gì; vai trò do máy chủ quyết định | Một SP, một giao dịch; whitelist vai trò; không nhận vai trò hay mã hồ sơ từ client công khai | BIZ-01, 16 |
| I-18 | Thao tác tạo tiền không chạy hai lần | Khóa idempotency hoặc UNIQUE theo nghiệp vụ (hóa đơn kỳ, biên lai có mã tham chiếu) | BIZ-10, 27 |
| I-19 | Không xóa mềm bản ghi cha khi còn bản ghi con đang hoạt động; chứng từ tiền không biến mất khỏi danh sách | Kiểm tra trong SP; bỏ `INNER JOIN` lọc `IsDeleted` làm ẩn biên lai | BIZ-19 |

### 7.2 Phân tầng quy tắc

| Tầng | Nên đặt ở đây | Không nên đặt ở đây | Áp dụng cho dự án |
|---|---|---|---|
| Ràng buộc CSDL | Bất biến dữ liệu không phụ thuộc đường vào: kiểu, NOT NULL, FK, CHECK, UNIQUE có lọc, danh mục trạng thái | Quy tắc đổi theo chính sách (giá, thời hạn) | Bổ sung I-01, 02, 05, 07, 10, 12; bổ sung CHECK cho `TrangThai`, `SoTienThu` |
| Stored procedure | Quy tắc nhiều bước cần nguyên tử: cấp giường, xác nhận, chuyển phòng, chấm dứt, thu tiền, lập hóa đơn kỳ; ghi nhật ký; `SET XACT_ABORT ON`, `BEGIN TRAN`, khóa dòng, `THROW` kèm mã lỗi nghiệp vụ | Tin tham số định danh người thao tác do client gửi; ghi đè trạng thái theo tham số | Giữ SP làm lớp nghiệp vụ (đúng kiến trúc ADO.NET + SP hiện có) để Admin, NguoiDung và job nền dùng chung |
| C# controller và service | Xác thực, phân quyền theo hành động và theo sở hữu; DTO riêng cho từng hành động; lấy người thực hiện từ claim; ánh xạ mã lỗi nghiệp vụ sang HTTP; rate limit; job nền (hết hạn, nhắc nợ) gọi SP | Lặp lại quy tắc tiền hay chỗ ở (dễ lệch với SP); trả `ex.Message` | Thay mẫu "bind entity rồi truyền thẳng vào SP" đang dùng ở mọi controller |
| Gateway | Xác thực thô ở biên, rate limit, ẩn Swagger, CORS theo origin, chặn truy cập trực tiếp cổng 8001 và 8002 | Quy tắc nghiệp vụ | `KTX-Gateway/KTX-Gateway/ocelot.json` hiện không có `AuthenticationOptions` và `RateLimitOptions` |
| Frontend | Phản chiếu quy tắc để trải nghiệm tốt (ẩn nút, kiểm tra sớm); một nguồn hằng số trạng thái | Là ranh giới bảo mật; chứa tài khoản demo | `ProtectedRoute` và danh sách trạng thái lệch (BIZ-08, BIZ-14) |
| Cloudflare (tunnel, Access, WAF) | Lớp bổ sung: rule giới hạn tốc độ cho đăng nhập và đăng ký, chặn `/swagger`, Access cho khu vực quản trị nếu muốn | Thay thế kiểm tra ở ứng dụng | Tunnel chỉ là cửa vào; chỉ lộ Gateway |

### 7.3 Khung mẫu cho SP thay đổi trạng thái nhiều bảng

Mẫu minh họa, không phải mã cuối cùng; dùng thống nhất cho cấp giường, chuyển phòng, thu tiền, chấm dứt hợp đồng.

```sql
CREATE OR ALTER PROCEDURE sp_HanhDong
    @MaGiuong INT,
    @NguoiThucHien NVARCHAR(100)   -- C# lấy từ claim; SP không tin giá trị client gửi
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @TrangThai NVARCHAR(50);
    BEGIN TRAN;

    -- 1) Khóa dòng quyết định kết quả rồi kiểm tra lại điều kiện TRONG giao dịch
    SELECT @TrangThai = TrangThai FROM Giuong WITH (UPDLOCK, HOLDLOCK)
    WHERE MaGiuong = @MaGiuong AND IsDeleted = 0;
    IF @TrangThai IS NULL OR @TrangThai <> N'Trống'
        THROW 50001, N'Giường không còn trống', 1;

    -- 2) Ghi thay đổi trên mọi bảng liên quan (hợp đồng, giường, phòng)
    -- 3) Ghi nhật ký kiểm toán trong cùng giao dịch
    COMMIT;
END;
```

### 7.4 Thứ tự thực hiện đề xuất

1. **Đợt 0, chặn chiếm quyền và lộ dữ liệu (trước khi mở tunnel)**: BIZ-01, 05, 14, 16, 17; xóa dữ liệu demo và tài khoản seed; đổi khóa ký JWT (không ghi giá trị vào tài liệu); chỉ lộ Gateway ra Internet.
2. **Đợt 1, toàn vẹn chỗ ở và tiền (trước khi nhận khách thật)**: vòng đời hợp đồng nguyên tử (BIZ-02, 06, 07, 08, 21); lập hóa đơn đúng (BIZ-03, 11, 12); biên lai và hóa đơn bất biến kèm nhật ký (BIZ-04, 10, 13, 15). Đợt này đụng đến lược đồ nên cần làm cùng thiết kế mô hình mới để tránh làm hai lần.
3. **Đợt 2, hoàn thiện**: BIZ-18 đến 20, 22 đến 32; khoảng trống G-02, 03, 04, 07, 08, 09.
4. **Đợt 3**: BIZ-33, 34 và các khoảng trống còn lại.

### 7.5 Lưu ý khi thiết kế định danh theo quyết định đã nêu (không thiết kế ở đây)

- Theo chủ dự án, đăng ký bắt buộc quét hoặc tải ảnh mã QR trên CCCD và nhân viên không nhập tay khi QR hỏng. Máy chủ nên tự giải mã và kiểm tra định dạng, không tin trường do client gửi; đồng thời không cho khách tự sửa trường định danh sau khi đăng ký (hiện người thuê tự sửa họ tên, ngày sinh, giới tính: BIZ-30).
- Mã QR trên CCCD là dữ liệu văn bản; chưa thấy cơ chế chữ ký số công khai để máy chủ tự chứng thực (**Cần xác minh**). Vì vậy quét QR chỉ chống gõ sai, không chứng minh giấy tờ là thật; bước đối chiếu giấy tờ gốc khi nhận phòng vẫn là kiểm soát nghiệp vụ cần cân nhắc.
- Theo chủ dự án, lưu CCCD nguyên bản và không lưu mã QR. Khuyến nghị đi kèm (quyết định cuối thuộc chủ dự án): không dùng CCCD làm mật khẩu khởi tạo hay tên đăng nhập mặc định (tránh lặp BIZ-05), che số trong danh sách và nhật ký, giới hạn người xem số đầy đủ, bảo vệ bản sao lưu.
- Các điểm chạm cứng với "sinh viên, MSSV" đã liệt kê ở mục 3.4. Thiết kế mô hình mới nằm ở các tài liệu cùng thư mục: [02-dinh-danh-dang-ky-khach](02-dinh-danh-dang-ky-khach.md), [03-xep-phong-gia-dich-vu-hoa-don](03-xep-phong-gia-dich-vu-hoa-don.md), [04-tac-dong-va-lo-trinh](04-tac-dong-va-lo-trinh.md); tài liệu này không thay thế chúng.

---

## 8. Câu hỏi cần chủ dự án quyết định

### 8.1 Đã nêu hoặc đã chốt (ghi nhận, không hỏi lại)

| Nội dung | Ảnh hưởng tới tài liệu này |
|---|---|
| Hệ thống chưa có dữ liệu thật (chỉ dữ liệu demo); chỉ phục vụ khách mới | Không cần di trú dữ liệu; mức độ lỗ hổng không hạ vì lý do bảo toàn dữ liệu cũ; có thể đổi lược đồ ngay (mục 7) |
| Triển khai qua Cloudflare Tunnel, giữ kiến trúc 3 dịch vụ | Mục 7.2 và 7.4 |
| Đăng ký bắt buộc quét hoặc tải ảnh mã QR trên CCCD; nhân viên không nhập tay tại quầy khi QR hỏng | Mục 7.5 |
| Lưu CCCD nguyên bản, không lưu mã QR | BIZ-17, G-20, mục 7.5 |
| Việc thêm khách vào nhóm Zalo và xin đồng ý hiển thị số điện thoại trong nhóm do nhân viên tự xử lý ngoài hệ thống | G-16 (ưu tiên thấp) |

### 8.2 Câu hỏi còn mở

| # | Câu hỏi | Liên quan | Gợi ý mặc định (nếu chủ dự án không có ý kiến) |
|---|---|---|---|
| 1 | Giá thuê tính theo giường hay theo phòng? Nguồn giá duy nhất ở đâu (bảng giá theo loại phòng hay thỏa thuận từng hợp đồng)? | BIZ-11, G-11 | Giá chốt trong hợp đồng, lấy mặc định từ bảng giá theo loại phòng tại ngày ký |
| 2 | Điện nước chia thế nào: đều theo đầu người, theo số ngày ở, hay công tơ riêng từng người? Có mức tối thiểu, phí cố định? | BIZ-03, 26 | Tổng tiêu thụ của phòng chia theo số ngày ở thực tế của từng người trong kỳ |
| 3 | Có thu tiền cọc không; bao nhiêu; khấu trừ gì; hoàn trong bao lâu? | G-01, G-02 | Có, bằng một tháng tiền phòng; quyết toán trong hóa đơn cuối |
| 4 | Quy tắc xếp phòng: giới tính (phòng nam, nữ, hỗn hợp), loại khách (sinh viên, người đi làm, gia đình), ưu tiên? | BIZ-20, G-14 | Thuộc tính giới tính và loại khách ở cấp phòng, kiểm tra khi cấp giường |
| 5 | Ai xác nhận hợp đồng: nhân viên (sau khi thu cọc, ký giấy) hay người thuê tự bấm như hiện tại? | BIZ-08, 21 | Nhân viên xác nhận sau khi thu cọc; người thuê chỉ chấp thuận điều khoản |
| 6 | Officer được làm gì cụ thể? Hành động nào cần hai người (hủy biên lai, giảm giá, đổi giá, xóa)? | BIZ-14, G-19 | Officer: đăng ký, duyệt, ghi chỉ số, thu tiền, lập hóa đơn kỳ; Admin: giá, hạ tầng, hủy hoặc điều chỉnh, tài khoản |
| 7 | Có cần in hoặc PDF hóa đơn, biên lai, số liên tục, hóa đơn điện tử? Ngày khóa sổ mỗi tháng? | G-07, G-08 | PDF nội bộ có số liên tục; khóa sổ vào ngày cố định hằng tháng |
| 8 | Quá hạn: ân hạn bao nhiêu ngày, có phí trễ hạn không, hậu quả (nhắc, cắt dịch vụ, chấm dứt hợp đồng, trừ cọc)? | BIZ-22, G-04 | Nhắc ở T+1, T+7, T+15; phí cố định; chấm dứt do nhân viên quyết |
| 9 | Phạt và kỷ luật: bảng mức phạt cố định hay nhập tay? Có khiếu nại, miễn giảm? Điểm rèn luyện còn cần với khách ngoài trường không? | BIZ-29, 34, G-17 | Bảng loại vi phạm kèm mức phạt mặc định; bỏ điểm rèn luyện cho khách ngoài trường |
| 10 | Thời hạn hợp đồng mặc định (hiện 6 tháng tính từ ngày duyệt)? Bắt đầu từ ngày duyệt hay ngày nhận phòng? Gia hạn tự động hay thủ công? Báo trước bao nhiêu ngày khi trả phòng? | BIZ-07, 09, G-03 | Bắt đầu từ ngày nhận phòng; gia hạn thủ công; báo trước 30 ngày |
| 11 | Vào hoặc ra giữa tháng tính theo ngày thực ở hay theo quy tắc nửa tháng? | BIZ-12, G-10 | Theo ngày thực ở |
| 12 | Chuyển phòng: có phí không, điều kiện (không nợ, ở tối thiểu bao lâu), ai duyệt, giá mới áp dụng từ khi nào? | BIZ-02 | Không nợ; nhân viên duyệt; giá mới từ ngày chuyển |
| 13 | Khi mở Internet: bắt xác minh email hoặc điện thoại cho tài khoản khách? CAPTCHA? Tối đa bao nhiêu lần đăng nhập sai? Admin có cần xác thực hai lớp? | BIZ-05, G-21 | Xác minh điện thoại hoặc email; CAPTCHA ở đăng ký; khóa tạm 15 phút sau 5 lần sai; MFA cho Admin nếu khả thi |
| 14 | Với CCCD lưu nguyên bản: ai được xem số đầy đủ (chỉ Admin hay cả Officer)? Có che số trong danh sách? Lưu bao lâu sau khi khách trả phòng? Bản sao lưu bảo vệ thế nào? (Cần đối chiếu quy định pháp luật hiện hành về dữ liệu cá nhân và khai báo tạm trú) | BIZ-17, G-20 | Officer thấy số đã che; Admin xem đầy đủ kèm nhật ký truy cập; mã hóa bản sao lưu |
| 15 | Bộ script CSDL nào là nguồn sự thật: bản module (`Database/00_Master.sql` và các thư mục con) hay `Database/CSDL.sql`? Máy chủ đang chạy bản nào? | BIZ-32 | Bản module; dựng lại CSDL sạch (vì chưa có dữ liệu thật) và sinh lại hoặc bỏ `Database/CSDL.sql` |
| 16 | Xác nhận xóa toàn bộ dữ liệu demo và tài khoản seed (kể cả bảng `AdminDefault`, `OfficerDefault`) trước khi mở Internet, rồi tạo Admin thật bằng quy trình riêng? | BIZ-05, 17 | Có |
| 17 | Dịch vụ là phụ phí cố định hằng tháng, đăng ký theo từng khách (bắt đầu hoặc kết thúc giữa tháng) hay tính theo lượt? | G-09 | Đăng ký theo khách có ngày hiệu lực, tính theo tháng hoặc theo ngày |
| 18 | Một hợp đồng cho một người (như hiện tại) hay nhiều người, gia đình? Ai chịu trách nhiệm thanh toán? | G-23 | Mỗi người một hợp đồng, có thể gắn người bảo lãnh hoặc đại diện |
| 19 | Thanh toán chỉ tiền mặt và chuyển khoản do nhân viên ghi tay, hay cần mã QR chuyển khoản và đối soát tự động? | G-15 | Giai đoạn đầu ghi tay kèm mã tham chiếu chuyển khoản |
| 20 | Sao lưu: tần suất, nơi lưu, ai kiểm tra khôi phục? | G-22 | Sao lưu đầy đủ hằng ngày, kiểm tra khôi phục hằng tháng |
