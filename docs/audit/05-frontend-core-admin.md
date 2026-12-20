# Báo cáo rà soát: Frontend lõi & trang Admin

Phạm vi: `Frontend-React/` (cấu hình, `src/` lõi, `components/**`, `hooks/*`, `types/`, `utils/`, CSS, 19 trang `pages/admin/*`). Không rà soát trang student/officer/auth.
Đối chiếu hợp đồng API với `KTX-Gateway/KTX-Gateway/ocelot.json`, `KTX-Admin/KTX-Admin/Controllers/*.cs`, `Models/*.cs`, `Database/CSDL.sql`.
Quy ước đường dẫn: `src/...` nghĩa là `Frontend-React/src/...`. "Cần xác minh" = suy ra từ đọc mã, chưa chạy thực tế.

## 1. Tóm tắt

- Tổng 38 phát hiện: **4 Nghiêm trọng, 12 Cao, 14 Trung bình, 8 Thấp**.
- Vấn đề lớn nhất là **lệch hợp đồng dữ liệu FE ↔ Backend**. Backend serialize PascalCase (`KTX-Admin/Program.cs:17`, `PropertyNamingPolicy = null`) và bind JSON không phân biệt hoa/thường, nhưng nhiều trang admin gửi tên trường khác hẳn model backend (biên lai `soTien`, chỉ số điện nước `chiSoCu/chiSoMoi`, điểm rèn luyện `diem/nhanXet`, bậc giá `giaDonVi`...). Request vẫn trả 200 và backend lưu giá trị 0/null, nên là hỏng dữ liệu âm thầm.
- Duyệt/Từ chối đơn đăng ký và yêu cầu chuyển phòng gửi `PUT` một phần (`{trangThai}`), trong khi backend và stored procedure cập nhật toàn bộ bản ghi. Chức năng này hỏng hoặc ghi đè dữ liệu.
- Cache React Query không bị xóa khi đăng xuất (rò rỉ dữ liệu giữa hai người dùng cùng trình duyệt). Reset mật khẩu cố định `123456`. Tạo user gọi endpoint không tồn tại (`POST /auth/users`).
- Toolchain hỏng: thiếu `typescript`, `@types/node`, `typescript-eslint`, `@eslint/js`, `globals` trong `package.json`. `npm run lint` lỗi theo `lint_log.txt`. `vite build` không chạy `tsc`, nên lỗi kiểu bị che. Qua đọc mã tôi dự đoán có hàng chục lỗi `tsc` (xem FE1-16).
- Không chạy được `tsc` và `npm run lint`: `Frontend-React/node_modules` không tồn tại, và tôi không được chạy `npm install`. Toàn bộ nhận định về TypeScript/lint dựa trên đọc mã và `lint_log.txt` (cần xác minh khi cài đặt xong).

## 2. Phát hiện

