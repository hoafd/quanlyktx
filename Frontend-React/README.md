# Frontend-React — Quản lý Ký túc xá

Ứng dụng web (SPA) cho hệ thống Quản lý Ký túc xá, gọi API qua Gateway Ocelot (`http://localhost:8000`). Có ba nhóm người dùng: Admin, Officer (Cán bộ), Student (Sinh viên).

> Tài liệu này mô tả mã HIỆN TẠI (đối chiếu ngày 2026-12-21, chủ yếu qua đọc mã). `node_modules` chưa được cài nên chưa chạy thực tế `tsc`, `lint`, `build`. Chỗ nào chưa chạy thì ghi "(chưa kiểm chứng)".
> Tài liệu cũ đã chuyển vào `../docs/_archive_md_2026-12-21/Frontend-React/README.md` và không còn đúng (nói JavaScript, CSS Modules, Vite 5...).

## 1. Stack và phiên bản

Phiên bản lấy từ `package.json` (khai báo) và `package-lock.json` (đã khóa).

| Thành phần | Phiên bản |
|---|---|
| React / react-dom | 18.3.1 |
| react-router-dom | 6.30.6 (khai báo `^6.30.6`) |
| @tanstack/react-query | 5.96.1 (khai báo `^5.95.2`) |
| recharts | 3.8.1 |
| lucide-react | 1.7.0 (đã cài, chưa dùng) |
| Vite | 8.4.4 (khai báo `^8.4.4`) |
| @vitejs/plugin-react | 4.7.0 |
| ESLint | 10.17.0 |
| playwright | khai báo `^1.58.2` (chưa dùng) |
| TypeScript | **không có trong `package.json`**, dù mã là `.ts/.tsx` |

- Ngôn ngữ: TypeScript (`strict`, `noUnusedLocals`, `moduleResolution: bundler`; xem `tsconfig.app.json`).
- Alias `@` → `src` chỉ cấu hình trong `vite.config.ts` (chưa có `paths` trong tsconfig); mã hiện dùng đường dẫn tương đối.
- Phông/biểu tượng tải từ CDN: Font Awesome 6.5.1 (`index.html`), Google Fonts "Plus Jakarta Sans" (`src/index.css`). Offline sẽ mất giao diện.

### Yêu cầu Node

Vite 8 yêu cầu Node `^20.19` hoặc `>=22.12`. Dùng Node 22 LTS là an toàn. (Theo yêu cầu engine của Vite 8, chưa kiểm chứng bằng cài đặt thật.)

## 2. Cài đặt và chạy

```bash
cd Frontend-React
npm install          # có thể báo ERESOLVE do lệch peer, xem mục 4 (chưa kiểm chứng)
cp .env.example .env # tùy chọn, xem mục 3
npm run dev          # http://localhost:3000
```

Cần chạy backend trước: Gateway cổng 8000, KTX-Admin 8001, KTX-NguoiDung 8002, và cơ sở dữ liệu (xem `../README.md` và `../Database/`).

## 3. Biến môi trường

