# Báo cáo rà soát: Database

Phạm vi: `Database/` (00_Master, 01–03, StoredProcedures 04–13, SeedData 14–17, CSDL.sql, tham khảo BAO_CAO_DATABASE_CHI_TIET.txt). Chỉ đọc mã, không chạy SQL Server. Mọi đường dẫn bên dưới tính từ `Database/` (ví dụ `StoredProcedures/06_SP_HopDong.sql:97` ghi tắt là `06:97`; `SeedData/17_...` ghi tắt là `17:`).

Quy ước ghi tắt file: `01`=01_Tables.sql, `02`=02_Constraints.sql, `03`=03_Indexes.sql, `04`..`13`=StoredProcedures/04..13_*.sql, `14`..`17`=SeedData/14..17_*.sql, `CSDL`=CSDL.sql, `Master`=00_Master.sql.

## 1. Tóm tắt

- Tổng 37 phát hiện: **4 Nghiêm trọng, 14 Cao, 13 Trung bình, 6 Thấp**.
- Nghiêm trọng gồm: (1) duyệt yêu cầu chuyển phòng không đánh dấu giường mới "Đã có người" (hồi quy so với CSDL.sql); (2) `sp_KyLuat_Create` trả 2 result set nên C# `ExecuteScalar` nhận nhầm mã hóa đơn thay vì mã kỷ luật; (3) `sp_TaoHoaDonHangThang` tính tiền điện/nước của cả phòng cho từng sinh viên và tính cả chỉ số tích lũy khi thiếu tháng trước; (4) cấp giường có race condition và hợp đồng "Chờ duyệt" không giữ chỗ.
- Nghiệp vụ tiền sai nhiều chỗ: phí phòng lấy từ `MucPhi` có 2 dòng "Phí phòng" nên chọn ngẫu nhiên, bậc giá đầu lệch 1 đơn vị, hóa đơn tháng bị bỏ qua nếu đã có hóa đơn phạt, báo cáo công nợ so sánh tháng/năm sai.
- `CSDL.sql` đã lệch khỏi các file module: 15 SP khác logic, 26 SP khác do thiếu tiền tố `N` (129 literal tiếng Việt không có `N`), thiếu 3 SP (`sp_HopDong_Confirm`, `sp_HopDong_Extend`, `sp_HopDong_GetCurrentBySinhVien`), `sp_MucPhi_GetByType` khai báo 2 lần. Nên chốt các file module là nguồn chính thức.
- Bảo mật seed: mật khẩu mặc định (đã hash BCrypt nhưng mật khẩu thật bị ghi trong comment/`GhiChu`/`PRINT`), script seed ghi đè lại mật khẩu admin/officer/student mỗi lần chạy, `sp_SinhVien_Create` đặt mật khẩu = MSSV dạng plaintext (và còn gây lỗi khi MSSV 5 ký tự).
- Thiếu các cơ chế nền: không có SP nào chuyển hóa đơn sang "Quá hạn" hay hợp đồng sang "Đã hết hạn", thiếu UNIQUE/CHECK cho các khóa nghiệp vụ, xóa mềm không kiểm tra phụ thuộc, hầu hết SP ghi nhiều bảng không có transaction.

## 2. Phát hiện