| ID | Mức độ | File:dòng | Vấn đề | Hậu quả | Đề xuất sửa |
|---|---|---|---|---|---|
| FE1-01 | Nghiêm trọng | `src/pages/admin/Registrations.tsx:102,113`; `src/pages/admin/ChangeRequests.tsx:106,117`; backend `RegistrationController.cs:130-141`, `ChangeRequestsController.cs:122-136`, `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:113-147,395-430` | Duyệt/Từ chối gửi `PUT /{id}` body `{trangThai}` (và `ghiChu`). Backend bind vào model đầy đủ rồi gọi SP `Update` ghi đè mọi cột | `MaSinhVien=0`, `PhongHienTai=0`, `LyDo=""`, `NgayDangKy`... bị ghi đè. Hoặc vi phạm FK (lỗi 500), hoặc hỏng dữ liệu; SP còn dùng `@MaSinhVien` sai để tự tạo hợp đồng | Gửi nguyên bản ghi + `trangThai` mới (GET-by-id rồi PUT), hoặc thêm endpoint `PUT /{id}/status` ở backend và gọi nó |
| FE1-02 | Nghiêm trọng | `src/pages/admin/Receipts.tsx:29-36,94-101`; `Models/BienLaiThu.cs:7-9`; `ReceiptsController.cs:135-146` | FE gửi `soTien`, `ngayThanhToan`, `phuongThuc`, `maSinhVien`; backend nhận `SoTienThu`, `NgayThu`, `PhuongThucThanhToan` | Biên lai tạo/sửa với `SoTienThu = 0`, `NgayThu = now`, phương thức mặc định. Cột `soTien`, `phuongThuc`, `hoTen` hiển thị trống/0 đ | Đổi payload và `columns` theo `soTienThu/ngayThu/phuongThucThanhToan`; sửa `Receipt` type; bỏ `maSinhVien` |
| FE1-03 | Nghiêm trọng | `src/pages/admin/MeterReadings.tsx:30-40,77-88,112-119`; `src/types/api.ts:172-183`; `Models/ChiSoDienNuoc.cs:9-10` | Form dùng `loai`, `chiSoCu`, `chiSoMoi`; backend chỉ có `ChiSoDien`, `ChiSoNuoc` (int). Cột `tenPhong`, `loai`, `chiSoCu`, `chiSoMoi`, `soTieuThu`, `ngayGhi` không tồn tại trong response | Tạo/sửa chỉ số điện nước luôn lưu 0/0 → hóa đơn tháng tính sai. Bảng hiển thị toàn `—` | Đổi form thành 2 ô `chiSoDien`, `chiSoNuoc`; cột theo `chiSoDien/chiSoNuoc/ngayTao`; lấy tên phòng từ `rooms` |
| FE1-04 | Nghiêm trọng | `src/pages/admin/DisciplineScores.tsx:99-106`; `Models/DiemRenLuyen.cs:9-11`; `DisciplineScoresController.cs:150` | Payload `diem`, `nhanXet`; backend cần `DiemSo`, `GhiChu` (alias trong `apiClient.ts:38-40` chỉ áp dụng cho chiều đọc) | Điểm rèn luyện lưu `DiemSo = 0`, mất nhận xét; xếp loại không khớp điểm | Gửi `diemSo`, `ghiChu`; đổi type/columns về tên backend rồi bỏ alias |
| FE1-05 | Cao | `src/pages/admin/PriceTiers.tsx:28-32,84-91`; `src/types/api.ts:160-168`; `Models/BacGia.cs:5-10` | FE dùng `maBacGia`, `tuKwh`, `denKwh`, `giaDonVi`; backend là `MaBac`, `TuSo`, `DenSo`, `DonGia`, `ThuTu` | `item.maBacGia` luôn `undefined` → Sửa/Xóa gọi `/price-tiers/undefined` (404). Thêm mới lưu `DonGia = 0`, `TuSo/DenSo` null | Đồng bộ tên trường; thêm ô `thuTu`; dùng `maBac` làm khóa |
| FE1-06 | Cao | `src/pages/admin/FeeConfigs.tsx:28-36,85-93`; `Models/CauHinhPhi.cs:5-8` | Backend `CauHinhPhi` chỉ có `MaCauHinh, Loai, MucToiThieu, TrangThai`; FE gửi/hiển thị `maPhi, tenPhi, giaTri, moTa, ngayBatDau, ngayKetThuc`. `Loai` backend là "Dien/Nuoc" (comment model) còn FE là "Cố định/Theo bậc/Theo lũy tiến" | `MucToiThieu = 0`, các trường khác bị bỏ qua; cột giá trị hiển thị 0 đ | Thiết kế lại form theo model thực (`loai`, `mucToiThieu`, `trangThai`), hoặc mở rộng backend |
| FE1-07 | Cao | `src/components/providers/QueryProvider.tsx:8-19`; `src/contexts/AuthContext.tsx:110-115`; `src/hooks/useStudentHome.ts:28-32` | `logout()` và handler 401 không gọi `queryClient.clear()`; query key `['studentHome']`, `['dashboard']`, `['bills']`... không chứa user id; `staleTime = 2 phút` | Hai sinh viên dùng chung trình duyệt: người sau thấy dữ liệu người trước tối đa 2 phút (không refetch vì chưa stale) | `queryClient.clear()` trong `logout` và `unauthorized`; hoặc gắn `user.maTaiKhoan` vào mọi queryKey |
| FE1-08 | Cao | `src/pages/admin/Users.tsx:111`; `src/utils/constants.ts:12`; `AuthController.cs:114,171` | "Thêm người dùng" gọi `POST /auth/users`; backend chỉ có `GET users` và `POST register` (cần `MatKhau`, form không có ô mật khẩu). Payload có `soDienThoai`, `trangThai` mà `RegisterRequest` không nhận | Thêm người dùng luôn lỗi 404/405 | Gọi `ENDPOINTS.REGISTER` với `matKhau`, `maSinhVien` (nếu Student); thêm ô mật khẩu; bỏ `soDienThoai` (backend không lưu) |
| FE1-09 | Cao | `src/pages/admin/Users.tsx:134-137` | Reset mật khẩu cố định `newPassword: '123456'`, hiển thị plaintext trong Alert; hộp thoại ghi "mật khẩu mới được gửi về email" nhưng không có cơ chế gửi email | Mọi tài khoản bị reset có mật khẩu đoán được; thông tin sai lệch | Nhập mật khẩu qua prompt/form, hoặc backend sinh ngẫu nhiên và trả một lần; sửa thông báo |
| FE1-10 | Cao | `src/hooks/useReports.ts:53-60`; `src/pages/admin/Reports.tsx:35`; `ReportsController.cs:178-181`; `Database/CSDL.sql:4893` | `useReportViolations(nam)` chỉ gửi `nam`; endpoint cần `thang` và `nam` (`int thang` không nullable → 0), SP lọc `MONTH(NgayViPham) = @Thang` | Tab "Vi phạm" luôn rỗng (cần xác minh runtime) | Truyền `thang` + `nam`; hoặc backend cho phép `thang` null (cả năm) |
| FE1-11 | Cao | `src/pages/admin/Reports.tsx:57`; `src/components/charts/OccupancyChart.tsx:102`; `Database/CSDL.sql:4767` | SP trả `TyLeLapDay` đã là phần trăm (`*100.0`), FE nhân thêm 100 | Hiển thị "7500.0%" trong bảng và biểu đồ | Bỏ `* 100` ở cả hai nơi; sửa lại số liệu mẫu trong type/comment |
| FE1-12 | Cao | `src/api/apiClient.ts:7-13`; `src/pages/admin/Students.tsx:81,153`; `Reports.tsx:71,89`; `Contracts.tsx:165`; `src/types/api.ts:65,288,309` | `toCamelCase` chỉ hạ chữ cái đầu: `MSSV` → `mSSV`. FE đọc `mssv` ở nhiều nơi → luôn `undefined`. Nhiều cột khác cũng không có trong response: Bills `hoTen`; ChangeRequests `hoTen, tenPhongHienTai, tenPhongYeuCau`; OverdueNotices `hoTen, soTien, ngayQuaHan, soNgayQuaHan`; DisciplineScores `hoTen` (xem mục 3.2) | Cột MSSV trống; form sửa sinh viên mất MSSV rồi chặn lưu (`Students.tsx:96`); nhiều bảng chứa cột rỗng `—` | Chuẩn hóa trường acronym (`MSSV`→`mssv`) trong `toCamelCase`/alias; bổ sung join `HoTen`, `TenPhong` ở backend hoặc map ở FE từ danh sách students/rooms |
| FE1-13 | Cao | `src/pages/admin/Students.tsx:160-168`; `src/components/common/DataTable.tsx:176-215` | DataTable đoán chữ ký `render` bằng `fn.length`. Cột `trangThai` dùng `render: (item: Student) =>` nhưng `value` (boolean) khác `undefined`, nên DataTable gọi `fn(true)`; `true.trangThai` là `undefined` → luôn "Ngừng". Cách đoán mong manh với mọi cột (cột có `value` undefined bị gọi bằng `item`) | Sinh viên đang hoạt động hiển thị là "Ngừng"; có thể ném lỗi render ở các badge dùng `{v}` nếu trường vắng | Bỏ heuristic: chuẩn hóa `render(value, row)`, sửa mọi cột dùng `(item) =>` |
| FE1-14 | Cao | `src/pages/admin/Rooms.tsx:93,97`; `RoomsController.cs:154-161` | Sửa phòng gửi `loaiPhong: ''`, `moTa: null`, `nguoiCapNhat: null`; SP `sp_Phong_Update` ghi tất cả cột | Mỗi lần sửa phòng làm mất loại phòng và mô tả | Giữ lại `loaiPhong`, `moTa` từ bản ghi đang sửa; thêm ô nhập |
| FE1-15 | Cao | `package.json:6-31`; `eslint.config.js:1-6`; `.eslintrc.cjs`; `lint_log.txt:5-12`; `package-lock.json` | (a) Không có `typescript`, `@types/node`, `typescript-eslint`, `@eslint/js`, `globals` trong devDependencies (lock xác nhận không có). (b) `"lint": "eslint . --ext js,jsx ..."`: cờ `--ext` bị ESLint flat config từ chối (log), và nhắm `js,jsx` trong khi mã là `.ts/.tsx`. (c) Hai file cấu hình ESLint: `.eslintrc.cjs` (kiểu cũ, ESLint 10 bỏ qua) xung đột `eslint.config.js`. (d) `eslint-plugin-react-hooks@4.6.2` không có `configs.flat.recommended`. (e) Peer: `@vitejs/plugin-react@4.7.0` yêu cầu vite ≤7 nhưng lock dùng vite 8.4.4; ESLint 10 vượt peer của plugin react | `npm run lint` không chạy được; không có `tsc` để kiểm kiểu; `npm install` có thể báo ERESOLVE (cần xác minh) | Thêm devDependencies thiếu; bỏ `--ext`, lint `src`; xóa `.eslintrc.cjs`; nâng `eslint-plugin-react-hooks` lên bản có flat config; thống nhất phiên bản vite/plugin-react/eslint |
| FE1-16 | Cao | `package.json:8` (`build = vite build`); `tsconfig.app.json:20-25` (strict, noUnusedLocals); `src/components/common/Modal.tsx:107-111`; `Beds.tsx:60,70`; `Rooms.tsx:65,77`; `Students.tsx:74,92`; `Buildings.tsx:59,70,118`; `ChangeRequests.tsx:149`; `DisciplineScores.tsx:157`; `Violations.tsx:151`; `MeterReadings.tsx:34-35,82-83`; `OccupancyChart.tsx:7,69-70`; `useStudentHome.ts:40` | Không có bước kiểm kiểu; mã sẽ vấp `tsc` ở: `open(true)` (tham số là `string?`); `s.cccd` (Student không có); `item.chiSoCu/chiSoMoi` (MeterReading không có); `d.tongDoanhThu/tongCongNo` không có trong kiểu props; `import React` không dùng ở ~21 file (TS6133); import thừa `formatDate` (Bills, Rooms), `ReportRevenue`; `markNotificationRead` không dùng; `error` state không đọc ở Beds/Buildings/Rooms; `render: (v: number)` không gán được cho `(value: unknown)`; `(_, item)` implicit any; interface không gán được cho `Record<string, unknown>` (DataTable.tsx:14) | `vite build` vẫn thành công nên lỗi nằm im; không thể bật CI kiểm kiểu. Mọi `data.data` kiểu `any`/`catch (err: any)` ở 15+ trang làm mất an toàn kiểu (không chạy được tsc, cần xác minh) | Cài typescript, thêm script `"typecheck": "tsc -b --noEmit"`, chạy trong `build`; sửa lỗi theo danh sách này |
| FE1-17 | Trung bình | `src/api/apiClient.ts:205-218`; `BillsController.cs:278-282`; `Bills.tsx:87-88` | "Unwrap" trả `norm(data)` và bỏ `success`/`message`; bỏ qua `success:false` kèm HTTP 200; `JSON.parse` trần với phản hồi 2xx không phải JSON | Thông điệp nghiệp vụ như "Không có hóa đơn nào được tạo..." không bao giờ hiển thị; UI luôn báo "thành công"; kiểu `<T>` là cam kết giả | Trả `{data, message}` (hoặc ném lỗi khi `success===false`); bọc `JSON.parse` |
| FE1-18 | Trung bình | `src/api/apiClient.ts:191-200` | Chỉ đọc `errorData.message`; lỗi validation của ASP.NET (`ProblemDetails`: `title`, `errors`) bị mất; 403 không xử lý riêng | Người dùng chỉ thấy "HTTP error! status: 400"; lỗi quyền hiển thị khó hiểu | Đọc `message ?? title ?? errors`; xử lý 403 bằng thông báo/điều hướng |
| FE1-19 | Trung bình | `src/api/apiClient.ts:15-26,36-147`; `src/contexts/AuthContext.tsx:7-30` | `FIELD_ALIASES` áp dụng toàn cục cho mọi thực thể (vd. `ghiChu`→`nhanXet`, `donGia`→`giaDonVi`); `norm` phụ thuộc thứ tự khóa (alias chạm trường thật nếu `TenSinhVien` đứng trước `HoTen`); `transformKeys` không dùng; `toCamelCase` copy ở AuthContext; ~85 dòng comment ✓ gây hiểu nhầm (nhiều dòng "✓" sai: `MSSV`) | Rủi ro mất trường âm thầm; khó bảo trì | Bỏ alias, map trực tiếp theo từng thực thể; xóa `transformKeys`; dùng một hàm chuẩn hóa dùng chung |
| FE1-20 | Trung bình | `src/pages/admin/Contracts.tsx:196-203`; `Beds.tsx:22`; `Rooms.tsx:27`; `Database/CSDL.sql:3515,3531,3745` | Danh sách trạng thái ở FE lệch DB: hợp đồng thiếu "Có hiệu lực" (SP dùng), giường dùng "Đã đặt/Đang sử dụng" còn DB là "Đã có người", phòng có cả "Đầy/Đã đầy/Còn trống" | Không đặt được trạng thái đúng; select hiển thị sai khi sửa bản ghi do SP tạo | Lấy hằng số trạng thái từ một nơi (constants) khớp DB |
| FE1-21 | Trung bình | `src/pages/admin/Bills.tsx:87`; `src/hooks/useBills.ts:17`; `src/utils/constants.ts:44,101` | Hai đường tạo hóa đơn tháng: Bills page gọi `POST /bills/calculate-monthly` (`sp_HoaDon_GenerateMonthly`, comment ghi có lỗi varchar/nvarchar) còn Dashboard gọi `POST /reports/generate-monthly-bills` (`sp_TaoHoaDonHangThang`) | Hai kết quả khác nhau cho cùng một thao tác; một đường có thể lỗi | Chọn một endpoint, xóa cái còn lại |
| FE1-22 | Trung bình | `src/pages/admin/Dashboard.tsx:39-45`; `src/hooks/useDashboard.ts:20-26,54`; `Database/CSDL.sql:4779-4800` | Biểu đồ tròn cộng "Đã thuê" (= tổng − trống, đã gồm phòng đầy) + "Trống" + "Đầy" → đếm trùng; "Doanh thu theo tháng" chỉ nhận 1 dòng (SP lọc đúng một tháng); `activeContracts: 0` cố định; dashboard tải toàn bộ 5 danh sách để đếm | Số liệu biểu đồ sai; tốn băng thông khi dữ liệu lớn | Dùng số "Đã thuê một phần/Đầy" tách bạch; gọi báo cáo 12 tháng hoặc đổi tiêu đề; thêm endpoint thống kê |
| FE1-23 | Trung bình | `src/hooks/useRegistrations.ts:15-26`; `useContracts.ts:16-18`; `useBills.ts:12-14`; `useStudentHome.ts:40-42`; `useApi.ts` | Hook gọi endpoint không tồn tại: `PUT /registrations/{id}/approve|reject`, `PUT /change-requests/{id}/approve|reject`, `PUT /contracts/{id}/extend` (backend là `POST`, body `{SoThangGiaHan}`), `PUT /notifications/my/{id}` (backend chỉ có GET); `useBillDetails` khai báo `Bill` nhưng endpoint trả `BillDetail[]`. 17/19 trang admin không dùng hook mà tự `useState + useEffect + apiClient`; hầu hết hook mutation không có nơi gọi | Mã chết dễ gây hiểu nhầm; nhân bản logic CRUD ~15 lần; không có cache/invalidate nhất quán | Thống nhất một cách (React Query + hook CRUD generic); xóa hook sai |
| FE1-24 | Trung bình | `src/pages/admin/*.tsx` (Bills, Contracts, Receipts, MeterReadings...), `Modal.tsx` | Form dùng modal, không có thẻ `<form>`, nên thuộc tính `required/min/max` không có tác dụng; chỉ vài trang kiểm tra 1 trường. Chuỗi rỗng được gửi cho `DateTime` (vd. `ngayViPham: ''`, `ngayBatDau: ''`) và `Number('')=0` cho tiền/chỉ số | Backend trả 400 (message mất, xem FE1-18) hoặc lưu 0; dữ liệu rác | Dùng `<form onSubmit>` + kiểm tra bắt buộc/khoảng giá trị; hoặc thư viện form |
| FE1-25 | Trung bình | `src/components/common/Modal.tsx:23,103-141`; `Beds.tsx:60,70` (`open(true)`) | `useModal.open(true)` truyền boolean vào tham số `modalId`, nên `activeModalId = true !== id` → phím Esc không đóng modal. Cleanup khi unmount không trả lại `document.body.style.overflow` | Esc không hoạt động ở Beds/Buildings/Rooms/Students; nếu rời trang khi modal mở thì trang bị khóa cuộn | `open()` không tham số; reset `overflow` trong cleanup |
| FE1-26 | Trung bình | `src/pages/admin/Bills.tsx:30`; `Contracts.tsx:179`; `DataTable.tsx:112,235`; so với `src/*.css` | Class dùng trong JSX nhưng không có trong CSS: `badge-success/warning/danger/info/secondary` (CSS chỉ có `.bg-*`), `col-6`, `btn-info`, `text-end`, `align-items-center`, `input-group`, `pagination/page-item/page-link`, `table-loading`, `alert-close`, `page-header-content`. Định nghĩa trùng: `.badge` ×3 (admin.css:39, design-system.css:651, style.css:201), `.sidebar` ×3, `.page-header` ×2, `.stat-card`; hai breakpoint sidebar khác nhau (`style.css:6` 1024px vs `design-system.css:679` 768px) | Badge trạng thái không màu; lưới 2 cột và phân trang không có kiểu; CSS khó dự đoán | Gộp CSS vào một hệ thống token; thêm hoặc đổi class thiếu |
| FE1-27 | Trung bình | `src/pages/admin/Beds.tsx:28,47`; `Buildings.tsx:30,45`; `Rooms.tsx:33,52` | State `error` được set nhưng không hiển thị | Lỗi tải dữ liệu không báo cho người dùng; bảng trống im lặng | Hiển thị `error` bằng `<Alert>` như các trang khác |
| FE1-28 | Trung bình | `src/api/apiClient.ts:156-158`; `AuthContext.tsx:45-59,127`; `src/components/layout/ProtectedRoute.tsx:19`; `index.html:8` | Token và object `user` (kèm `vaiTro`) lưu `localStorage`; role chỉ đọc từ `user` lưu cục bộ (sửa tay là đổi giao diện), không giải mã/kiểm tra `exp` JWT; token sống 24h; không có CSP; Font Awesome CDN không có `integrity`; không đồng bộ giữa các tab (không nghe `storage`) | Rò token qua XSS khả dĩ (hiện không có `dangerouslySetInnerHTML`, `console.log`, `eval`: đã grep); UI quyền chỉ là tiện ích, an toàn thật nằm ở backend | Giữ localStorage nếu chấp nhận rủi ro nhưng thêm kiểm tra `exp`, CSP, SRI; coi role FE chỉ để hiển thị; xem 3.3 về quyền Officer ở backend |
| FE1-29 | Trung bình | `nginx-1.30.9/conf/nginx.conf:35-53`; `src/utils/constants.ts:5`; `vite.config.ts:12-27` | `nginx.conf` là bản mặc định: `root html`, không `try_files … /index.html` (F5 trên `/admin/...` trả 404), không proxy API. FE gọi thẳng `http://localhost:8000` (CORS) nên proxy Vite không bao giờ được dùng; `VITE_API_BASE_URL=''` bị `\|\|` đổi lại thành localhost nên không thể chọn cùng-origin | Triển khai bằng nginx không chạy được SPA; phải build lại cho mỗi môi trường | Cấu hình `location / { try_files $uri /index.html; }` + `location ~ ^/(admin\|user\|auth)/ { proxy_pass http://localhost:8000; }`; cho phép base URL rỗng |
| FE1-30 | Trung bình | `src/pages/admin/Reports.tsx:27-35,109-115`; `OccupancyChart.tsx:122,137` | Trang tạo 5 query ngay khi vào (không lazy theo tab) và refetch ở mỗi ký tự gõ tháng/năm (kể cả 0, 13); `<Bar>` đặt trong `<AreaChart>` (Recharts không hỗ trợ); `d.tenToaNha.length` có thể ném lỗi nếu null | Tải thừa; biểu đồ "Đã thuê" không hiện; trắng trang nếu thiếu dữ liệu | `enabled` theo tab, debounce/clamp input; dùng `ComposedChart`; kiểm tra null |
| FE1-31 | Thấp | `src/utils/formatters.ts:3,14,50,67`; `Alert.tsx:48-74`; `OccupancyChart.tsx:163`; `types/api.ts:3,258`; `apiClient.ts:15`; import thừa `Bills.tsx:4`, `Rooms.tsx:6`, `OccupancyChart.tsx:7` | Mã chết: `parseResponse`, `formatDateTime`, `formatVietnameseDate`, `useAlert`, `StudentStatusDonut`, `ApiResponse`, `PaginatedResponse`, `transformKeys`, nhiều `ENDPOINTS` không dùng | Nhiễu, dễ gây hiểu nhầm | Xóa |
| FE1-32 | Thấp | `src/utils/constants.ts:160-164` | `DEMO_ACCOUNTS` chứa tài khoản mẫu (admin/officer/student + mật khẩu) trong mã nguồn, không được import ở đâu trong phạm vi này | Lộ thông tin đăng nhập mẫu trong bundle nếu được dùng | Xóa hoặc chỉ dùng ở môi trường dev |
| FE1-33 | Thấp | `index.html:5`; (không có thư mục `public/`) | Favicon `/vite.svg` không tồn tại; phụ thuộc CDN (Font Awesome, Google Fonts qua `@import` tại `index.css:6`) | Lỗi 404 favicon; giao diện hỏng khi offline | Thêm `public/`, tự host font/icon hoặc dùng `lucide-react` (đã cài, chưa dùng) |
| FE1-34 | Thấp | `src/components/layout/AdminLayout.tsx:119,127,35` | Tiêu đề header luôn là "Dashboard"; mục "Hồ sơ" dẫn tới `/admin/users`; mục "Hệ thống" trộn menu nghiệp vụ; sidebar mobile không tự đóng khi chọn mục | UX khó hiểu | Lấy tiêu đề theo route; sửa link; đóng sidebar khi điều hướng |
| FE1-35 | Thấp | `src/components/common/Alert.tsx:14-19,60,52` | Timer tự đóng phụ thuộc `onClose` (hàm inline đổi mỗi lần render) nên bị reset liên tục; `AlertContainer` định nghĩa trong hook gây remount; `substr` đã lỗi thời | Alert có thể không tự tắt khi form đang gõ | `useCallback` hoặc ref cho `onClose`; dùng `slice` |
| FE1-36 | Thấp | `src/components/common/DataTable.tsx:160`; các trang admin | `key={index}`; không trang admin nào dùng `searchable`; phân trang hoàn toàn phía client (tải toàn bộ bảng); xác nhận/nhập lý do bằng `window.confirm/prompt` | Hiệu năng giảm khi dữ liệu lớn; UX | Dùng khóa ổn định, bật tìm kiếm, phân trang server |
| FE1-37 | Thấp | `package.json:14,28`; `README.md` (Frontend); `.gitignore` | `lucide-react`, `playwright` không được dùng; README FE lỗi thời (nói JavaScript, CSS Modules, `App.jsx`, `vite.config.js`, `public/`, Vite 5, Node ≥18); `.gitignore` không bỏ qua `.vite/`, `nginx-1.30.9/`, `*_log.txt`, `lint.json` | Nhiễu, tài liệu sai | Xóa phụ thuộc thừa; viết lại README (xem mục 5) |
| FE1-38 | Thấp | `src/App.tsx:5-12`; `ProtectedRoute.tsx:21-26`; `src/types/api.ts:13` | CHECK DB cho `VaiTro` gồm cả `'User'` (`CSDL.sql:575`) nhưng FE chỉ biết Admin/Officer/Student; `RootRedirect` đẩy role lạ tới `/admin` rồi `ProtectedRoute` đẩy về `/login`; hàm `RootRedirect` khai báo giữa các `import` | Người dùng role lạ bị kẹt ở trang đăng nhập | Thêm nhánh xử lý role lạ + thông báo; gom import lên đầu |

