# Hệ thống Quản lý Ký túc xá

Ứng dụng web quản lý ký túc xá: tòa nhà, phòng, giường, hồ sơ người ở, hợp đồng, hóa đơn, biên lai, điện nước, kỷ luật, đơn đăng ký và yêu cầu chuyển phòng. Backend gồm 3 service .NET 8 (API Gateway, Admin, NguoiDung) gọi stored procedure trên SQL Server; frontend là React + Vite + TypeScript.

Mọi đường dẫn và lệnh trong tài liệu này viết tương đối tính từ **thư mục gốc dự án** (thư mục chứa file `README.md` này).

## 1. Nguồn gốc và giấy phép

- Mã gốc lấy từ repo GitHub `dinhdai132005-png/Website_QuanLy_KTX`. Bản này là bản được cải tiến để dùng riêng.
- Repo gốc **không có file `LICENSE`**. README cũ ghi "MIT License" nhưng không có văn bản giấy phép nào đi kèm, nên không có cơ sở pháp lý để xem là MIT. Mặc định tác giả giữ toàn bộ quyền: nếu muốn **phân phối lại** hoặc dùng cho mục đích thương mại, cần xin phép tác giả gốc.
- Gói `EPPlus 7.0.0` (KTX-Admin) có giấy phép riêng; mã hiện đặt `LicenseContext = NonCommercial` (`KTX-Admin/KTX-Admin/Program.cs`). Cần xem lại trước khi dùng thương mại.

## 2. Trạng thái hiện tại

> **CHƯA sẵn sàng production. KHÔNG đưa lên Internet ở trạng thái này.**

Đợt rà soát mã nguồn ngày 2026-12-21 (6 báo cáo trong [`docs/audit/`](docs/audit/)) cho thấy có lỗi bảo mật **Nghiêm trọng** và lỗi tính tiền, cấp giường. Điển hình:

- `POST /auth/register` không cần đăng nhập và nhận `VaiTro` từ body, nên ai cũng tự tạo được tài khoản Admin (ADM1-01, GW-01).
- Khóa ký JWT nằm cứng trong `appsettings.json` đã commit, dùng chung cho cả 3 service (ADM1-02, GW-02). Gateway không xác thực JWT (GW-03).
- Tiền điện nước của cả phòng bị tính cho từng người; biên lai nhận số âm; duyệt chuyển phòng không chiếm giường mới (DB-01, DB-03, ADM1-07).
- Frontend và backend lệch tên trường JSON ở nhiều trang: request trả 200 nhưng lưu 0 hoặc NULL (ví dụ đổi mật khẩu luôn thất bại). Không có test tự động.

Danh sách đầy đủ, mức độ và thứ tự ưu tiên: [`docs/BAO_CAO_TONG_HOP.md`](docs/BAO_CAO_TONG_HOP.md).

Mô hình triển khai Internet dự kiến là **Cloudflare Tunnel** (xem [`docs/adr/0002-cloudflare-tunnel-lam-cua-vao-internet.md`](docs/adr/0002-cloudflare-tunnel-lam-cua-vao-internet.md)). Hướng dẫn chi tiết sẽ nằm trong `docs/spec/04-tac-dong-va-lo-trinh.md` (Giai đoạn 5); tài liệu này chưa có hướng dẫn triển khai vì chưa được kiểm chứng.

## 3. Kiến trúc

```mermaid
flowchart LR
    FE["Frontend React + Vite<br/>:3000"] -->|HTTP + JWT Bearer| GW["KTX-Gateway (Ocelot)<br/>:8000"]
    GW -->|"/admin/*  → /*"| AD["KTX-Admin<br/>:8001"]
    GW -->|"/auth/*  → /api/auth/*"| AD
    GW -->|"/user/*  → /*"| ND["KTX-NguoiDung<br/>:8002"]
    AD -->|"ADO.NET + stored procedure"| DB[("SQL Server<br/>QuanLyKyTucXa")]
    ND -->|"ADO.NET + stored procedure"| DB
```

