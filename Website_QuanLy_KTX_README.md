# Hệ thống Quản lý Ký túc xá

Ứng dụng quản lý ký túc xá dành cho sinh viên, cán bộ và quản trị viên. Hệ thống gồm giao diện React, ba dịch vụ ASP.NET Core và cơ sở dữ liệu SQL Server, trong đó các nghiệp vụ được triển khai bằng stored procedure.

## Tính năng

- Quản lý tòa nhà, phòng, giường và sinh viên
- Quản lý hợp đồng ở, đăng ký phòng và yêu cầu chuyển phòng
- Quản lý mức phí, bảng giá, chỉ số điện/nước và hóa đơn
- Quản lý biên lai, công nợ và thông báo quá hạn
- Quản lý kỷ luật và điểm rèn luyện
- Báo cáo lấp đầy, doanh thu, công nợ, điện/nước và kỷ luật
- Sinh viên xem thông tin cá nhân, phòng, hóa đơn, hợp đồng và vi phạm
- Xác thực JWT cho vai trò Admin, Officer và Student

## Kiến trúc

```text
Frontend-React/       Giao diện React + Vite
KTX-Gateway/          Ocelot API Gateway
KTX-Admin/            API dành cho Admin/Officer
KTX-NguoiDung/        API dành cho sinh viên
Database/             Schema, seed data và stored procedures
Postman/              Collection và environment để kiểm thử API
```

Các thư mục triển khai nằm trong `QuanLyKTX(gateway)/`.

```text
React (cổng 3000)
        |
        v
Ocelot Gateway (cổng 8000)
        |
        +--> Admin API (cổng 8001)
        |
        +--> User API  (cổng 8002)
                 |
                 v
             SQL Server
```

## Công nghệ

- **Frontend:** React 18, TypeScript, Vite, React Router, TanStack Query, Recharts
- **Backend:** ASP.NET Core/.NET 8
- **API Gateway:** Ocelot
- **Cơ sở dữ liệu:** SQL Server, ADO.NET, stored procedures
- **Bảo mật:** JWT Bearer và BCrypt.Net
- **Kiểm thử API:** Postman

## Yêu cầu

- .NET 8 SDK
- Node.js 18 trở lên
- npm 9 trở lên
- SQL Server hoặc SQL Server Express
- `sqlcmd` nếu khởi tạo cơ sở dữ liệu bằng dòng lệnh

## Cài đặt và chạy

Tất cả các lệnh backend dưới đây được thực hiện trong thư mục `QuanLyKTX(gateway)`.

### 1. Tạo cơ sở dữ liệu

Mở SQL Server và chạy file hoàn chỉnh:

```text
QuanLyKTX(gateway)/Database/CSDL.sql
```

Hoặc bằng `sqlcmd`:

```powershell
sqlcmd -S "TEN_MAY\SQLEXPRESS" -E -i "QuanLyKTX(gateway)\Database\CSDL.sql"
```

Script tạo database `QuanLyKyTucXa`, bảng, constraints, index, dữ liệu mẫu và stored procedures.

### 2. Cấu hình SQL Server

Cập nhật `ConnectionStrings:KTX` trong cả hai file sau để trỏ tới SQL Server của máy:

- `KTX-Admin/KTX-Admin/appsettings.json`
- `KTX-NguoiDung/KTX-NguoiDung/appsettings.json`

Ví dụ:

```json
{
  "ConnectionStrings": {
    "KTX": "Server=TEN_MAY\\SQLEXPRESS;Database=QuanLyKyTucXa;Trusted_Connection=True;TrustServerCertificate=True;"
  }
}
```

Trong môi trường triển khai thực tế, thay khóa JWT mặc định bằng một secret riêng và ưu tiên lưu cấu hình bằng biến môi trường hoặc secret manager.

### 3. Chạy backend

Mở ba terminal tại thư mục `QuanLyKTX(gateway)`:

```powershell
cd KTX-Admin\KTX-Admin
dotnet run
```

```powershell
cd KTX-NguoiDung\KTX-NguoiDung
dotnet run
```

```powershell
cd KTX-Gateway\KTX-Gateway
dotnet run
```

Hoặc build toàn bộ solution:

```powershell
dotnet build QuanLyKTX-Gateway.sln
```

### 4. Chạy frontend

```powershell
cd QuanLyKTX(gateway)/Frontend-React
npm install
cp .env.example .env
npm run dev
```

Trên Windows PowerShell, dùng lệnh sao chép:

```powershell
Copy-Item .env.example .env
```

Giá trị mặc định trong `.env`:

```env
VITE_API_BASE_URL=http://localhost:8000
VITE_APP_NAME=Quản Lý Ký Túc Xá
VITE_APP_VERSION=1.0.0
```

## Địa chỉ truy cập

| Thành phần | Địa chỉ |
| --- | --- |
| Frontend | http://localhost:3000 |
| API Gateway | http://localhost:8000 |
| Admin/Officer API | http://localhost:8001 |
| Student API | http://localhost:8002 |
| Gateway Swagger | http://localhost:8000/swagger |

Các route chính của gateway:

- `/auth/*` → dịch vụ xác thực Admin API
- `/admin/*` → Admin API
- `/user/*` → User API

## Tài khoản mặc định

Các tài khoản seed trong `Database/CSDL.sql`:

| Vai trò | Tài khoản | Mật khẩu |
| --- | --- | --- |
| Admin | `admin` | `admin@123` |
| Officer | `officer` | `officer@123` |
| Student | `student` | `123456` |

Đổi mật khẩu mặc định trước khi triển khai hệ thống ra môi trường công cộng.

## Kiểm thử API

Import hai file trong thư mục `QuanLyKTX(gateway)/Postman` vào Postman:

- `QuanLyKTX.postman_collection.json`
- `QuanLyKTX.postman_environment.json`

Chạy gateway cùng các dịch vụ backend trước khi thực thi collection.

## Scripts frontend

```powershell
cd QuanLyKTX(gateway)/Frontend-React
npm run dev      # Chạy development server
npm run build    # Build production
npm run preview  # Preview bản build
npm run lint     # Chạy ESLint
```

## Tài liệu chi tiết

- `QuanLyKTX(gateway)/README.md`: tài liệu API và cơ sở dữ liệu đầy đủ
- `QuanLyKTX(gateway)/Database/BAO_CAO_DATABASE_CHI_TIET.txt`: mô tả chi tiết database
- `QuanLyKTX(gateway)/Postman/QuanLyKTX-API-TEST-RESULTS.md`: kết quả kiểm thử API