### Chi tiết các phát hiện Nghiêm trọng / Cao

**FE1-01 — Duyệt/Từ chối gửi PUT một phần.**
`Registrations.tsx:102`: `apiClient.put(ENDPOINTS.REGISTRATION_BY_ID(item.maDon), { trangThai: 'Đã duyệt' })`. Backend `RegistrationController.Update` nhận `[FromBody] DonDangKy` và gọi `sp_DonDangKy_Update` với `@MaSinhVien = model.MaSinhVien` (=0), `@LyDo = model.LyDo` (null), `@GhiChu`, `@NgayDangKy`... SP thực hiện `UPDATE DonDangKy SET MaSinhVien = @MaSinhVien, ... LyDo = @LyDo ...` rồi, khi `@TrangThai = 'Đã duyệt'`, chạy nhánh tự tạo hợp đồng với `@MaSinhVien = 0`. `YeuCauChuyenPhong` tương tự (`PhongHienTai = 0`, `LyDo = ""`). Cách sửa an toàn:
```ts
const full = await apiClient.get<Registration>(ENDPOINTS.REGISTRATION_BY_ID(item.maDon));
await apiClient.put(ENDPOINTS.REGISTRATION_BY_ID(item.maDon), {
  maSinhVien: full.maSinhVien, maPhongDeXuat: full.maPhongDeXuat,
  lyDo: full.lyDo, ngayDangKy: full.ngayDangKy, ghiChu, trangThai: 'Đã duyệt',
});
```
Giải pháp bền vững là thêm `PUT /api/registrations/{id}/status` ở backend (khớp với hook `useApproveRegistration` hiện có nhưng đang gọi `/approve` không tồn tại).