| ID | Mức độ | File:dòng | Vấn đề | Hậu quả | Đề xuất sửa |
|----|--------|-----------|--------|---------|-------------|
| DB-01 | Nghiêm trọng | 10:395-522 (đối chiếu CSDL:3755-3766) | `sp_YeuCauChuyenPhong_Update` (module) giải phóng giường cũ và đổi `HopDong.MaGiuong` sang `@GiuongMoi` nhưng không bao giờ `UPDATE Giuong SET TrangThai=N'Đã có người'` cho giường mới; bản trong CSDL.sql có bước này. Không có transaction; nếu không có giường trống hoặc sinh viên không có HĐ hiệu lực thì vẫn đặt đơn "Đã duyệt" và gửi thông báo "đã chuyển phòng" | Giường mới vẫn "Trống" nên bị cấp trùng; phòng mới không bao giờ thành "Đã đầy"; trạng thái đơn và thông báo sai sự thật | Thêm cập nhật giường mới, bọc transaction, kiểm tra điều kiện trước khi đổi trạng thái đơn (chi tiết bên dưới) |
| DB-02 | Nghiêm trọng | 11:155-165, 11:194; C#: KTX-Admin/.../ViolationsController.cs:109-120 | `sp_KyLuat_Create` gọi `EXEC sp_HoaDon_Create` (SP này `SELECT SCOPE_IDENTITY() AS MaHoaDon`) rồi mới `SELECT @MaKyLuat`. Khi `MucPhat > 0` có 2 result set, `ExecuteScalar` đọc cell đầu tiên là `MaHoaDon` | API trả/đọc nhầm bản ghi kỷ luật (lấy GetById theo mã hóa đơn), có thể trả sai hoặc 404 | Dùng `INSERT ... ` trực tiếp thay `EXEC` SP có SELECT, hoặc `INSERT INTO @t EXEC`; trả `MaKyLuat` là result set duy nhất |
| DB-03 | Nghiêm trọng | 13:127-132, 13:170-180, 13:239-249, 13:303 | `sp_TaoHoaDonHangThang` lặp theo sinh viên và lấy chỉ số điện/nước của cả phòng, tính toàn bộ tiêu thụ phòng cho từng người. Nếu thiếu bản ghi tháng trước thì `@ChiSoDienThangTruoc=0` nên tính cả chỉ số tích lũy. Chỉ số âm (thay đồng hồ) và thiếu chỉ số tháng hiện tại không được xử lý | Phòng 4 người bị thu gấp 4 lần tiền điện/nước; tháng đầu tiên tính cả số đồng hồ tích lũy; hóa đơn sai tiền diện rộng | Tính tiêu thụ theo phòng một lần, chia theo số người ở, bỏ qua/báo lỗi khi thiếu hoặc âm chỉ số (chi tiết bên dưới) |
| DB-04 | Nghiêm trọng | 06:97-128, 06:391-503, 10:174-214, 01:183-204 | Cấp giường là "check rồi act": `sp_HopDong_Create` chỉ kiểm tra giường "Trống" mà không khóa và không đánh dấu giữ chỗ; `sp_HopDong_Confirm` kiểm tra trước `BEGIN TRAN` không có `UPDLOCK`; `sp_DonDangKy_Update` chọn giường "Trống" tạo HĐ "Chờ duyệt" nhưng giường vẫn "Trống"; không có UNIQUE trên `HopDong(MaGiuong)` | Nhiều HĐ "Chờ duyệt"/"Có hiệu lực" cho cùng một giường, hai sinh viên cùng một giường; thông báo lỗi "đang được giữ chỗ" (06:111) không bao giờ xảy ra vì không có trạng thái giữ chỗ | Filtered unique index + khóa trong transaction (chi tiết bên dưới) |
| DB-05 | Cao | 13:148-150, 13:333-339, 17:514-521, CSDL:4546 | Phí phòng lấy `SELECT @TongTienPhong = GiaTien FROM MucPhi WHERE LoaiPhi=N'Phí phòng'`, nhưng seed có 2 dòng "Phí phòng" (500000 và 300000), nên giá trị gán là dòng cuối tùy kế hoạch thực thi; câu INSERT chi tiết lại chèn cả 2 dòng. Không dùng `HopDong.GiaPhong`/`Phong.GiaPhong`. CSDL.sql lại dùng `LoaiPhi='Phòng'` (không khớp seed) | Mọi sinh viên bị thu cùng một mức; `ChiTietHoaDon` có 2 dòng phí phòng trong khi `TongTien` chỉ tính 1; phòng 2 người bị thu 500k | Lấy giá từ HĐ đang hiệu lực (`HopDong.GiaPhong`) hoặc `Phong.GiaPhong`; chi tiết chỉ 1 dòng khớp tổng |
| DB-06 | Cao | 13:305-312, 11:155-175 | Kiểm tra "đã có hóa đơn" chỉ theo `(MaSinhVien, Thang, Nam)`; `sp_KyLuat_Create` tạo hóa đơn phạt cùng `(Thang, Nam)` | Sinh viên bị phạt trong tháng sẽ bị bỏ qua hoàn toàn khi sinh hóa đơn tháng (mất doanh thu), hoặc ngược lại | Thêm cột `LoaiHoaDon` (Phòng/ĐiệnNước/Phạt) vào `HoaDon` và kiểm tra theo loại |
| DB-07 | Cao | 13:44-45, 13:92-93, 13:213-214, 17:540-555 | Số đơn vị trong bậc = `DenSo - TuSo + 1`, nhưng seed đặt bậc 1 là `TuSo=0, DenSo=50` (51 đơn vị) và bậc 2 là `51..100` (50 đơn vị). Đơn vị vượt bậc cuối (`DenSo` hữu hạn) bị bỏ, bậc cuối `DenSo=NULL` chỉ chạy đúng nhờ phép so sánh NULL | Tiền điện/nước lệch 1 kWh/m3 ở bậc đầu; tiêu thụ vượt bậc cuối cùng (nếu đặt DenSo) không bị tính | Chuẩn hóa quy ước `TuSo` (bắt đầu từ 1) hoặc dùng `DenSo - TuSo` khi `TuSo=0`; thêm CHECK/validate khi tạo bậc |
| DB-08 | Cao | 05:112-122, 02:96-102, 02:72, 16:18 | `sp_SinhVien_Create` tạo TK với `MatKhau = MSSV` (plaintext). `CK_TaiKhoan_MatKhauLength` yêu cầu `LEN(MatKhau) >= 6` nhưng `CK_SinhVien_MSSVFormat` cho phép MSSV 5 ký tự (seed `SV001`) nên INSERT TaiKhoan lỗi sau khi SinhVien đã được chèn; không có transaction, không `TRY/CATCH`; nếu TK trùng tên thì bỏ qua âm thầm | SV được tạo mà không có tài khoản + lỗi 547 trả về client; mật khẩu mặc định đoán được; hệ thống phải chấp nhận mật khẩu plaintext lúc đăng nhập (C# AuthController.cs:64-78) | Bỏ tạo TK trong SP hoặc truyền hash từ ứng dụng; bọc transaction; đồng bộ CHECK độ dài |
| DB-09 | Cao | 14:16, 14:55-64, 15:16, 15:55-64, 15:84, 15:186, 16:66, 16:76-84, 17:1705-1712 | Mật khẩu mặc định của admin/officer/student được ghi thẳng trong comment, cột `GhiChu` (lưu vào DB) và `PRINT`; seed ở nhánh ELSE ghi đè `MatKhau` về giá trị mặc định mỗi lần chạy lại; 59 tài khoản sinh viên cùng một hash; 10 officer cùng một hash | Chạy lại seed trên môi trường đã dùng sẽ reset mật khẩu admin về mặc định; ai đọc repo đều biết mật khẩu | Seed chỉ INSERT khi chưa có, không UPDATE mật khẩu; bắt buộc đổi mật khẩu ở lần đăng nhập đầu; bỏ mật khẩu khỏi comment/GhiChu/PRINT |
| DB-10 | Cao | CSDL (toàn file), xem mục 3 | CSDL.sql đã lệch module: 15 SP khác logic, 26 SP khác chỉ vì thiếu `N` (129 literal tiếng Việt không có `N` ở defaults, seed và thân SP), thiếu 3 SP, trùng định nghĩa `sp_MucPhi_GetByType`, dùng `LoaiPhi='Phòng'` | Dựng DB từ CSDL.sql sẽ ra hành vi khác; literal không `N` có thể mất dấu tuỳ collation (Cần xác minh collation thực tế) nên so sánh `TrangThai` có thể sai | Chọn một nguồn duy nhất (module), sinh lại CSDL.sql từ module hoặc xóa |
| DB-11 | Cao | 06:183-195, 06:254-266, 10:482-491, 04:239-258, 17:71-120 | Khi giải phóng giường, trạng thái phòng chỉ đổi thành "Trống" nếu không còn giường nào ≠ "Trống"; phòng đang "Đã đầy" mà còn giường khác có người sẽ giữ nguyên "Đã đầy". Từ vựng trạng thái phòng không nhất quán: SP dùng `Trống`/`Đã đầy`, seed dùng thêm `Đã có người`. `sp_Phong_GetAvailable`/`GetEmpty` lọc `Phong.TrangThai=N'Trống'` | Phòng vừa trống 1 giường vẫn bị coi là đầy và không hiện trong danh sách phòng khả dụng; phòng còn chỗ nhưng có người bị loại | Tính trạng thái phòng từ số giường (view/hàm), hoặc luôn recompute bằng số giường trống |
| DB-12 | Cao | 06:84-132, 06:135-210, 06:213-275 | `sp_HopDong_Create`/`Update` nhận tham số `@TrangThai` tùy ý nên có thể tạo/sửa thẳng thành "Có hiệu lực" mà bỏ qua `sp_HopDong_Confirm` (giường/phòng/MaPhong không được cập nhật). `Update` đổi `MaGiuong`/`MaSinhVien` của HĐ đang hiệu lực không đồng bộ; `Update`/`Delete` ghi 3-4 bảng không có transaction; `@TrangThaiCu` NULL nếu HĐ không tồn tại vẫn chạy tiếp | Dữ liệu giường/phòng/sinh viên lệch HĐ; một nửa thao tác có thể thành công | Chỉ cho Create ở "Chờ duyệt"; đổi trạng thái qua SP riêng (Confirm/Cancel/Expire) trong transaction |
| DB-13 | Cao | 07:264-323, 07:326-365, 07:109-140, 07:472-488 | `sp_BienLaiThu_Create` không validate `SoTienThu > 0`, không có giới hạn thu quá tổng, không transaction, không khóa; `sp_BienLaiThu_Update`/`Delete` không tính lại trạng thái hóa đơn (hóa đơn vẫn "Đã thanh toán" sau khi xóa biên lai); `sp_HoaDon_Update` cho đặt trạng thái/tổng tiền tùy ý; `sp_ChiTietHoaDon_*` không cập nhật `HoaDon.TongTien` và nhận `ThanhTien` từ client | Sai lệch công nợ, doanh thu; thu trùng khi 2 người cùng bấm; thanh toán một phần không có trạng thái riêng | Tính lại tổng đã thu trong cùng transaction ở Create/Update/Delete; thêm CHECK; tính `ThanhTien` trong SP |
| DB-14 | Cao | 10:113-225 | `sp_DonDangKy_Update` cập nhật trạng thái "Đã duyệt" trước và ngoài transaction; nếu không tìm được giường (10:204) vẫn `COMMIT` và đơn đã "Đã duyệt" mà không có HĐ; không kiểm tra HĐ "Chờ duyệt" trùng của cùng sinh viên; `@MaPhongDeXuat` bị ghi đè bằng `ISNULL(...)` nên không thể xóa đề xuất | Đơn "Đã duyệt" không có HĐ; SV có nhiều HĐ chờ; mất đồng bộ khi lỗi giữa chừng | Bao toàn bộ trong transaction, báo lỗi khi không có giường, kiểm tra HĐ đang chờ |
| DB-15 | Cao | 13:420-449 | `sp_BaoCaoCongNo` lọc `hd.Thang <= @Thang AND hd.Nam <= @Nam` (so sánh từng thành phần), chỉ lấy "Chưa thanh toán" (bỏ "Quá hạn"), cộng cả `TongTien` mà không trừ biên lai đã thu | Hóa đơn 12/2025 bị loại khi báo cáo tháng 1/2026; công nợ thiếu/thừa | Lọc `(Nam < @Nam) OR (Nam=@Nam AND Thang<=@Thang)`; dùng `TongTien - SUM(BienLaiThu)`; gồm "Quá hạn" |
| DB-16 | Cao | 12:1-177, 13:1-531, 17:1629-1640, Frontend-React/src/hooks/useDashboard.ts:34 | Không có SP/job nào đặt `HoaDon.TrangThai='Quá hạn'`, chuyển `HopDong` sang "Đã hết hạn", hay sinh `ThongBaoQuaHan` tự động; `sp_ThongBaoQuaHan_*` chỉ có CRUD. Seed lại có HĐ "Đã hết hạn" và hóa đơn "quá hạn" ghi tay | Giao diện chờ trạng thái "Quá hạn" nhưng DB không bao giờ sinh; HĐ hết hạn vẫn "Có hiệu lực", giường vẫn bị chiếm | Thêm `sp_HoaDon_MarkOverdue`, `sp_HopDong_ExpireDue` chạy theo lịch (SQL Agent/BackgroundService) |
| DB-17 | Cao | 05:165-177, 05:381-393, 04:104-116, 04:225-237, 04:410-422, 07:143-155 | Các SP `*_Delete` chỉ `IsDeleted=1`, không kiểm tra phụ thuộc: xóa sinh viên không khóa `TaiKhoan`, không kết thúc HĐ/giải phóng giường; xóa tòa/phòng/giường không kiểm tra phòng/giường/HĐ đang dùng; xóa hóa đơn bỏ mặc biên lai/chi tiết; xóa `TaiKhoan` không chặn tài khoản admin | Tài khoản của sinh viên đã xóa vẫn đăng nhập được; giường bị chiếm vĩnh viễn; dữ liệu mồ côi | Kiểm tra phụ thuộc, xóa/đóng liên đới trong transaction, bảo vệ tài khoản hệ thống |
| DB-18 | Cao | 01:15-441, 02:1-227 | Thiếu UNIQUE/CHECK nghiệp vụ: `HoaDon(MaSinhVien,Thang,Nam[,Loai])`, `ChiSoDienNuoc(MaPhong,Thang,Nam)`, `DiemRenLuyen(MaSinhVien,Thang,Nam)`, `Phong(MaToaNha,SoPhong)`, `Giuong(MaPhong,SoGiuong)`, `HopDong(MaGiuong)` và `HopDong(MaSinhVien)` đang hoạt động, `BacGia(Loai,ThuTu)`, `CauHinhPhi(Loai)`; không CHECK miền giá trị `TrangThai` các bảng, `SoTienThu>0`, `TongTien>=0`, `GiaTien>=0`, `GiaPhong>=0`, `SoGiuong>0`, `TuSo<=DenSo` | Dữ liệu trùng/âm/sai miền chỉ được chặn (nếu có) ở C# và dễ bị phá bởi race; `sp_TaoHoaDonHangThang` đọc nhiều dòng trùng | Thêm các UNIQUE (filtered `IsDeleted=0`) và CHECK ở trên |
| DB-19 | Trung bình | 01:81, 01:107, 02:171-188, 05:114 | `SinhVien.MSSV` và `TaiKhoan.TenDangNhap` có UNIQUE toàn cục (không lọc `IsDeleted`), trong khi email dùng filtered index. `sp_SinhVien_Create` kiểm tra `IsDeleted=0` nhưng ràng buộc UNIQUE vẫn chặn | Xóa mềm rồi tạo lại cùng MSSV/tên đăng nhập sẽ lỗi trùng khóa | Chuyển sang filtered unique index `WHERE IsDeleted=0` |
| DB-20 | Trung bình | 13:366-392 | `sp_BaoCaoTyLeLapDay`: `LEFT JOIN SinhVien` nhân dòng theo từng sinh viên nên `COUNT(p.MaPhong)` đếm theo sinh viên chứ không theo phòng; tỷ lệ có thể vượt 100%; không dùng `@Thang/@Nam`; nên tính theo giường | Báo cáo lấp đầy sai | Tính theo `COUNT(DISTINCT)` hoặc theo giường (`Giuong` đã có người / tổng) |
| DB-21 | Trung bình | 13:396-418, 13:453-478 | `sp_BaoCaoDienNuoc` cộng/AVG `ChiSoDien`, `ChiSoNuoc` (chỉ số đồng hồ tích lũy) thay vì lượng tiêu thụ; `sp_BaoCaoDoanhThu` cột "chưa thu" bỏ "Quá hạn" và tính theo hóa đơn, không theo biên lai; trả rỗng khi không có hóa đơn | Số liệu báo cáo vô nghĩa | Dùng chênh lệch với tháng trước; gồm "Quá hạn"; trả dòng 0 khi rỗng |
| DB-22 | Trung bình | 06:346, 10:450, 16:41, 17:1022-1069 | `GETDATE() BETWEEN NgayBatDau AND NgayKetThuc` với cột `DATE`: ngày cuối cùng của HĐ bị loại vì `GETDATE()` có phần giờ | Sinh viên mất "hợp đồng hiện tại" vào đúng ngày hết hạn; `sp_YeuCauChuyenPhong_Update` không tìm thấy HĐ | Dùng `CAST(GETDATE() AS DATE)` |
| DB-23 | Trung bình | 13:127-362, 13:344-350 | `sp_TaoHoaDonHangThang`: cursor mặc định GLOBAL, không `TRY/CATCH`/`CLOSE` khi lỗi nên cursor còn mở trên kết nối pool; không transaction (lỗi giữa chừng để lại một nửa số hóa đơn); `@Thang`/`@Nam` không validate; chi tiết điện/nước lưu `DonGia=0` nên `SoLuong×DonGia≠ThanhTien`; `MaHopDong` không được ghi; xử lý bằng cursor lồng 3 tầng | Lỗi "cursor đã tồn tại" lần sau; hóa đơn thiếu; chi tiết không đối soát được | Viết lại set-based, `CURSOR LOCAL FAST_FORWARD`, transaction + `TRY/CATCH`, chi tiết theo bậc |
| DB-24 | Trung bình | 11:96-195, 11:198-238 | `sp_KyLuat_Create` suy ra điểm trừ bằng `LIKE '%nội quy%'`... (cứng, dễ lệch dấu); nếu chưa có bản ghi `DiemRenLuyen` của tháng thì không trừ mà vẫn báo "Số điểm bị trừ"; tìm hóa đơn phạt vừa tạo bằng `GhiChu LIKE '%phí phạt kỷ luật%'`; `sp_KyLuat_Update`/`Delete` không hoàn điểm hoặc hóa đơn; không transaction | Điểm rèn luyện/hóa đơn lệch kỷ luật; có thể gắn nhầm hóa đơn khi chạy đồng thời | Bảng ánh xạ loại vi phạm → điểm; lấy `MaHoaDon` bằng OUTPUT/`INSERT...OUTPUT`; transaction |
| DB-25 | Trung bình | 06:353-387 | `sp_HopDong_Extend` không kiểm tra trạng thái HĐ (cho gia hạn HĐ đã hủy/hết hạn), `@SoThangGiaHan <= 0` (có thể làm ngày kết thúc ≤ ngày bắt đầu), không có trần; nối `GhiChu` có thể vượt 1000 ký tự gây lỗi cắt chuỗi; không xét xung đột với HĐ khác | Dữ liệu HĐ sai hoặc lỗi runtime | Validate tham số/trạng thái, cắt `GhiChu` |
| DB-26 | Trung bình | Master:1-129, 01:8 | `00_Master.sql` không tạo database (chỉ CSDL.sql có `CREATE DATABASE`), `01_Tables.sql` bắt đầu bằng `USE QuanLyKyTucXa`; `:r` chỉ chạy được trong SQLCMD mode (hoặc `sqlcmd`), đường dẫn tương đối `StoredProcedures\...` phụ thuộc thư mục làm việc | Chạy Master trên máy mới lỗi "Cannot open database" hoặc `:r` không nhận ra | Thêm `IF DB_ID(...) IS NULL CREATE DATABASE`, ghi chú `sqlcmd -i`/`-E` và `cd` đúng thư mục |
| DB-27 | Trung bình | 14:18-24, 15:18-24, 16:22-61, 17:14-29, 17:71-125, 17:1011-1019, 17:564-1011 | Seed không idempotent đúng nghĩa: nhánh ELSE "khôi phục" bản ghi đã bị xóa mềm (IsDeleted=0) và reset dữ liệu; dữ liệu mẫu lỗi thời so với ngày chạy: 57 HĐ "Có hiệu lực" kết thúc 30/06/2025 nên `GETDATE() BETWEEN` không khớp, kết quả `SinhVien.MaPhong`/trạng thái giường tính từ seed phụ thuộc ngày chạy; hóa đơn dùng `DATEADD(GETDATE())` không tái lập; HĐ "Có hiệu lực" nhưng giường chỉ 2 giường "Đã có người" do khai báo tay | Môi trường demo mới có dữ liệu mâu thuẫn (HĐ hiệu lực nhưng sinh viên không có phòng) | Seed dựa ngày cố định hoặc tương đối, gọi `sp_HopDong_Confirm` thay vì UPDATE tay; bỏ nhánh khôi phục |
| DB-28 | Trung bình | 03:15-53 | Thiếu index cho FK/cột lọc: `SinhVien(MaPhong)` (dùng trong hầu hết join/báo cáo), `HoaDon(MaPhong)`, `HoaDon(MaHopDong)`, `DonDangKy(MaPhongDeXuat)`, `YeuCauChuyenPhong(PhongHienTai)`/`(PhongMongMuon)`, `HoaDon(TrangThai, HanThanhToan)` (quá hạn), `HopDong(TrangThai)`, `ChiSoDienNuoc(MaPhong,Thang,Nam)` dạng composite, `ThongBaoQuaHan(NgayThongBao)` | Join và quét quá hạn chậm khi dữ liệu lớn | Bổ sung các index (kèm `IsDeleted` filter nếu hợp) |
| DB-29 | Trung bình | 06:454-502, 10:176-222, 06:105/111, toàn bộ SP | Xử lý lỗi không nhất quán: dùng cả `RAISERROR(...,16,1)` và `THROW`; `CATCH` luôn `ROLLBACK TRAN` không kiểm tra `@@TRANCOUNT`/`XACT_STATE()`; không `SET XACT_ABORT ON`; hầu hết `*_Update`/`*_Delete` không trả số dòng bị ảnh hưởng nên khi không tìm thấy vẫn im lặng thành công | Lỗi giao dịch lồng nhau, client không biết thao tác không có tác dụng | Chuẩn hóa `SET XACT_ABORT ON`, `THROW`, kiểm tra `@@ROWCOUNT` |
| DB-30 | Trung bình | 05:106-117, 05:145-160, 06:486-493, 01:91 | `SinhVien.MaPhong` là nguồn dữ liệu thứ hai của quan hệ phòng (nguồn chính là HĐ → Giường → Phòng); `sp_SinhVien_Create`/`Update` cho ghi `MaPhong` tự do, nhiều SP khác phải giữ đồng bộ bằng tay; báo cáo/hóa đơn dùng `MaPhong` này | Lệch pha giữa `MaPhong` và HĐ (sinh viên có phòng nhưng không có HĐ) → sinh hóa đơn sai (xem DB-03) | Chỉ cập nhật `MaPhong` qua SP hợp đồng, hoặc thay bằng view tính từ HĐ hiệu lực |
| DB-31 | Trung bình | 05:355-378, 05:381-393, 01:119-120, KTX-Admin/Models/TaiKhoan.cs:17-18 | `sp_TaiKhoan_Update` cho đổi `VaiTro`/`MaSinhVien` tự do; `sp_TaiKhoan_Delete` không chặn xóa admin dù seed ghi "không thể bị xóa" (chỉ C# AuthController.cs:350 kiểm tra — Cần xác minh); cột `SoLanDangNhapSai`, `NgayKhoa` không SP/C# nào ghi (grep) nên không có khóa tài khoản | Leo thang đặc quyền nếu SP bị gọi trực tiếp; không chống dò mật khẩu | Ràng buộc ở SP, hiện thực khóa tài khoản hoặc bỏ cột |
| DB-32 | Thấp | 01:409-441, 14:11-25, 15:11-25 | Bảng `AdminDefault`/`OfficerDefault` chỉ được seed đọc, không code C#/Frontend nào dùng (grep) và lưu hash trùng `TaiKhoan` | Dữ liệu dư thừa, dễ lệch hash | Xóa hai bảng, seed trực tiếp `TaiKhoan` |
| DB-33 | Thấp | 01:81, 01:107, 03:16-19 | Index trùng: `IX_SinhVien_MSSV` và `IX_TaiKhoan_TenDangNhap` trùng với index của ràng buộc UNIQUE; `IX_*_ThangNam` đơn lẻ ít giá trị | Tốn ghi/dung lượng | Xóa 2 index trùng, đổi sang composite theo truy vấn thực |
| DB-34 | Thấp | 05:466-478, 06:511-523, 07:599-611, 08:408-421, 09:214-238, 10:588-641, 11:479-507 | Alias `*_Insert` lệch chữ ký với `*_Create`: `sp_TaiKhoan_Insert` (`@TenDangNhap(100)`, `@MatKhau(500)`, `@VaiTro(50)` mặc định 'Student' so với 'User'), `sp_HopDong_Insert.@GhiChu(500)`, `sp_MucPhi_Insert.@LoaiPhi(50)`; `sp_ChiSoDienNuoc_Insert.@NgayGhi` bị bỏ; `sp_DonDangKy_Insert`/`sp_YeuCauChuyenPhong_Insert` sao chép logic thay vì gọi Create; `sp_DiemRenLuyen_Insert` mặc định xếp loại 'Không xếp loại' | Chuỗi bị cắt thầm lặng, hành vi 2 SP khác nhau | Dùng 1 SP duy nhất, đồng bộ độ dài kiểu |
| DB-35 | Thấp | 10 (mọi SP), 09:210-214 | File 10 và `sp_ChiSoDienNuoc_Insert` dùng `DROP` + `CREATE` còn các file khác `CREATE OR ALTER` | Mất GRANT khi chạy lại, không nhất quán | Thống nhất `CREATE OR ALTER` |
| DB-36 | Thấp | 08:365-376, 05:248-269, 13:16-60 | `sp_BacGia_Delete` thiếu `IsDeleted=0`; `sp_SinhVien_UpdateProfile` thiếu `SET NOCOUNT ON`; `sp_TinhTienDien/Nuoc` bỏ qua `@Thang/@Nam`. 19 SP không được C# gọi: `sp_BacGia_Create`, `sp_BienLaiThu_Create`, `sp_CauHinhPhi_Create`, `sp_ChiTietHoaDon_GetAll/GetById`, `sp_DiemRenLuyen_Create`, `sp_DonDangKy_Insert`, `sp_Giuong_Create`, `sp_HoaDon_Create`, `sp_HopDong_Create`, `sp_HopDong_Extend`, `sp_KyLuat_Create`, `sp_MucPhi_Create`, `sp_Phong_Create`, `sp_SinhVien_Insert`, `sp_TaiKhoan_Create`, `sp_TaiKhoan_Delete`, `sp_TaiKhoan_GetByTenDangNhap`, `sp_ToaNha_Create` (nhiều SP này là đích của alias) | Mã chết/khó bảo trì | Loại bỏ alias thừa hoặc gọi thống nhất |
| DB-37 | Thấp | 01:19-441, 02:112-118 | Kiểu/đặt tên: `Phong.SoGiuong` (INT số giường) trùng tên `Giuong.SoGiuong` (NVARCHAR nhãn); mọi mốc thời gian dùng `DATETIME`/`GETDATE()` thay `DATETIME2`/`SYSUTCDATETIME()`; `CK_TaiKhoan_VaiTro` cho phép cả 'User' trong khi comment ghi chỉ 3 vai trò; `CK_SinhVien_MSSVFormat` ghi "chỉ chữ in hoa" nhưng collation không phân biệt hoa thường; `ThongBaoQuaHan` dùng chung cho thông báo kỷ luật/chuyển phòng/hóa đơn; tiền dùng `DECIMAL(18,2)` (đúng) | Dễ nhầm, kém nhất quán | Đổi tên/kiểu, chỉnh comment hoặc CHECK; tách bảng `ThongBao` |

### Chi tiết các phát hiện Nghiêm trọng / Cao

**DB-01 – Chuyển phòng không chiếm giường mới (10:442-502).**
Module giải phóng giường cũ (10:456-460) và đổi `HopDong.MaGiuong` (10:466) nhưng không có câu lệnh nào đặt `Giuong.TrangThai` của `@GiuongMoi`. Bản CSDL.sql có `UPDATE Giuong SET TrangThai = N'Đã có người' ... WHERE MaGiuong = @GiuongMoi` (CSDL.sql:3760-3765). Hệ quả: giường mới vẫn "Trống" nên (a) có thể cấp cho người khác, (b) câu tính "Đã đầy" ở 10:494-502 đếm giường "Trống" vẫn còn nên không bao giờ chuyển phòng mới sang "Đã đầy". Ngoài ra đơn bị cập nhật "Đã duyệt" (10:420-430) trước khi biết có giường; nếu `@GiuongMoi IS NULL` (10:442) hoặc `@MaHopDong IS NULL` thì không đổi gì nhưng đơn vẫn "Đã duyệt" và thông báo "Bạn đã được chuyển..." vẫn được gửi (10:517-518). Sửa:
```sql
SET XACT_ABORT ON;
BEGIN TRAN;
  -- chọn và khóa giường mới
  SELECT TOP 1 @GiuongMoi = MaGiuong FROM Giuong WITH (UPDLOCK, HOLDLOCK)
  WHERE MaPhong=@PhongMongMuon AND TrangThai=N'Trống' AND IsDeleted=0 ORDER BY MaGiuong;
  IF @GiuongMoi IS NULL OR @MaHopDong IS NULL
      THROW 50001, N'Không thể chuyển: thiếu giường trống hoặc HĐ hiệu lực', 1;
  UPDATE Giuong SET TrangThai=N'Đã có người' WHERE MaGiuong=@GiuongMoi;   -- bước đang thiếu
  UPDATE Giuong SET TrangThai=N'Trống'       WHERE MaGiuong=@GiuongCu;
  UPDATE HopDong SET MaGiuong=@GiuongMoi WHERE MaHopDong=@MaHopDong;
  UPDATE SinhVien SET MaPhong=@PhongMongMuon WHERE MaSinhVien=@MaSinhVien;
  UPDATE YeuCauChuyenPhong SET TrangThai=N'Đã duyệt' WHERE MaYeuCau=@MaYeuCau;  -- đặt SAU khi chuyển thành công
COMMIT;
```
Đồng thời cập nhật trạng thái phòng cũ/mới bằng cách đếm lại số giường (xem DB-11) và kiểm tra `@PhongHienTai` khớp với phòng thực tế của sinh viên.

**DB-02 – Hai result set trong `sp_KyLuat_Create` (11:155, 11:194).**
`sp_HoaDon_Create` (07:104) kết thúc bằng `SELECT SCOPE_IDENTITY() AS MaHoaDon`, nên `EXEC` bên trong `sp_KyLuat_Create` phát ra result set đầu tiên. `ViolationsController.cs:109-120` gọi `ExecuteScalarAsync()` rồi `sp_KyLuat_GetById(createdId)`; khi `MucPhat>0` `createdId` là mã hóa đơn. Sửa bằng cách không `EXEC` SP có SELECT:
```sql
DECLARE @h TABLE (MaHoaDon INT);
INSERT INTO HoaDon (MaSinhVien, MaPhong, Thang, Nam, TongTien, TrangThai, HanThanhToan, GhiChu, NguoiTao)
OUTPUT inserted.MaHoaDon INTO @h
VALUES (@MaSinhVien, @MaPhong, @Thang, @Nam, @MucPhat, N'Chưa thanh toán', @HanThanhToanPhat, @GhiChuPhat, @NguoiTao);
SELECT @MaHoaDonPhat = MaHoaDon FROM @h;   -- bỏ truy vấn LIKE ở 11:168-175
```
Cuối SP chỉ `SELECT @MaKyLuat AS MaKyLuat`; bọc toàn bộ trong transaction.

**DB-03 – Điện/nước nhân theo đầu người (13:127-132, 13:170-180, 13:303).**
Con trỏ lấy mọi `SinhVien` có `MaPhong` rồi với mỗi người đọc `ChiSoDienNuoc` của phòng và tính hết tiêu thụ phòng. Phòng 4 người nhận 4 hóa đơn mỗi hóa đơn gồm 100% điện/nước phòng. Nếu không có bản ghi tháng trước thì `@ChiSoDienThangTruoc = 0` (13:154) nên `@SoKwhTieuThu` bằng chỉ số tích lũy. Mức tối thiểu `MucToiThieu` (13:188-189) cũng bị áp cho cả khi không có chỉ số. Sửa hướng set-based:
```sql
;WITH tt AS (
  SELECT cur.MaPhong,
         cur.ChiSoDien - prev.ChiSoDien AS Kwh, cur.ChiSoNuoc - prev.ChiSoNuoc AS M3
  FROM ChiSoDienNuoc cur
  JOIN ChiSoDienNuoc prev ON prev.MaPhong=cur.MaPhong AND prev.IsDeleted=0
       AND (prev.Nam*12+prev.Thang) = (cur.Nam*12+cur.Thang)-1
  WHERE cur.Thang=@Thang AND cur.Nam=@Nam AND cur.IsDeleted=0
),
nguoi AS (SELECT MaPhong, COUNT(*) AS SoNguoi FROM SinhVien WHERE IsDeleted=0 AND MaPhong IS NOT NULL GROUP BY MaPhong)
-- tính tiền bậc giá cho cả phòng 1 lần (hàm inline fn_TinhTienBac), chia cho SoNguoi
```
Bỏ qua phòng thiếu chỉ số tháng trước/hiện tại (ghi nhận vào báo cáo lỗi), từ chối tiêu thụ âm.

**DB-04 – Race condition cấp giường (06:97-128, 06:391-503).**
`sp_HopDong_Create` đọc `TrangThai` giường mà không khóa rồi INSERT; HĐ "Chờ duyệt" không làm giường khác "Trống" nên N HĐ cùng giường đều qua kiểm tra. `sp_HopDong_Confirm` kiểm tra ở 06:421-449 nhưng `BEGIN TRAN` ở 06:452, hai phiên cùng xác nhận có thể cùng thành công. Sửa gồm (a) ràng buộc dữ liệu, (b) khóa trong transaction:
```sql
CREATE UNIQUE INDEX UX_HopDong_Giuong_Active ON HopDong(MaGiuong)
  WHERE IsDeleted=0 AND TrangThai IN (N'Chờ duyệt', N'Có hiệu lực');
CREATE UNIQUE INDEX UX_HopDong_SinhVien_Active ON HopDong(MaSinhVien)
  WHERE IsDeleted=0 AND TrangThai IN (N'Chờ duyệt', N'Có hiệu lực');
-- trong Confirm: đưa BEGIN TRAN lên đầu và
SELECT @TrangThaiGiuong = TrangThai FROM Giuong WITH (UPDLOCK, HOLDLOCK) WHERE MaGiuong=@MaGiuong;
```
Nếu muốn nhiều HĐ chờ cùng giường thì chỉ unique cho "Có hiệu lực".

**DB-05 – Phí phòng (13:148-150, 13:335-338, 17:514-521).**
Câu `SELECT @TongTienPhong = ISNULL(GiaTien,0) FROM MucPhi WHERE LoaiPhi=N'Phí phòng'` trả 2 dòng với seed hiện tại. `INSERT ChiTietHoaDon ... SELECT ... FROM MucPhi` chèn 2 dòng. Sửa: `SELECT @TongTienPhong = hd.GiaPhong FROM HopDong hd WHERE hd.MaSinhVien=@MaSinhVien AND hd.TrangThai=N'Có hiệu lực' AND CAST(GETDATE() AS DATE) BETWEEN hd.NgayBatDau AND hd.NgayKetThuc`, và chèn đúng 1 dòng chi tiết với số tiền đó; ghi `MaHopDong` vào hóa đơn (13:317).

**DB-06 – Hóa đơn tháng bị bỏ qua (13:305-312).**
Thêm cột để phân biệt loại, ví dụ:
```sql
ALTER TABLE HoaDon ADD LoaiHoaDon NVARCHAR(30) NOT NULL CONSTRAINT DF_HoaDon_Loai DEFAULT N'HangThang';
CREATE UNIQUE INDEX UX_HoaDon_ThangNam ON HoaDon(MaSinhVien,Thang,Nam,LoaiHoaDon) WHERE IsDeleted=0 AND LoaiHoaDon=N'HangThang';
```
`sp_KyLuat_Create` tạo loại `N'Phat'`; `sp_TaoHoaDonHangThang` chỉ kiểm tra loại `HangThang`.

**DB-07 – Bậc giá lệch 1 (13:44-45).**
Với seed bậc 1 = `0..50` thì `DenSo-TuSo+1 = 51`. Chuẩn hóa dữ liệu bắt đầu từ 1 (`1..50`, `51..100`) hoặc tính `@SoDvTrongBac = DenSo - (TuSo - 1)` khi `TuSo>=1` và `DenSo - TuSo` khi `TuSo=0`. Thêm CHECK `TuSo <= DenSo` và validate không chồng/không hở bậc trong `sp_BacGia_Create/Update`. Dùng chung một hàm `fn_TinhTienBac(@Loai,@SoDonVi)` cho `sp_TinhTienDien`, `sp_TinhTienNuoc` và `sp_TaoHoaDonHangThang` để tránh ba bản sao.

**DB-08 – `sp_SinhVien_Create` (05:112-122).**
`INSERT SinhVien` thành công rồi `INSERT TaiKhoan (..., MatKhau=@MSSV)` vi phạm `CK_TaiKhoan_MatKhauLength` khi MSSV <6 ký tự (02:99-100 so với MSSV tối thiểu 5 ở 02:72). Không transaction nên SV mồ côi. Đề xuất: tạo tài khoản ở tầng ứng dụng với BCrypt hash của mật khẩu ngẫu nhiên và buộc đổi mật khẩu; trong SP bọc `BEGIN TRY/BEGIN TRAN ... COMMIT`, và đặt CHECK mật khẩu thành `LEN(MatKhau) >= 6` chỉ khi không bắt đầu bằng `$2`, hoặc bỏ CHECK này (hash luôn ≥ 60).

**DB-09 – Seed credential (14:55-64, 16:76-84, 15:186).**
Thay các `UPDATE ... SET MatKhau = ...` bằng chỉ `INSERT` khi chưa tồn tại; xóa mật khẩu khỏi `GhiChu` và `PRINT`; thêm cột `BatBuocDoiMatKhau`, cung cấp mật khẩu qua biến sqlcmd (`$(AdminPassHash)`).

**DB-10 – CSDL.sql lệch (xem mục 3).** Đề xuất xóa hoặc sinh tự động từ module bằng script gộp; thêm kiểm tra CI so sánh danh sách SP.

**DB-11 – Trạng thái phòng (06:183-195).**
```sql
UPDATE Phong SET TrangThai =
  CASE WHEN NOT EXISTS (SELECT 1 FROM Giuong WHERE MaPhong=@MaPhongCu AND TrangThai<>N'Trống' AND IsDeleted=0) THEN N'Trống'
       WHEN EXISTS     (SELECT 1 FROM Giuong WHERE MaPhong=@MaPhongCu AND TrangThai=N'Trống'  AND IsDeleted=0) THEN N'Còn chỗ'
       ELSE N'Đã đầy' END
WHERE MaPhong=@MaPhongCu;
```
Tốt hơn là bỏ `Phong.TrangThai` dạng lưu trữ và dùng view/hàm; đồng thời `sp_Phong_GetAvailable` nên lọc phòng có `SoGiuongTrong>0`.

**DB-12 – HĐ bỏ qua Confirm (06:84-132, 06:135-210).** Cố định `@TrangThai = N'Chờ duyệt'` khi tạo; tách SP `sp_HopDong_Cancel`, `sp_HopDong_Expire`; trong `sp_HopDong_Update` không cho đổi `MaGiuong/MaSinhVien/TrangThai` của HĐ đã hiệu lực; bọc transaction và kiểm tra `@@ROWCOUNT`.

**DB-13 – Công nợ/biên lai (07:264-365).**
```sql
-- sau mỗi Create/Update/Delete biên lai (trong cùng transaction):
UPDATE hd SET TrangThai = CASE WHEN x.DaThu >= hd.TongTien THEN N'Đã thanh toán'
                               WHEN x.DaThu > 0 THEN N'Thanh toán một phần'
                               WHEN hd.HanThanhToan < CAST(GETDATE() AS DATE) THEN N'Quá hạn'
                               ELSE N'Chưa thanh toán' END,
              NgayThanhToan = CASE WHEN x.DaThu >= hd.TongTien THEN @NgayThu END
FROM HoaDon hd CROSS APPLY (SELECT ISNULL(SUM(SoTienThu),0) DaThu FROM BienLaiThu WHERE MaHoaDon=hd.MaHoaDon AND IsDeleted=0) x
WHERE hd.MaHoaDon=@MaHoaDon;
```
Thêm `CHECK (SoTienThu > 0)`, từ chối thu vượt phần còn nợ, `UPDLOCK` trên hóa đơn, và `sp_ChiTietHoaDon_*` tính lại `TongTien`.

**DB-14 – Đơn đăng ký (10:151-223).** Đặt cập nhật trạng thái đơn vào transaction chung với tạo HĐ; nếu `@MaGiuong IS NULL` ném lỗi (hoặc để đơn "Chờ duyệt"); kiểm tra HĐ "Chờ duyệt" của sinh viên; không ghi đè `@MaPhongDeXuat` bằng giá trị cũ.

**DB-15 – Công nợ (13:444-445).** Thay `hd.Thang <= @Thang AND hd.Nam <= @Nam` bằng `(hd.Nam < @Nam OR (hd.Nam = @Nam AND hd.Thang <= @Thang))`, `hd.TrangThai IN (N'Chưa thanh toán', N'Quá hạn', N'Thanh toán một phần')` và `SUM(hd.TongTien) - ISNULL(SUM(thu.DaThu),0)`.

**DB-16 – Quá hạn.** Thêm:
```sql
CREATE OR ALTER PROC sp_HoaDon_MarkOverdue AS
UPDATE HoaDon SET TrangThai=N'Quá hạn' WHERE IsDeleted=0 AND TrangThai=N'Chưa thanh toán' AND HanThanhToan < CAST(GETDATE() AS DATE);
-- INSERT ThongBaoQuaHan cho các hóa đơn vừa chuyển (tránh trùng theo MaHoaDon)
CREATE OR ALTER PROC sp_HopDong_ExpireDue AS ... -- chuyển 'Đã hết hạn', giải phóng giường, NULL MaPhong
```
chạy hằng đêm bằng SQL Agent hoặc `BackgroundService` ở KTX-Admin.

**DB-17 – Xóa mềm.** Ví dụ cho sinh viên:
```sql
IF EXISTS (SELECT 1 FROM HopDong WHERE MaSinhVien=@MaSinhVien AND IsDeleted=0 AND TrangThai IN (N'Chờ duyệt',N'Có hiệu lực'))
    THROW 50010, N'Sinh viên còn hợp đồng chưa kết thúc', 1;
UPDATE TaiKhoan SET IsDeleted=1, TrangThai=0 WHERE MaSinhVien=@MaSinhVien;
```
Tương tự: tòa nhà → phòng, phòng → giường/sinh viên, giường → HĐ, tài khoản `VaiTro='Admin'`.

**DB-18 – Ràng buộc.** Mẫu:
```sql
CREATE UNIQUE INDEX UX_ChiSo_PhongThangNam ON ChiSoDienNuoc(MaPhong,Thang,Nam) WHERE IsDeleted=0;
CREATE UNIQUE INDEX UX_Phong_ToaSo ON Phong(MaToaNha,SoPhong) WHERE IsDeleted=0;
CREATE UNIQUE INDEX UX_Giuong_PhongSo ON Giuong(MaPhong,SoGiuong) WHERE IsDeleted=0;
CREATE UNIQUE INDEX UX_Diem_SVThangNam ON DiemRenLuyen(MaSinhVien,Thang,Nam) WHERE IsDeleted=0;
ALTER TABLE BienLaiThu ADD CONSTRAINT CK_BienLai_SoTien CHECK (SoTienThu > 0);
ALTER TABLE HoaDon ADD CONSTRAINT CK_HoaDon_TongTien CHECK (TongTien >= 0);
ALTER TABLE BacGia ADD CONSTRAINT CK_BacGia_Range CHECK (DenSo IS NULL OR TuSo <= DenSo);
```
(đã kiểm tra: C# MeterReadingsController.cs:284 tự kiểm tra trùng chỉ số ở tầng ứng dụng, tức DB chưa tự bảo vệ).

## 3. Độ lệch CSDL.sql ↔ file module

Phương pháp: tách mọi `CREATE [OR ALTER] PROC` theo `GO`, bỏ comment và khoảng trắng rồi so sánh nội dung (script phân tích nằm ngoài repo, không sửa file nào).

**Tổng quan**: CSDL.sql có 140 định nghĩa SP (139 tên duy nhất); các file module có 142 SP. 20 bảng và toàn bộ CHECK/UNIQUE/INDEX (02, 03) khớp tên giữa hai bên (CSDL.sql:475-729).

1. **Chỉ có ở module (3 SP)**: `sp_HopDong_Confirm` (06:391), `sp_HopDong_Extend` (06:353), `sp_HopDong_GetCurrentBySinhVien` (06:314). CSDL.sql không có (`grep` 0 kết quả). C# đang gọi `sp_HopDong_GetCurrentBySinhVien` (KTX-Admin/.../ContractsController.cs:200) và `sp_HopDong_Confirm` (KTX-NguoiDung/.../ContractsController.cs:154). Dựng DB bằng CSDL.sql sẽ thiếu chúng, đây là nguyên nhân của ghi chú cũ "có trong file nhưng thiếu trong DB".
2. **Trùng tên trong CSDL.sql**: `sp_MucPhi_GetByType` được tạo ở CSDL.sql:2318 và CSDL.sql:4934; bản sau (có `@Thang`, `@Nam` không dùng, `@LoaiPhi NVARCHAR(50)`, gọi `EXEC sp_MucPhi_GetByLoaiPhi`) ghi đè bản đầu. Module chỉ có 1 bản (08:267, `@LoaiPhi NVARCHAR(100)`, SELECT trực tiếp). C# (KTX-NguoiDung/.../FeesController.cs:112) chỉ truyền `@LoaiPhi`.
3. **15 SP khác logic thực sự** (so sau khi bỏ khác biệt tiền tố `N`):
   - `sp_YeuCauChuyenPhong_Update`: CSDL.sql có đánh dấu giường mới "Đã có người" và `UPDATE SinhVien` ngay trong luồng; module bỏ (DB-01).
   - `sp_DonDangKy_Update`: CSDL.sql tạo HĐ qua `sp_HopDong_Create` rồi tự đánh dấu giường "Đã có người", set `MaPhong`, cập nhật phòng; module chỉ tạo HĐ "Chờ duyệt", thêm kiểm tra HĐ hiệu lực và transaction.
   - `sp_HopDong_Create`/`Update`/`Delete`: CSDL.sql không có kiểm tra giường/sinh viên và không đồng bộ giường/phòng; module thêm các bước này (06).
   - `sp_BienLaiThu_Create`: CSDL.sql chỉ `INSERT` + `SELECT SCOPE_IDENTITY()`; module thêm tính tổng đã thu và đổi trạng thái hóa đơn.
   - `sp_TaoHoaDonHangThang`: CSDL.sql dùng `LoaiPhi = 'Phòng'` (không khớp seed "Phí phòng"), không kiểm tra hóa đơn đã tồn tại, trả cột `KetQua` (chuỗi); module dùng `N'Phí phòng'`, kiểm tra trùng, trả `SoLuongHoaDon` (KTX-Admin/.../BillsController.cs:258-266 gọi SP này và có chú thích về kiểu giá trị trả về; phía C# cần được agent khác kiểm tra).
   - `sp_HoaDon_GenerateMonthly` (module có `SET NOCOUNT ON`), `sp_DonDangKy_Insert` và `sp_YeuCauChuyenPhong_Insert` (CSDL.sql gọi `Create`, module sao chép INSERT).
   - `sp_BacGia_GetByLoaiPhi` (CSDL.sql thiếu cột `IsDeleted`), `sp_BaoCaoDienNuoc` (module bọc `ISNULL`), `sp_KyLuat_Insert` (`@GhiChu` 500 và NOCOUNT khác), `sp_SinhVien_UpdateProfile` (CSDL.sql có `SET NOCOUNT ON`, module thiếu), `sp_MucPhi_GetByType` (mục 2).
4. **26 SP khác chỉ ở tiền tố `N`**: CSDL.sql ghi literal tiếng Việt không có `N` (ví dụ `'Trống'`, `'Chờ duyệt'`, `'Chưa thanh toán'`), module dùng `N'...'`. Ví dụ `sp_BaoCaoCongNo`, `sp_BaoCaoDoanhThu`, `sp_ChiSoDienNuoc_Create/Update/Insert`, `sp_Giuong_Create/Update/Insert`, `sp_HoaDon_Create/Update/Insert`, `sp_KyLuat_Create/Update`, `sp_Phong_Create/Update/Insert/GetAvailable`, `sp_TinhTienDien/Nuoc`... Toàn bộ CSDL.sql có 129 literal Unicode không `N` ngoài PRINT (defaults ở CSDL.sql:55, 73, 203, 227, 274, 316, 339, 364, 406; seed ToaNha/Phong/Giuong/SinhVien ở CSDL.sql:743-1100). Tác động phụ thuộc collation của DB (Cần xác minh); DB mặc định `SQL_Latin1_General_CP1_CI_AS` có thể làm mất dấu và khiến so sánh `TrangThai = N'Trống'` không khớp.
5. **Khác biệt định nghĩa bảng**: `Phong.TrangThai DEFAULT 'Trống'` (CSDL.sql:55) và các default khác không có `N`, trong khi 01_Tables.sql dùng `N'Trống'`. Cấu trúc cột, khóa, FK còn lại giống nhau.
6. **Khác biệt seed**: CSDL.sql chứa seed nhỏ (khoảng 5 tòa, vài phòng/giường, tài khoản `student`) còn module có seed lớn (35 phòng, 150 giường, 60 sinh viên, 60 hợp đồng, 10 officer). Dùng CSDL.sql cho ra DB demo khác hẳn.
7. **Tài liệu cũ** (`BAO_CAO_DATABASE_CHI_TIET.txt`) ghi 139 SP và 20 bảng, khớp CSDL.sql chứ không khớp module (142 SP); không được coi là nguồn đúng.

## 4. Kiểm kê (dữ kiện để viết tài liệu)

### 4.1 Danh sách bảng (20 bảng; mọi bảng nghiệp vụ có `IsDeleted`, `NgayTao`, `NguoiTao`, `NgayCapNhat`, `NguoiCapNhat`)

| Bảng | Mục đích | Khóa chính | FK chính |
|------|----------|-----------|----------|
| ToaNha | Tòa nhà KTX | MaToaNha | không |
| Phong | Phòng trong tòa, giá phòng, trạng thái | MaPhong | MaToaNha → ToaNha |
| Giuong | Giường trong phòng, trạng thái Trống/Đã có người | MaGiuong | MaPhong → Phong |
| SinhVien | Hồ sơ sinh viên (MSSV UNIQUE) | MaSinhVien | MaPhong → Phong (phòng đang ở) |
| TaiKhoan | Tài khoản đăng nhập (Admin/Officer/Student), mật khẩu BCrypt | MaTaiKhoan | MaSinhVien → SinhVien (unique có lọc) |
| MucPhi | Danh mục mức phí (phòng, điện, nước, dịch vụ) | MaMucPhi | không |
| CauHinhPhi | Mức tối thiểu điện/nước | MaCauHinh | không |
| BacGia | Bậc giá điện/nước theo `ThuTu`, `TuSo`, `DenSo`, `DonGia` | MaBac | không |
| HopDong | Hợp đồng ở giữa sinh viên và giường | MaHopDong | MaSinhVien → SinhVien, MaGiuong → Giuong |
| HoaDon | Hóa đơn tháng/phạt của sinh viên | MaHoaDon | MaSinhVien, MaPhong, MaHopDong |
| ChiTietHoaDon | Dòng chi tiết hóa đơn | MaChiTiet | MaHoaDon → HoaDon |
| BienLaiThu | Biên lai thu tiền cho hóa đơn | MaBienLai | MaHoaDon → HoaDon |
| ChiSoDienNuoc | Chỉ số điện/nước tích lũy theo phòng-tháng | MaChiSo | MaPhong → Phong |
| KyLuat | Vi phạm/kỷ luật và mức phạt | MaKyLuat | MaSinhVien → SinhVien |
| DiemRenLuyen | Điểm rèn luyện theo tháng | MaDiem | MaSinhVien → SinhVien |
| DonDangKy | Đơn đăng ký ở KTX | MaDon | MaSinhVien, MaPhongDeXuat → Phong |
| YeuCauChuyenPhong | Yêu cầu chuyển phòng | MaYeuCau | MaSinhVien, PhongHienTai, PhongMongMuon → Phong |
| ThongBaoQuaHan | Thông báo gửi sinh viên (quá hạn, kỷ luật, chuyển phòng) | MaThongBao | MaSinhVien, MaHoaDon (NULL) |
| AdminDefault | Thông tin admin mặc định (chỉ seed đọc) | MaAdmin | không |
| OfficerDefault | Thông tin officer mặc định (chỉ seed đọc) | MaOfficer | không |

Ràng buộc đáng chú ý (02): CHECK ngày HĐ (`NgayKetThuc > NgayBatDau`), `HoaDon` tháng/năm, `ChiSoDienNuoc` ≥ 0 và tháng/năm, `DiemRenLuyen` 0-100, định dạng email/SĐT/MSSV/tên đăng nhập, `VaiTro IN ('Admin','Officer','Student','User')`; filtered unique index: `IX_SinhVien_Email_Unique`, `IX_TaiKhoan_Email_Unique`, `IX_TaiKhoan_MaSinhVien_Unique`. Tiền dùng `DECIMAL(18,2)`. Không có `ON DELETE CASCADE` (xóa mềm hoàn toàn).

### 4.2 Danh sách SP theo file (142 SP; tiền tố `sp_` lược bỏ ở danh sách tên)

- **04_SP_ToaNha_Phong_Giuong.sql** (21): `ToaNha_GetAll/GetById/Create/Update/Delete/Insert` (CRUD tòa nhà, Insert là alias); `Phong_GetAll/GetById/Create/Update/Delete/Insert` (CRUD phòng); `Phong_GetAvailable` (phòng trạng thái Trống); `Phong_GetCurrentBySinhVien` (phòng đang ở của SV); `Phong_GetEmpty` (phòng trống kèm số giường trống); `Giuong_GetAll/GetById/Create/Update/Delete/Insert` (CRUD giường).
- **05_SP_SinhVien_TaiKhoan.sql** (17): `SinhVien_GetAll/GetById/Create/Update/Delete/Insert` (CRUD, Create tự tạo tài khoản MSSV), `SinhVien_GetByTaiKhoan`, `SinhVien_GetByPhong`, `SinhVien_UpdateProfile` (SV tự sửa hồ sơ); `TaiKhoan_GetAll/GetById/Create/Update/Delete/Insert`, `TaiKhoan_ChangePassword`, `TaiKhoan_GetByTenDangNhap` (lấy cả hash để đăng nhập).
- **06_SP_HopDong.sql** (10): `HopDong_GetAll/GetById/Create/Update/Delete/Insert`, `HopDong_GetBySinhVien`, `HopDong_GetCurrentBySinhVien` (HĐ hiệu lực theo ngày), `HopDong_Extend` (gia hạn theo tháng), `HopDong_Confirm` (Chờ duyệt → Có hiệu lực, cập nhật giường/phòng/MaPhong).
- **07_SP_HoaDon_BienLaiThu_ChiTiet.sql** (20): `HoaDon_GetAll/GetById/Create/Update/Delete/Insert/GetBySinhVien`; `BienLaiThu_GetAll/GetById/Create/Update/Delete/Insert/GetBySinhVien` (Create cập nhật trạng thái hóa đơn); `ChiTietHoaDon_GetAll/GetById/Create/Update/Delete/GetByHoaDon`.
- **08_SP_MucPhi_CauHinhPhi_BacGia.sql** (22): `CauHinhPhi_GetAll/GetById/GetByLoai/Create/Update/Delete/Insert`; `MucPhi_GetAll/GetById/Create/Update/Delete/GetByLoaiPhi/GetByType/Insert`; `BacGia_GetAll/GetById/Create/Update/Delete/GetByLoaiPhi/Insert`.
- **09_SP_ChiSoDienNuoc.sql** (8): `ChiSoDienNuoc_GetAll/GetById/Create/Update/Delete/GetByPhong/GetByThangNam/Insert`.
- **10_SP_DonDangKy_YeuCauChuyenPhong.sql** (14): `DonDangKy_GetAll/GetById/Create/Update/Delete/GetBySinhVien/Insert` (Update khi "Đã duyệt" tự tạo HĐ chờ duyệt); `YeuCauChuyenPhong_GetAll/GetById/Create/Update/Delete/GetBySinhVien/Insert` (Update khi "Đã duyệt" tự chuyển giường và thông báo).
- **11_SP_KyLuat_DiemRenLuyen.sql** (15): `KyLuat_GetAll/GetById/Create/Update/Delete/GetBySinhVien/Insert` (Create trừ điểm, tạo hóa đơn phạt, thông báo); `DiemRenLuyen_GetAll/GetById/Create/Update/Delete/GetBySinhVien/GetBySinhVienAndMonth/Insert`.
- **12_SP_ThongBaoQuaHan.sql** (6): `ThongBaoQuaHan_GetAll/GetById/Insert/Update/Delete/GetBySinhVien`.
- **13_SP_BusinessLogic.sql** (9): `TinhTienDien`, `TinhTienNuoc` (tiền theo bậc giá), `TaoHoaDonHangThang` (sinh hóa đơn tháng cho SV có phòng), `HoaDon_GenerateMonthly` (alias), `BaoCaoTyLeLapDay`, `BaoCaoDoanhThu`, `BaoCaoCongNo`, `BaoCaoDienNuoc`, `BaoCaoKyLuat`.

Không có SP cho: đăng nhập sai/khóa tài khoản, chuyển hóa đơn Quá hạn, HĐ hết hạn, hủy HĐ.

### 4.3 Thứ tự chạy đúng để dựng DB từ đầu

Cách 1 (một file): chạy `CSDL.sql` (tự `CREATE DATABASE`) — không khuyến nghị vì lệch module (mục 3).
Cách 2 (khuyến nghị, theo module):
0. Tạo database `QuanLyKyTucXa` thủ công (`00_Master.sql` không tạo; xem DB-26).
1. `sqlcmd -S <server> -E -i 00_Master.sql` chạy từ thư mục `Database/` (hoặc chạy lần lượt): `01_Tables.sql` → `02_Constraints.sql` → `03_Indexes.sql` → `StoredProcedures/04…13` (thứ tự số) → `SeedData/14_SeedData_Admin.sql` → `15_SeedData_Officer.sql` → `16_SeedData_Student.sql` → `17_SeedData_Sample.sql`.
2. Thứ tự này đúng về phụ thuộc: bảng trước ràng buộc/chỉ mục; SP dùng `CREATE OR ALTER`/name resolution trì hoãn nên thứ tự 04-13 không quan trọng; seed 16 cần `SinhVien` (17 cần Phong/Giuong tạo trong chính file 17); `02` phải chạy trước seed để các CHECK (MSSV ≥ 5 ký tự, SĐT, email) kiểm tra dữ liệu mẫu.

### 4.4 Tài khoản seed (mật khẩu đều lưu dạng BCrypt hash; mật khẩu thật nằm lộ trong comment/`GhiChu`/`PRINT` tại file:dòng ở DB-09, không chép lại ở đây)

| Tên đăng nhập | Vai trò | Nguồn | Ghi chú |
|---------------|---------|-------|---------|
| `admin` | Admin | 14_SeedData_Admin.sql:13-25, 45-77 | Đồng thời có dòng ở `AdminDefault`; mỗi lần chạy lại bị ghi đè mật khẩu |
| `officer` | Officer | 15_SeedData_Officer.sql:13-77 | Có dòng ở `OfficerDefault`; ghi đè mật khẩu mỗi lần chạy |
| `officer2` … `officer10` | Officer | 15_SeedData_Officer.sql:86-183 | Cùng một hash với `officer` |
| `student` | Student, `MaSinhVien=1` (SV001) | 16_SeedData_Student.sql:68-85 | Ghi đè mật khẩu mỗi lần chạy |
| MSSV của sinh viên 2-60 (ví dụ `SV002`…) | Student | 17_SeedData_Sample.sql:1712-1738 | 59 tài khoản cùng một hash mặc định |

Không có tài khoản nào lưu plaintext trong seed; plaintext chỉ xuất hiện khi `sp_SinhVien_Create` tạo tài khoản mới (mật khẩu = MSSV, 05:117) và được C# nâng cấp lên BCrypt khi đăng nhập lần đầu (KTX-Admin/.../AuthController.cs:64-78) — cần xử lý như DB-08.