| Thành phần | Cổng | Vai trò |
|---|---|---|
| Frontend (`Frontend-React`) | 3000 | Giao diện 3 vai trò (Admin, Officer, Student); gọi Gateway tại `http://localhost:8000` (đổi bằng `VITE_API_BASE_URL`) |
| `KTX-Gateway` | 8000 | Ocelot, 3 route catch-all, CORS `AllowAll`. Hiện **không** xác thực JWT |
| `KTX-Admin` | 8001 | Đăng nhập/phát JWT, quản trị tài khoản, sinh viên, hợp đồng, hóa đơn, báo cáo, cơ sở vật chất. Có dịch vụ nền `OverdueBillService` |
| `KTX-NguoiDung` | 8002 | API cho vai trò `Student` (chỉ xem dữ liệu của chính mình, gửi đơn, đổi mật khẩu) |
| SQL Server | mặc định | Database `QuanLyKyTucXa`, logic nghiệp vụ nằm trong stored procedure |

Tiền tố route qua Gateway (`KTX-Gateway/KTX-Gateway/ocelot.json`):

| Tiền tố | Chuyển tới |
|---|---|
| `/admin/{everything}` | `http://localhost:8001/{everything}` (ví dụ `/admin/api/students` thành `/api/students`) |
| `/user/{everything}` | `http://localhost:8002/{everything}` |
| `/auth/{everything}` | `http://localhost:8001/api/auth/{everything}` |

Danh mục endpoint đầy đủ: [`docs/API.md`](docs/API.md).

## 4. Cấu trúc thư mục

```
.
├── Database/                    # Script SQL theo module (nguồn chính) + CSDL.sql (bản cũ, lệch)
│   ├── 00_Master.sql            #   chạy lần lượt các file bên dưới (cần SQLCMD mode)
│   ├── 01_Tables.sql  02_Constraints.sql  03_Indexes.sql
│   ├── StoredProcedures/        #   04..13_SP_*.sql (142 SP)
│   ├── SeedData/                #   14..17_SeedData_*.sql
│   ├── CSDL.sql                 #   file gộp cũ, KHÔNG dùng để dựng DB
│   └── BAO_CAO_DATABASE_CHI_TIET.txt   # báo cáo cũ, khớp CSDL.sql chứ không khớp module
├── KTX-Gateway/KTX-Gateway/     # Ocelot (ocelot.json, Program.cs, UnauthorizedMiddleware.cs)
├── KTX-Admin/KTX-Admin/         # Controllers/ (18), Models/, Services/OverdueBillService.cs
├── KTX-NguoiDung/KTX-NguoiDung/ # Controllers/ (13), Models/
├── Frontend-React/              # src/{api,components,contexts,hooks,pages,utils,types}
│   └── src/pages/               #   admin/ (19), officer/ (7), student/ (11), auth/ (2)
├── Postman/                     # collection, environment, QuanLyKTX-API-TEST-RESULTS.md
├── docs/
│   ├── API.md                   # danh mục endpoint
│   ├── BAO_CAO_TONG_HOP.md      # báo cáo tổng hợp lỗi
│   ├── audit/                   # 6 báo cáo rà soát chi tiết
│   ├── adr/                     # quyết định kiến trúc
│   └── _archive_md_2026-12-21/  # tài liệu cũ, chỉ để tham khảo
├── findings.md  progress.md  task_plan.md   # ghi chú tạm của quy trình cũ (nên gộp hoặc dọn)
└── .claude/ .cursor/ .kiro/ .vscode/        # cấu hình công cụ
```

Lưu ý:

- **Không có file `.sln`.** README cũ ghi `QuanLyKTX-Gateway.sln` nhưng file này không tồn tại; mỗi service là một `.csproj` độc lập, chạy riêng bằng `dotnet run`.
- Không có `Dockerfile` hay `docker-compose` (README cũ ghi "Docker-ready").
- `Frontend-React/nginx-1.30.9/` (khoảng 7,5 MB, có `nginx.exe`) là bản nhị phân nginx cho Windows, **không phải mã nguồn**: thư mục rác cần gỡ khỏi repo.
- Các file log và báo cáo lint cũ trong `Frontend-React/` (`build_log.txt`, `lint_log.txt`, `lint.json`, `eslint_report.json`) cũng nên xóa; chi tiết ở mục 4 của `docs/audit/05-frontend-core-admin.md`.

## 5. Công nghệ và phiên bản

Lấy từ các file `.csproj` và `Frontend-React/package.json`.

**Backend (cả 3 service: `net8.0`, `Nullable` và `ImplicitUsings` bật)**