**FE1-02/03/04 — Payload sai tên trường (lưu 0/null âm thầm).**
Backend bind không phân biệt hoa/thường nhưng tên phải trùng. Ví dụ `Receipts.tsx:94-101` gửi `{ soTien, ngayThanhToan, phuongThuc }` trong khi model `BienLaiThu` có `SoTienThu`, `NgayThu`, `PhuongThucThanhToan`. Sửa:
```ts
const payload = { maHoaDon: Number(f.maHoaDon), soTienThu: Number(f.soTien),
  ngayThu: f.ngayThanhToan, phuongThucThanhToan: f.phuongThuc, ghiChu: f.ghiChu };
```
`MeterReadings.tsx:112-119` cần `{ maPhong, thang, nam, chiSoDien, chiSoNuoc }`; `DisciplineScores.tsx:99-106` cần `{ maSinhVien, thang, nam, diemSo, xepLoai, ghiChu }`. Đồng thời sửa `types/api.ts` (`MeterReading`, `Receipt`, `DisciplineScore`) cho đúng tên backend và bỏ `FIELD_ALIASES` tương ứng để tsc bắt lỗi lệch tên về sau.

**FE1-05/06 — Bậc giá và cấu hình phí.**
`PriceTiers.tsx:84-91` gửi `giaDonVi`/`tuKwh`/`denKwh`, backend cần `DonGia`/`TuSo`/`DenSo`/`ThuTu`; khóa chính trả về là `maBac` nhưng FE đọc `maBacGia` → `ENDPOINTS.PRICE_TIER_BY_ID(undefined)`. `FeeConfigs.tsx` hiện không thể hoạt động vì model `CauHinhPhi` chỉ có `Loai/MucToiThieu/TrangThai`. Cần chốt thiết kế (sửa FE theo model hoặc mở rộng backend), rồi cập nhật type.

