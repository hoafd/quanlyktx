# Cơ sở dữ liệu Quản lý Ký túc xá (QuanLyKyTucXa)

Tài liệu này mô tả CSDL theo mã **hiện tại** trong thư mục `Database/`. Nguồn đối chiếu:

- Script thật: `00_Master.sql`, `01_Tables.sql`, `02_Constraints.sql`, `03_Indexes.sql`, `StoredProcedures/04..13`, `SeedData/14..17`, `CSDL.sql`.
- Báo cáo rà soát: [`docs/audit/01-database.md`](../docs/audit/01-database.md) (mã phát hiện `DB-xx`).
- Báo cáo tổng hợp lỗi toàn hệ thống: [`docs/BAO_CAO_TONG_HOP.md`](../docs/BAO_CAO_TONG_HOP.md).

> Tài liệu này chỉ đọc mã, không chạy trên SQL Server thật. Chỗ nào chưa chạy thử được đánh dấu "(chưa kiểm chứng)".

## Mục lục

1. [Tổng quan](#1-tổng-quan)
2. [Cấu trúc thư mục](#2-cấu-trúc-thư-mục)
3. [Dựng DB từ đầu](#3-dựng-db-từ-đầu)
4. [Sơ đồ ER](#4-sơ-đồ-er)
5. [Từ điển dữ liệu](#5-từ-điển-dữ-liệu)
6. [Danh mục stored procedure](#6-danh-mục-stored-procedure)
7. [Tài khoản seed](#7-tài-khoản-seed)
8. [Vấn đề đã biết](#8-vấn-đề-đã-biết)
9. [Hướng tới](#9-hướng-tới)

---

## 1. Tổng quan

- Hệ quản trị: **Microsoft SQL Server** (T-SQL). Tên database: `QuanLyKyTucXa`.
- Mọi CRUD và nghiệp vụ nằm trong **stored procedure** (142 SP trong các file module). Các service .NET (KTX-Admin, KTX-NguoiDung) truy cập bằng ADO.NET (`SqlCommand` kiểu `StoredProcedure`), không dùng ORM.
- 20 bảng: 18 bảng nghiệp vụ và 2 bảng `AdminDefault`, `OfficerDefault` (chỉ seed đọc).
- Xóa mềm bằng cột `IsDeleted` (18/20 bảng). Các bảng nghiệp vụ có cột kiểm toán `NgayTao`, `NguoiTao`, `NgayCapNhat`, `NguoiCapNhat`. Không có `ON DELETE CASCADE`.
- Tiền dùng `DECIMAL(18,2)`; mốc thời gian dùng `DATETIME` + `GETDATE()` (giờ máy chủ, không phải UTC); ngày nghiệp vụ (hợp đồng, hạn thanh toán...) dùng `DATE`.
- **Collation và ngôn ngữ**: các script **không khai báo** collation hoặc `SET LANGUAGE` cho database; `CREATE DATABASE` (chỉ có trong `CSDL.sql`) dùng collation mặc định của instance. Chỉ có một chỗ ghi collation tường minh: `CK_TaiKhoan_TenDangNhapFormat` dùng `COLLATE SQL_Latin1_General_CP1_CS_AS` (02_Constraints.sql). Hệ quả: tiếng Việt phụ thuộc kiểu cột `NVARCHAR` và tiền tố `N'...'` trong literal; cần xác minh collation thực tế của instance (chưa kiểm chứng, xem DB-10).

## 2. Cấu trúc thư mục

```
Database/
├── 00_Master.sql                 # Script tổng, gọi các file con bằng :r (SQLCMD mode)
├── 01_Tables.sql                 # 20 bảng (IF NOT EXISTS)
├── 02_Constraints.sql            # CHECK + filtered unique index
├── 03_Indexes.sql                # 19 index hiệu năng
├── CSDL.sql                      # Bản "một file" cũ, ĐÃ LỆCH so với module (không dùng)
├── BAO_CAO_DATABASE_CHI_TIET.txt # Tài liệu cũ, chỉ tham khảo (khớp CSDL.sql, không khớp module)
├── StoredProcedures/
│   ├── 04_SP_ToaNha_Phong_Giuong.sql
│   ├── 05_SP_SinhVien_TaiKhoan.sql
│   ├── 06_SP_HopDong.sql
│   ├── 07_SP_HoaDon_BienLaiThu_ChiTiet.sql
│   ├── 08_SP_MucPhi_CauHinhPhi_BacGia.sql
│   ├── 09_SP_ChiSoDienNuoc.sql
│   ├── 10_SP_DonDangKy_YeuCauChuyenPhong.sql
│   ├── 11_SP_KyLuat_DiemRenLuyen.sql
│   ├── 12_SP_ThongBaoQuaHan.sql
│   └── 13_SP_BusinessLogic.sql   # Tính tiền, sinh hóa đơn tháng, báo cáo
└── SeedData/
    ├── 14_SeedData_Admin.sql
    ├── 15_SeedData_Officer.sql
    ├── 16_SeedData_Student.sql
    └── 17_SeedData_Sample.sql    # Dữ liệu mẫu lớn (5 tòa, 35 phòng, 150 giường, 60 sinh viên...)
```

| File | Vai trò |
|------|---------|
| `00_Master.sql` | Gọi lần lượt 01 → 17 bằng `:r`. **Không** tạo database. |
| `01_Tables.sql` | `USE QuanLyKyTucXa;` rồi tạo 20 bảng, mỗi bảng bọc `IF NOT EXISTS`. Có một khối `ALTER` cho phép `ThongBaoQuaHan.MaHoaDon` nhận NULL. |
| `02_Constraints.sql` | CHECK (định dạng email/SĐT/MSSV/tên đăng nhập, miền tháng/năm, điểm, vai trò...) và 3 filtered unique index; có bước xóa UNIQUE cũ của `TaiKhoan.MaSinhVien` nếu tồn tại. |
| `03_Indexes.sql` | 19 index không unique trên khóa ngoại và cột tháng/năm. |
| `04..13` | Stored procedure theo module (mục 6). |
| `14..17` | Dữ liệu khởi tạo và dữ liệu mẫu (mục 7). |
| `CSDL.sql` | Bản gộp một file (5290 dòng, có `CREATE DATABASE`, 140 định nghĩa SP). Lệch với module, **không dùng**. |

## 3. Dựng DB từ đầu

### 3.1 Cơ chế của `00_Master.sql`

`00_Master.sql` dùng lệnh **`:r`** (đọc file con, ví dụ `:r "01_Tables.sql"`, `:r "StoredProcedures\04_SP_ToaNha_Phong_Giuong.sql"`). `:r` là lệnh của **SQLCMD mode**, vì vậy:

- Chạy bằng công cụ dòng lệnh `sqlcmd` (mặc định hỗ trợ `:r`), hoặc bật *Query > SQLCMD Mode* trong SSMS. Chạy ở chế độ thường sẽ báo lỗi cú pháp ở `:r`.
- Đường dẫn trong `:r` là **tương đối** theo thư mục làm việc (`StoredProcedures\...`, `SeedData\...`, dấu `\` kiểu Windows). Phải `cd` vào thư mục `Database/` trước khi chạy.
- Script **không tạo database**. `01_Tables.sql` bắt đầu bằng `USE QuanLyKyTucXa;` nên nếu database chưa có sẽ lỗi "Cannot open database" (DB-26). Phải tạo database trước.

### 3.2 Thứ tự chạy chính xác

0. Tạo database `QuanLyKyTucXa` (thủ công, bước 3.3).
1. `01_Tables.sql`
2. `02_Constraints.sql`
3. `03_Indexes.sql`
4. `StoredProcedures/04_...` → `13_...` (theo số; do SQL Server hoãn phân giải tên đối tượng nên thứ tự 04-13 không bắt buộc, nhưng cần sau 01)
5. `SeedData/14_SeedData_Admin.sql` → `15_SeedData_Officer.sql` → `16_SeedData_Student.sql` → `17_SeedData_Sample.sql`

Chạy `00_Master.sql` từ thư mục `Database/` thực hiện đúng thứ tự trên. Lưu ý `16_SeedData_Student.sql` chèn `SinhVien` có `MaSinhVien = 1` bằng `IDENTITY_INSERT`; `17` bổ sung phòng/giường/sinh viên; seed phải chạy sau `02` để các CHECK kiểm tra luôn dữ liệu mẫu.

### 3.3 Lệnh `sqlcmd` mẫu (không chứa mật khẩu thật)

PowerShell, Windows Authentication:

```powershell
cd <đường-dẫn>\Database
$env:SQLSERVER = "localhost\SQLEXPRESS"   # đổi theo máy của bạn

# Bước 0: tạo database nếu chưa có
sqlcmd -S $env:SQLSERVER -E -b -Q "IF DB_ID(N'QuanLyKyTucXa') IS NULL CREATE DATABASE QuanLyKyTucXa;"

# Bước 1-5: chạy script tổng (-b: dừng và trả mã lỗi khi gặp lỗi)
sqlcmd -S $env:SQLSERVER -E -b -i "00_Master.sql"
```

SQL Authentication: thay `-E` bằng `-U <user>` và truyền mật khẩu qua biến môi trường `SQLCMDPASSWORD` (đừng gõ trực tiếp vào lệnh, đừng commit):

```powershell
$env:SQLCMDPASSWORD = Read-Host "Mật khẩu SQL"   # chỉ trong phiên hiện tại
sqlcmd -S $env:SQLSERVER -U <user> -b -i "00_Master.sql"
```

Có thể chạy từng file riêng thay vì dùng Master (ví dụ khi một bước lỗi):

```powershell
sqlcmd -S $env:SQLSERVER -E -b -d QuanLyKyTucXa -i "01_Tables.sql"
```

> Chưa chạy thử các lệnh trên trên SQL Server thật (chưa kiểm chứng). `README.md` gốc của dự án còn hướng dẫn chạy `CSDL.sql`, đừng làm theo.

### 3.4 Cảnh báo quan trọng

- **Không dùng `CSDL.sql`.** File này đã lệch khỏi module (DB-10): 15 SP khác logic, 26 SP khác chỉ do thiếu tiền tố `N` ở literal tiếng Việt (129 literal Unicode không có `N` ngoài `PRINT`), `sp_MucPhi_GetByType` khai báo hai lần, dùng `LoaiPhi = 'Phòng'` không khớp seed, và **thiếu 3 SP hợp đồng**: `sp_HopDong_Confirm`, `sp_HopDong_Extend`, `sp_HopDong_GetCurrentBySinhVien` (C# đang gọi hai SP trong số này; `Extend` hiện không được C# gọi). Dựng bằng `CSDL.sql` sẽ ra hành vi khác module và thiếu SP mà ứng dụng cần. Seed trong `CSDL.sql` cũng nhỏ hơn hẳn.
- **Idempotent đến đâu** (số liệu đếm bằng grep trên module):
  - Bảng (`01`), constraint (`02`), index (`03`): bọc `IF NOT EXISTS`, chạy lại không lỗi.
  - SP: 127 SP dùng `CREATE OR ALTER PROCEDURE`; 15 SP dùng `IF EXISTS ... DROP PROCEDURE` rồi `CREATE PROCEDURE` (toàn bộ 14 SP của file `10` và `sp_ChiSoDienNuoc_Insert` ở file `09`). Vì có bước DROP trước nên **chạy lại không báo lỗi**, nhưng các SP DROP+CREATE mất quyền (GRANT) đã cấp trên chúng (DB-35).
  - **Seed không idempotent đúng nghĩa**: nhánh `ELSE` của nhiều khối seed "khôi phục" bản ghi đã xóa mềm (`IsDeleted = 0`) và reset dữ liệu (DB-27). Dữ liệu mẫu còn phụ thuộc ngày chạy (`GETDATE()`), nên kết quả không tái lập (57 hợp đồng "Có hiệu lực" kết thúc 30/06/2025, DB-27).
- **Seed ghi đè mật khẩu mỗi lần chạy** (DB-09): chạy lại `14/15/16` trên môi trường đã dùng sẽ đặt lại mật khẩu `admin`, `officer*`, `student` về giá trị mặc định (ghi trong chính các file seed). **Tuyệt đối không chạy lại seed 14-17 trên môi trường Internet/production.**
- Mật khẩu mặc định bị lộ trong comment, cột `GhiChu` và `PRINT` của các file seed (xem mục 7). Không dùng nguyên trạng khi đưa lên Internet.

## 4. Sơ đồ ER

Quan hệ lấy từ các `FOREIGN KEY` trong `01_Tables.sql` (không có FK nào khai báo trong `02_Constraints.sql`; file đó chỉ có CHECK và unique index). Chỉ liệt kê cột khóa và vài cột chính.

```mermaid
erDiagram
    ToaNha ||--o{ Phong : "MaToaNha"
    Phong ||--o{ Giuong : "MaPhong"
    Phong |o--o{ SinhVien : "MaPhong (phòng đang ở)"
    SinhVien |o--o| TaiKhoan : "MaSinhVien (unique có lọc)"
    SinhVien ||--o{ HopDong : "MaSinhVien"
    Giuong ||--o{ HopDong : "MaGiuong"
    SinhVien |o--o{ HoaDon : "MaSinhVien"
    Phong |o--o{ HoaDon : "MaPhong"
    HopDong |o--o{ HoaDon : "MaHopDong"
    HoaDon ||--o{ ChiTietHoaDon : "MaHoaDon"
    HoaDon ||--o{ BienLaiThu : "MaHoaDon"
    HoaDon |o--o{ ThongBaoQuaHan : "MaHoaDon (NULL được)"
    SinhVien ||--o{ ThongBaoQuaHan : "MaSinhVien"
    SinhVien ||--o{ KyLuat : "MaSinhVien"
    SinhVien ||--o{ DiemRenLuyen : "MaSinhVien"
    SinhVien ||--o{ DonDangKy : "MaSinhVien"
    Phong |o--o{ DonDangKy : "MaPhongDeXuat"
    SinhVien ||--o{ YeuCauChuyenPhong : "MaSinhVien"
    Phong ||--o{ YeuCauChuyenPhong : "PhongHienTai"
    Phong |o--o{ YeuCauChuyenPhong : "PhongMongMuon"
    Phong ||--o{ ChiSoDienNuoc : "MaPhong"

    ToaNha { int MaToaNha PK string TenToaNha }
    Phong { int MaPhong PK int MaToaNha FK string SoPhong decimal GiaPhong string TrangThai }
    Giuong { int MaGiuong PK int MaPhong FK string SoGiuong string TrangThai }
    SinhVien { int MaSinhVien PK string MSSV UK int MaPhong FK string HoTen }
    TaiKhoan { int MaTaiKhoan PK string TenDangNhap UK int MaSinhVien FK string VaiTro }
    HopDong { int MaHopDong PK int MaSinhVien FK int MaGiuong FK date NgayBatDau date NgayKetThuc decimal GiaPhong string TrangThai }
    HoaDon { int MaHoaDon PK int MaSinhVien FK int MaPhong FK int MaHopDong FK int Thang int Nam decimal TongTien string TrangThai }
    ChiTietHoaDon { int MaChiTiet PK int MaHoaDon FK string LoaiChiPhi decimal ThanhTien }
    BienLaiThu { int MaBienLai PK int MaHoaDon FK decimal SoTienThu date NgayThu }
    ChiSoDienNuoc { int MaChiSo PK int MaPhong FK int Thang int Nam int ChiSoDien int ChiSoNuoc }
    KyLuat { int MaKyLuat PK int MaSinhVien FK decimal MucPhat string TrangThai }
    DiemRenLuyen { int MaDiem PK int MaSinhVien FK int Thang int Nam decimal DiemSo }
    DonDangKy { int MaDon PK int MaSinhVien FK int MaPhongDeXuat FK string TrangThai }
    YeuCauChuyenPhong { int MaYeuCau PK int MaSinhVien FK int PhongHienTai FK int PhongMongMuon FK string TrangThai }
    ThongBaoQuaHan { int MaThongBao PK int MaSinhVien FK int MaHoaDon FK string NoiDung }
    MucPhi { int MaMucPhi PK string LoaiPhi decimal GiaTien }
    CauHinhPhi { int MaCauHinh PK string Loai decimal MucToiThieu }
    BacGia { int MaBac PK string Loai int ThuTu int TuSo int DenSo decimal DonGia }
    AdminDefault { int MaAdmin PK string TenDangNhap UK }
    OfficerDefault { int MaOfficer PK string TenDangNhap UK }
```

`MucPhi`, `CauHinhPhi`, `BacGia` là bảng cấu hình giá, **không có FK** tới bảng khác (liên kết bằng chuỗi `LoaiPhi`/`Loai`); `AdminDefault`, `OfficerDefault` đứng độc lập.

## 5. Từ điển dữ liệu

Quy ước chung:

- Cột kiểm toán trên các bảng nghiệp vụ: `NgayTao DATETIME DEFAULT GETDATE()`, `NguoiTao`, `NgayCapNhat`, `NguoiCapNhat`. Không nhắc lại ở từng bảng.
- **Giá trị trạng thái hợp lệ**: trong toàn bộ `02_Constraints.sql`, **chỉ có `TaiKhoan.VaiTro` có CHECK miền giá trị**. Mọi cột `TrangThai` dạng chuỗi khác **không có CHECK** (DB-18); các giá trị ghi dưới đây là quy ước rút ra từ DEFAULT, SP và seed, DB không tự chặn giá trị khác.
- Xóa mềm: SP `*_Delete` chỉ `UPDATE ... SET IsDeleted = 1`, **không kiểm tra phụ thuộc** (DB-17), và `UNIQUE` của `MSSV`/`TenDangNhap` là toàn cục, không lọc `IsDeleted` (DB-19).

### ToaNha

Tòa nhà. PK `MaToaNha`. Cột: `TenToaNha` (NOT NULL), `DiaChi`, `SoTang`, `MoTa`, `TrangThai BIT` (mặc định 1), `IsDeleted`. Không có CHECK.

### Phong

Phòng thuộc tòa. PK `MaPhong`; FK `MaToaNha`. Cột: `SoPhong`, `SoGiuong INT` (sức chứa; trùng tên với `Giuong.SoGiuong`, DB-37), `LoaiPhong`, `GiaPhong DECIMAL(18,2)`, `MoTa`, `TrangThai NVARCHAR(50)` mặc định `N'Trống'`. Trạng thái dùng trong SP/seed: `Trống`, `Đã đầy`, `Đã có người` (từ vựng không nhất quán, DB-11). Không có UNIQUE `(MaToaNha, SoPhong)` (DB-18). Có `IsDeleted`.

### Giuong

Giường trong phòng. PK `MaGiuong`; FK `MaPhong`. Cột: `SoGiuong NVARCHAR(10)` (nhãn), `TrangThai` mặc định `N'Trống'`; giá trị: `Trống`, `Đã có người`. Không có UNIQUE `(MaPhong, SoGiuong)`. Có `IsDeleted`.

### SinhVien

Hồ sơ sinh viên (sẽ được thay bằng `KhachThue`, mục 9). PK `MaSinhVien`; `MSSV NVARCHAR(20) NOT NULL UNIQUE`; FK `MaPhong` (phòng đang ở, là nguồn dữ liệu thứ hai ngoài hợp đồng, DB-30). Cột: `HoTen`, `Lop`, `Khoa` (NOT NULL), `NgaySinh`, `GioiTinh`, `SDT`, `Email`, `DiaChi`, `AnhDaiDien`, `TrangThai BIT`. CHECK: `CK_SinhVien_EmailFormat`, `CK_SinhVien_PhoneFormat` (10 số bắt đầu 0, hoặc `+84` + 9 số), `CK_SinhVien_HoTenLength` (2-200), `CK_SinhVien_MSSVFormat` (5-20 ký tự, chỉ chữ in hoa/số). Filtered unique: `IX_SinhVien_Email_Unique` (Email không NULL, chưa xóa). Có `IsDeleted`.

### TaiKhoan

Tài khoản đăng nhập. PK `MaTaiKhoan`; `TenDangNhap NVARCHAR(50) NOT NULL UNIQUE`; FK `MaSinhVien` (NULL cho Admin/Officer). Cột: `MatKhau NVARCHAR(255)` (BCrypt hash; xem DB-08 về plaintext từ `sp_SinhVien_Create`), `HoTen`, `Email`, `VaiTro` (mặc định `'User'`), `TrangThai BIT`, `SoLanDangNhapSai`, `NgayKhoa` (hai cột này không SP/C# nào ghi, DB-31). **CHECK `CK_TaiKhoan_VaiTro`: `VaiTro IN ('Admin','Officer','Student','User')`** (comment trong file ghi 3 vai trò, thực tế cho phép 4). Các CHECK khác: `CK_TaiKhoan_EmailFormat`, `CK_TaiKhoan_TenDangNhapFormat` (3-50 ký tự `[a-zA-Z0-9_]`, so sánh phân biệt hoa thường), `CK_TaiKhoan_MatKhauLength` (`LEN >= 6`), `CK_TaiKhoan_HoTenLength`. Filtered unique: `IX_TaiKhoan_Email_Unique`, `IX_TaiKhoan_MaSinhVien_Unique` (mỗi sinh viên một tài khoản). Có `IsDeleted`.

### MucPhi

Danh mục mức phí. PK `MaMucPhi`. Cột: `TenMucPhi`, `LoaiPhi NVARCHAR(100)`, `GiaTien`, `DonVi`, `TrangThai BIT`, `GhiChu`. Seed có 2 dòng `LoaiPhi = N'Phí phòng'` (500000 và 300000) gây lỗi chọn giá (DB-05). Có `IsDeleted`.

### CauHinhPhi

Mức tối thiểu điện/nước. PK `MaCauHinh`. Cột: `Loai` (comment ghi `Dien/Nuoc`, seed dùng `N'Điện'`, `N'Nước'`), `MucToiThieu`, `TrangThai BIT`. Không UNIQUE theo `Loai`. Có `IsDeleted`.

### BacGia

Bậc giá điện/nước lũy tiến. PK `MaBac`. Cột: `Loai`, `ThuTu`, `TuSo`, `DenSo` (NULL = không giới hạn; seed dùng 999999), `DonGia`, `TrangThai BIT`. Không có CHECK `TuSo <= DenSo`; seed bậc 1 bắt đầu từ 0 gây lệch 1 đơn vị (DB-07). Có `IsDeleted`.

### HopDong

Hợp đồng ở. PK `MaHopDong`; FK `MaSinhVien`, `MaGiuong`. Cột: `NgayBatDau DATE`, `NgayKetThuc DATE`, `GiaPhong`, `TrangThai` mặc định `N'Chờ duyệt'`, `GhiChu`. CHECK: `CK_HopDong_DateRange` (`NgayKetThuc > NgayBatDau`), `CK_HopDong_GiaPhong` (`>= 0`). Trạng thái dùng trong SP/seed: `Chờ duyệt`, `Có hiệu lực`, `Đã hết hạn` (chỉ thấy ở seed, không SP nào chuyển sang, DB-16). Không có unique chống trùng giường/sinh viên (DB-04). Có `IsDeleted`.

### HoaDon

Hóa đơn tháng hoặc hóa đơn phạt. PK `MaHoaDon`; FK `MaSinhVien`, `MaPhong`, `MaHopDong` (cả ba cho phép NULL). Cột: `Thang`, `Nam`, `TongTien`, `TrangThai` mặc định `N'Chưa thanh toán'`, `HanThanhToan DATE`, `NgayThanhToan DATE`, `GhiChu`. CHECK: `CK_HoaDon_MonthYear` (tháng 1-12, năm >= 2000). Trạng thái SP đặt: `Chưa thanh toán`, `Đã thanh toán`; **không có SP nào đặt `Quá hạn`** dù giao diện chờ trạng thái này (DB-16). Không có cột phân loại hóa đơn tháng/phạt (DB-06). Có `IsDeleted`.

### ChiTietHoaDon

Dòng chi tiết hóa đơn. PK `MaChiTiet`; FK `MaHoaDon`. Cột: `LoaiChiPhi`, `SoLuong`, `DonGia`, `ThanhTien`, `GhiChu`. Không có CHECK; SP không tự tính lại `HoaDon.TongTien` (DB-13). Có `IsDeleted`.

### BienLaiThu

Biên lai thu tiền. PK `MaBienLai`; FK `MaHoaDon`. Cột: `SoTienThu`, `NgayThu DATE`, `PhuongThucThanhToan`, `NguoiThu`, `GhiChu`. Không có CHECK `SoTienThu > 0` (DB-13). Có `IsDeleted`.

### ChiSoDienNuoc

Chỉ số đồng hồ tích lũy theo phòng và tháng. PK `MaChiSo`; FK `MaPhong`. Cột: `Thang`, `Nam`, `ChiSoDien INT`, `ChiSoNuoc INT`, `NguoiGhi`, `TrangThai` mặc định `N'Đã ghi'`, `GhiChu`. CHECK: `CK_ChiSoDienNuoc_Positive` (>= 0), `_Thang` (1-12), `_Nam` (>= 2000). Không UNIQUE `(MaPhong, Thang, Nam)` (DB-18). Có `IsDeleted`.

### KyLuat

Vi phạm kỷ luật. PK `MaKyLuat`; FK `MaSinhVien`. Cột: `LoaiViPham`, `MoTa`, `NgayViPham DATE`, `MucPhat` (mặc định 0), `TrangThai` mặc định `N'Chưa xử lý'` (seed còn dùng `Đã xử lý`), `GhiChu`. Không có CHECK. Có `IsDeleted`.

### DiemRenLuyen

Điểm rèn luyện theo tháng. PK `MaDiem`; FK `MaSinhVien`. Cột: `Thang`, `Nam`, `DiemSo DECIMAL(5,2)`, `XepLoai`, `GhiChu`. CHECK: `_Thang` (1-12), `_Nam` (>= 2000), `_DiemSo` (0-100). Không UNIQUE `(MaSinhVien, Thang, Nam)`. Có `IsDeleted`.

### DonDangKy

Đơn đăng ký ở KTX. PK `MaDon`; FK `MaSinhVien`, `MaPhongDeXuat` (NULL được). Cột: `LyDo`, `NgayDangKy DATE`, `TrangThai` mặc định `N'Chờ duyệt'`; giá trị dùng: `Chờ duyệt`, `Đã duyệt`, `Từ chối`; `GhiChu`. Không có CHECK. Có `IsDeleted`.

### YeuCauChuyenPhong

Yêu cầu chuyển phòng. PK `MaYeuCau`; FK `MaSinhVien`, `PhongHienTai`, `PhongMongMuon` (NULL được). Cột: `LyDo`, `NgayYeuCau DATE`, `TrangThai` mặc định `N'Chờ duyệt'`; giá trị dùng: `Chờ duyệt`, `Đã duyệt`, `Từ chối`; `GhiChu`. Không có CHECK. Có `IsDeleted`.

### ThongBaoQuaHan

Thông báo gửi sinh viên, dùng chung cho nhắc nợ, kỷ luật, chuyển phòng. PK `MaThongBao`; FK `MaSinhVien`, `MaHoaDon` (NULL được). Cột: `NgayThongBao DATE`, `NoiDung`, `TrangThai` mặc định `N'Đã gửi'`, `GhiChu`. Không có SP nào sinh thông báo quá hạn tự động (DB-16). Có `IsDeleted`.

### AdminDefault, OfficerDefault

Hai bảng chỉ để seed đọc (hash mật khẩu và hồ sơ admin/officer mặc định), **không có `IsDeleted`**, dùng `IsActive BIT`; PK `MaAdmin`/`MaOfficer`, `TenDangNhap UNIQUE`. Không code C#/frontend nào dùng, đề xuất xóa (DB-32).

## 6. Danh mục stored procedure

Tổng 142 SP. Tiền tố `sp_` được lược bỏ trong tên liệt kê (ví dụ `ToaNha_GetAll` là `sp_ToaNha_GetAll`).

Ký hiệu:

- **[alias]**: SP `*_Insert`, bản sao/alias của `*_Create`, chữ ký lệch nhau (DB-34).
- **[chưa dùng]**: không được C# nào gọi, theo grep tên SP trong mọi file `.cs` của repo (khớp danh sách DB-36; tổng 19 SP, có thể là đích của alias hoặc mã chết).

| File | SP và mục đích |
|------|----------------|
| `04_SP_ToaNha_Phong_Giuong.sql` (21) | `ToaNha_GetAll/GetById/Update/Delete`: CRUD tòa nhà. `ToaNha_Create` [chưa dùng]. `ToaNha_Insert` [alias]. `Phong_GetAll/GetById/Update/Delete`: CRUD phòng. `Phong_Create` [chưa dùng]; `Phong_Insert` [alias]. `Phong_GetAvailable`: phòng trạng thái Trống. `Phong_GetCurrentBySinhVien`: phòng đang ở của sinh viên. `Phong_GetEmpty`: phòng trống kèm số giường trống. `Giuong_GetAll/GetById/Update/Delete`: CRUD giường. `Giuong_Create` [chưa dùng]; `Giuong_Insert` [alias]. |
| `05_SP_SinhVien_TaiKhoan.sql` (17) | `SinhVien_GetAll/GetById/Create/Update/Delete`: CRUD (Create tự tạo tài khoản với mật khẩu = MSSV, DB-08). `SinhVien_Insert` [alias, chưa dùng]. `SinhVien_GetByTaiKhoan`, `SinhVien_GetByPhong`: tra cứu. `SinhVien_UpdateProfile`: sinh viên tự sửa hồ sơ. `TaiKhoan_GetAll/GetById/Update/ChangePassword`: quản lý tài khoản. `TaiKhoan_Create`, `TaiKhoan_Delete`, `TaiKhoan_GetByTenDangNhap` [chưa dùng]. `TaiKhoan_Insert` [alias]. |
| `06_SP_HopDong.sql` (10) | `HopDong_GetAll/GetById/Update/Delete/GetBySinhVien`: CRUD và tra cứu. `HopDong_Create` [chưa dùng]; `HopDong_Insert` [alias]. `HopDong_GetCurrentBySinhVien`: hợp đồng hiệu lực theo ngày. `HopDong_Extend` [chưa dùng]: gia hạn theo tháng. `HopDong_Confirm`: Chờ duyệt thành Có hiệu lực, cập nhật giường/phòng/`MaPhong`. |
| `07_SP_HoaDon_BienLaiThu_ChiTiet.sql` (20) | `HoaDon_GetAll/GetById/Update/Delete/GetBySinhVien`; `HoaDon_Create` [chưa dùng]; `HoaDon_Insert` [alias]. `BienLaiThu_GetAll/GetById/Update/Delete/GetBySinhVien`; `BienLaiThu_Create` [chưa dùng] (cập nhật trạng thái hóa đơn); `BienLaiThu_Insert` [alias]. `ChiTietHoaDon_Create/Update/Delete/GetByHoaDon`; `ChiTietHoaDon_GetAll`, `ChiTietHoaDon_GetById` [chưa dùng]. |
| `08_SP_MucPhi_CauHinhPhi_BacGia.sql` (22) | `CauHinhPhi_GetAll/GetById/GetByLoai/Update/Delete`; `CauHinhPhi_Create` [chưa dùng]; `CauHinhPhi_Insert` [alias]. `MucPhi_GetAll/GetById/Update/Delete/GetByLoaiPhi/GetByType`; `MucPhi_Create` [chưa dùng]; `MucPhi_Insert` [alias]. `BacGia_GetAll/GetById/Update/Delete/GetByLoaiPhi`; `BacGia_Create` [chưa dùng]; `BacGia_Insert` [alias]. |
| `09_SP_ChiSoDienNuoc.sql` (8) | `ChiSoDienNuoc_GetAll/GetById/Create/Update/Delete/GetByPhong/GetByThangNam`: CRUD và tra cứu. `ChiSoDienNuoc_Insert` [alias; DROP+CREATE]. |
| `10_SP_DonDangKy_YeuCauChuyenPhong.sql` (14) | `DonDangKy_GetAll/GetById/Create/Update/Delete/GetBySinhVien` (Update khi "Đã duyệt" tự tạo hợp đồng chờ duyệt); `DonDangKy_Insert` [alias, chưa dùng]. `YeuCauChuyenPhong_GetAll/GetById/Create/Update/Delete/GetBySinhVien` (Update khi "Đã duyệt" tự chuyển giường và gửi thông báo); `YeuCauChuyenPhong_Insert` [alias]. Cả file dùng DROP+CREATE. |
| `11_SP_KyLuat_DiemRenLuyen.sql` (15) | `KyLuat_GetAll/GetById/Update/Delete/GetBySinhVien`; `KyLuat_Create` [chưa dùng] (trừ điểm, tạo hóa đơn phạt, thông báo; trả 2 result set, DB-02); `KyLuat_Insert` [alias]. `DiemRenLuyen_GetAll/GetById/Update/Delete/GetBySinhVien/GetBySinhVienAndMonth`; `DiemRenLuyen_Create` [chưa dùng]; `DiemRenLuyen_Insert` [alias]. |
| `12_SP_ThongBaoQuaHan.sql` (6) | `ThongBaoQuaHan_GetAll/GetById/Update/Delete/GetBySinhVien`; `ThongBaoQuaHan_Insert` (là SP tạo thông báo, không có `Create`). Chỉ CRUD, không có logic sinh thông báo tự động. |
| `13_SP_BusinessLogic.sql` (9) | `TinhTienDien`, `TinhTienNuoc`: tiền theo bậc giá. `TaoHoaDonHangThang`: sinh hóa đơn tháng (lỗi nghiêm trọng DB-03). `HoaDon_GenerateMonthly` [alias của `TaoHoaDonHangThang`]. Báo cáo: `BaoCaoTyLeLapDay`, `BaoCaoDoanhThu`, `BaoCaoCongNo`, `BaoCaoDienNuoc`, `BaoCaoKyLuat`. |

Chưa có SP cho: khóa tài khoản khi đăng nhập sai, chuyển hóa đơn sang Quá hạn, chuyển hợp đồng sang Đã hết hạn, hủy hợp đồng (DB-16).

Mã trả về / lỗi không nhất quán: dùng cả `RAISERROR` và `THROW`; hầu hết SP ghi nhiều bảng không có transaction và không `SET XACT_ABORT ON` (DB-29).

## 7. Tài khoản seed

Hash mật khẩu **không** được chép vào đây. Mật khẩu mặc định hiện nằm lộ trong comment/`GhiChu`/`PRINT` của các file seed (DB-09); coi như đã bị lộ.

| Tên đăng nhập | Vai trò | Nguồn | Ghi chú |
|---------------|---------|-------|---------|
| `admin` | Admin | `14_SeedData_Admin.sql` | Cũng có dòng ở `AdminDefault`; chạy lại seed sẽ ghi đè mật khẩu. |
| `officer` | Officer | `15_SeedData_Officer.sql` | Cũng có dòng ở `OfficerDefault`; chạy lại seed sẽ ghi đè mật khẩu. |
| `officer2` ... `officer10` | Officer | `15_SeedData_Officer.sql` | Cùng một hash với nhau (nhánh `ELSE` đặt lại `IsDeleted = 0`, `TrangThai = 1`). |
| `student` | Student (`MaSinhVien = 1`, MSSV `SV001`) | `16_SeedData_Student.sql` | Chạy lại seed sẽ ghi đè mật khẩu. |
| Tên đăng nhập = MSSV (sinh viên 2 đến 60, ví dụ `SV002`) | Student | `17_SeedData_Sample.sql` | 59 tài khoản cùng một hash mặc định. |

**Cảnh báo bắt buộc trước khi đưa lên Internet:**

1. Đổi mật khẩu **mọi** tài khoản trên (hoặc xóa seed mẫu `17` và các tài khoản `officer2..10`, `student`, `SV0xx`).
2. Không chạy lại `14/15/16` trên môi trường đang dùng: các script này đặt lại mật khẩu về mặc định.
3. Mật khẩu mặc định trong repo không được dùng làm mật khẩu thật; nên tạo hash mới và cung cấp qua biến sqlcmd (`:setvar`/`$(...)`) hoặc tầng ứng dụng thay vì ghi vào file.
4. Chưa có cơ chế bắt đổi mật khẩu lần đầu và chưa có khóa tài khoản khi đăng nhập sai (DB-31).

## 8. Vấn đề đã biết

Chi tiết đầy đủ (37 phát hiện) ở [`docs/audit/01-database.md`](../docs/audit/01-database.md); tổng hợp toàn hệ thống ở [`docs/BAO_CAO_TONG_HOP.md`](../docs/BAO_CAO_TONG_HOP.md). Tóm tắt các lỗi Nghiêm trọng/Cao:

- **DB-01 (Nghiêm trọng)**: `sp_YeuCauChuyenPhong_Update` không đánh dấu giường mới "Đã có người", đơn vẫn "Đã duyệt" dù không chuyển được; giường bị cấp trùng.
- **DB-02 (Nghiêm trọng)**: `sp_KyLuat_Create` trả 2 result set; `ExecuteScalar` của C# đọc nhầm mã hóa đơn thay vì mã kỷ luật.
- **DB-03 (Nghiêm trọng)**: `sp_TaoHoaDonHangThang` tính điện/nước cả phòng cho từng người (phòng 4 người bị thu gấp 4) và tính cả chỉ số tích lũy khi thiếu tháng trước.
- **DB-04 (Nghiêm trọng)**: cấp giường có race condition, hợp đồng "Chờ duyệt" không giữ chỗ, không có unique chống trùng giường/sinh viên.
- **DB-05, DB-06, DB-07, DB-15 (Cao)**: sai tiền: 2 dòng "Phí phòng" trong `MucPhi`; hóa đơn tháng bị bỏ qua nếu đã có hóa đơn phạt; bậc giá lệch 1 đơn vị; báo cáo công nợ so sánh tháng/năm sai.
- **DB-08, DB-09 (Cao)**: bảo mật seed: mật khẩu mặc định bị lộ, seed ghi đè mật khẩu mỗi lần chạy, `sp_SinhVien_Create` đặt mật khẩu = MSSV dạng plaintext (và lỗi khi MSSV 5 ký tự).
- **DB-10 (Cao)**: `CSDL.sql` lệch module, thiếu 3 SP hợp đồng.
- **DB-11, DB-12, DB-13, DB-14 (Cao)**: trạng thái phòng/giường không đồng bộ; hợp đồng có thể tạo thẳng "Có hiệu lực"; biên lai không validate/không tính lại trạng thái hóa đơn; đơn đăng ký "Đã duyệt" có thể không có hợp đồng.
- **DB-16 (Cao)**: không có SP/job chuyển hóa đơn "Quá hạn" hay hợp đồng "Đã hết hạn".
- **DB-17, DB-18 (Cao)**: xóa mềm không kiểm tra phụ thuộc (tài khoản sinh viên đã xóa vẫn đăng nhập được); thiếu UNIQUE/CHECK nghiệp vụ.

Lưu ý nền: hầu hết SP ghi nhiều bảng không có transaction (DB-29).

## 9. Hướng tới

- **Migration có version**: dự kiến thay cách dựng bằng `00_Master.sql` (tạo lại từ đầu, seed không idempotent) bằng cơ chế migration đánh số phiên bản (mỗi thay đổi một script, có bảng theo dõi phiên bản), tách seed môi trường dev khỏi cấu trúc. Chưa triển khai.
- **Mô hình `KhachThue`**: người thuê dự kiến chuyển từ `SinhVien`/`MSSV` sang `KhachThue`/CCCD (khách có thể không phải sinh viên, đăng ký tài khoản rồi nhân viên duyệt phòng, giá, dịch vụ). Đặc tả đang được viết tại [`docs/spec/`](../docs/spec/). Khi đặc tả chốt, tài liệu này (đặc biệt mục 4, 5, 6) sẽ được cập nhật theo.