| Gói | Phiên bản | Dùng ở |
|---|---|---|
| `Microsoft.AspNetCore.Authentication.JwtBearer` | 8.0.0 | cả 3 |
| `Swashbuckle.AspNetCore` | 6.6.2 | cả 3 |
| `Microsoft.Data.SqlClient` | 5.2.2 | Admin, NguoiDung |
| `BCrypt.Net-Next` | 4.0.3 | Admin, NguoiDung |
| `System.IdentityModel.Tokens.Jwt` | 7.5.1 | Admin, NguoiDung (NguoiDung không dùng) |
| `EPPlus` | 7.0.0 | Admin (xuất/nhập Excel) |
| `ExcelDataReader`, `ExcelDataReader.DataSet` | 3.6.0 | Admin |
| `Ocelot` | 18.0.0 | Gateway |
| `MMLib.SwaggerForOcelot` | 6.3.0 | Gateway |

**Frontend**

| Gói | Phiên bản khai báo |
|---|---|
| `react`, `react-dom` | ^18.3.1 |
| `react-router-dom` | ^6.30.6 |
| `@tanstack/react-query` | ^5.95.2 |
| `recharts` | ^3.8.1 |
| `lucide-react` | ^1.7.0 |
| `vite` | ^8.4.4 |
| `@vitejs/plugin-react` | ^4.3.1 |
| `eslint` | ^10.17.0 |

Mã nguồn frontend viết bằng TypeScript (`.tsx`) nhưng `package.json` **không khai báo `typescript`**, và `npm run build` chỉ chạy `vite build` (không kiểm kiểu). Script `npm run lint` hiện lỗi (ESLint flat config không nhận `--ext`). Xem FE1-15, FE1-16 trong `docs/audit/05-frontend-core-admin.md`.

## 6. Yêu cầu môi trường

- Windows với PowerShell (các lệnh bên dưới viết cho PowerShell/Git Bash).
- .NET SDK 8.0.
- SQL Server (Express đủ dùng) và công cụ `sqlcmd` hoặc SSMS/Azure Data Studio ở chế độ SQLCMD.
- Node.js 20.19 trở lên hoặc 22.12 trở lên (theo yêu cầu của Vite 8, từ báo cáo audit, chưa kiểm chứng bằng cách cài).

## 7. Dựng database từ đầu