**FE1-07 — Rò rỉ cache giữa người dùng.**
```ts
// AuthContext.tsx
const qc = useQueryClient();           // cần đặt AuthProvider bên trong QueryProvider
const logout = useCallback(() => { /* ... */ qc.clear(); }, [qc]);
// và trong handler 'unauthorized': qc.clear()
```
`main.tsx` đã bọc `QueryProvider` quanh `App` (chứa `AuthProvider`), nên dùng được `useQueryClient` trong `AuthProvider`.

**FE1-08/09 — Quản lý người dùng.**
Dùng `POST /auth/register` với `{ tenDangNhap, matKhau, hoTen, email, vaiTro, maSinhVien }` (cần thêm ô mật khẩu); reset mật khẩu hỏi quản trị viên nhập mật khẩu mới (tối thiểu 6 ký tự theo `CHECK LEN(MatKhau) >= 6`, `CSDL.sql:559`) thay vì `'123456'`.

**FE1-10/11 — Báo cáo.**
`useReportViolations(thang, nam)` phải truyền cả hai tham số. `tyLeLapDay` đã là %: bỏ `* 100` ở `Reports.tsx:57` và `OccupancyChart.tsx:102`; thanh `YAxis` cần `domain={[0,100]}`.

**FE1-12 — `mSSV`.**
```ts
// apiClient.ts: xử lý acronym trước khi hạ chữ đầu
const ACRONYMS: Record<string,string> = { MSSV: 'mssv', SDT: 'sdt' };
function toCamelCase(str: string) { if (ACRONYMS[str]) return ACRONYMS[str]; /* ... */ }
```
và đổi mọi nơi dùng `sDT` về `sdt` (hoặc giữ alias hiện có cho `sDT`).