Sao chép `.env.example` thành `.env` (file `.env*` đã nằm trong `.gitignore`).

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:8000` | Địa chỉ Gateway, đọc ở `src/utils/constants.ts`. Chuỗi rỗng bị đổi lại thành localhost (`\|\|`), nên **chưa thể** đặt rỗng để gọi cùng origin. Biến được nhúng lúc build, đổi môi trường phải build lại. |
| `VITE_APP_NAME`, `VITE_APP_VERSION` | có trong `.env.example` | Không có mã nào đọc. |

Lưu ý: vì `API_BASE_URL` là URL tuyệt đối, khối `server.proxy` trong `vite.config.ts` (`/auth`, `/admin/api`, `/user/api` → `localhost:8000`) hiện **không được dùng**; trình duyệt gọi thẳng Gateway nên phụ thuộc CORS của Gateway.

## 4. Scripts npm

| Script | Lệnh thực tế | Tình trạng |
|---|---|---|
| `npm run dev` | `vite` | Cổng 3000 (cấu hình trong `vite.config.ts`). |
| `npm run build` | `vite build` | Chạy được nhưng **không chạy `tsc`**, nên lỗi kiểu bị che. Mã dự đoán có nhiều lỗi `tsc` (xem FE1-16 trong audit). |
| `npm run preview` | `vite preview` | Cổng mặc định 4173. |
| `npm run lint` | `eslint . --ext js,jsx --report-unused-disable-directives --max-warnings 0` | **Đang hỏng**: cờ `--ext` bị ESLint flat config từ chối (theo `lint_log.txt`) và nhắm `js,jsx` trong khi mã là `.ts/.tsx`. |

Các vấn đề toolchain khác (FE1-15): thiếu `typescript`, `@types/node`, `typescript-eslint`, `@eslint/js`, `globals` trong devDependencies; tồn tại cả `.eslintrc.cjs` (kiểu cũ) lẫn `eslint.config.js`; `eslint-plugin-react-hooks@4.6.2` không có flat config; peer `@vitejs/plugin-react@4.7.0` chỉ hỗ trợ vite ≤7 trong khi lock dùng vite 8.

Hướng sửa đề xuất (chưa áp dụng): thêm devDependencies thiếu, đặt `"typecheck": "tsc -b"`, `"build": "tsc -b && vite build"`, `"lint": "eslint src"`, xóa `.eslintrc.cjs`, thống nhất phiên bản vite/plugin-react/eslint.

## 5. Cấu trúc `src/`

| Đường dẫn | Vai trò |
|---|---|
| `main.tsx` | Điểm vào: nạp 5 file CSS, bọc `StrictMode` > `QueryProvider` > `App`. |
| `App.tsx` | `AuthProvider` > `BrowserRouter` > khai báo route; `RootRedirect` chuyển theo vai trò. |
| `api/apiClient.ts` | Lớp `fetch` bọc: gắn Bearer, xử lý 401, chuẩn hóa khóa PascalCase → camelCase, "unwrap" `data`. |
| `contexts/AuthContext.tsx` | State `user/token`, `login`, `logout`, `updateUser`; nghe sự kiện `unauthorized`. |
| `components/layout/` | `AdminLayout`, `OfficerLayout`, `StudentLayout`, `ProtectedRoute`, `NotificationDropdown`. |
| `components/common/` | `DataTable` (tìm kiếm/phân trang phía client), `Modal` + `useModal`, `Alert` + `useAlert`. |
| `components/charts/` | `OccupancyChart.tsx` (Recharts). |
| `components/providers/` | `QueryProvider.tsx`: `QueryClient` (staleTime 2 phút, retry 1, không refetch khi focus). |
| `hooks/` | Hook React Query theo thực thể (`useBuildings`, `useRooms`, `useBills`...) và `useApi.ts` (re-export). Phần lớn trang chưa dùng. |
| `pages/admin/` (19 trang), `pages/officer/` (7), `pages/student/` (11), `pages/auth/` (`Login`, `ChangePassword`) | Các trang. |
| `types/api.ts` | Kiểu dữ liệu (nhiều trường không khớp backend). |
| `utils/constants.ts` | `API_BASE_URL`, `ENDPOINTS`, `ROLE_LABELS`, `LOCAL_STORAGE_KEYS`. |
| `utils/formatters.ts` | Hàm định dạng ngày/tiền/số. |
| `*.css` | `index.css` (token), `design-system.css`, `style.css` (legacy), `admin.css`, `auth.css`. Có định nghĩa trùng giữa các file. |
| `constants/`, `routes/` | Thư mục rỗng. |

## 6. Bảng route (`src/App.tsx`)

| Path | Trang | Vai trò |
|---|---|---|
| `/login` | `Login` | Công khai |
| `/` | `RootRedirect` | Student → `/student`, Officer → `/officer`, còn lại → `/admin`; chưa đăng nhập → `/login` |
| `*` | chuyển về `/login` | — |
| `/admin` (index → `dashboard`) | `AdminLayout` | Admin |
| `/admin/dashboard` | Dashboard | Admin |
| `/admin/buildings` | Buildings | Admin |
| `/admin/rooms` | Rooms | Admin |
| `/admin/beds` | Beds | Admin |
| `/admin/students` | Students | Admin |
| `/admin/contracts` | Contracts | Admin |
| `/admin/bills` | Bills | Admin |
| `/admin/receipts` | Receipts | Admin |
| `/admin/fees` | Fees | Admin |
| `/admin/fee-configs` | FeeConfigs | Admin |
| `/admin/price-tiers` | PriceTiers | Admin |
| `/admin/meter-readings` | MeterReadings | Admin |
| `/admin/registrations` | Registrations | Admin |
| `/admin/change-requests` | ChangeRequests | Admin |
| `/admin/violations` | Violations | Admin |
| `/admin/discipline-scores` | DisciplineScores | Admin |
| `/admin/overdue-notices` | OverdueNotices | Admin |
| `/admin/reports` | Reports | Admin |
| `/admin/users` | Users | Admin |
| `/admin/change-password` | ChangePassword | Admin |
| `/student` (index → `dashboard`) | `StudentLayout` | Student |
| `/student/dashboard` | Dashboard | Student |
| `/student/profile` | Profile | Student |
| `/student/room` | Room | Student |
| `/student/contract` | Contract | Student |
| `/student/bills` | Bills | Student |
| `/student/payments` | Payments | Student |
| `/student/fees` | Fees | Student |
| `/student/services` | Services | Student |
| `/student/requests` | Requests | Student |
| `/student/discipline-scores` | DisciplineScores | Student |
| `/student/violations` | Violations | Student |
| `/student/change-password` | ChangePassword | Student |
| `/officer` (index → `dashboard`) | `OfficerLayout` | Officer |
| `/officer/dashboard` | Dashboard | Officer |
| `/officer/registrations` | Registrations | Officer |
| `/officer/change-requests` | ChangeRequests | Officer |
| `/officer/meter-readings` | MeterReadings | Officer |
| `/officer/violations` | Violations | Officer |
| `/officer/discipline-scores` | DisciplineScores | Officer |
| `/officer/reports` | Reports | Officer |
| `/officer/change-password` | ChangePassword | Officer |

Route `/admin/*` chỉ cho `Admin`; Officer bị chặn ở giao diện nhưng **vẫn gọi trực tiếp được nhiều API admin** vì backend cho phép `Admin,Officer` (xem báo cáo tổng hợp).

## 7. Cơ chế xác thực

- Đăng nhập: `POST {API_BASE_URL}/auth/login` với `{tenDangNhap, matKhau}` (`AuthContext.tsx`). Thành công khi có `success` và `token`.
- Lưu trữ: `localStorage['token']` (JWT) và `localStorage['user']` (JSON camelCase: `maTaiKhoan, tenDangNhap, hoTen, email, vaiTro, trangThai, maSinhVien`). Khóa định nghĩa ở `LOCAL_STORAGE_KEYS`. `isAuthenticated = !!token && !!user`.
- Gửi token: `apiClient` thêm `Authorization: Bearer <token>` cho mọi request (kể cả upload Excel).
- Không có refresh token. Hết hạn (JWT sống 24 giờ theo audit) thì đăng nhập lại. FE không kiểm tra `exp`.
- 401: `apiClient` xóa `token`/`user` khỏi localStorage và phát sự kiện `window` `unauthorized`; `AuthProvider` nghe để xóa state, `ProtectedRoute` chuyển tới `/login`. 403 không có xử lý riêng.
- `ProtectedRoute` (`components/layout/ProtectedRoute.tsx`): chưa đăng nhập → `/login`; sai vai trò → chuyển tới trang chủ vai trò đó (`Admin`→`/admin`, `Officer`→`/officer`, `Student`→`/student`, vai trò lạ → `/login`). Vai trò đọc từ `user` trong localStorage, chỉ là tiện ích giao diện; an toàn thật phải do backend bảo đảm.
- Đăng xuất: `window.confirm` → `logout()` xóa localStorage và state → `/login`. **Không xóa cache React Query** (FE1-07): hai người dùng chung trình duyệt có thể thấy dữ liệu của nhau tối đa 2 phút.

## 8. Quy ước gọi API

- Dùng singleton `apiClient` (`src/api/apiClient.ts`): `get<T>(url, params)`, `post`, `put`, `delete`, `uploadExcel`. Đường dẫn lấy từ `ENDPOINTS` trong `utils/constants.ts`. Tiền tố do Gateway định tuyến: `/auth/*` và `/admin/api/*` → KTX-Admin (8001), `/user/api/*` → KTX-NguoiDung (8002).
- Backend trả `{success, message, data}` (riêng login trả `{success, message, user, token, expiresIn}`). `apiClient` "unwrap": trả thẳng `data` (hoặc cả đối tượng nếu không có `data`) và **bỏ `success`/`message`** (FE1-17), nên thông điệp nghiệp vụ và `success:false` kèm HTTP 200 bị mất.
- Chuẩn hóa khóa: backend serialize PascalCase; `apiClient` đổi chữ cái đầu thành chữ thường và áp dụng bảng alias toàn cục (`FIELD_ALIASES`). Chiều **gửi đi không được chuyển đổi**.
- Lỗi: chỉ đọc `message` trong body; lỗi validation ASP.NET (`title`, `errors`) bị mất, người dùng chỉ thấy "HTTP error! status: 400".
- React Query: `QueryProvider` bọc toàn app. Có hook theo thực thể trong `src/hooks/`, nhưng 17/19 trang admin tự dùng `useState + useEffect + apiClient`, và nhiều hook mutation gọi endpoint không tồn tại (`/approve`, `/reject`, `PUT /contracts/{id}/extend`...). Chưa có quy ước thống nhất; nếu viết mã mới nên dùng React Query và kiểm tra endpoint với collection Postman (`../Postman/README.md`).

## 9. Vấn đề đã biết

Danh sách đầy đủ và mức độ ở [`../docs/BAO_CAO_TONG_HOP.md`](../docs/BAO_CAO_TONG_HOP.md) (đang được biên soạn) và `../docs/audit/05-frontend-core-admin.md`, `../docs/audit/06-frontend-student-officer.md`. Tóm tắt:

1. **Lệch tên trường FE ↔ Backend (quan trọng nhất)**: backend PascalCase và bind JSON không phân biệt hoa/thường nhưng tên phải trùng. Nhiều form gửi tên khác model (biên lai `soTien` thay vì `SoTienThu`, chỉ số điện nước `chiSoCu/chiSoMoi` thay vì `ChiSoDien/ChiSoNuoc`, điểm rèn luyện `diem/nhanXet` thay vì `DiemSo/GhiChu`, bậc giá `giaDonVi` thay vì `DonGia`). Request vẫn trả 200 nhưng lưu 0/null (hỏng dữ liệu âm thầm). Trang đổi mật khẩu cũng gửi sai tên trường (FE2-01).
2. `toCamelCase` chuyển `MSSV` thành `mSSV`, nên cột/form MSSV bị trống (FE1-12).
3. Duyệt/Từ chối đơn đăng ký và yêu cầu chuyển phòng gửi `PUT` một phần `{trangThai}` trong khi backend ghi đè toàn bộ bản ghi (FE1-01, FE2-05).
4. Thêm người dùng gọi `POST /auth/users` không tồn tại; reset mật khẩu cố định `123456` (FE1-08, FE1-09).
5. Cache React Query không bị xóa khi đăng xuất (FE1-07).
6. `DataTable` đoán chữ ký `render` bằng `fn.length`, làm cột trạng thái sinh viên luôn hiện "Ngừng" (FE1-13).
7. Toolchain hỏng: lint, thiếu TypeScript, `build` không kiểm kiểu (mục 4).
8. Trang Login có nút điền sẵn tài khoản mẫu và `utils/constants.ts` chứa `DEMO_ACCOUNTS`; không được đưa lên môi trường Internet.
9. Token lưu `localStorage`, không có CSP, Font Awesome CDN thiếu SRI (FE1-28).
10. Phía backend (ngoài FE nhưng ảnh hưởng triển khai Internet): `POST /auth/register` không cần xác thực và nhận `VaiTro` từ client (FE2-04).

## 10. Triển khai

### Hiện trạng cấu hình nginx

Thư mục `nginx-1.30.9/` (có `nginx.exe`, `docs/`, `html/`, ~7,5 MB) là bản phân phối nhị phân nginx cho Windows nằm lẫn trong repo, **không phải mã nguồn và không nên nằm trong repo**. `nginx-1.30.9/conf/nginx.conf` hiện là **cấu hình mặc định**: `listen 80`, `server_name localhost`, `location / { root html; index index.html index.htm; }`. Nghĩa là:

- **Không có SPA fallback**: F5 hoặc mở thẳng `/admin/...` trả 404.
- **Không có proxy** `/admin/api`, `/user/api`, `/auth` tới Gateway.
- `html/` chỉ chứa trang chào mặc định của nginx.

Nên tải nginx riêng, đặt ngoài repo, và chỉ giữ một file cấu hình mẫu trong repo (ví dụ `deploy/nginx.conf`).

### Ví dụ cấu hình nginx đề xuất (chưa kiểm chứng)

Đây là **ví dụ đề xuất**, chưa được chạy thử. Sau khi `npm run build`, chép nội dung `dist/` vào thư mục `root`.

```nginx
worker_processes  1;
events { worker_connections 1024; }

http {
    include       mime.types;
    default_type  application/octet-stream;
    sendfile      on;

    server {
        listen       127.0.0.1:80;       # origin cục bộ, chỉ nghe loopback; cloudflared trỏ vào đây
        server_name  localhost;          # HTTPS do Cloudflare kết thúc nên không cấu hình TLS ở đây

        root   C:/ktx/dist;              # thư mục build của Vite
        index  index.html;

        # API: chuyển tới Gateway (Ocelot)
        location ~ ^/(admin/api|user/api|auth)/ {
            proxy_pass         http://127.0.0.1:8000;
            proxy_set_header   Host              $host;
            proxy_set_header   X-Real-IP         $remote_addr;
            proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
            proxy_set_header   X-Forwarded-Proto $scheme;
        }

        # SPA: mọi đường dẫn khác trả index.html (BrowserRouter)
        location / {
            try_files $uri $uri/ /index.html;
        }
    }
}
```

Ghi chú:

- Với cấu hình trên, FE cần gọi cùng origin. Hiện `VITE_API_BASE_URL` rỗng bị đổi lại thành `http://localhost:8000` (`constants.ts`), nên phải **sửa mã** để chấp nhận chuỗi rỗng trước (FE1-29), hoặc đặt `VITE_API_BASE_URL` thành địa chỉ công khai của Gateway và cấu hình CORS phía Gateway cho đúng origin (Gateway hiện dùng CORS `AllowAll`, không nên giữ khi lên Internet).
- Mô hình dự kiến: đưa lên Internet qua **Cloudflare Tunnel** (`cloudflared` trỏ vào origin cục bộ `http://127.0.0.1:80`). Cloudflare kết thúc HTTPS, nên nginx chỉ nghe `127.0.0.1` và không cần chứng chỉ. Không mở cổng 80/443 hay 8000/8001/8002 ra mạng ngoài; chỉ `cloudflared` truy cập origin.
- Frontend nên dùng **base URL API tương đối** (cùng origin, gọi `/auth/...`, `/admin/api/...`, `/user/api/...`) thay vì hard-code `http://localhost:8000`; nếu giữ URL tuyệt đối thì trình duyệt của người dùng từ Internet sẽ gọi vào `localhost` của chính họ và hỏng. Hiện chưa làm được vì `constants.ts` đổi chuỗi rỗng về localhost (FE1-29), cần sửa mã.
- Khi chạy sau tunnel, Gateway nhận `X-Forwarded-Proto` từ nginx; cần cấu hình lại CORS (bỏ `AllowAll`) nếu vẫn dùng khác origin.
- Lộ trình triển khai và thay đổi liên quan (đổi mô hình người thuê sang Khách/CCCD): xem [`../docs/spec/04-tac-dong-va-lo-trinh.md`](../docs/spec/04-tac-dong-va-lo-trinh.md), Giai đoạn 5 (file đang được biên soạn, chưa kiểm tra nội dung).
- Route `/auth/*` được Gateway chuyển thành `/api/auth/*` ở KTX-Admin; `location` ở trên khớp đường dẫn phía trình duyệt, không phải đường dẫn downstream.

## 11. File rác cần gỡ

Theo audit 05 (mục 4). Chưa xóa bởi tài liệu này.

| Đường dẫn | Lý do |
|---|---|
| `build_log.txt` | Log build cũ (Vite 5.4.21), trái với `package.json` (Vite ^8). |
| `lint_log.txt` | UTF-16, chỉ chứa lỗi `--ext` của ESLint. |
| `eslint_report.json`, `lint.json` | Rỗng (0 byte). |
| `.vite/` | Cache dev của Vite. |
| `nginx-1.30.9/` | Bản nhị phân nginx, xem mục 10. |
| `.eslintrc.cjs` | Cấu hình ESLint kiểu cũ, xung đột với `eslint.config.js`. |
| `src/assets/react.svg` | Tài nguyên mẫu, không được import. |
| `src/**/.gitkeep` ở thư mục đã có file; `src/constants/`, `src/routes/` rỗng | Thừa. |
| `.prettierrc` | Chưa có script/phụ thuộc prettier; giữ nếu thêm, ngược lại xóa. |

`.gitignore` hiện chưa loại trừ `.vite/`, `nginx-1.30.9/`, `*_log.txt`, `lint.json`, `eslint_report.json`; nên bổ sung. Cũng nên xóa phụ thuộc không dùng (`lucide-react`, `playwright`) hoặc bắt đầu dùng chúng.