Database được tách thành các file module. **Dùng các file module, không dùng `Database/CSDL.sql`.** `CSDL.sql` đã lệch khỏi module: 15 SP khác logic, 26 SP khác chỉ vì thiếu tiền tố `N` trước chuỗi tiếng Việt (129 literal), thiếu 3 SP (`sp_HopDong_Confirm`, `sp_HopDong_Extend`, `sp_HopDong_GetCurrentBySinhVien` mà C# đang gọi), và có seed khác hẳn (DB-10). README cũ gọi `CSDL.sql` là "file chính, hoàn chỉnh nhất": thông tin này đã lỗi thời.

Thứ tự chạy (theo `Database/00_Master.sql`, đã kiểm chứng ở `docs/audit/01-database.md` mục 4.3):

| Bước | File | Nội dung |
|---|---|---|
| 0 | (thủ công) | Tạo database `QuanLyKyTucXa`. `00_Master.sql` **không** tự tạo database (DB-26) |
| 1 | `01_Tables.sql` | 20 bảng |
| 2 | `02_Constraints.sql` | CHECK, UNIQUE |
| 3 | `03_Indexes.sql` | Chỉ mục |
| 4 | `StoredProcedures/04` đến `13` | `04_SP_ToaNha_Phong_Giuong`, `05_SP_SinhVien_TaiKhoan`, `06_SP_HopDong`, `07_SP_HoaDon_BienLaiThu_ChiTiet`, `08_SP_MucPhi_CauHinhPhi_BacGia`, `09_SP_ChiSoDienNuoc`, `10_SP_DonDangKy_YeuCauChuyenPhong`, `11_SP_KyLuat_DiemRenLuyen`, `12_SP_ThongBaoQuaHan`, `13_SP_BusinessLogic` |
| 5 | `SeedData/14` đến `17` | `14_SeedData_Admin`, `15_SeedData_Officer`, `16_SeedData_Student`, `17_SeedData_Sample` |

Các lệnh (chạy từ thư mục gốc dự án; thay `.\SQLEXPRESS` bằng instance của bạn):

```powershell
# Bước 0: tạo database
sqlcmd -S .\SQLEXPRESS -E -Q "IF DB_ID('QuanLyKyTucXa') IS NULL CREATE DATABASE QuanLyKyTucXa"

# Bước 1-5: chạy master. Phải đứng trong thư mục Database vì file dùng :r với đường dẫn tương đối
cd Database
sqlcmd -S .\SQLEXPRESS -E -f 65001 -i 00_Master.sql
cd ..
```

Ghi chú:

- `00_Master.sql` dùng lệnh `:r`, chỉ chạy được bằng `sqlcmd` hoặc SSMS ở **SQLCMD Mode**.
- Các file `.sql` là UTF-8 không BOM và chứa tiếng Việt; tùy chọn `-f 65001` là để `sqlcmd` đọc đúng (chưa kiểm chứng trên máy này).
- Seed không idempotent đúng nghĩa: chạy lại sẽ **ghi đè mật khẩu** `admin`, `officer`, `student` về mặc định và khôi phục các bản ghi đã xóa mềm (DB-09, DB-27). Không chạy lại seed trên database đang dùng thật.
- Dữ liệu mẫu có hợp đồng "Có hiệu lực" đã quá hạn so với ngày hiện tại (kết thúc 30/06/2025), nên môi trường demo mới có thể mâu thuẫn dữ liệu (DB-27).
- Thiếu cơ chế tự động chuyển hóa đơn sang "Quá hạn" và hợp đồng sang "Đã hết hạn" (DB-16).

## 8. Cấu hình

### 8.1 Connection string

Khóa `ConnectionStrings:KTX` ở `KTX-Admin/KTX-Admin/appsettings.json` và `KTX-NguoiDung/KTX-NguoiDung/appsettings.json`. Giá trị trong repo trỏ tới tên máy cố định của tác giả gốc nên **không chạy được trên máy khác**; hãy ghi đè bằng biến môi trường thay vì sửa file đã commit. Mẫu (Windows Authentication, không chứa mật khẩu):

```
Data Source=.\SQLEXPRESS;Initial Catalog=QuanLyKyTucXa;Integrated Security=True;Trust Server Certificate=True
```

Nếu dùng SQL Authentication, không ghi mật khẩu vào file trong repo; đưa toàn bộ chuỗi vào biến môi trường hoặc user-secrets. `Trust Server Certificate=True` chỉ dành cho máy phát triển.

### 8.2 JWT

Khóa `JwtSettings` (`SecretKey`, `Issuer`, `Audience`, `ExpiryInHours`) có ở `appsettings.json` của cả 3 service. **Cả 3 service phải dùng cùng `SecretKey`, `Issuer`, `Audience`.** Giá trị `SecretKey` hiện có trong repo đã bị lộ: phải thay bằng chuỗi ngẫu nhiên từ 32 byte trở lên và coi khóa cũ là đã hỏng (ADM1-02, GW-02). Mã còn các giá trị mặc định (fallback) cứng ở Gateway và `AuthController`; không nên dựa vào chúng.

**Cách 1: biến môi trường** (dấu `__` thay cho `:`). Đặt trong cùng terminal trước khi `dotnet run`:

```powershell
$env:JwtSettings__SecretKey = "<chuỗi ngẫu nhiên >= 32 ký tự, dùng chung cho cả 3 service>"
$env:ConnectionStrings__KTX = "<connection string của bạn>"
```

Chuỗi ngẫu nhiên có thể sinh bằng `[Convert]::ToBase64String((1..48 | % { Get-Random -Max 256 }))`. Giá trị ASCII thuần là an toàn vì Admin xác thực bằng `Encoding.ASCII` còn phát hành bằng `UTF8` (ADM1-29).

**Cách 2: `dotnet user-secrets`.** Chỉ `KTX-Gateway` đã có `UserSecretsId` trong `.csproj`. Với Admin và NguoiDung cần chạy `dotnet user-secrets init` một lần (lệnh này thêm `UserSecretsId` vào `.csproj`):

```powershell
cd KTX-Admin/KTX-Admin
dotnet user-secrets init
dotnet user-secrets set "JwtSettings:SecretKey" "<cùng một giá trị cho 3 service>"
dotnet user-secrets set "ConnectionStrings:KTX" "<connection string>"
cd ../..
```

Lặp lại cho `KTX-NguoiDung/KTX-NguoiDung` và `KTX-Gateway/KTX-Gateway` (Gateway chỉ cần `JwtSettings:SecretKey`, không dùng database). User-secrets chỉ có tác dụng khi `ASPNETCORE_ENVIRONMENT=Development`.

### 8.3 Frontend

Sao chép `Frontend-React/.env.example` thành `Frontend-React/.env` (nếu cần đổi). Biến được mã đọc: `VITE_API_BASE_URL` (mặc định `http://localhost:8000`). `VITE_APP_NAME` và `VITE_APP_VERSION` có trong file mẫu nhưng không có mã nào đọc.

## 9. Chạy hệ thống

Mở 4 terminal, mỗi terminal đứng ở thư mục gốc dự án. Cổng lấy từ `Properties/launchSettings.json` của từng service và `Frontend-React/vite.config.ts`. Nhớ đặt biến môi trường mục 8 (hoặc đã dùng user-secrets) trước khi chạy.

```powershell
# Terminal 1: Admin API, http://localhost:8001
cd KTX-Admin/KTX-Admin; dotnet run --launch-profile KTX-Admin

# Terminal 2: NguoiDung API, http://localhost:8002
cd KTX-NguoiDung/KTX-NguoiDung; dotnet run --launch-profile KTX-NguoiDung

# Terminal 3: Gateway, http://localhost:8000
cd KTX-Gateway/KTX-Gateway; dotnet run --launch-profile KTX-Gateway

# Terminal 4: Frontend, http://localhost:3000
cd Frontend-React; npm install; npm run dev
```

Các profile chạy ở môi trường `Development`, nên có Swagger UI:

- Admin: `http://localhost:8001/swagger`
- NguoiDung: `http://localhost:8002/swagger`
- Gateway: `http://localhost:8000/` được Gateway chuyển hướng sang `/admin/swagger` (đích cuối chưa kiểm chứng). Swagger tổng hợp qua Gateway hiện không hoạt động (GW-08); dùng Swagger của từng service.

Mở `http://localhost:3000`, đăng nhập; sau đăng nhập trang tự chuyển theo vai trò: `/admin`, `/officer` hoặc `/student`.

Các profile `IIS Express` trong `launchSettings.json` (cổng 53958 và 49380) là cấu hình mặc định của Visual Studio, không dùng trong luồng chạy trên.

## 10. Tài khoản demo

Tạo bởi `Database/SeedData/14` đến `17`. Mật khẩu mặc định dưới đây được ghi thẳng trong comment của chính các file seed (và còn nằm trong cột `GhiChu` và lệnh `PRINT`, DB-09):

| Tên đăng nhập | Vai trò | Mật khẩu mặc định (theo seed) | Nguồn |
|---|---|---|---|
| `admin` | Admin | `admin@123` | `14_SeedData_Admin.sql` |
| `officer`, `officer2` đến `officer10` | Officer | `officer@123` | `15_SeedData_Officer.sql` |
| `student` (gắn `MaSinhVien = 1`) | Student | `123456` | `16_SeedData_Student.sql` |
| MSSV của các sinh viên mẫu (ví dụ `SV002`) | Student | `123456` | `17_SeedData_Sample.sql` |

> **PHẢI đổi hoặc xóa toàn bộ tài khoản và mật khẩu này trước khi đưa lên Internet.** Các mật khẩu này công khai trong mã nguồn. Trang đăng nhập của Frontend còn có nút điền sẵn mật khẩu admin (FE2-14), và `Postman/QuanLyKTX.postman_environment.json` cũng chứa mật khẩu demo (PM-03).

Sinh viên mới tạo qua `POST /admin/api/students` có tên đăng nhập và mật khẩu đều là **MSSV** (lưu plaintext đến lần đăng nhập đầu, ADM1-12).

## 11. Chức năng theo vai trò

Theo `[Authorize]` của backend và các trang trong `Frontend-React/src/pages/`.

| Vai trò | Chức năng chính |
|---|---|
| **Admin** (`/admin`) | Toàn quyền: tòa nhà, phòng, giường; sinh viên; hợp đồng (gia hạn); hóa đơn, chi tiết, biên lai, thông báo quá hạn; mức phí, **cấu hình phí** (chỉ Admin), bậc giá điện nước; chỉ số điện nước (nhập tay, nhập Excel); đơn đăng ký, yêu cầu chuyển phòng; kỷ luật, điểm rèn luyện; báo cáo (lấp đầy, doanh thu, công nợ, điện nước, kỷ luật); quản lý tài khoản (xem, sửa, xóa, khóa, đặt lại mật khẩu; nút "Thêm người dùng" gọi endpoint không tồn tại, FE1-08) |
| **Officer** (`/officer`) | Giao diện gồm: dashboard, đơn đăng ký, yêu cầu chuyển phòng, chỉ số điện nước, kỷ luật, điểm rèn luyện, báo cáo. Về API, Officer dùng chung `/admin/api/*` và có quyền ghi/xóa gần như bằng Admin (ADM1-14, ADM2-09), trừ `fee-configs` và quản lý tài khoản |
| **Student** (`/student`) | Xem hồ sơ và sửa hồ sơ; phòng đang ở, hợp đồng (xác nhận); hóa đơn, biên lai; mức phí và dịch vụ; điểm rèn luyện, kỷ luật; thông báo; gửi đơn đăng ký phòng và yêu cầu chuyển phòng; đổi mật khẩu |

Trạng thái thực tế của nhiều chức năng trên còn lỗi, xem mục 2 và `docs/BAO_CAO_TONG_HOP.md`.

## 12. Mục lục tài liệu

| Tài liệu | Nội dung | Trạng thái |
|---|---|---|
| [`docs/API.md`](docs/API.md) | Danh mục endpoint theo service và controller, định dạng response, JWT, route Gateway, endpoint hỏng | Có |
| [`docs/BAO_CAO_TONG_HOP.md`](docs/BAO_CAO_TONG_HOP.md) | Báo cáo tổng hợp lỗi và thứ tự ưu tiên | Có |
| [`docs/audit/`](docs/audit/) | 6 báo cáo rà soát chi tiết: `01-database`, `02-admin-core-finance`, `03-admin-facilities-ops`, `04-nguoidung-gateway`, `05-frontend-core-admin`, `06-frontend-student-officer` | Có |
| [`docs/spec/`](docs/spec/) | Đặc tả: nghiệp vụ hiện tại (01), định danh và đăng ký khách (02), xếp phòng, giá, hóa đơn (03), tác động và lộ trình (04) | Có (bản nháp, còn câu hỏi mở) |
| [`docs/adr/`](docs/adr/) | Quyết định kiến trúc (giữ 3 service; Cloudflare Tunnel) | Có |
| [`GLOSSARY.md`](GLOSSARY.md) | Thuật ngữ nghiệp vụ (Khách thuê, CCCD, Duyệt xếp phòng…) | Có |
| [`Database/README.md`](Database/README.md) | Dựng DB, sơ đồ ER, từ điển dữ liệu, danh mục SP, vấn đề đã biết | Có |
| [`Frontend-React/README.md`](Frontend-React/README.md) | Stack, scripts, route, xác thực, triển khai sau Cloudflare Tunnel | Có |
| [`Postman/README.md`](Postman/README.md) | Cách dùng collection/environment, cảnh báo request phá dữ liệu | Có. Kết quả test cũ đã chuyển vào archive, chưa chạy lại |
| [`docs/_archive_md_2026-12-21/`](docs/_archive_md_2026-12-21/) | README cũ (2894 dòng) và các ghi chú cũ, chỉ để tham khảo, **không đáng tin** | Lưu trữ |

## 13. Lộ trình

Kế hoạch cải tiến, ưu tiên theo mức độ lỗi trong báo cáo tổng hợp:

1. Vá các lỗi chặn trước khi lên Internet: chặn đăng ký Admin tự do, thay khóa JWT, xác thực ở Gateway, kiểm tra tài khoản bị khóa (xem `docs/BAO_CAO_TONG_HOP.md`).
2. Sửa nghiệp vụ tiền và cấp giường (hóa đơn tháng, biên lai, hợp đồng, chuyển phòng) và các ràng buộc dữ liệu còn thiếu.
3. Đồng bộ hợp đồng dữ liệu Frontend và Backend, dựng toolchain kiểm kiểu, lint, test.
4. Chuyển mô hình người thuê từ "Sinh viên/MSSV" sang "Khách thuê/CCCD": khách tự đăng ký tài khoản (quét QR CCCD), nhân viên duyệt và gán phòng, giá, dịch vụ. Đặc tả và các giai đoạn: thư mục [`docs/spec/`](docs/spec/).
5. Đưa lên Internet bằng Cloudflare Tunnel: hướng dẫn chi tiết ở `docs/spec/04-tac-dong-va-lo-trinh.md` (Giai đoạn 5).

Kiến trúc 3 service (Gateway, Admin, NguoiDung) được giữ nguyên; mã trùng lặp giữa Admin và NguoiDung sẽ được gom dần.