**FE1-13 — DataTable render.**
Thay đoạn heuristic ở `DataTable.tsx:176-215` bằng `col.render(value, item)` duy nhất. Sửa `Students.tsx:163` thành `render: (v: boolean) => <span ...>`.

**FE1-14 — Rooms.**
`loadData` giữ bản ghi đầy đủ; khi sửa gửi `{ ...editingRoom, ...formData }` (kể cả `loaiPhong`, `moTa`), không đặt `loaiPhong: ''`.

**FE1-15/16 — Toolchain và kiểu.**
Thêm vào `package.json`:
```json
"devDependencies": { "typescript": "~5.x", "@types/node": "^22", "typescript-eslint": "^8", "@eslint/js": "^9", "globals": "^15" },
"scripts": { "typecheck": "tsc -b", "build": "tsc -b && vite build", "lint": "eslint src" }
```
(chọn phiên bản tương thích với ESLint đang dùng), xóa `.eslintrc.cjs`, và sửa nhóm lỗi kiểu ở mục FE1-16.

## 3. Lệch hợp đồng API (FE ↔ Gateway ↔ Backend)

### 3.1 Gateway (`KTX-Gateway/KTX-Gateway/ocelot.json`)
Ba route wildcard, không có `AuthenticationOptions` ở cấp route (xác thực dồn cho từng service):

| Upstream (FE gọi) | Phương thức cho phép | Downstream |
|---|---|---|
| `/admin/{everything}` | GET, POST, PUT, DELETE, OPTIONS | `localhost:8001/{everything}` (FE `/admin/api/x` → `/api/x`) |
| `/user/{everything}` | như trên | `localhost:8002/{everything}` |
| `/auth/{everything}` | như trên | `localhost:8001/api/auth/{everything}` |

FE chỉ dùng GET/POST/PUT/DELETE, không dùng PATCH, nên không có vấn đề phương thức ở gateway. Mọi đường dẫn hợp lệ được chuyển tiếp; kết quả 404/405 thực chất do backend trả.

### 3.2 Endpoint FE gọi so với backend `KTX-Admin`

| FE (hằng số/nơi gọi) | Phương thức | Backend | Kết quả đối chiếu |
|---|---|---|---|
| `/auth/login` (`AuthContext.tsx:78`) | POST | `api/auth/login` | Khớp. Trả `{success, message, user, token, expiresIn}` (không bọc `data`) |
| `/auth/change-password` | POST | `api/auth/change-password` | Khớp |
| `/auth/users` (`Users.tsx:67`) | GET | `GET users` (Admin) | Khớp |
| `/auth/users` (`Users.tsx:111`) | **POST** | không có (chỉ `POST register`) | **Không tồn tại** (FE1-08) |
| `/auth/users/{id}` | PUT, DELETE | `PUT/DELETE users/{id}` | Khớp; body thiếu `maSinhVien`; `soDienThoai` không được backend lưu |
| `/auth/users/{id}/reset-password`, `/lock` | PUT | khớp | Khớp (`{newPassword}`, `{isLocked}`) |
| `/admin/api/buildings` (+`/{id}`) | GET/POST/PUT/DELETE | `BuildingsController` | Khớp (trường khớp `ToaNha`) |
| `/admin/api/rooms`, `/rooms/empty` | GET/POST/PUT/DELETE | `RoomsController` | Khớp đường dẫn; payload sửa ghi đè `loaiPhong/moTa` (FE1-14) |
| `/admin/api/beds` | CRUD | `BedsController` | Khớp; trạng thái lệch DB (FE1-20) |
| `/admin/api/students` (+`by-room`) | CRUD | `StudentsController` | Khớp; `MSSV` đọc sai (FE1-12) |
| `/admin/api/contracts` | CRUD | `ContractsController` | Khớp; thiếu "Có hiệu lực" |
| `/admin/api/contracts/{id}/extend` (hook) | **PUT** `{ngayKetThuc}` | `POST {id}/extend` body `{SoThangGiaHan}` | **Sai method và body** (hook không dùng) |
| `/admin/api/bills` (+`/{id}`), `bills/{id}/details` | GET/DELETE | `BillsController` | Khớp; response không có `hoTen`, chi tiết không có `tenPhi` |
| `/admin/api/bills/calculate-monthly?thang&nam` | POST | `POST calculate-monthly` | Khớp (query) |
| `/admin/api/receipts` | CRUD | `ReceiptsController` | Khớp đường dẫn; **tên trường sai** (FE1-02) |
| `/admin/api/fees` | CRUD | `FeesController` (`MucPhi`) | Khớp cả đường dẫn lẫn trường |
| `/admin/api/fee-configs` | CRUD | `CauHinhPhiController` (Admin only) | Đường dẫn khớp; **trường sai** (FE1-06) |
| `/admin/api/price-tiers` | CRUD | `PriceTiersController` | Đường dẫn khớp; **trường/khóa sai** (FE1-05) |
| `/admin/api/meter-readings` (+`import-excel`) | CRUD/POST | `MeterReadingsController` | Đường dẫn khớp; **trường sai** (FE1-03). Upload dùng field `file` (đúng `IFormFile file`) |
| `/admin/api/registrations` | GET/POST | `RegistrationController` | Khớp |
| `/admin/api/registrations/{id}` | **PUT một phần** | PUT full-update | **Sai ngữ nghĩa** (FE1-01) |
| `/admin/api/registrations/{id}/approve|reject` (hook) | PUT | không có | **Không tồn tại** (FE1-23) |
| `/admin/api/change-requests` | GET/POST | `ChangeRequestsController` | POST khớp (`phongHienTai`, `phongMongMuon`, `lyDo`); GET không join tên SV/phòng |
| `/admin/api/change-requests/{id}` | **PUT một phần** | PUT full-update | **Sai ngữ nghĩa** (FE1-01) |
| `/admin/api/change-requests/{id}/approve|reject` (hook) | PUT | không có | **Không tồn tại** |
| `/admin/api/violations` | CRUD | `ViolationsController` (`KyLuatResponse` có `TenSinhVien`) | Khớp |
| `/admin/api/discipline-scores` | CRUD | `DisciplineScoresController` | Đường dẫn khớp; **trường ghi sai** (FE1-04); GET không có `hoTen` |
| `/admin/api/overdue-notices` | GET | `OverdueController` | Khớp; model chỉ có `NgayThongBao`, `NoiDung`; cột `hoTen, soTien, ngayQuaHan, soNgayQuaHan` không có |
| `/admin/api/reports/occupancy-rate`, `revenue`, `debt`, `electricity-water` | GET `?thang&nam` | `ReportsController` | Khớp; xem FE1-11, FE1-22 |
| `/admin/api/reports/violations?nam` | GET | `?thang&nam` | **Thiếu tham số `thang`** (FE1-10) |
| `/admin/api/reports/generate-monthly-bills?thang&nam` | POST | khớp | Khớp, nhưng trùng chức năng với `bills/calculate-monthly` (FE1-21) |
| `ENDPOINTS.REPORTS`, `REPORT_CALCULATE_ELECTRICITY/WATER` (`soKwh`, `soKhoi` bắt buộc), `ROOMS_EMPTY`, `STUDENTS_BY_ROOM`, `*_BY_TYPE`, `METER_READINGS_BY_*` | — | tồn tại (trừ `ENDPOINTS.REPORTS` gốc không có GET) | Hằng số không dùng trong phạm vi này |
| `/user/api/notifications/my` (NotificationDropdown, `useStudentHome`) | GET | `NotificationsController` `GET my` | Khớp |
| `/user/api/notifications/my/{id}` (hook `markNotificationRead`) | PUT | chỉ `GET my/{id}` | **Không tồn tại** (hook chưa được dùng) |
| `/user/api/home` | GET | `HomeController` | Khớp (nội dung do agent khác rà soát) |

