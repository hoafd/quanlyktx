# Postman — QuanLyKTX

Bộ kiểm thử API thủ công cho hệ thống Quản lý Ký túc xá, gọi qua Gateway (`{{gateway}}`, mặc định cổng 8000).

| File | Nội dung |
|---|---|
| `QuanLyKTX.postman_collection.json` | Collection schema v2.1: 142 request trong 31 folder. |
| `QuanLyKTX.postman_environment.json` | Environment `QuanLyKTX Environment`. |

Đối chiếu chi tiết với backend: `../docs/audit/06-frontend-student-officer.md` (mục 5.4 và PM-01 đến PM-07). Tổng hợp lỗi: [`../docs/BAO_CAO_TONG_HOP.md`](../docs/BAO_CAO_TONG_HOP.md) (đang biên soạn).

## 1. Chuẩn bị

1. Khởi tạo cơ sở dữ liệu (`../Database/00_Master.sql`) và chạy 3 service .NET: Gateway 8000, KTX-Admin 8001, KTX-NguoiDung 8002.
2. Trong Postman: Import cả hai file, rồi chọn environment `QuanLyKTX Environment` ở góc trên bên phải.
3. Id trong URL (ví dụ `/auth/users/1`, `/admin/api/rooms/1`) là giá trị mẫu cố định, phải sửa theo dữ liệu thật.

## 2. Biến environment

| Biến | Ý nghĩa | Ghi chú |
|---|---|---|
| `gateway` | Địa chỉ Gateway, mặc định `http://localhost:8000` | Dùng ở mọi request. Đổi khi kiểm thử máy chủ khác. |
| `admin` | KTX-Admin, `http://localhost:8001` | Không request nào dùng; chỉ để gọi thẳng service. |
| `user` | KTX-NguoiDung, `http://localhost:8002` | Như trên. |
| `token` | JWT hiện tại | Rỗng ban đầu; script của 3 request Login ghi vào. Header `Authorization: Bearer {{token}}` dùng biến này. |
| `user_role`, `user_id` | Vai trò và mã tài khoản vừa đăng nhập | Login ghi vào; không request nào đọc. |
| `admin_username`, `officer_username`, `student_username` | Tên đăng nhập mẫu | Collection không dùng (body Login ghi cứng). |
| `admin_password`, `officer_password`, `student_password` | Mật khẩu mẫu dạng văn bản thường | Không dùng, và không nên giữ mật khẩu thật ở đây (PM-03). |

Không commit token hoặc mật khẩu thật vào environment. Khi lên Internet, đổi hết mật khẩu mẫu và xóa các biến mật khẩu.

## 3. Lấy token theo vai trò

Folder `Authentication` có ba request đăng nhập: `Login Admin`, `Login Officer`, `Login Student` (`POST {{gateway}}/auth/login`, body `{TenDangNhap, MatKhau}`). Mỗi request, khi 200, chạy script đặt `token`, `user_role`, `user_id` trong environment.

**Cả ba vai trò dùng chung biến `token` (PM-02).** Đăng nhập vai trò nào sau cùng thì token đó thắng. Hệ quả:

- Muốn gọi nhóm `Admin - *`, đăng nhập `Login Admin` (hoặc `Login Officer`) ngay trước đó. Riêng `Fee Configs` chỉ Admin.
- Muốn gọi nhóm `User - *`, đăng nhập `Login Student` ngay trước đó.
- Chạy tuần tự cả collection sẽ kết thúc bằng token của vai trò đăng nhập cuối; các request vai trò khác trả 403.
- Collection không kiểm thử phân quyền theo vai trò; muốn kiểm thử đó, tách biến (`token_admin`, `token_officer`, `token_student`) và đặt auth Bearer theo folder (đề xuất của audit, chưa làm).
- 138/142 request tự ghi tay header `Authorization: Bearer {{token}}`; collection không có auth ở cấp collection/folder.

## 4. CẢNH BÁO: request phá dữ liệu (PM-01)

**Không dùng Collection Runner cho cả collection hoặc cả folder.** Các request dưới đây thay đổi hoặc xóa dữ liệu thật, trỏ cứng vào id `1`:

- Folder `Authentication` (sắp xếp theo thứ tự chữ cái, **không** phải thứ tự dùng; `Login` không đứng đầu):
  - `DELETE {{gateway}}/auth/users/1`: xóa tài khoản id 1 (thường là admin).
  - `PUT {{gateway}}/auth/users/1/lock`: khóa/mở khóa tài khoản id 1.
  - `PUT {{gateway}}/auth/users/1/reset-password`: đặt lại mật khẩu id 1 (body mẫu có mật khẩu mới cố định).
  - `PUT {{gateway}}/auth/users/1`: cập nhật tài khoản id 1.
  - `POST {{gateway}}/auth/change-password`: đổi mật khẩu của tài khoản đang đăng nhập; sau đó các lần login mẫu có thể thất bại.
  - `POST {{gateway}}/auth/register` (`Register Account`): body mẫu tạo tài khoản vai trò `Officer`; request này không cần token (backend lỗ hổng FE2-04), đừng dùng trên môi trường thật.
- Toàn bộ 17 request `DELETE` (đều trỏ id `1`): `auth/users`, `fee-configs`, `violations`, `meter-readings`, `discipline-scores`, `rooms`, `buildings`, `students`, `fees`, `price-tiers`, `receipts`, `contracts`, `registrations`, `overdue-notices`, `change-requests`, `bills`, `beds`.
- Các request `POST` tạo dữ liệu mẫu và `PUT` ghi đè toàn bộ bản ghi.

Khuyến nghị: chỉ chạy từng request thủ công, trên cơ sở dữ liệu thử nghiệm (không phải dữ liệu thật), và thay `1` bằng id của bản ghi thử. Cải tiến đề xuất (chưa làm): biến `{{target_user_id}}`, folder "Destructive" tách riêng, đặt Login lên đầu.

## 5. Quy ước body

Body dùng tên trường PascalCase đúng với model backend (ví dụ `OldPassword`, `NewPassword`, `TenDangNhap`, `MatKhau`). Một số body mẫu còn chứa trường dư hoặc trạng thái không dùng trong hệ thống (PM-05): `"Đang chờ"` (hệ thống dùng `Chờ duyệt`), trường `MaSinhVien`/`NgayYeuCau`/`TrangThai` ở "User - Create Change Request" bị backend bỏ qua vì lấy từ JWT. Folder `User - Profile` thực ra chứa các request `rooms`. Các URL `by-type` (PM-07) dùng giá trị chưa chắc khớp dữ liệu seed và chứa chữ có dấu chưa mã hóa phần trăm.

## 6. Endpoint còn thiếu trong collection (PM-04)

Backend có nhưng collection chưa có request:

| Phương thức | Đường dẫn | Ghi chú |
|---|---|---|
| POST | `/admin/api/reports/generate-monthly-bills?thang&nam` | Đường tạo hóa đơn tháng mà FE (Dashboard) dùng. Request "Generate Monthly Bills" trong folder Reports hiện thực chất gọi `bills/calculate-monthly`, trùng với "Calculate Monthly Bills" của folder Bills. |
| POST | `/admin/api/bills/{id}/details` | Thêm chi tiết hóa đơn. |
| PUT | `/admin/api/bills/{id}/details/{detailId}` | Sửa chi tiết hóa đơn. |
| DELETE | `/admin/api/bills/{id}/details/{detailId}` | Xóa chi tiết hóa đơn. |

Ngoài ra: chỉ 37/142 request có kịch bản test (PM-06), 105 request còn lại chưa có.

## 7. Kết quả test cũ và `run-api-tests.js`

- File kết quả cũ `QuanLyKTX-API-TEST-RESULTS.md` (ngày 2026-03-28, "86/89 PASS") đã chuyển vào `../docs/_archive_md_2026-12-21/Postman/QuanLyKTX-API-TEST-RESULTS.md`.
- File đó tham chiếu script `run-api-tests.js`. Script này nằm ở **repo gốc, không có trong bản tải về** này, nên không thể chạy lại kết quả cũ từ đây.
- **Kết quả cũ CHƯA được chạy lại** trên mã hiện tại; không dựa vào con số "86/89 PASS". Mã backend/frontend đã thay đổi (và đang chuẩn bị đổi mô hình người thuê, xem `../docs/spec/`).