### 3.3 Ghi chú liên quan quyền (backend, ngoài phạm vi FE)
Hầu hết controller admin có `[Authorize(Roles = "Admin,Officer")]` (`BedsController.cs:11`, `BillsController.cs:11`, `BuildingsController.cs:11`, `ReportsController.cs:11`...), chỉ `CauHinhPhi` và các route `/auth/users*` là chỉ Admin. Route FE `/admin/*` chặn Officer, nhưng Officer vẫn gọi trực tiếp được API admin (xóa tòa nhà, hóa đơn...). `POST /auth/register` không có `[Authorize]` (`AuthController.cs:114`). Các điểm này cần được agent backend xác nhận.

## 4. File rác / không nên nằm trong repo

| Đường dẫn | Lý do | Xử lý |
|---|---|---|
| `Frontend-React/build_log.txt` | Log build cũ (Vite v5.4.21, bundle 823 kB), trái với `package.json` (Vite ^8.4.4); chứa ký tự lỗi mã hóa | Xóa; thêm `*.txt` log vào `.gitignore` |
| `Frontend-React/lint_log.txt` | UTF-16, chứa duy nhất lỗi "Invalid option '--ext'" của ESLint flat config | Xóa sau khi sửa script lint |
| `Frontend-React/eslint_report.json`, `lint.json` | Rỗng (0 byte) | Xóa |
| `Frontend-React/.vite/` (`deps/_metadata.json`, `deps/package.json`) | Cache dev của Vite (optimized rỗng) | Xóa; `.gitignore` thêm `.vite` |
| `Frontend-React/nginx-1.30.9/` (7.5 MB, có `nginx.exe`, `docs/`, `html/`) | Bản phân phối nhị phân nginx cho Windows, không phải mã nguồn. `conf/nginx.conf` là cấu hình mặc định (không SPA, không proxy) | Đưa ra ngoài repo (tải riêng) và chỉ giữ một file cấu hình mẫu (vd. `deploy/nginx.conf`) |
| `Frontend-React/package-lock.json` | Nên giữ, nhưng hiện lệch peer (FE1-15) | Giữ, sinh lại sau khi thống nhất phiên bản |
| `src/{api,assets,components/common,constants,hooks,pages/officer,pages/student,routes,utils}/.gitkeep` | Thư mục đã có nội dung hoặc rỗng (`src/constants`, `src/routes`) | Xóa `.gitkeep` ở thư mục đã có file; xóa thư mục rỗng |
| `src/assets/react.svg` | Tài nguyên mẫu Vite, không được import | Xóa |
| `.eslintrc.cjs` | Cấu hình ESLint kiểu cũ, xung đột với `eslint.config.js` (FE1-15) | Xóa |
| `.prettierrc` | Có cấu hình nhưng không có phụ thuộc/script prettier | Giữ nếu thêm script, ngược lại xóa |
| Toàn cục: thư mục gốc có `findings.md`, `progress.md`, `task_plan.md` | Tài liệu tạm của quy trình (ngoài `Frontend-React/`) | Gộp hoặc dọn khi tái tạo tài liệu |

Không có `.env` thật trong thư mục; chỉ có `.env.example`. Thư mục gốc dự án không phải git repo (không xác minh được trạng thái ignore).

## 5. Kiểm kê (dữ kiện để viết tài liệu)

### 5.1 Stack, phiên bản, scripts, biến môi trường
- React 18.3.1, react-dom 18.3.1, react-router-dom 6.30.6 (lock), @tanstack/react-query 5.96.1 (khai báo ^5.95.2), recharts 3.8.1, lucide-react 1.7.0 (chưa dùng).
- Công cụ: Vite 8.4.4 (yêu cầu Node ^20.19 hoặc ≥22.12), @vitejs/plugin-react 4.7.0, ESLint 10.17.0, eslint-plugin-react-hooks 4.6.2, eslint-plugin-react 7.34.3, eslint-plugin-react-refresh 0.4.7, playwright 1.59.1 (không dùng). **TypeScript không có trong `package.json`/lock** dù mã là `.ts/.tsx` (`tsconfig.app.json`: strict, `noUnusedLocals`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `moduleResolution: bundler`). Alias `@` → `src` chỉ cấu hình trong `vite.config.ts` (chưa khai báo `paths` trong tsconfig; mã dùng đường dẫn tương đối).
- Scripts: `dev` (`vite`, cổng 3000), `build` (`vite build`, không kiểm kiểu), `preview` (`vite preview`, cổng mặc định 4173), `lint` (`eslint . --ext js,jsx --report-unused-disable-directives --max-warnings 0`, hiện lỗi).
- Biến môi trường: `VITE_API_BASE_URL` (mặc định `http://localhost:8000`, dùng ở `constants.ts:5`); `VITE_APP_NAME`, `VITE_APP_VERSION` có trong `.env.example` nhưng không được mã nào đọc.
- Tài nguyên ngoài: Font Awesome 6.5.1 (CDN, `index.html:8`), Google Fonts "Plus Jakarta Sans" (`index.css:6`).

### 5.2 Cấu trúc `src/`
| Thư mục/file | Vai trò |
|---|---|
| `main.tsx` | Điểm vào: nạp 5 file CSS (`index`, `design-system`, `style`, `admin`, `auth`), bọc `StrictMode` > `QueryProvider` > `App` |
| `App.tsx` | `AuthProvider` > `BrowserRouter` > khai báo route, `RootRedirect` theo vai trò |
| `api/apiClient.ts` | Lớp `fetch` bọc: gắn Bearer, xử lý 401, chuẩn hóa khóa PascalCase → camelCase, "unwrap" `data` |
| `contexts/AuthContext.tsx` | State `user/token`, `login/logout/updateUser`, nghe sự kiện `unauthorized` |
| `components/layout/` | `AdminLayout`, `OfficerLayout`, `StudentLayout` (sidebar + header + `<Outlet/>`), `ProtectedRoute`, `NotificationDropdown` |
| `components/common/` | `DataTable` (tìm kiếm/phân trang client), `Modal` + `useModal`, `Alert` + `useAlert` |
| `components/charts/OccupancyChart.tsx` | Biểu đồ Recharts (Pie, Bar, Area, Donut) |
| `components/providers/QueryProvider.tsx` | `QueryClient` (staleTime 2 phút, retry 1, không refetch khi focus) |
| `hooks/` | Hook React Query theo thực thể (`useBuildings`, `useRooms`...) + `useApi.ts` (re-export); phần lớn chưa được dùng |
| `types/api.ts` | Kiểu dữ liệu (nhiều trường không khớp backend) |
| `utils/constants.ts`, `utils/formatters.ts` | `ENDPOINTS`, nhãn vai trò, khóa localStorage (`token`, `user`); hàm định dạng ngày/tiền/số |
| `pages/{admin,officer,student,auth}` | Các trang; admin có 19 trang |
| `*.css` | `index.css` (token + tiện ích), `design-system.css` (layout, thành phần), `style.css` (legacy), `admin.css`, `auth.css` |
| `api/ assets/ constants/ routes/` | Hầu như rỗng (`.gitkeep`) |

### 5.3 Bảng route FE (`src/App.tsx`)
`ProtectedRoute` chỉ cho vai trò trong `allowedRoles`; sai vai trò thì chuyển tới trang chủ của vai trò đó, chưa đăng nhập chuyển `/login`.

| Path | Component | Role được phép |
|---|---|---|
| `/login` | `Login` | Công khai |
| `/` | `RootRedirect` | Chuyển theo role (`Student`→`/student`, `Officer`→`/officer`, còn lại→`/admin`) |
| `*` | `Navigate → /login` | — |
| `/admin` (index → `dashboard`) | `AdminLayout` | Admin |
| `/admin/dashboard` | `pages/admin/Dashboard` | Admin |
| `/admin/buildings` | `Buildings` | Admin |
| `/admin/rooms` | `Rooms` | Admin |
| `/admin/beds` | `Beds` | Admin |
| `/admin/students` | `Students` | Admin |
| `/admin/contracts` | `Contracts` | Admin |
| `/admin/bills` | `Bills` | Admin |
| `/admin/receipts` | `Receipts` | Admin |
| `/admin/fees` | `Fees` | Admin |
| `/admin/fee-configs` | `FeeConfigs` | Admin |
| `/admin/price-tiers` | `PriceTiers` | Admin |
| `/admin/meter-readings` | `MeterReadings` | Admin |
| `/admin/registrations` | `Registrations` | Admin |
| `/admin/change-requests` | `ChangeRequests` | Admin |
| `/admin/violations` | `Violations` | Admin |
| `/admin/discipline-scores` | `DisciplineScores` | Admin |
| `/admin/overdue-notices` | `OverdueNotices` | Admin |
| `/admin/reports` | `Reports` | Admin |
| `/admin/users` | `Users` | Admin |
| `/admin/change-password` | `ChangePassword` | Admin |
| `/student` (index → `dashboard`) | `StudentLayout` | Student |
| `/student/dashboard, profile, room, contract, bills, payments, fees, services, requests, discipline-scores, violations, change-password` | `pages/student/*`, `ChangePassword` | Student |
| `/officer` (index → `dashboard`) | `OfficerLayout` | Officer |
| `/officer/dashboard, registrations, change-requests, meter-readings, violations, discipline-scores, reports, change-password` | `pages/officer/*`, `ChangePassword` | Officer |

### 5.4 Cơ chế xác thực FE
- Đăng nhập: `fetch POST {API_BASE_URL}/auth/login` với `{tenDangNhap, matKhau}` (`AuthContext.tsx:78`). Thành công khi `success && token`.
- Lưu trữ: `localStorage['token']` (chuỗi JWT) và `localStorage['user']` (JSON user đã chuẩn hóa camelCase: `maTaiKhoan, tenDangNhap, hoTen, email, vaiTro, trangThai, maSinhVien`). `isAuthenticated = !!token && !!user`. Backend JWT: claim role `ClaimTypes.Role`, hạn 24 giờ (`ExpiryInHours: 24`), `expiresIn` trả về là thời điểm hết hạn.
- Gửi token: mọi request qua `apiClient` thêm `Authorization: Bearer <token>` (`apiClient.ts:169-176`), `uploadExcel` cũng thêm.
- Refresh token: **không có**; hết hạn thì đăng nhập lại.
- 401: `apiClient.handleResponse` xóa 2 khóa localStorage, phát sự kiện `window` `unauthorized`; `AuthProvider` nghe và xóa state, `ProtectedRoute` chuyển `/login`. 403 không có xử lý riêng.
- Đăng xuất: menu gọi `window.confirm` → `logout()` (xóa localStorage + state) → `navigate('/login')`. Không xóa cache React Query (FE1-07).
- Phân quyền route: so sánh `user.vaiTro` đọc từ localStorage với `allowedRoles` của từng nhóm route; không kiểm tra lại với token.
- Đã grep: không có `dangerouslySetInnerHTML`, `console.log`, `eval`, `innerHTML` trong phạm vi lõi + admin; token không bị in ra console.

### 5.5 Chạy dev / build / phục vụ bằng nginx (theo cấu hình thật)
- Dev: `cd Frontend-React && npm install && npm run dev` → `http://localhost:3000`. Cần Gateway chạy cổng 8000 (Admin 8001, NguoiDung 8002). FE gọi trực tiếp `http://localhost:8000` (CORS `AllowAll` ở gateway); khối `server.proxy` trong `vite.config.ts` (`/auth`, `/admin/api`, `/user/api` → `localhost:8000`) hiện không được dùng vì `API_BASE_URL` là URL tuyệt đối.
- Build: `npm run build` → `dist/` (chỉ `vite build`; chưa kiểm kiểu). Xem trước: `npm run preview` (cổng 4173).
- nginx (`Frontend-React/nginx-1.30.9`, `nginx.exe`): `conf/nginx.conf` là cấu hình mặc định: `listen 80`, `server_name localhost`, `location / { root html; index index.html index.htm; }`, `error_page 500 502 503 504 /50x.html`. **Không** có `try_files` cho SPA, **không** proxy API, `html/` chỉ chứa trang chào mặc định. Muốn phục vụ app: chép nội dung `dist/` vào `nginx-1.30.9/html/`, thêm `try_files $uri $uri/ /index.html;` trong `location /`, chạy `nginx.exe` (tại thư mục nginx), và build FE với `VITE_API_BASE_URL` trỏ tới gateway (hoặc thêm `location` proxy tới `localhost:8000` rồi cho phép base URL rỗng, xem FE1-29).
- Tài khoản mẫu có trong mã (`utils/constants.ts:160`): `admin/admin@123`, `officer/officer@123`, `student/student@123` (cần xác nhận với seed trong `Database/SeedData`).
