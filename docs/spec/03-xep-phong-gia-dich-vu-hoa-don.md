# Đặc tả thay đổi: Xếp phòng, giá thuê, dịch vụ & hóa đơn

Phạm vi: **Duyệt xếp phòng**, **Giá thuê**, danh mục **Dịch vụ**, **Biểu giá** điện nước, **Hợp đồng**, tính tiền, **Hóa đơn**, **Biên lai**, cọc, quyết toán, nhật ký kiểm toán. Đầu vào là một hồ sơ khách ở trạng thái `DaXacMinh` (định danh và tự đăng ký nằm ở [02-dinh-danh-dang-ky-khach.md](02-dinh-danh-dang-ky-khach.md)). Danh sách file phải sửa và kế hoạch migrate thuộc đặc tả "tác động mã nguồn".

Thuật ngữ theo [GLOSSARY.md](../../GLOSSARY.md): Khách thuê, Nhân viên, Quản trị viên, Duyệt xếp phòng, Giá thuê, Dịch vụ, Hợp đồng, Hóa đơn, Biên lai, Chỉ số điện nước, Biểu giá, Bậc giá. Trong văn xuôi dùng "nhân viên" và "quản trị viên"; `Officer`, `Admin`, `Tenant` chỉ xuất hiện khi nói về giá trị vai trò trong mã, JWT, bảng API.

Quy ước tham chiếu: đường dẫn tính từ gốc dự án (ví dụ `Database/StoredProcedures/13_SP_BusinessLogic.sql:127`). Báo cáo rà soát liên quan: [01-database.md](../audit/01-database.md), [02-admin-core-finance.md](../audit/02-admin-core-finance.md). Phần "Hiện trạng" chỉ nêu điều đã đọc trực tiếp trong mã; điều lấy từ báo cáo rà soát được ghi rõ nguồn.

Chỉ đọc mã khi viết tài liệu này. DDL/SP là bản phác thảo, chưa chạy trên SQL Server.

---

## 1. Tóm tắt & quyết định chính

### 1.1 Quyết định đã chốt bởi chủ dự án

| # | Quyết định | Hệ quả thiết kế |
|---|-----------|-----------------|
| C1 | **Nhiều loại Biểu giá** cho điện và nước; mỗi phòng có thể dùng một Biểu giá khác nhau. Ví dụ "miễn 400 số": bậc 1 đến 400 giá 0 đồng, từ 401 trở đi mới tính tiền. | `BieuGia` + `BieuGiaBac` + `GanBieuGia` (mục 4.4, 4.5, 7.3). Bỏ bảng `BacGia` dùng chung toàn hệ thống. |
| C2 | **Hạn mức theo phòng**: Bậc giá áp cho **tổng tiêu thụ cả phòng** theo đồng hồ phòng. Phòng 4 người "miễn 400 số" nghĩa là cả phòng dùng chung 400 số. Sau đó tiền của phòng mới được chia cho từng người theo ngày ở. | Mục 5.4. Không nhân ngưỡng bậc theo số người. Để phòng đông có ngưỡng rộng hơn, chủ tạo Biểu giá riêng (có tính năng nhân bản ×hệ số). |
| C3 | **Đổi Biểu giá giữa kỳ chỉ có hiệu lực từ kỳ sau.** Kỳ hiện tại vẫn tính trọn theo Biểu giá cũ, không chia theo ngày. | Ngày hiệu lực của việc gán luôn là ngày 1 của tháng sau; hóa đơn lấy Biểu giá có hiệu lực **tại ngày đầu kỳ** (mục 4.5). |
| C4 | **Chuyển phòng giữa tháng**: cả tháng đó tính theo Biểu giá của **phòng cũ**; từ tháng sau mới nhận Biểu giá phòng mới. | Cột `NgayTinhTienTu/Den` trên Hợp đồng; khách là thành viên phòng cũ cả kỳ khi chia điện nước (mục 5.8, ví dụ 5.9d). |
| P1 | **Chưa chốt**: tiền thuê chỗ ở trong tháng chuyển phòng (giá phòng cũ cả tháng, hay chia theo ngày). | Mục 12, câu Q20. Khuyến nghị: giá cũ cả tháng. |

### 1.2 Quyết định thiết kế của bản đặc tả

| # | Quyết định | Lý do ngắn |
|---|-----------|-----------|
| D1 | Đơn vị thuê mặc định là **giường**. Một Hợp đồng = một khách = một giường. Thuê nguyên phòng/gia đình để giai đoạn 3 (bảng `HopDongGiuong`); cột `SoNguoiO` đã có sẵn để công thức chia không phải đổi. | Seed hiện tại đã tính giá theo giường (`Database/SeedData/17_SeedData_Sample.sql:77-80` giá phòng 4 người 500.000, trùng `HopDong.GiaPhong` ở `:569-570`). |
| D2 | **Không tạo bảng đề xuất riêng.** Duyệt xếp phòng chính là `HopDong` ở các trạng thái trước khi hiệu lực, kèm `HopDongLichSu` ghi từng bước. Nguyện vọng của khách là `DonDangKy` được mở rộng. | Giữ FE/SP hiện có; một nguồn sự thật. |
| D3 | Giá có ba lớp: **giá niêm yết** của phòng (`BangGiaPhong`, có lịch sử) → **Giá thuê** chốt riêng cho khách (`HopDong.GiaPhong`, kèm `GiaNiemYet`, `SoTienGiam`, `LyDoGiam`, người duyệt) → giá Dịch vụ (Biểu giá, tùy chọn giá chốt theo từng Dịch vụ cố định của khách). `Phong.GiaPhong` và `MucPhi` bị bỏ khỏi luồng tính tiền. | Hiện giá phòng trong hóa đơn lấy từ `MucPhi` ngẫu nhiên (TT-05). |
| D4 | Nhân viên tự giảm tối đa **10%** giá niêm yết (cấu hình). Giảm sâu hơn, thấp hơn `GiaSan`, giảm cọc hoặc giảm giá Dịch vụ quá ngưỡng thì Hợp đồng vào `ChoAdminDuyet`. | Chặn nhân viên tự đặt giá tùy ý như hiện nay (`KTX-Admin/KTX-Admin/Controllers/ContractsController.cs:96-109`). |
| D5 | **Giữ chỗ có hạn** ngay khi gửi đề xuất. Bất biến chống cấp trùng nằm ở DB: `UNIQUE INDEX (MaGiuong) WHERE DangGiuGiuong = 1`, kèm SP khóa `UPDLOCK, HOLDLOCK` trên dòng `Giuong`. | `Database/02_Constraints.sql` hiện không có ràng buộc nào chống trùng giường (DB-04). |
| D6 | Tiền điện/nước tính **một lần cho cả phòng** bằng Biểu giá gán cho phòng (C2), rồi chia cho từng Hợp đồng theo **người-ngày**, làm tròn bằng "phần dư lớn nhất" để tổng khớp từng đồng. | Sửa lỗi nhân tiền phòng theo đầu người (TT-01). |
| D7 | Bậc giá chỉ lưu **cận trên lũy kế** (`DenSo`, NULL = vô hạn, chỉ bậc cuối). Cận dưới của bậc là cận trên bậc trước (bậc 1 từ 0). Số đơn vị trong bậc = `DenSo - DenSo_bậc_trước`. | Sửa lỗi lệch 1 đơn vị (TT-04); không thể nhập bậc hở/chồng. |
| D8 | **Biểu giá bất biến sau khi được gán.** Đổi giá = nhân bản thành Biểu giá mới rồi gán lại với ngày hiệu lực. Lịch sử giá nằm ở bảng gán. | Hiện sửa `BacGia`/`MucPhi` làm đổi cách tính kỳ cũ (TT-16). |
| D9 | Hóa đơn có vòng đời `Nhap → ChuaThanhToan → MotPhan → DaThanhToan` hoặc `DaHuy`. **Đã phát hành thì khóa**, sửa bằng phiếu điều chỉnh giảm hoặc hóa đơn bổ sung. "Quá hạn" là trạng thái **tính toán** (view), không lưu. Trạng thái thanh toán luôn tính lại từ tổng Biên lai. | Hiện `sp_BienLaiThu_Update/Delete` không tính lại, `sp_HoaDon_Update` sửa tùy ý (TT-10, TT-11). |
| D10 | Hóa đơn phạt tách `LoaiHoaDon = 'PHAT'`; hóa đơn tháng duy nhất theo `(MaHopDong, Nam, Thang)`. | Sửa lỗi hóa đơn phạt chặn hóa đơn tháng (TT-07). |
| D11 | **Khóa sổ kỳ** (`KyThu`): sau khi khóa, không sửa chỉ số điện nước, không sinh/sửa hóa đơn tháng của kỳ đó. Chỉ quản trị viên mở lại, có lý do và nhật ký. | Yêu cầu khóa sổ. |
| D12 | Cọc là một hóa đơn loại `COC`, thu bằng Biên lai như mọi khoản khác. Khi trả phòng có **quyết toán** (`QuyetToan`): khấu trừ hóa đơn tồn, hóa đơn kỳ cuối, đền bù; hoàn qua `PhieuChi`. Cọc thuộc **chuỗi Hợp đồng** (`MaHopDongGoc`), không mất khi gia hạn đổi giá hay chuyển phòng. | Một cơ chế thu tiền, đủ vết kiểm toán. |
| D13 | Mọi thao tác tiền đi qua SP và ghi `NhatKyKiemToan` **trong cùng transaction**; Biên lai/hóa đơn không xóa mềm bằng `IsDeleted` mà hủy có lý do. | Mục 10. |
| D14 | Giá, số tiền, trạng thái, người thao tác do **server/SP quyết định**, không nhận từ body (hiện nhận: `ContractsController.cs:107-108`, `ReceiptsController.cs:135-157`). | Hệ thống ra Internet. |
| D15 | Mã trạng thái của bảng mới dùng **chuỗi ASCII** (`ChoAdminDuyet`, `CoHieuLuc`, `Nhap`, `DaHuy`...), nhất quán với đặc tả định danh (D2 ở [02-dinh-danh-dang-ky-khach.md](02-dinh-danh-dang-ky-khach.md)); FE ánh xạ sang nhãn tiếng Việt. Riêng `Giuong.TrangThai`/`Phong.TrangThai` giữ chuỗi cũ (`Trống`, `Đã có người`, `Đã đầy`) và thêm `Giữ chỗ`, `Còn chỗ` để không vỡ FE hiện tại. | Tránh lỗi collation trong filtered index và CHECK. |

### 1.3 Thuật ngữ bổ sung (ngoài GLOSSARY.md)

| Thuật ngữ | Nghĩa |
|-----------|-------|
| Kỳ thu | Một tháng dương lịch (`Thang`, `Nam`); `N_k` là số ngày của tháng. |
| Giá niêm yết | Giá công bố cho một giường theo phòng/loại phòng, đồng/giường/tháng. |
| Giữ chỗ | Hợp đồng đang giữ giường chưa hiệu lực (`DangGiuGiuong = 1`). |
| Ngày tính tiền | Khoảng `[NgayTinhTienTu, NgayTinhTienDen]` của Hợp đồng; mặc định bằng ngày bắt đầu/kết thúc, khác khi chuyển phòng giữa kỳ. |
| Người-ngày | `SoNguoiO × số ngày tính tiền trong kỳ`. |
| Chốt đồng hồ | Bản ghi kết quả tính điện/nước của một phòng trong một kỳ (`ChotDichVuDongHo`). |
| Phiếu điều chỉnh | Chứng từ giảm trừ một hóa đơn đã phát hành. |

### 1.4 Thứ tự triển khai đề xuất

| Giai đoạn | Nội dung |
|-----------|----------|
| P0 (chặn lỗi sai tiền, làm ngay dù chưa đổi nghiệp vụ) | UNIQUE giường/khách, SP tính điện nước theo phòng, Biên lai tính lại trạng thái, bỏ nhận giá từ client. |
| P1 | Biểu giá + gán, bảng giá phòng, luồng Duyệt xếp phòng (đề xuất, duyệt, xác nhận), cọc, hóa đơn tháng mới. |
| P2 | Kỳ thu/khóa sổ, phiếu điều chỉnh, phạt trễ, chuyển phòng, quyết toán, nhật ký kiểm toán đầy đủ. |
| P3 | Thanh toán online (webhook), thuê nguyên phòng/gia đình, chu kỳ thu theo quý. |

---

## 2. Hiện trạng & lỗi tính tiền (file:dòng)

### 2.1 Nguồn giá hiện tại

| Khoản | Đang lấy từ đâu | Bằng chứng |
|-------|-----------------|-----------|
| Giá phòng trên **hóa đơn tháng** | `MucPhi` với `LoaiPhi = N'Phí phòng'`, không lọc theo phòng/Hợp đồng. Seed có **hai** dòng (500.000 và 300.000). | `Database/StoredProcedures/13_SP_BusinessLogic.sql:148-150`, `:335-338`; `Database/SeedData/17_SeedData_Sample.sql:517-518` |
| Giá phòng trong **Hợp đồng** | Cột `HopDong.GiaPhong`, do người gọi truyền vào `sp_HopDong_Create`; hóa đơn không đọc cột này. | `Database/StoredProcedures/06_SP_HopDong.sql:89`, `:127-128`; `Database/01_Tables.sql:192` |
| Giá niêm yết | Cột `Phong.GiaPhong` (giá **một giường**, suy từ seed). Chỉ dùng khi duyệt đơn đăng ký tự tạo Hợp đồng. | `Database/01_Tables.sql:43`; `Database/StoredProcedures/10_SP_DonDangKy_YeuCauChuyenPhong.sql:181`, `:193`, `:200` |
| Phí Dịch vụ | `MucPhi` với `LoaiPhi = N'Dịch vụ'` (phí dịch vụ chung 50.000, phí bảo trì 20.000). **Không có đăng ký theo khách, không đi vào hóa đơn tháng.** Trang dịch vụ của sinh viên là danh sách cứng. | `Database/SeedData/17_SeedData_Sample.sql:519-521`; `Frontend-React/src/pages/student/Services.tsx:14`, `:26-60` |
| Điện, nước | Chênh lệch chỉ số trong `ChiSoDienNuoc` × `BacGia` (**một biểu duy nhất cho mọi phòng**, lọc theo `Loai`); `CauHinhPhi.MucToiThieu` là mức tối thiểu. | `13_SP_BusinessLogic.sql:170-258`, `:198-202`, `:267-271`; `Database/01_Tables.sql:166-179` |
| Hạn thanh toán | Cuối tháng của kỳ + 7 ngày. | `13_SP_BusinessLogic.sql:315` |
| Tạo hóa đơn tháng | `sp_TaoHoaDonHangThang` (alias `sp_HoaDon_GenerateMonthly`), gọi từ `POST /admin/api/bills/calculate-monthly`. | `13_SP_BusinessLogic.sql:112`, `:519-531`; `KTX-Admin/KTX-Admin/Controllers/BillsController.cs:250-281` |

### 2.2 Lỗi tính tiền và nghiệp vụ tiền đã kiểm chứng trong mã

| ID | Mức | Vị trí | Mô tả (đã đối chiếu mã) | Hệ quả |
|----|-----|--------|--------------------------|--------|
| TT-01 | Nghiêm trọng | `13:127-132`, `:170-177`, `:239-246`, `:303` | Con trỏ chạy theo từng **sinh viên**; với mỗi người đọc chỉ số của **phòng** và tính toàn bộ tiêu thụ phòng vào hóa đơn người đó. | Phòng 4 người bị thu gấp 4 lần điện/nước (ví dụ mục 5.9a: 2.200.000 đ thay vì 550.000 đ với cùng Biểu giá). |
| TT-02 | Nghiêm trọng | `13:154`, `:175-177`, `:243-246`, `:192`, `:261` | Thiếu bản ghi tháng trước thì mặc định `0`, nên tiêu thụ = cả chỉ số tích lũy. Thiếu bản ghi tháng hiện tại thì `0`, hiệu số âm bị bỏ qua mà không báo lỗi. | Tháng đầu thu cả số đồng hồ tích lũy; phòng thiếu chỉ số bị miễn tiền âm thầm. |
| TT-03 | Cao | `13:188-189`, `:257-258` | Mức tối thiểu `CauHinhPhi.MucToiThieu` áp cả khi phòng **không có chỉ số**. | Có thể thu điện/nước cho phòng không có dữ liệu (seed đặt 0 nên chưa lộ: `17:529-533`). |
| TT-04 | Cao | `13:44-45`, `:92-93`, `:213-214`, `:282-283`; seed `17:543-554` | Số đơn vị mỗi bậc = `DenSo - TuSo + 1`, nhưng seed bậc 1 là `0..50` (51 đơn vị) rồi `51..100`. SP bỏ qua khoảng hở giữa các bậc; bậc cuối phải đặt `999999`. Ba bản sao logic bậc. | Lệch 1 kWh/m3 ở bậc đầu; bảng bậc nhập sai không bị chặn. |
| TT-05 | Cao | `13:148-150`, `:335-338`, `17:517-518` | `SELECT @TongTienPhong = GiaTien FROM MucPhi WHERE LoaiPhi = N'Phí phòng'` trả 2 dòng, gán dòng cuối; `INSERT ... SELECT` chèn cả 2 dòng chi tiết trong khi `TongTien` chỉ cộng 1. Không đọc `HopDong.GiaPhong`. | Mọi người cùng một mức, chi tiết không khớp tổng. |
| TT-06 | Cao | `13:343-350`, `:317-318`; `Database/01_Tables.sql:373` | Dòng chi tiết điện/nước lưu `DonGia = 0`; `ChiTietHoaDon.SoLuong` là `INT`; `INSERT HoaDon` không ghi `MaHopDong`. | Không đối soát được dòng; không truy ngược về Hợp đồng. |
| TT-07 | Cao | `13:305-312`; `docs/audit/01-database.md` DB-06 (phía `sp_KyLuat_Create`) | Kiểm tra "đã có hóa đơn" theo `(MaSinhVien, Thang, Nam)`. Hóa đơn phạt kỷ luật được tạo cùng `(Thang, Nam)`. | Khách bị phạt trong tháng thì **không bao giờ** có hóa đơn tháng. |
| TT-08 | Trung bình | `13:315` | Hạn = cuối tháng của kỳ + 7 ngày, không phụ thuộc ngày phát hành. | Chạy tạo hóa đơn sau mùng 7 tháng sau thì hóa đơn sinh ra đã quá hạn. |
| TT-09 | Cao | `13:127`, `:127-358` | Không transaction; con trỏ mặc định GLOBAL, không `TRY/CATCH`; không `sp_getapplock`. | Lỗi giữa chừng để lại một nửa số hóa đơn; chạy đồng thời tạo trùng. |
| TT-10 | Cao | `Database/StoredProcedures/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:264-324`, `:327-349`, `:353-364`; `KTX-Admin/KTX-Admin/Controllers/ReceiptsController.cs:160-175` | `sp_BienLaiThu_Create` không kiểm `SoTienThu > 0`, không chặn thu quá, không khóa (`:292`); nhánh chưa đủ tiền chỉ cập nhật ngày (`:313-320`) nên **không có trạng thái "một phần"**. `sp_BienLaiThu_Update` cho đổi cả `MaHoaDon` (`:339-341`) và không tính lại hóa đơn; `Delete` cũng không. | Hóa đơn vẫn "Đã thanh toán" sau khi xóa Biên lai; chuyển được Biên lai sang hóa đơn khác. |
| TT-11 | Cao | `07:108-155`, `:471-487` | `sp_HoaDon_Update` ghi tự do `TongTien`, `TrangThai`, `Thang`, `Nam`, `MaSinhVien`; `sp_HoaDon_Delete` xóa mềm cả hóa đơn đã thu; `sp_ChiTietHoaDon_Create` nhận `ThanhTien` từ client và không cập nhật `HoaDon.TongTien`. | Hóa đơn đã phát hành sửa được bằng một request. |
| TT-12 | Cao | `06_SP_HopDong.sql:84-131`; `ContractsController.cs:11`, `:96-120`; `Database/02_Constraints.sql:122-126` | Hợp đồng nhận `GiaPhong` và `TrangThai` từ client; nhân viên có quyền `POST /api/contracts`. `CK_HopDong_GiaPhong` chỉ chặn `< 0` nên giá `0` hợp lệ. | Nhân viên tạo Hợp đồng giá 0 đồng, trạng thái "Có hiệu lực", bỏ qua `sp_HopDong_Confirm`. |
| TT-13 | Nghiêm trọng | `06:97-113`, `:421-452`; `01_Tables.sql:186-202`; `02_Constraints.sql` (không có UNIQUE) | Kiểm tra giường "Trống" rồi mới `INSERT`, không khóa, không đánh dấu giữ chỗ; `BEGIN TRAN` của Confirm đứng **sau** bước kiểm tra. | Hai Hợp đồng cùng giường (DB-04). |
| TT-14 | Cao | `10_SP_DonDangKy_YeuCauChuyenPhong.sql:131-132`, `:176-215`; `Frontend-React/src/pages/admin/Registrations.tsx:100-108` | Duyệt đơn tự tạo Hợp đồng: ngày bắt đầu `GETDATE()`, 6 tháng cứng, giá `Phong.GiaPhong`, chọn phòng rẻ nhất (`:200`) nếu không có phòng đề xuất; nếu không có giường vẫn `COMMIT` và đơn đã "Đã duyệt" (DB-14). FE chỉ gọi `PUT trangThai='Đã duyệt'`. | Nhân viên không quyết định phòng/giá/Dịch vụ; hệ thống tự chọn. |
| TT-15 | Cao | `KTX-Admin/KTX-Admin/Services/OverdueBillService.cs` (truy vấn `TrangThai = N'Chưa thanh toán'`, chỉ chèn `ThongBaoQuaHan`) | Không SP/job nào đổi `HoaDon.TrangThai` sang "Quá hạn" (DB-16); job chỉ tạo thông báo, bỏ qua hóa đơn "một phần" (vì không tồn tại). | Trạng thái quá hạn không bao giờ có trong DB. |
| TT-16 | Cao | `01_Tables.sql:129-142`, `:149-159`, `:166-179`; `KTX-Admin/.../FeesController.cs:11`, `PriceTiersController.cs:11` | `MucPhi`, `CauHinhPhi`, `BacGia` không có ngày hiệu lực, không UNIQUE `(Loai, ThuTu)`; nhân viên (`Admin,Officer`) cùng được sửa `MucPhi` và `BacGia` (chỉ `CauHinhPhiController.cs:11` giới hạn `Admin`). | Sửa giá làm đổi kỳ cũ khi tính lại; nhân viên sửa được bảng giá. |
| TT-17 | Trung bình | `13:444-445`; DB-15 | `sp_BaoCaoCongNo` lọc `Thang <= @Thang AND Nam <= @Nam`, chỉ lấy "Chưa thanh toán", cộng `TongTien` không trừ Biên lai. | Công nợ báo cáo sai. |
| TT-18 | Trung bình | `04_SP_ToaNha_Phong_Giuong.sql:240-258` (lọc `Phong.TrangThai = N'Trống'` ở `:256`) | Phòng đã có người nhưng còn giường bị coi là không khả dụng (DB-11). | Sơ đồ chọn phòng thiếu phòng còn chỗ. |
| TT-19 | Thấp | `01_Tables.sql:209-229`, `:236-251` | `HoaDon`/`BienLaiThu` không có `RowVersion`, không số Biên lai, không trường hủy/lý do, không khóa phát hành. | Không đủ làm chứng từ. |
| TT-20 | Cao | `13:198-202`, `:267-271`; `01_Tables.sql:166-179` | Biểu bậc giá điện/nước là **một bảng phẳng dùng chung toàn hệ thống** (`BacGia` chỉ có `Loai`, `ThuTu`), không gán được cho từng phòng. | Không thể có phòng miễn 400 số, phòng khoán, phòng đơn giá riêng. |

Các lỗi cấp trùng giường (DB-01, DB-04) và trạng thái phòng (DB-11) được xử lý ở mục 3 và 7. Phần đúng đáng giữ: `sp_BienLaiThu_Create` đã tính tổng đã thu thay vì cộng dồn (`07:297-311`); cột tiền dùng `DECIMAL(18,2)`; `sp_HopDong_Confirm` đã bọc transaction cho các `UPDATE` (`06:452-503`).

---

## 3. Duyệt xếp phòng & vòng đời Hợp đồng

### 3.1 Dữ liệu của một quyết định Duyệt xếp phòng

Lưu trong `HopDong` (cột mới ở mục 7) và các bảng con:

| Nhóm | Trường | Ghi chú |
|------|--------|---------|
| Đối tượng | `MaKhach`, `MaGiuong` (suy ra phòng/tòa), `SoNguoiO` (=1 ở P1) | Kiểm giới tính phòng (`Phong.GioiTinhQuyDinh`) so với `KhachThue.GioiTinh`. |
| Thời gian | `NgayBatDau`, `NgayKetThuc` (cả hai ngày đều tính tiền), `DonViTinhGia` (`THANG`/`NGAY`) | Khách ngắn ngày dùng giá ngày. |
| Giá thuê | `GiaNiemYet` (chụp từ `BangGiaPhong` tại ngày đề xuất), `GiaPhong` = Giá thuê, `SoTienGiam = GiaNiemYet - GiaPhong`, `LyDoGiam`, `NguoiDuyetGia`, `NgayDuyetGia` | `SoTienGiam < 0` là phụ thu, cần lý do. |
| Cọc | `TienCoc` (mặc định `SoThangCoc × GiaPhong`) | Giảm cọc cần quản trị viên duyệt. |
| Kỳ thanh toán | Mỗi tháng, trả sau (giữ hành vi hiện tại `13:315`); `HanThanhToan = ngày phát hành + HAN_THANH_TOAN_NGAY` | Chu kỳ quý để P3 (Q8). |
| Dịch vụ | Các dòng `HopDongDichVu` (Dịch vụ, số lượng, từ ngày, giá chốt nếu có). Điện, nước tính theo Biểu giá **gán cho phòng** nên chỉ hiển thị (không có dòng riêng cho từng khách). | Dịch vụ bắt buộc/tự gắn được thêm tự động. |
| Biểu giá điện nước | Không lưu ở Hợp đồng (C1, Q21). Màn hình duyệt chỉ **hiển thị** Biểu giá điện/nước đang gán cho phòng và bản chụp được ghi vào `HopDongLichSu.Snapshot`. | Tránh khách cùng phòng chịu hai Biểu giá cho một đồng hồ. |
| Giữ chỗ | `HanGiuCho`, `DangGiuGiuong` | Hết hạn thì tự nhả. |
| Xác nhận | `KhachXacNhanLuc`, `KhachXacNhanIP`, `KhachXacNhanHash` | Hash SHA-256 của bản chụp điều khoản (JSON chuẩn hóa của Hợp đồng + Dịch vụ + Biểu giá điện nước). |
| Bản chụp khách | `ThongTinKhachChup` (JSON họ tên, số CCCD đầy đủ, địa chỉ thường trú tại thời điểm ký), đọc qua `sp_KhachThue_LayDinhDanhDayDu` để có nhật ký | Yêu cầu ở mục 10.2 của đặc tả định danh; Hợp đồng đã in không đổi khi hồ sơ được sửa. |
| Chuỗi Hợp đồng | `MaHopDongTruoc`, `MaHopDongGoc`, `LyDoTao` (`MOI`, `GIA_HAN`, `CHUYEN_PHONG`) | Cọc và quyết toán theo chuỗi. |
| Ngày tính tiền | `NgayTinhTienTu`, `NgayTinhTienDen` | Mặc định `NgayBatDau`, `NgayKetThuc`/`NgayTraPhong`; chuyển phòng giữa kỳ đặt khác (mục 5.8). |
| Nguồn gốc | `MaDonDangKy` (nguyện vọng của khách) | `DonDangKy` được giữ làm "nguyện vọng thuê", không còn tự tạo Hợp đồng. |

**Nguyện vọng thuê** (đặc tả định danh bàn giao cho bên này, mục 10.3): khách `DaXacMinh` gửi loại phòng, thời gian dự kiến, Dịch vụ muốn dùng, ghi chú. Giữ bảng `DonDangKy`, đổi `MaSinhVien` thành `MaKhach`, thêm `LoaiPhongMongMuon`, `NgayVaoDuKien`, `ThoiHanThang`, và bảng con `DonDangKyDichVu`; trạng thái ASCII `Moi`, `DangXuLy`, `DaXepPhong`, `TuChoi`, `KhachHuy`; mỗi khách tối đa một đơn đang mở (unique lọc). Nhân viên bấm "Xếp phòng" trên đơn để mở màn hình mục 9.1 với dữ liệu điền sẵn.

### 3.2 Trạng thái Hợp đồng

| `HopDong.TrangThai` | Giữ giường | Mô tả |
|---------------------|-----------|-------|
| `ChoAdminDuyet` | Có | Nhân viên đã gửi đề xuất nhưng giá/cọc/Dịch vụ vượt ngưỡng. |
| `ChoKhachXacNhan` | Có | Đề xuất hợp lệ, đã gửi khách; `HanGiuCho` = bây giờ + `GIU_CHO_KHACH_GIO` (72 giờ). |
| `ChoDatCoc` | Có | Khách đã xác nhận; hóa đơn `COC` đã phát hành; `HanGiuCho` = + `HAN_DAT_COC_GIO` (72 giờ). |
| `CoHieuLuc` | Có | Đã đủ cọc. Giường "Đã có người". Khách chuyển `DangO` khi nhân viên làm thủ tục nhận phòng (xác minh thẻ gốc mức 2, mục 3.4 bước 7). |
| `ChoQuyetToan` | Không | Đã trả phòng/hết hạn/chấm dứt, giường đã nhả, còn quyết toán cọc. |
| `DaThanhLy` | Không | Đã quyết toán xong. |
| `DaThayThe` | Không | Bị Hợp đồng kế tiếp thay (gia hạn đổi giá, chuyển phòng). Vẫn được tính tiền đến `NgayTinhTienDen`. |
| `AdminTuChoi`, `KhachTuChoi`, `HetHanGiuCho`, `DaHuy` | Không | Kết thúc không vào ở. |

Ánh xạ khi migrate: `Chờ duyệt` → `ChoKhachXacNhan`; `Có hiệu lực` → `CoHieuLuc`; `Đã hết hạn` → `DaThanhLy` (hoặc `ChoQuyetToan` nếu còn cọc chưa xử lý). Hợp đồng được tính tiền khi đã từng `CoHieuLuc` (gồm `ChoQuyetToan`, `DaThanhLy`, `DaThayThe`).

### 3.3 Sơ đồ trạng thái

```mermaid
stateDiagram-v2
    [*] --> ChoAdmin : Nhân viên gửi đề xuất, vượt ngưỡng
    [*] --> ChoKhach : Nhân viên gửi đề xuất, trong ngưỡng
    ChoAdmin --> ChoKhach : Quản trị viên duyệt
    ChoAdmin --> AdminTuChoi : Quản trị viên từ chối
    ChoAdmin --> HetHan : quá HanGiuCho
    ChoKhach --> ChoCoc : Khách xác nhận (phát hành hóa đơn cọc)
    ChoKhach --> KhachTuChoi : Khách từ chối
    ChoKhach --> HetHan : quá HanGiuCho
    ChoCoc --> CoHieuLuc : thu đủ cọc (Biên lai)
    ChoCoc --> HetHan : quá hạn đặt cọc
    ChoCoc --> DaHuy : nhân viên hủy
    CoHieuLuc --> CoHieuLuc : gia hạn cùng giá, đổi Dịch vụ
    CoHieuLuc --> DaThayThe : gia hạn đổi giá, chuyển phòng (Hợp đồng kế tiếp)
    CoHieuLuc --> ChoQuyetToan : trả phòng, hết hạn, chấm dứt
    ChoQuyetToan --> DaThanhLy : quyết toán xong
    HetHan --> [*]
    AdminTuChoi --> [*]
    KhachTuChoi --> [*]
    DaHuy --> [*]
    DaThanhLy --> [*]
    DaThayThe --> [*]

    state "ChoAdminDuyet" as ChoAdmin
    state "ChoKhachXacNhan" as ChoKhach
    state "ChoDatCoc" as ChoCoc
    state "CoHieuLuc" as CoHieuLuc
    state "ChoQuyetToan" as ChoQuyetToan
    state "DaThanhLy" as DaThanhLy
    state "HetHanGiuCho" as HetHan
    state "AdminTuChoi" as AdminTuChoi
    state "KhachTuChoi" as KhachTuChoi
    state "DaHuy" as DaHuy
    state "DaThayThe" as DaThayThe
```

Liên hệ trạng thái khách (`KhachThue.TrangThaiHoSo`, theo đặc tả định danh): khách `DaXacMinh` có Hợp đồng giữ chỗ vẫn là `DaXacMinh`. Khi Hợp đồng `CoHieuLuc` **và** nhân viên đã xác minh thẻ gốc (mức 2) lúc nhận phòng, SP gọi `sp_KhachThue_ChuyenDangO(@MaKhach, @MaHopDong, @NguoiThucHien)` (`CK_KhachThue_DangO` chặn `DangO` khi chưa đạt mức 2). Hợp đồng sang `HetHanGiuCho`, `*TuChoi` hoặc `DaHuy` thì khách vẫn `DaXacMinh`. Hợp đồng sang `ChoQuyetToan` và khách không còn Hợp đồng giữ giường khác thì gọi `sp_KhachThue_ChuyenTraPhong`; khách muốn thuê lại phải tái xác minh `DaTraPhong → DaXacMinh` (theo đặc tả định danh mục 5.4).

### 3.4 Quy trình

1. Khách `DaXacMinh` gửi nguyện vọng thuê (`DonDangKy`). Nhân viên cũng có thể mở xếp phòng trực tiếp không cần đơn.
2. Nhân viên mở màn hình xếp phòng (mục 9.1): chọn giường trên sơ đồ, xem giá niêm yết, nhập Giá thuê/lý do, cọc, Dịch vụ; **xem trước hóa đơn tháng đầu** (`sp_XepPhong_XemTruoc`, không ghi DB).
3. Gửi đề xuất (`sp_XepPhong_DeXuat`): trong **một transaction**, khóa dòng `Giuong`, kiểm tra, ghi Hợp đồng + `HopDongDichVu` + `HopDongLichSu` + nhật ký, đặt `DangGiuGiuong = 1`. Trạng thái đầu là `ChoAdminDuyet` nếu có điều kiện cần duyệt (3.5), ngược lại `ChoKhachXacNhan` và khách nhận thông báo.
4. Quản trị viên duyệt hoặc từ chối (`sp_XepPhong_AdminDuyet`) kèm lý do; duyệt xong đặt lại `HanGiuCho`.
5. Khách đăng nhập, xem đúng nội dung đã chụp (Giá thuê, Dịch vụ, Biểu giá điện nước, cọc, điều khoản), bấm xác nhận (`sp_XepPhong_KhachXacNhan`); hệ thống ghi IP, hash điều khoản, thời điểm; phát hành hóa đơn cọc. Tùy chọn mã OTP khi xác nhận (Q10).
6. Khách thanh toán cọc (tại quầy hoặc online). `sp_BienLaiThu_Create` thấy hóa đơn `COC` đủ tiền thì gọi `sp_HopDong_KichHoat`: Hợp đồng `CoHieuLuc`, `Giuong.TrangThai = 'Đã có người'`, tính lại trạng thái phòng, đồng bộ `KhachThue/MaPhong` nếu còn dùng.
7. **Nhận phòng** (`POST /admin/api/contracts/{id}/check-in`): nhân viên đối chiếu thẻ gốc (mức 2, thuộc đặc tả định danh), ghi `NgayNhanPhong`, gọi `sp_KhachThue_ChuyenDangO` và `sp_KhaiBaoCuTru_TaoTuHopDong`. Tiền thuê tính từ `NgayTinhTienTu` (mặc định `NgayBatDau`) dù nhận phòng muộn hơn (Q7).
8. Job hằng giờ (`sp_XepPhong_NhaGiuChoHetHan`) và kiểm tra "lười" ở đầu `sp_XepPhong_DeXuat` đặt Hợp đồng quá hạn về `HetHanGiuCho`, hạ `DangGiuGiuong`, nhả giường, hủy hóa đơn cọc chưa thu, thông báo cho khách và nhân viên.

### 3.5 Khi nào cần quản trị viên duyệt

Tham số trong `CauHinhHeThong` (mặc định trong ngoặc):

| Điều kiện | Cần quản trị viên |
|-----------|-------------------|
| `GiaPhong < GiaNiemYet × (1 - GIAM_TOI_DA_OFFICER_PCT/100)` (10%) | Có |
| `GiaPhong < GiaSan` của giá niêm yết | Có (quản trị viên được phép, bắt buộc `LyDoGiam`) |
| `TienCoc < SoThangCoc × GiaPhong` | Có |
| Giá chốt Dịch vụ thấp hơn Biểu giá quá ngưỡng, hoặc miễn Dịch vụ bắt buộc | Có |
| Thời hạn dài hơn `HOP_DONG_TOI_DA_THANG` (12) hoặc ngắn hơn `HOP_DONG_TOI_THIEU_NGAY` (1) | Có |
| Phụ thu (`GiaPhong > GiaNiemYet`) | Không, nhưng bắt buộc `LyDoGiam` và khách thấy rõ ở bước xác nhận |
| Đề xuất do chính quản trị viên lập | Tự duyệt, vẫn ghi `HopDongLichSu` và nhật ký |

### 3.6 Bất biến cấp trùng giường (ràng buộc + khóa)

1. **Ràng buộc DB** (hàng rào cuối cùng):
   ```sql
   CREATE UNIQUE INDEX UX_HopDong_Giuong_Giu ON HopDong(MaGiuong) WHERE DangGiuGiuong = 1;
   CREATE UNIQUE INDEX UX_HopDong_Khach_Giu  ON HopDong(MaKhach)  WHERE DangGiuGiuong = 1;
   ```
   Dùng cột cờ `DangGiuGiuong` thay vì lọc theo chuỗi trạng thái trong `WHERE`; cột này chỉ do SP `sp_HopDong_DatTrangThai` ghi, kèm `CK_HD_Giu` giữ hai cột đồng bộ. Lưu ý: bảng có filtered index cần `SET QUOTED_IDENTIFIER ON` và `ANSI_NULLS ON` khi `INSERT/UPDATE`; `Microsoft.Data.SqlClient` mặc định đã bật, còn script SQL Agent/`sqlcmd` cần `-I`.
2. **Khóa trong SP**: `SELECT ... FROM Giuong WITH (UPDLOCK, HOLDLOCK) WHERE MaGiuong = @g` ở đầu transaction để tuần tự hóa đề xuất cùng một giường; chuyển lỗi UNIQUE (2601/2627) thành thông báo "Giường vừa được giữ bởi người khác".
3. **Hết hạn**: UNIQUE index không biết thời gian, nên SP luôn chạy bước "nhả giữ chỗ quá hạn của giường này" trước khi kiểm tra; job hằng giờ dọn phần còn sót.
4. **Chồng ngày**: P1 không cho đặt trước nhiều đợt cho cùng giường. Đặt trước theo khoảng ngày cần kiểm chồng khoảng trong SP, để P2/P3.
5. **Trạng thái giường/phòng** không còn là nguồn sự thật: `sp_Giuong_DongBoTrangThai(@MaPhong)` tính lại `Giuong.TrangThai` (`Trống`, `Giữ chỗ`, `Đã có người`) và `Phong.TrangThai` (`Trống`, `Còn chỗ`, `Đã đầy`) từ Hợp đồng sau mọi chuyển trạng thái; `sp_Phong_GetAvailable` lọc theo số giường còn trống (thay `04:256`). Đồng thời sửa DB-11.
6. **Chuyển phòng** (`sp_YeuCauChuyenPhong_Update`, DB-01): gọi `sp_HopDong_ChuyenPhong` (mục 3.7), khóa hai giường theo thứ tự `MaGiuong` tăng dần để tránh deadlock, một transaction.

### 3.7 Gia hạn, chuyển phòng, trả phòng

| Thao tác | Quy tắc |
|----------|---------|
| Gia hạn cùng giá | Sửa `NgayKetThuc` (ghi `HopDongLichSu` + nhật ký). Thay cho `sp_HopDong_Extend` (`06:353-386`) vốn không kiểm trạng thái, số tháng âm hay xung đột. |
| Gia hạn đổi giá | Tạo Hợp đồng kế tiếp (`LyDoTao = 'GIA_HAN'`, `MaHopDongTruoc`), `NgayBatDau` = ngày sau `NgayKetThuc` cũ, Hợp đồng cũ sang `DaThayThe` và hạ cờ giữ giường trong cùng transaction. Hóa đơn tháng chuyển giao có hai dòng thuê, mỗi dòng theo số ngày và giá của từng Hợp đồng. |
| **Chuyển phòng** (C4) | `sp_HopDong_ChuyenPhong(@MaHopDong, @MaGiuongMoi, @NgayChuyen, @GiaMoi?, @LyDo)`: tạo Hợp đồng mới (`LyDoTao = 'CHUYEN_PHONG'`, `NgayBatDau = @NgayChuyen`, sao chép Dịch vụ cố định), Hợp đồng cũ sang `DaThayThe` với `NgayKetThuc = @NgayChuyen - 1`, nhả giường cũ, giữ giường mới. **Nếu `@NgayChuyen` không phải ngày 1**: Hợp đồng cũ có `NgayTinhTienDen` = ngày cuối kỳ chứa `@NgayChuyen`, Hợp đồng mới có `NgayTinhTienTu` = ngày 1 kỳ sau; nghĩa là cả kỳ chuyển tính ở phòng cũ, từ kỳ sau tính ở phòng mới (mục 5.8). Nếu chuyển đúng ngày 1 thì không có kỳ chuyển. Cọc đi theo chuỗi (`MaHopDongGoc`). Giá thuê mới chỉ có hiệu lực từ `NgayTinhTienTu`. Nếu trả phòng ngay trong kỳ chuyển, `NgayTinhTienDen` của Hợp đồng cũ rút về ngày trả. |
| Trả phòng | `sp_HopDong_TraPhong(@MaHopDong, @NgayTra, @LyDo)`: yêu cầu chỉ số điện nước ngày trả, nhả giường, đóng Dịch vụ, Hợp đồng `ChoQuyetToan`, sinh hóa đơn kỳ cuối, nhân viên lập quyết toán (mục 6.6). |
| Trả trước hạn | Chính sách báo trước `BAO_TRUOC_NGAY` (mặc định 30) và có mất cọc hay không do chủ quyết (Q9). SP chỉ ghi dòng `PHAT_BAO_TRUOC` trong quyết toán khi chủ bật. |
| Hết hạn tự nhiên | Job `sp_HopDong_HetHan` chuyển Hợp đồng quá `NgayKetThuc` sang `ChoQuyetToan` nếu không có Hợp đồng kế tiếp; nhả giường (sửa DB-16). |

---

## 4. Danh mục Dịch vụ, Biểu giá & bảng giá

### 4.1 Phân loại Dịch vụ

| Loại (`LoaiTinh`) | Cách tính | Ví dụ | Chia (`CachChia`) |
|-------------------|-----------|-------|-------------------|
| `DONG_HO` | Theo đồng hồ phòng, chênh lệch hai kỳ, **Biểu giá có Bậc giá**, gán theo phòng | Điện, nước | `THEO_NGUOI` (chia theo người-ngày sau khi tính cả phòng) |
| `CO_DINH_THANG` | Số tiền cố định theo tháng, prorate theo ngày | Internet, gửi xe, dọn vệ sinh | `THEO_NGUOI`, `THEO_PHONG` hoặc `THEO_HOP_DONG` |
| `THEO_LUOT` | Mỗi lần dùng ghi một dòng (`DichVuSuDung`) rồi đưa vào hóa đơn kỳ gần nhất | Giặt, thuê phòng họp | `THEO_HOP_DONG` |

| `CachChia` | Đơn giá áp cho | Cách ra tiền cho một Hợp đồng |
|------------|----------------|-------------------------------|
| `THEO_NGUOI` (đồng hồ) | Cả phòng | `Chi_phong × người-ngày Hợp đồng / tổng người-ngày` (5.4) |
| `THEO_NGUOI` (cố định) | Mỗi người | `đơn giá × SoLuong × ngày Dịch vụ / N_k` |
| `THEO_PHONG` (cố định) | Cả phòng, mỗi tháng | Chia cho các Hợp đồng đã đăng ký Dịch vụ đó theo người-ngày giao nhau |
| `THEO_HOP_DONG` | Mỗi Hợp đồng | `đơn giá × SoLuong × ngày Dịch vụ / N_k` (cố định) hoặc `đơn giá × SoLuong` (theo lượt) |

### 4.2 Danh mục mẫu (giá chỉ là ví dụ, chủ dự án nhập giá thật)

| `MaCode` | Tên | Loại | Chia | Bắt buộc | Tự gắn khi xếp phòng | Khách tự đăng ký | Hủy |
|----------|-----|------|------|----------|----------------------|------------------|-----|
| `DIEN` | Điện sinh hoạt | `DONG_HO` | Theo người | Có | Có | Không | Không áp dụng |
| `NUOC` | Nước sinh hoạt | `DONG_HO` | Theo người | Có | Có | Không | Không áp dụng |
| `INTERNET` | Internet | `CO_DINH_THANG` | Theo người | Cấu hình | Cấu hình | Có | Cuối kỳ |
| `RAC` | Vệ sinh/rác | `CO_DINH_THANG` | Theo phòng | Có | Có | Không | Không áp dụng |
| `GUI_XE` | Gửi xe máy | `CO_DINH_THANG` | Theo Hợp đồng (số xe) | Không | Không | Có (nhân viên duyệt) | Cuối kỳ |
| `GIAT` | Giặt | `THEO_LUOT` | Theo Hợp đồng | Không | Không | Nhân nhân viên ghi nhận | Không áp dụng |

Dữ liệu cũ ánh xạ: `MucPhi` dòng `Phí phòng` thành `BangGiaPhong`; `MucPhi` nhóm `Dịch vụ` (`17:519-521`) thành `DichVu` + `BieuGia` phẳng; `BacGia` thành `BieuGia` mặc định (cận trên lấy `DenSo` cũ, `999999` thành NULL; lưu ý số bậc cũ lệch 1 đơn vị, Q17); `CauHinhPhi.MucToiThieu` thành `BieuGia.SanTieuThu`. Các bảng cũ giữ chỉ đọc một thời gian rồi bỏ.

### 4.3 Giá niêm yết của phòng

`BangGiaPhong` lưu giá niêm yết một giường theo **phòng** hoặc **loại phòng**, có `ApDungTu` (luôn là ngày 1 của tháng), `GiaSan` (giá tối thiểu nhân viên được chốt mà không cần quản trị viên), `SoThangCoc`. Chỉ thêm dòng mới. Giá niêm yết tại ngày `d`: dòng theo phòng ưu tiên hơn dòng theo loại phòng; trong cùng cấp lấy `ApDungTu` lớn nhất không vượt `d`.

```sql
CREATE OR ALTER FUNCTION dbo.fn_GiaNiemYetPhong (@MaPhong INT, @Ngay DATE)
RETURNS TABLE AS RETURN
SELECT TOP 1 g.MaBangGiaPhong, g.GiaThang, g.GiaNgay, g.GiaSan, g.SoThangCoc
FROM BangGiaPhong g
JOIN Phong p ON p.MaPhong = @MaPhong
WHERE g.ApDungTu <= @Ngay
  AND (g.MaPhong = p.MaPhong OR (g.MaPhong IS NULL AND g.LoaiPhong = p.LoaiPhong))
ORDER BY CASE WHEN g.MaPhong IS NOT NULL THEN 0 ELSE 1 END, g.ApDungTu DESC;
```
Giá niêm yết chỉ là gợi ý; Giá thuê của khách do Hợp đồng quyết định và không đổi theo giá niêm yết sau đó.

### 4.4 Biểu giá và Bậc giá (C1, C2)

**Biểu giá** là một bộ Bậc giá có tên, thuộc một Dịch vụ (điện hoặc nước, và cả Dịch vụ cố định ở dạng một bậc). Ví dụ: "Điện tiêu chuẩn", "Điện miễn 400 số", "Nước phẳng 15.000", "Nước khoán".

Quy ước Bậc giá (D7): mỗi bậc chỉ có `DenSo` (cận trên lũy kế) và `DonGia`.
- Bậc 1 tính từ 0. Bậc `n+1` tính từ `DenSo` của bậc `n`. Số đơn vị trong bậc = `DenSo - DenSo_trước`.
- Bậc cuối bắt buộc `DenSo = NULL` (vô hạn); chỉ bậc cuối được NULL.
- `DenSo` tăng nghiêm ngặt và `> 0`; `DonGia >= 0` (**0 đồng được phép**, đây là cách tạo bậc miễn phí).
- Dịch vụ không phải đồng hồ chỉ có **đúng một bậc** (`DenSo = NULL`), `DonGia` là giá một đơn vị mỗi tháng/lượt.
- Đơn giá không buộc tăng dần (bậc miễn phí đứng đầu rồi tính tiền là hợp lệ); SP chỉ cảnh báo khi đơn giá giảm giữa các bậc có giá.

Kiểm tra hợp lệ ở hai tầng: SP `sp_BieuGia_Luu` (nhận cả khối bậc dạng JSON, kiểm rồi ghi một lần) và trigger `TR_BieuGiaBac_HopLe` (mục 7.3) để dữ liệu ghi trực tiếp cũng không sai.

Tính tiền bậc: một hàm duy nhất cho điện, nước và mọi Dịch vụ (thay ba bản sao ở TT-04):

```sql
CREATE OR ALTER FUNCTION dbo.fn_TinhTienBac (@MaBieuGia INT, @SoDonVi DECIMAL(18,4), @HeSo DECIMAL(18,6) = 1)
RETURNS TABLE AS RETURN
WITH b AS (
    SELECT ThuTu, DonGia, DenSo = DenSo * @HeSo,
           TuSo = ISNULL(LAG(DenSo) OVER (ORDER BY ThuTu), 0) * @HeSo
    FROM BieuGiaBac WHERE MaBieuGia = @MaBieuGia)
SELECT ThuTu, TuSo, DenSo, DonGia,
       SoDv = CASE WHEN @SoDonVi <= TuSo THEN 0
                   WHEN DenSo IS NULL OR @SoDonVi < DenSo THEN @SoDonVi - TuSo
                   ELSE DenSo - TuSo END
FROM b;
-- Chi phí = ROUND(SUM(SoDv * DonGia), 0). @HeSo = 1 theo quyết định C2 (hạn mức theo phòng);
-- tham số tồn tại để bật phương án "hạn mức theo người" nếu chủ đổi ý (Q3).
```

Ví dụ ba Biểu giá (giá minh họa, không phải giá thật):

| Biểu giá | Bậc | `DenSo` | Đơn giá |
|----------|-----|---------|---------|
| Điện tiêu chuẩn (ví dụ) | 1 | 200 | 2.000 |
| | 2 | 400 | 2.500 |
| | 3 | NULL | 3.000 |
| **Điện miễn 400 số** | 1 | 400 | **0** |
| | 2 | NULL | 3.000 |
| Nước phẳng 15.000 | 1 | NULL | 15.000 |

Tiêu thụ 450 theo "miễn 400 số": `400 × 0 + 50 × 3.000 = 150.000`. Tiêu thụ 380: 0 đồng.

Tham khảo biểu giá điện bán lẻ sinh hoạt của EVN (Quyết định 1279/QĐ-BCT, áp dụng từ 10/5/2025, chưa gồm VAT): 6 bậc với cận trên 50, 100, 200, 300, 400 và bậc cuối, đơn giá 1.984; 2.050; 2.380; 2.998; 3.350; 3.460 đ/kWh. Nguồn đã tra: [zalopay.vn](https://zalopay.vn/1-so-dien-bao-nhieu-tien-3973), [quanlyphong.com](https://www.quanlyphong.com/gia-dien-nha-tro). **Cần xác minh trước khi nhập số thật:** kết quả tìm kiếm cho thấy EVN công bố biểu giá mới (Quyết định 2892/QĐ-BCT, từ 1/11/2026, chuyển sang 5 bậc; nguồn tổng hợp [baomoi.com](https://baomoi.com/evn-chinh-thuc-cong-bo-bieu-gia-dien-sinh-hoat-sau-khi-giam-gia-dien-c56427870.epi)) nhưng trang tìm được không liệt kê giá từng bậc, nên tài liệu này không điền bảng mới. Biểu giá của EVN dành cho **một hộ**; vì hạn mức của hệ thống áp cho **cả phòng** (C2), chủ nên tạo biểu giá riêng theo cỡ phòng bằng tính năng **nhân bản ×hệ số** (`sp_BieuGia_NhanBan`): nhân bản biểu EVN ×4 cho phòng 4 người cho cận trên 200, 400, 800, 1.200, 1.600 và giữ nguyên đơn giá. Việc bán lại điện cho người thuê có bị giới hạn bởi giá nhà nước, có cộng VAT hay không cần đối chiếu quy định hiện hành (Q4).

### 4.5 Gán Biểu giá cho phòng, ngày hiệu lực, Biểu giá mặc định

`GanBieuGia` gán một Biểu giá cho một Dịch vụ ở ba cấp, từ cụ thể đến chung:

| Cấp | `MaPhong` | `MaToaNha` | Ý nghĩa |
|-----|-----------|------------|---------|
| 1 (cụ thể nhất) | có | NULL | Riêng một phòng |
| 2 | NULL | có | Mặc định của tòa nhà |
| 3 (chung) | NULL | NULL | **Biểu giá mặc định** của Dịch vụ, cho phòng chưa gán |

Tra Biểu giá hiệu lực của phòng tại ngày `d`: lần lượt từ cấp 1 đến cấp 3, lấy dòng gán có `ApDungTu` lớn nhất không vượt `d`; nếu dòng đó có `MaBieuGia = NULL` (nghĩa là "bỏ ghi đè, dùng cấp rộng hơn") thì sang cấp kế tiếp.

```sql
CREATE OR ALTER FUNCTION dbo.fn_BieuGiaHieuLuc (@MaPhong INT, @MaDichVu INT, @Ngay DATE)
RETURNS TABLE AS RETURN
SELECT TOP 1 x.MaBieuGia, lv.CapDo
FROM (VALUES (1), (2), (3)) lv(CapDo)
CROSS APPLY (
    SELECT TOP 1 g.MaBieuGia
    FROM GanBieuGia g JOIN Phong p ON p.MaPhong = @MaPhong
    WHERE g.MaDichVu = @MaDichVu AND g.ApDungTu <= @Ngay
      AND ((lv.CapDo = 1 AND g.MaPhong = p.MaPhong)
        OR (lv.CapDo = 2 AND g.MaPhong IS NULL AND g.MaToaNha = p.MaToaNha)
        OR (lv.CapDo = 3 AND g.MaPhong IS NULL AND g.MaToaNha IS NULL))
    ORDER BY g.ApDungTu DESC) x
WHERE x.MaBieuGia IS NOT NULL
ORDER BY lv.CapDo;
```

**Ngày hiệu lực (C3).** `sp_BieuGia_Gan` nhận `@NgayYeuCau` (mặc định `fn_HomNay()`) và luôn đặt `ApDungTu` = **ngày 1 của tháng kế tiếp** sau tháng của `@NgayYeuCau`. Quản trị viên có thể chọn tháng xa hơn (ngày 1 của một tháng sau đó) nhưng không được chọn ngày trong quá khứ hoặc trong kỳ hiện tại. Khi tính hóa đơn kỳ `(Nam, Thang)`, hệ thống tra Biểu giá tại **ngày 1 của kỳ**, không phải ngày phát hành hóa đơn; vì vậy hóa đơn tháng 6 phát hành ngày 5/7 vẫn dùng Biểu giá có hiệu lực ngày 1/6. Sửa sai Biểu giá của một kỳ đã chốt đi theo con đường mở lại kỳ + phiếu điều chỉnh (Q22), không có "gán lùi ngày".

**Biểu giá bất biến (D8).** Biểu giá chưa từng được gán thì sửa được. Đã gán (kể cả với ngày hiệu lực trong tương lai) thì khóa bậc vĩnh viễn; đổi giá = `sp_BieuGia_NhanBan` thành Biểu giá mới, sửa bậc, rồi gán. Lịch sử giá của một phòng chính là lịch sử các dòng `GanBieuGia`, nên một thay đổi giữa chừng không bao giờ làm sai hóa đơn kỳ cũ.

**Gán hàng loạt.** `sp_BieuGia_GanHangLoat` nhận danh sách phòng, hoặc `MaToaNha` + tầng + loại phòng, tạo nhiều dòng cấp 1 trong một transaction và trả danh sách phòng bị bỏ qua (ví dụ phòng đã có gán cùng `ApDungTu`).

**Ghi đè ở mức Hợp đồng hoặc Duyệt xếp phòng: khuyến nghị không.** Đồng hồ thuộc về phòng và quyết định C2 áp bậc cho tổng phòng, nên hai khách cùng phòng không thể chịu hai Biểu giá cho cùng một số điện. Ưu đãi riêng cho một khách (ví dụ "miễn tiền điện tháng đầu") nên đi qua phiếu điều chỉnh giảm hoặc một dòng giảm trừ ở cấp Hợp đồng, do quản trị viên duyệt, không đổi Biểu giá của phòng (Q21). Duyệt xếp phòng chỉ hiển thị Biểu giá điện/nước đang gán cho phòng được chọn để khách biết cách tính trước khi xác nhận.

### 4.6 Đăng ký và hủy Dịch vụ giữa kỳ (prorate)

| Tình huống | Quy tắc | Cấu hình |
|-----------|---------|----------|
| Đăng ký Dịch vụ cố định giữa kỳ | Tính từ `TuNgay` (mặc định ngày yêu cầu; nhân viên có thể đặt ngày sau). Tiền kỳ đó = `đơn giá × SoLuong × số ngày hiệu lực / N_k`. | `DichVu.TinhTheoNgayKhiDangKy` (1 = theo ngày; 0 = trọn tháng đầu) |
| Hủy Dịch vụ | `CUOI_KY`: hết tháng yêu cầu, không hoàn. `NGAY_HUY`: đến ngày hủy (ngày hủy được tính). | `DichVu.KieuHuy` |
| Đổi số lượng (2 xe thành 1 xe) | Đóng dòng cũ (`DenNgay`) và mở dòng mới, mỗi dòng prorate theo ngày của mình. | |
| Hợp đồng kết thúc giữa kỳ | Mọi `HopDongDichVu` bị đóng tại ngày trả phòng. | |
| Đổi giá Dịch vụ cố định | Đổi Biểu giá qua gán, có hiệu lực từ ngày 1 kỳ sau (C3); Hợp đồng có `GiaChot` không bị ảnh hưởng. | `GanBieuGia.ApDungTu` |
| Dịch vụ bắt buộc | Khách không hủy được; chỉ quản trị viên miễn kèm lý do. | `DichVu.BatBuoc` |
| Dịch vụ theo lượt | Mỗi dòng `DichVuSuDung` lưu đơn giá tại thời điểm ghi, đưa vào hóa đơn kỳ **chưa khóa gần nhất** đúng một lần (`MaChiTiet` khác NULL sau khi tính). | |
| Giá chốt Dịch vụ cho từng khách | Chỉ cho Dịch vụ cố định/theo lượt (`HopDongDichVu.GiaChot`), **không** cho Dịch vụ đồng hồ (xem 4.5). | |

---

## 5. Quy tắc tính tiền (công thức + ví dụ số)

### 5.1 Quy ước chung

- Tiền VND, làm tròn về đồng (`ROUND(x, 0)`, nửa lên). Cột vẫn `DECIMAL(18,2)` để tương thích, kèm `CHECK (TongTien = ROUND(TongTien, 0))`.
- "Hôm nay", "ngày phát hành", "quá hạn" tính theo múi giờ `SE Asia Standard Time` qua `dbo.fn_HomNay()`, không dùng `GETDATE()` trần trên máy chủ có thể chạy UTC (mã hiện dùng `GETDATE()` ở mọi nơi, ví dụ `06:346`, `13:315`).
- Số ngày tính tiền của Hợp đồng `c` trong kỳ: `d_c = max(0, min(NgayTinhTienDen_c, ngày cuối kỳ) - max(NgayTinhTienTu_c, ngày đầu kỳ) + 1)`; cả ngày đầu và ngày cuối đều tính (Q7). Chỉ Hợp đồng đã từng `CoHieuLuc` mới tính tiền.
- Người-ngày: `w_c = SoNguoiO_c × d_c`. Với một phòng: `N_d = Σ w_c`.
- Phòng của Hợp đồng trong kỳ là phòng chứa giường của chính Hợp đồng đó (kỳ chuyển phòng xử lý ở 5.8).

### 5.2 Tiền thuê

```
DonViTinhGia = THANG:  Thue_c = (d_c = N_k) ? GiaPhong_c : ROUND(GiaPhong_c × d_c / N_k, 0)
DonViTinhGia = NGAY :  Thue_c = GiaNgay_c × d_c
```
Hai Hợp đồng nối tiếp trong tháng (gia hạn đổi giá): mỗi Hợp đồng một hóa đơn, mỗi hóa đơn theo số ngày và giá của chính nó.

### 5.3 Dịch vụ cố định theo tháng

```
Dòng đăng ký s (SoLuong, TuNgay..DenNgay):  d_s = số ngày giao với kỳ ∩ ngày tính tiền Hợp đồng
Đơn giá p: GiaChot nếu có; ngược lại bậc duy nhất của Biểu giá tra tại ngày 1 của kỳ (4.5)
THEO_NGUOI / THEO_HOP_DONG:  ROUND(p × SoLuong × d_s / N_k, 0)
THEO_PHONG:  Chi_phong = p (cả phòng/tháng); chia cho các Hợp đồng có đăng ký Dịch vụ đó theo người-ngày giao nhau
             (bắt buộc thì chia cho mọi Hợp đồng trong phòng), cùng thủ tục làm tròn như 5.4 bước 3.
```
Phòng không có ai ở cả kỳ thì không phát sinh tiền (chủ chịu, Q18).

### 5.4 Đồng hồ (điện, nước): tính một lần cho phòng, chia theo người-ngày

1. **Biểu giá**: `fn_BieuGiaHieuLuc(@MaPhong, @MaDichVu, ngày 1 của kỳ)` (C3). Không có Biểu giá thì phòng vào danh sách ngoại lệ "Chưa gán Biểu giá", không tính.
2. **Tiêu thụ** `Q`:
   - Có đủ chỉ số kỳ này `C1` và kỳ trước `C0` của phòng: `Q = C1 - C0`.
   - Thay đồng hồ trong kỳ: `Q = (ChiSoCuoiDongHoCu - C0) + (C1 - ChiSoDongHoMoiDau)`.
   - Thiếu `C0` hoặc `C1`: **không tính phòng đó**, đưa vào danh sách ngoại lệ "Thiếu chỉ số"; tuyệt đối không mặc định 0 (sửa TT-02).
   - `Q < 0` mà không đánh dấu thay đồng hồ: chặn ngay khi nhập (`sp_ChiSoDienNuoc_Create/Update`).
   - Chỉ số khởi tạo của phòng lần đầu là bản ghi `LoaiChiSo = 'KHOI_TAO'`, không sinh hóa đơn.
   - `Q_tinh = max(Q, BieuGia.SanTieuThu)` khi phòng có người ở và có chỉ số (sửa TT-03).
3. **Chi phí cả phòng** (C2): `Chi_phong = ROUND(Σ_i SoDv_i × DonGia_i, 0)` với `SoDv_i` từ `fn_TinhTienBac(MaBieuGia, Q_tinh, 1)`. Hạn mức ở các bậc giá 0 đồng được dùng chung cho cả phòng, không nhân theo số người.
4. **Chia cho từng Hợp đồng**: `Tien_c = Chi_phong × w_c / N_d`, làm tròn theo **phần dư lớn nhất**: lấy `floor` từng phần, phần chênh còn lại (tính bằng đồng) cộng 1 đồng cho các Hợp đồng có phần thập phân lớn nhất; hòa thì ưu tiên `MaHopDong` nhỏ hơn. Tổng luôn bằng `Chi_phong`:
   ```sql
   ;WITH x AS (
     SELECT MaHopDong, w, raw = @ChiPhong * w / NULLIF(SUM(w) OVER (), 0)
     FROM #NguoiNgay),
   y AS (
     SELECT *, fl = FLOOR(raw),
            du = @ChiPhong - SUM(FLOOR(raw)) OVER (),
            rk = ROW_NUMBER() OVER (ORDER BY raw - FLOOR(raw) DESC, MaHopDong))
   SELECT MaHopDong, SoTien = fl + CASE WHEN rk <= du THEN 1 ELSE 0 END FROM y;
   ```
5. **Ghi vết**: lưu `ChotDichVuDongHo` (`MaBieuGia`, chỉ số đầu/cuối, `Q`, `N_d`, bậc áp dụng dạng JSON); mỗi Hợp đồng nhận một dòng `ChiTietHoaDon` loại `DIEN`/`NUOC` với `SoLuong` = phần tiêu thụ quy cho Hợp đồng (`Q × w_c / N_d`), `DonGia` = `Tien_c / SoLuong` (bình quân), `CongThuc` diễn giải (ví dụ "A101 T6/2027: 260 kWh, Biểu giá Điện tiêu chuẩn, 30/105 người-ngày"). `ThanhTien` **không** buộc bằng `SoLuong × DonGia` vì có làm tròn phần dư và bậc.
6. **Phòng không ai ở** (`N_d = 0`) nhưng có tiêu thụ: không phân bổ, có báo cáo "tiêu thụ phòng trống".
7. **Tiêu thụ bất thường**: nếu `Q` vượt `HE_SO_CANH_BAO_DIEN_NUOC` × trung vị phòng cùng loại của kỳ trước thì phòng vào hàng chờ duyệt, không sinh hóa đơn cho đến khi nhân viên xác nhận chỉ số.

### 5.5 Hóa đơn tháng theo Hợp đồng

Một hóa đơn `HANG_THANG` cho mỗi `(MaHopDong, Nam, Thang)` gồm các dòng:

| Thứ tự | Dòng | Nguồn |
|--------|------|-------|
| 1 | Tiền thuê | 5.2 |
| 2 | Dịch vụ cố định (mỗi Dịch vụ một dòng) | 5.3 |
| 3 | Điện, nước | 5.4 |
| 4 | Dịch vụ theo lượt chưa tính | 4.6 |

`TongTien = Σ ThanhTien`; SP kiểm tổng khớp trước khi lưu. Hóa đơn sinh ở `Nhap`; sau khi quản trị viên phát hành thì `HanThanhToan = ngày phát hành + HAN_THANH_TOAN_NGAY` (mặc định 10) thay cho `13:315`.

### 5.6 Hóa đơn cọc, phạt, kỳ cuối

- `COC`: một dòng "Tiền cọc" = `HopDong.TienCoc`, phát hành khi khách xác nhận, hạn = hạn đặt cọc.
- `PHAT`: do vi phạm (`sp_KyLuat_Create`, đổi sang `LoaiHoaDon = 'PHAT'`, `LoaiPhat = 'KY_LUAT'`) hoặc trễ hạn (5.7). Không bao giờ chặn hóa đơn tháng.
- Hóa đơn kỳ cuối: khi trả phòng giữa tháng, `sp_HoaDon_SinhKyCuoi` sinh `HANG_THANG` cho phần ngày còn lại theo cùng công thức, dùng chỉ số ngày trả.

### 5.7 Phạt trễ hạn

Mặc định đề xuất (chủ xác nhận, Q6): `PHAT_TRE_PCT_NGAY = 0,05%` của số còn nợ mỗi ngày quá hạn, trần `PHAT_TRE_TRAN_PCT = 10%` giá trị hóa đơn gốc, ân hạn `PHAT_TRE_AN_HAN_NGAY = 3` ngày. Job `sp_HoaDon_TaoPhatTre` chạy hằng đêm: mỗi hóa đơn gốc quá hạn có **tối đa một** hóa đơn `PHAT` (`LoaiPhat = 'TRE_HAN'`) cho mỗi tháng (unique index ở mục 7), số tiền = phần phạt phát sinh trong tháng đó, tổng lũy kế không vượt trần. Hóa đơn phạt không sinh phạt. Miễn phạt là thao tác của quản trị viên (hủy hóa đơn phạt có lý do).

### 5.8 Chuyển phòng giữa tháng (C4): quy tắc chia nhất quán

Nguyên tắc: **một kỳ, một phòng cho mỗi khách**. Trong kỳ chuyển, khách được tính là thành viên của **phòng cũ cho cả kỳ** ở mọi việc chia theo phòng, và **không** tính vào việc chia của phòng mới; từ kỳ sau mới tính ở phòng mới.

| Khoản trong kỳ chuyển | Tính theo |
|-----------------------|-----------|
| Biểu giá điện, nước | Phòng cũ (C4); thực chất là Biểu giá của phòng nơi khách được tính |
| Người-ngày khi chia điện nước | Khách có `w = 30` ở phòng cũ (đủ kỳ), `w = 0` ở phòng mới |
| Dịch vụ cố định theo phòng (rác...) | Phòng cũ, cùng cách chia |
| Dịch vụ cố định của khách (internet, gửi xe) | Hợp đồng cũ tính đủ kỳ; Hợp đồng mới tính từ kỳ sau |
| Tiền thuê | **Chưa chốt (Q20).** Khuyến nghị: giá của Hợp đồng cũ cả kỳ, giá của Hợp đồng mới từ kỳ sau. Phương án khác: chia theo ngày ở thực tế. |

Triển khai: Hợp đồng cũ có `NgayTinhTienDen` = ngày cuối kỳ chuyển; Hợp đồng mới có `NgayTinhTienTu` = ngày 1 kỳ sau. Mọi công thức ở 5.1-5.4 dùng `NgayTinhTienTu/Den` nên tự áp dụng quy tắc, không cần nhánh đặc biệt. Chuyển đúng ngày 1 thì `NgayTinhTienDen` cũ = ngày cuối kỳ trước, không có kỳ chuyển. Chuyển hai lần trong cùng kỳ: Hợp đồng đầu tính đủ kỳ, hai Hợp đồng sau tính từ kỳ sau (Hợp đồng giữa không được tính). Trả phòng ngay trong kỳ chuyển: `NgayTinhTienDen` của Hợp đồng cũ rút về ngày trả.

**Hệ quả cần chủ biết** (ví dụ số ở 5.9d):
- Người ở cùng phòng mới **không** chia điện nước với khách vừa chuyển đến trong kỳ chuyển, nên họ gánh toàn bộ tiền điện nước phòng mới của kỳ đó, dù khách đã dùng điện ở phòng mới từ ngày chuyển. Phần tiêu thụ của khách ở phòng mới trong kỳ chuyển do người ở phòng mới chịu.
- Người ở phòng cũ được chia chung với khách cả kỳ nên tiền mỗi người thấp hơn so với chia theo ngày thực tế.
- Khách chịu phần chia ở phòng cũ cả kỳ. Nếu Biểu giá phòng cũ đắt hơn phòng mới (hoặc phòng mới có hạn mức miễn phí lớn), khách trả nhiều hơn chia theo ngày; ngược lại thì ít hơn.
- Một giường vừa nhả có thể được người khác thuê ngay trong kỳ; khi đó người-ngày của phòng cũ vượt số giường (người mới + khách đã chuyển được tính cả kỳ). Công thức chia vẫn đúng, chỉ làm phần của mỗi người nhỏ đi.

### 5.9 Ví dụ số

Kỳ **tháng 6/2027 (30 ngày)**. Mọi giá chỉ là ví dụ.

**5.9a. Phòng A101, 4 giường, một người vào giữa tháng, Biểu giá "Điện tiêu chuẩn".**

| Mục | Giá trị |
|-----|---------|
| Thuê giường | 500.000 đ/tháng (Giá thuê của cả bốn người) |
| Khách A, B, C | Ở cả tháng (30 ngày) |
| Khách D | Vào ngày 16/6, ở 15 ngày (16 đến 30) |
| Internet | 50.000 đ/người/tháng |
| Vệ sinh/rác | 40.000 đ/phòng/tháng, chia theo người-ngày |
| Gửi xe | 100.000 đ/xe/tháng, chỉ B đăng ký từ ngày 11/6 (20 ngày: 11 đến 30) |
| Điện | Chỉ số 1.000 → 1.260: `Q = 260 kWh`, Biểu giá "Điện tiêu chuẩn" gán cho A101 |
| Nước | Chỉ số 40 → 52: `Q = 12 m3`, "Nước phẳng 15.000" |

Người-ngày: `N_d = 30 + 30 + 30 + 15 = 105`.

Điện cả phòng (C2, không nhân ngưỡng): bậc 1: 200 × 2.000 = 400.000; bậc 2: 60 × 2.500 = 150.000; **`Chi_phong = 550.000`**. Chia theo người-ngày: thô A, B, C mỗi người 157.142,857; D 78.571,429. Tổng phần nguyên 471.426 + 78.571 = 549.997, dư 3 đồng cộng cho A, B, C. Kết quả A = B = C = **157.143**, D = **78.571**; tổng 550.000.

Nước: `12 × 15.000 = 180.000`; thô A, B, C 51.428,571; D 25.714,286; dư 2 đồng cho A, B (theo `MaHopDong`): A = 51.429, B = 51.429, C = 51.428, D = 25.714; tổng 180.000.

Rác 40.000: A = 11.429, B = 11.429, C = 11.428, D = 5.714; tổng 40.000. Thuê D: `500.000 × 15/30 = 250.000`; internet D: 25.000; gửi xe B: `100.000 × 20/30 = 66.667`.

| Khoản | A | B | C | D |
|-------|---|---|---|---|
| Tiền thuê | 500.000 | 500.000 | 500.000 | 250.000 |
| Internet | 50.000 | 50.000 | 50.000 | 25.000 |
| Vệ sinh/rác | 11.429 | 11.429 | 11.428 | 5.714 |
| Gửi xe | 0 | 66.667 | 0 | 0 |
| Điện | 157.143 | 157.143 | 157.143 | 78.571 |
| Nước | 51.429 | 51.429 | 51.428 | 25.714 |
| **Tổng** | **770.001** | **836.668** | **769.999** | **384.999** |

**So với hành vi hiện tại.** `sp_TaoHoaDonHangThang` đặt toàn bộ 260 kWh vào hóa đơn của **từng người** (`13:127-132`, `:170-180`): với cùng Biểu giá là 550.000 đ mỗi người, bốn người 2.200.000 đ, gấp 4 lần số đúng. Với bậc seed hiện tại (bậc 1 `0..50` bị tính 51 kWh, giá 1.800/2.000/2.500/3.000) mỗi người bị 91.800 + 100.000 + 250.000 + 177.000 = 618.800 đ, bốn người 2.475.200 đ; D bị thu như người ở cả tháng; tiền thuê lấy `MucPhi` ngẫu nhiên (TT-05) và không prorate.

**5.9b. Phòng A102, cùng người ở như A101, Biểu giá "Điện miễn 400 số".** Tiêu thụ 450 kWh: bậc 1 = 400 × 0 = 0; bậc 2 = 50 × 3.000 = 150.000; `Chi_phong = 150.000`. Chia theo người-ngày 30/30/30/15 trên 105: A = B = C = **42.857**, D = **21.429** (tổng 150.000). Nếu tiêu thụ chỉ 380 kWh thì cả phòng 0 đồng. Hạn mức 400 số là của **cả phòng**, không đổi dù phòng có 2 hay 4 người.

**5.9c. Đổi Biểu giá giữa tháng (C3).** Ngày 12/6/2027 quản trị viên gán "Điện miễn 400 số" cho A101 (đang dùng "Điện tiêu chuẩn"). Hệ thống đặt `ApDungTu = 2027-07-01`.

| Kỳ | Biểu giá tra tại ngày 1 của kỳ | Tiêu thụ | Tiền điện cả phòng |
|----|--------------------------------|----------|--------------------|
| Tháng 6 (hóa đơn phát hành 5/7) | Điện tiêu chuẩn (ngày 1/6) | 450 kWh | 200 × 2.000 + 200 × 2.500 + 50 × 3.000 = **1.050.000** |
| Tháng 7 | Điện miễn 400 số (ngày 1/7) | 450 kWh | 400 × 0 + 50 × 3.000 = **150.000** |

Không chia tháng 6 theo ngày, dù hóa đơn phát hành sau ngày 1/7.

**5.9d. Chuyển phòng giữa tháng (C4).** Khách E chuyển từ A101 (Biểu giá "Điện tiêu chuẩn") sang A102 ("Điện miễn 400 số") ngày 16/6/2027. A101 gồm A, B, C, E; A102 gồm F, G, H (ở cả tháng) và E mới đến. Hợp đồng cũ của E có `NgayTinhTienDen = 30/6`; Hợp đồng mới có `NgayTinhTienTu = 1/7`.

- A101: `Q = 240 kWh` → 200 × 2.000 + 40 × 2.500 = **500.000**; người-ngày 4 × 30 = 120 (E tính đủ 30) → mỗi người **125.000**.
- A102: `Q = 450 kWh` → **150.000**; người-ngày 3 × 30 = 90 (E tính 0) → F, G, H mỗi người **50.000**.

So với cách chia theo ngày ở thực tế (E ở A101 15 ngày, A102 15 ngày, không chọn):

| Người | Quy tắc đã chốt | Chia theo ngày thực tế | Chênh |
|-------|-----------------|------------------------|-------|
| A, B, C | 125.000 | 142.857 | −17.857 mỗi người |
| E | 125.000 (A101) + 0 (A102) | 71.429 + 21.429 = 92.858 | +32.142 |
| F, G, H | 50.000 | 42.857 | +7.143 mỗi người |
| Tổng chênh | | | 0 (−53.571 + 32.142 + 21.429) |

Tiền thuê (Q20, chưa chốt): giả sử Giá thuê Hợp đồng cũ 500.000, Hợp đồng mới 450.000. Phương án khuyến nghị: tháng 6 E trả **500.000** (giá cũ cả tháng), từ tháng 7 trả 450.000. Phương án chia theo ngày: `500.000 × 15/30 + 450.000 × 15/30 = 475.000`.

### 5.10 Ca kiểm thử chấp nhận cho phần tính tiền

| # | Ca | Kỳ vọng |
|---|----|---------|
| 1 | Ví dụ 5.9a | Đúng từng đồng như bảng. |
| 2 | Ví dụ 5.9b (miễn 400 số, 450 kWh và 380 kWh) | 150.000 và 0; chia 42.857/42.857/42.857/21.429. |
| 3 | Biểu giá bậc nhập sai: `DenSo` không tăng, hai bậc NULL, bậc giữa NULL, bậc cuối khác NULL, bậc 1 `DenSo <= 0` | Bị `sp_BieuGia_Luu` và trigger từ chối. |
| 4 | Sửa bậc của Biểu giá đã gán | Bị chặn, hướng dẫn nhân bản. |
| 5 | Ví dụ 5.9c: gán ngày 12/6 | `ApDungTu = 1/7`; hóa đơn tháng 6 vẫn theo Biểu giá cũ dù phát hành sau 1/7. |
| 6 | Phòng chưa gán Biểu giá riêng | Dùng Biểu giá mặc định của tòa, rồi mặc định chung; không có gì thì ngoại lệ "Chưa gán". |
| 7 | Gán `MaBieuGia = NULL` cho phòng | Phòng trở về cấp rộng hơn từ `ApDungTu`. |
| 8 | Ví dụ 5.9d | Đúng các số đã nêu; tổng chênh 0. |
| 9 | Thiếu chỉ số tháng trước | Phòng vào danh sách ngoại lệ, không hóa đơn, không lỗi. |
| 10 | Chỉ số cuối nhỏ hơn đầu, không đánh dấu thay đồng hồ | Chặn khi nhập. |
| 11 | Thay đồng hồ giữa kỳ | `Q` gồm hai đoạn. |
| 12 | Phòng trống có tiêu thụ | Không phân bổ, có báo cáo. |
| 13 | Hợp đồng bắt đầu 31/5, kết thúc 1/6 | Tháng 5: 1 ngày; tháng 6: 1 ngày. |
| 14 | Tháng 2 (28 ngày), vào ngày 15 | `d = 14`, thuê `500.000 × 14/28 = 250.000`. |
| 15 | Chạy tạo hóa đơn hai lần | Lần hai không tạo thêm, không sửa hóa đơn đã phát hành. |
| 16 | Khách có hóa đơn phạt cùng tháng | Hóa đơn tháng vẫn được tạo. |
| 17 | Hai phiên cùng đề xuất một giường | Một thành công, một bị từ chối với thông báo rõ. |
| 18 | Thu một phần rồi hủy Biên lai | Trạng thái hóa đơn tính lại đúng. |
| 19 | Chuyển phòng đúng ngày 1 | Không có kỳ chuyển; hóa đơn kỳ đó hoàn toàn ở phòng mới. |

---

## 6. Hóa đơn, thanh toán, cọc, quyết toán

### 6.1 Vòng đời hóa đơn

| `HoaDon.TrangThai` | Sửa được | Ý nghĩa |
|--------------------|----------|---------|
| `Nhap` | Có (tính lại) | Do hệ thống sinh, khách chưa thấy. |
| `ChuaThanhToan` | Không | Đã phát hành, chưa thu. |
| `MotPhan` | Không | `0 < Đã thu < Phải thu`. |
| `DaThanhToan` | Không | `Đã thu ≥ Phải thu`. |
| `DaHuy` | Không | Hủy có lý do, có người hủy; giữ để đối soát. |

`Phải thu = TongTien - SoTienGiamTru`. **Quá hạn không phải trạng thái lưu**: `vw_HoaDonCongNo` trả `QuaHan = 1` khi trạng thái là `ChuaThanhToan` hoặc `MotPhan` và `HanThanhToan < fn_HomNay()`, cùng `SoNgayQuaHan`. Điều này sửa DB-16 mà không cần job cập nhật; FE đọc cột `TrangThaiHienThi` của view. Hóa đơn cũ mang `Quá hạn` được migrate về `ChuaThanhToan`/`MotPhan` theo tổng Biên lai.

### 6.2 Bất biến sau khi phát hành

- `sp_HoaDon_PhatHanh` đặt `PhatHanhLuc`, `PhatHanhBoi`, `HanThanhToan`, chuyển `Nhap` sang `ChuaThanhToan` (hoặc `DaThanhToan` nếu 0 đồng), ghi nhật ký, tạo thông báo khách (thay `INSERT ThongBaoQuaHan` ở `13:329-330`).
- Trigger `TR_HoaDon_Khoa` và `TR_ChiTietHoaDon_Khoa` từ chối mọi thay đổi `TongTien`, `Thang`, `Nam`, `MaHopDong`, `LoaiHoaDon`, `MaKhach` và mọi `INSERT/UPDATE/DELETE` dòng chi tiết khi hóa đơn đã có `PhatHanhLuc`. Chỉ các SP cố ý (`sp_HoaDon_Huy`, `sp_HoaDon_TinhLaiThanhToan`) cập nhật các cột cho phép (`TrangThai`, `SoTienDaThu`, `SoTienGiamTru`, cột hủy). Trigger là lưới an toàn; ràng buộc chính ở SP.
- Bỏ khỏi API: `PUT /bills/{id}`, `DELETE /bills/{id}` (hủy qua `POST .../void`), `POST/PUT/DELETE /bills/{id}/details` (hiện `BillsController.cs:332-410`; lỗi `PUT details` thiếu `@MaHoaDon` đã nêu ở [02-admin-core-finance.md](../audit/02-admin-core-finance.md)).
- Sửa sai: hóa đơn `Nhap` được tính lại; hóa đơn đã phát hành sai thì `sp_HoaDon_Huy` (khi chưa có Biên lai) rồi tạo lại ở kỳ chưa khóa, hoặc `PhieuDieuChinh` giảm, hoặc hóa đơn `KHAC` bổ sung nếu thiếu tiền. Hóa đơn đã có Biên lai muốn hủy phải hủy Biên lai trước (quản trị viên).

### 6.3 Thanh toán một phần

`sp_HoaDon_TinhLaiThanhToan(@MaHoaDon)` là nơi duy nhất ghi `SoTienDaThu` và `TrangThai`:

```sql
UPDATE h SET
    SoTienDaThu   = x.DaThu,
    NgayThanhToan = CASE WHEN x.DaThu >= h.TongTien - h.SoTienGiamTru THEN x.NgayCuoi END,
    TrangThai     = CASE WHEN h.TrangThai IN ('Nhap', 'DaHuy') THEN h.TrangThai
                         WHEN x.DaThu >= h.TongTien - h.SoTienGiamTru THEN 'DaThanhToan'
                         WHEN x.DaThu > 0 THEN 'MotPhan'
                         ELSE 'ChuaThanhToan' END
FROM HoaDon h
CROSS APPLY (SELECT ISNULL(SUM(SoTienThu), 0) AS DaThu, MAX(NgayThu) AS NgayCuoi
             FROM BienLaiThu WHERE MaHoaDon = h.MaHoaDon AND TrangThai = 'HieuLuc') x
WHERE h.MaHoaDon = @MaHoaDon;
```

`sp_BienLaiThu_Create` (một transaction):
1. `SELECT ... FROM HoaDon WITH (UPDLOCK, ROWLOCK) WHERE MaHoaDon = @MaHoaDon`.
2. Từ chối nếu hóa đơn `Nhap`/`DaHuy`, `SoTienThu <= 0`, hoặc `SoTienThu > Còn nợ` (trừ cờ `@ChoPhepThuThua` của quản trị viên; phần thừa ghi nhận "dư có", mục 6.7).
3. `@MaThamChieu` (mã giao dịch ngân hàng/cổng): nếu đã có Biên lai hiệu lực cùng mã thì trả Biên lai cũ (idempotent), tránh thu trùng khi webhook gửi lại.
4. Sinh `SoBienLai` bằng `SEQUENCE`, `INSERT`, gọi `sp_HoaDon_TinhLaiThanhToan`; nếu là hóa đơn `COC` đủ tiền thì gọi `sp_HopDong_KichHoat`.
5. Ghi nhật ký; trả `MaBienLai`, `SoBienLai`, trạng thái hóa đơn mới.

Biên lai **không sửa**. `sp_BienLaiThu_Huy(@MaBienLai, @LyDo)` (chỉ quản trị viên): đặt `TrangThai = 'DaHuy'`, giữ dòng, tính lại hóa đơn, ghi nhật ký. Nhập sai thì hủy rồi lập lại. Bỏ `PUT/DELETE /api/receipts/{id}`.

### 6.4 Điều chỉnh (giảm trừ) hóa đơn đã phát hành

`PhieuDieuChinh`: `MaHoaDon`, `SoTien > 0` (số giảm), `LyDo`, trạng thái `ChoDuyet` → `DaDuyet`/`TuChoi`. Khi `DaDuyet`, `HoaDon.SoTienGiamTru += SoTien` (không vượt `TongTien`), tính lại trạng thái. Điều chỉnh tăng tiền luôn là hóa đơn `KHAC` mới, không sửa hóa đơn cũ. Nhân viên lập phiếu; quản trị viên duyệt (ma trận ở mục 8.2).

### 6.5 Hạn thanh toán, quá hạn, phạt

- Hạn thanh toán: `HAN_THANH_TOAN_NGAY` (mặc định 10 ngày kể từ ngày phát hành); hóa đơn cọc theo `HAN_DAT_COC_GIO`.
- Thông báo trước và sau hạn: job hằng ngày (giữ `OverdueBillService`, đổi sang đọc `vw_HoaDonCongNo` để gồm hóa đơn "một phần"; không tự đổi trạng thái).
- Phạt trễ: 5.7. Chặn xếp phòng/gia hạn khi nợ quá hạn vượt `NGUONG_NO_CHAN_GIA_HAN` là chính sách (Q6).

### 6.6 Cọc và quyết toán khi trả phòng

**Cọc**
- Hóa đơn `COC` (một dòng "Tiền cọc") thuộc Hợp đồng gốc của chuỗi. `Cọc đang giữ = Σ Biên lai hiệu lực của hóa đơn COC - Σ Biên lai TRU_COC đã áp - Σ phiếu chi hoàn cọc` (`vw_TienCoc`, theo `MaHopDongGoc`).
- Cọc **không** bù cho tiền thuê tháng đang ở; chỉ dùng ở quyết toán, trừ khi chủ cho phép bù (Q9).

**Quyết toán** (`QuyetToan` + `QuyetToanChiTiet`)

| Dòng (`Loai`) | Nguồn | Dấu |
|---------------|-------|-----|
| `HOA_DON_TON` | Mọi hóa đơn đã phát hành còn nợ (kể cả phạt) | Khấu trừ |
| `HOA_DON_CUOI` | Hóa đơn kỳ cuối do `sp_HoaDon_SinhKyCuoi` | Khấu trừ |
| `DEN_BU` | Đền bù hư hại, mất tài sản (nhân viên nhập, kèm ghi chú/ảnh) | Khấu trừ |
| `PHAT_BAO_TRUOC` | Mất cọc do trả trước hạn/không báo trước (nếu chủ bật) | Khấu trừ |
| `KHAC` | Khoản khác, cần lý do | Khấu trừ |

Công thức: `TongKhauTru = Σ dòng`; nếu `TongKhauTru ≤ TienCocDaThu` thì `SoTienHoan = TienCocDaThu - TongKhauTru`, ngược lại `SoTienThuThem = TongKhauTru - TienCocDaThu`.

Quy trình: nhân viên lập quyết toán (`Nhap`) → quản trị viên duyệt → khi duyệt, SP tạo Biên lai loại `TRU_COC` cho từng hóa đơn tồn/hóa đơn cuối (tính lại trạng thái chúng) → nếu `SoTienHoan > 0` tạo `PhieuChi` hoàn cọc → Hợp đồng `DaThanhLy`. Nếu `SoTienThuThem > 0` thì khoản thiếu vẫn là nợ trên hóa đơn (`ChuaThanhToan`), khách `DaTraPhong` vẫn thấy nợ và báo cáo công nợ có dòng này.

**Ví dụ** (khách D của 5.9a trả phòng ngày 20/7/2027; cọc đã thu 1.000.000 = 2 × 500.000):

| Khoản | Số tiền |
|-------|---------|
| Hóa đơn tháng 6 còn nợ (5.9a) | 384.999 |
| Hóa đơn kỳ cuối 1 đến 20/7: thuê `500.000 × 20/31` = 322.581; internet `50.000 × 20/31` = 32.258; điện + nước (giả định) 140.000 | 494.839 |
| Đền bù kính vỡ | 200.000 |
| Phạt vi phạm chưa nộp | 100.000 |
| **Tổng khấu trừ** | **1.179.838** |
| Cọc đã thu | 1.000.000 |
| **Khách phải nộp thêm** | **179.838** |

Nếu tháng 6 đã đóng đủ và không có phạt: khấu trừ = 494.839 + 200.000 = 694.839, **hoàn lại 305.161**.

### 6.7 Dư có, hoàn tiền

Khách trả thừa hoặc hóa đơn bị giảm sau khi đã thu: phần dư hiện trên hóa đơn (`SoTienDaThu > Phải thu`) và chỉ hoàn bằng `PhieuChi` (`LoaiChi = 'HOAN_THU_THUA'`, quản trị viên duyệt) hoặc bù vào hóa đơn kế tiếp (quản trị viên thao tác, có nhật ký). Không tự động bù.

### 6.8 Khóa sổ kỳ

`KyThu(Nam, Thang)` có ba trạng thái: `Mo` → `DaChotChiSo` → `DaKhoa`.

| Hành động | Điều kiện | Ai |
|-----------|-----------|----|
| Nhập/sửa chỉ số điện nước | Kỳ `Mo` | Nhân viên, quản trị viên |
| Chốt chỉ số | Kỳ `Mo`; mọi phòng có Hợp đồng hiệu lực đã có chỉ số hoặc được bỏ qua có lý do, và đã có Biểu giá | Nhân viên, quản trị viên |
| Sinh hóa đơn (`Nhap`) | Kỳ `DaChotChiSo` | Nhân viên, quản trị viên |
| Phát hành hóa đơn | Hóa đơn `Nhap` | Quản trị viên |
| Khóa sổ | Mọi hóa đơn của kỳ đã phát hành hoặc hủy, không còn `Nhap` | Quản trị viên |
| Mở lại sổ | Lý do bắt buộc, nhật ký, chỉ mở kỳ mới nhất đã khóa | Quản trị viên |

Sau khi khóa: `ChiSoDienNuoc` của kỳ không sửa được (SP/trigger kiểm), không sinh hóa đơn `HANG_THANG` mới cho kỳ đó. Thu tiền và hủy Biên lai vẫn diễn ra bình thường (là sự kiện của ngày thao tác). Dịch vụ theo lượt phát sinh sau khi kỳ khóa được tính vào kỳ mở gần nhất.

### 6.9 Thanh toán online qua Cloudflare Tunnel

Hệ thống ra Internet qua Cloudflare Tunnel ([ADR 0002](../adr/0002-cloudflare-tunnel-lam-cua-vao-internet.md)); mọi service nghe `127.0.0.1`. Thanh toán online (P3) cần:
- Điểm nhận webhook công khai `POST /user/api/payments/webhook` (`[AllowAnonymous]`), xác thực **chữ ký HMAC** của nhà cung cấp (không tin IP nguồn, vì request đi qua tunnel), kiểm số tiền khớp hóa đơn, idempotent theo `MaThamChieu` (unique index mục 7). Có thể đặt thêm quy tắc rate limit/WAF của Cloudflare riêng cho đường dẫn này.
- Yêu cầu thanh toán tạo phía server từ `MaHoaDon` (số tiền lấy từ DB, không nhận từ client).
- Trước khi có cổng thanh toán: khách xem mã QR chuyển khoản (nội dung chứa số hóa đơn), nhân viên đối soát và lập Biên lai `CHUYEN_KHOAN`.
- IP của khách trong nhật ký lấy theo cách đã mô tả ở mục 8.2 của đặc tả định danh (`CF-Connecting-IP`, chỉ tin khi kết nối từ loopback; mục này ghi rõ cần kiểm chứng trên môi trường thật).

---

## 7. Mô hình dữ liệu (DDL phác thảo + SP)

Quy ước: bảng mới dùng `DATETIME2` UTC cho mốc thời gian, `MaKhach` thay `MaSinhVien` (bảng khách là `KhachThue`). Cột tiền `DECIMAL(18,2)`. Mã trạng thái ASCII (D15). Không dùng `IsDeleted` cho bảng tiền. Script nên viết dạng `IF NOT EXISTS`/`CREATE OR ALTER` để chạy lại được.

### 7.1 Cấu hình hệ thống

```sql
CREATE TABLE CauHinhHeThong (
    Khoa          NVARCHAR(60)  NOT NULL PRIMARY KEY,
    GiaTri        NVARCHAR(200) NOT NULL,
    MoTa          NVARCHAR(300) NULL,
    NgayCapNhat   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    NguoiCapNhat  INT           NULL
);
-- Khóa mặc định đề xuất:
-- GIAM_TOI_DA_OFFICER_PCT=10, GIU_CHO_KHACH_GIO=72, HAN_DAT_COC_GIO=72, GIU_CHO_ADMIN_GIO=48,
-- HOP_DONG_TOI_DA_THANG=12, HOP_DONG_TOI_THIEU_NGAY=1, HAN_THANH_TOAN_NGAY=10,
-- PHAT_TRE_PCT_NGAY=0.05, PHAT_TRE_TRAN_PCT=10, PHAT_TRE_AN_HAN_NGAY=3, BAO_TRUOC_NGAY=30,
-- HE_SO_CANH_BAO_DIEN_NUOC=3, NGUONG_NO_CHAN_GIA_HAN=0
```
Sửa cấu hình là thao tác quản trị viên và có nhật ký.

### 7.2 Giá niêm yết phòng

```sql
ALTER TABLE Phong ADD GioiTinhQuyDinh NVARCHAR(10) NOT NULL CONSTRAINT DF_Phong_GioiTinh DEFAULT N'Tự do';
ALTER TABLE Phong ADD CONSTRAINT CK_Phong_GioiTinh CHECK (GioiTinhQuyDinh IN (N'Nam', N'Nữ', N'Tự do'));
-- Phong.GiaPhong: giữ để tương thích, không dùng tính tiền; migrate thành dòng BangGiaPhong rồi bỏ.

CREATE TABLE BangGiaPhong (
    MaBangGiaPhong INT IDENTITY(1,1) PRIMARY KEY,
    MaPhong        INT NULL REFERENCES Phong(MaPhong),     -- giá riêng một phòng
    LoaiPhong      NVARCHAR(50) NULL,                       -- hoặc giá theo loại phòng
    ApDungTu       DATE NOT NULL,
    GiaThang       DECIMAL(18,2) NOT NULL,                  -- đồng/giường/tháng
    GiaNgay        DECIMAL(18,2) NULL,                      -- đồng/giường/ngày (khách ngắn ngày)
    GiaSan         DECIMAL(18,2) NOT NULL,                  -- giá tối thiểu nhân viên được chốt không cần quản trị viên
    SoThangCoc     DECIMAL(3,1) NOT NULL DEFAULT 2,
    GhiChu         NVARCHAR(300) NULL,
    NguoiTao       INT NOT NULL,
    NgayTao        DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_BGP_PhamVi CHECK ((MaPhong IS NOT NULL AND LoaiPhong IS NULL) OR (MaPhong IS NULL AND LoaiPhong IS NOT NULL)),
    CONSTRAINT CK_BGP_Ngay1  CHECK (DAY(ApDungTu) = 1),
    CONSTRAINT CK_BGP_Gia    CHECK (GiaThang > 0 AND GiaSan > 0 AND GiaSan <= GiaThang AND (GiaNgay IS NULL OR GiaNgay > 0)),
    CONSTRAINT CK_BGP_Coc    CHECK (SoThangCoc >= 0 AND SoThangCoc <= 6)
);
CREATE UNIQUE INDEX UX_BGP_Phong ON BangGiaPhong(MaPhong, ApDungTu)   WHERE MaPhong IS NOT NULL;
CREATE UNIQUE INDEX UX_BGP_Loai  ON BangGiaPhong(LoaiPhong, ApDungTu) WHERE LoaiPhong IS NOT NULL;
```

### 7.3 Dịch vụ, Biểu giá, Bậc giá, gán

```sql
CREATE TABLE DichVu (
    MaDichVu     INT IDENTITY(1,1) PRIMARY KEY,
    MaCode       VARCHAR(20)   NOT NULL,             -- DIEN, NUOC, INTERNET, RAC, GUI_XE, GIAT
    TenDichVu    NVARCHAR(100) NOT NULL,
    LoaiTinh     VARCHAR(15)   NOT NULL,             -- DONG_HO | CO_DINH_THANG | THEO_LUOT
    CachChia     VARCHAR(15)   NOT NULL,             -- THEO_NGUOI | THEO_PHONG | THEO_HOP_DONG
    DonViTinh    NVARCHAR(20)  NOT NULL,             -- kWh, m3, tháng, xe, lượt
    CotChiSo     VARCHAR(12)   NULL,                 -- ChiSoDien | ChiSoNuoc (chỉ DONG_HO)
    BatBuoc      BIT NOT NULL DEFAULT 0,
    TuDongGan    BIT NOT NULL DEFAULT 0,             -- tự thêm vào Hợp đồng khi xếp phòng
    KhachTuDangKy BIT NOT NULL DEFAULT 0,
    TinhTheoNgayKhiDangKy BIT NOT NULL DEFAULT 1,
    KieuHuy      VARCHAR(10) NOT NULL DEFAULT 'CUOI_KY',   -- CUOI_KY | NGAY_HUY
    ThueSuatPct  DECIMAL(5,2) NOT NULL DEFAULT 0,
    TrangThai    BIT NOT NULL DEFAULT 1,
    NguoiTao     INT NULL, NgayTao DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_DV_Loai   CHECK (LoaiTinh IN ('DONG_HO','CO_DINH_THANG','THEO_LUOT')),
    CONSTRAINT CK_DV_Chia   CHECK (CachChia IN ('THEO_NGUOI','THEO_PHONG','THEO_HOP_DONG')),
    CONSTRAINT CK_DV_Huy    CHECK (KieuHuy IN ('CUOI_KY','NGAY_HUY')),
    CONSTRAINT CK_DV_CotChiSo CHECK ((LoaiTinh = 'DONG_HO' AND CotChiSo IN ('ChiSoDien','ChiSoNuoc')) OR (LoaiTinh <> 'DONG_HO' AND CotChiSo IS NULL)),
    CONSTRAINT CK_DV_Thue   CHECK (ThueSuatPct BETWEEN 0 AND 100)
);
CREATE UNIQUE INDEX UX_DichVu_MaCode ON DichVu(MaCode);

-- Biểu giá: bộ Bậc giá có tên, thuộc một Dịch vụ
CREATE TABLE BieuGia (
    MaBieuGia   INT IDENTITY(1,1) PRIMARY KEY,
    MaDichVu    INT NOT NULL REFERENCES DichVu(MaDichVu),
    TenBieuGia  NVARCHAR(100) NOT NULL,
    MoTa        NVARCHAR(300) NULL,
    SanTieuThu  DECIMAL(12,3) NOT NULL DEFAULT 0,       -- tiêu thụ tối thiểu tính tiền mỗi phòng/kỳ (thay CauHinhPhi.MucToiThieu)
    CanCuPhapLy NVARCHAR(200) NULL,                     -- ví dụ số quyết định biểu giá
    TrangThai   VARCHAR(10) NOT NULL DEFAULT 'HoatDong',-- HoatDong | LuuTru
    NguoiTao    INT NOT NULL, NgayTao DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_BieuGia_DichVu UNIQUE (MaBieuGia, MaDichVu),
    CONSTRAINT CK_BieuGia_San CHECK (SanTieuThu >= 0),
    CONSTRAINT CK_BieuGia_TT  CHECK (TrangThai IN ('HoatDong','LuuTru'))
);
CREATE UNIQUE INDEX UX_BieuGia_Ten ON BieuGia(MaDichVu, TenBieuGia) WHERE TrangThai = 'HoatDong';

-- Bậc giá: chỉ lưu cận trên lũy kế; cận dưới = cận trên bậc trước (bậc 1 từ 0)
CREATE TABLE BieuGiaBac (
    MaBieuGia INT NOT NULL REFERENCES BieuGia(MaBieuGia),
    ThuTu     TINYINT NOT NULL,
    DenSo     DECIMAL(12,3) NULL,              -- NULL = vô hạn (chỉ bậc cuối)
    DonGia    DECIMAL(18,2) NOT NULL,          -- 0 = miễn phí
    PRIMARY KEY (MaBieuGia, ThuTu),
    CONSTRAINT CK_Bac_DenSo  CHECK (DenSo IS NULL OR DenSo > 0),
    CONSTRAINT CK_Bac_DonGia CHECK (DonGia >= 0)
);
CREATE UNIQUE INDEX UX_Bac_Cuoi ON BieuGiaBac(MaBieuGia) WHERE DenSo IS NULL;   -- tối đa một bậc vô hạn

-- Gán Biểu giá cho phòng/tòa/mặc định, có ngày hiệu lực
CREATE TABLE GanBieuGia (
    MaGan     INT IDENTITY(1,1) PRIMARY KEY,
    MaDichVu  INT NOT NULL,
    MaPhong   INT NULL REFERENCES Phong(MaPhong),
    MaToaNha  INT NULL REFERENCES ToaNha(MaToaNha),
    MaBieuGia INT NULL,                         -- NULL = bỏ ghi đè, dùng cấp rộng hơn
    ApDungTu  DATE NOT NULL,
    LyDo      NVARCHAR(300) NULL,
    NguoiTao  INT NOT NULL, NgayTao DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Gan_BieuGia FOREIGN KEY (MaBieuGia, MaDichVu) REFERENCES BieuGia(MaBieuGia, MaDichVu),
    CONSTRAINT CK_Gan_PhamVi  CHECK (MaPhong IS NULL OR MaToaNha IS NULL),
    CONSTRAINT CK_Gan_MacDinh CHECK (MaBieuGia IS NOT NULL OR MaPhong IS NOT NULL OR MaToaNha IS NOT NULL),
    CONSTRAINT CK_Gan_Ngay1   CHECK (DAY(ApDungTu) = 1)
);
CREATE UNIQUE INDEX UX_Gan_Phong   ON GanBieuGia(MaDichVu, MaPhong,  ApDungTu) WHERE MaPhong IS NOT NULL;
CREATE UNIQUE INDEX UX_Gan_Toa     ON GanBieuGia(MaDichVu, MaToaNha, ApDungTu) WHERE MaToaNha IS NOT NULL;
CREATE UNIQUE INDEX UX_Gan_MacDinh ON GanBieuGia(MaDichVu, ApDungTu) WHERE MaPhong IS NULL AND MaToaNha IS NULL;
```

Trigger kiểm Bậc giá và khóa Biểu giá đã gán (lưới an toàn ngoài SP):

```sql
CREATE OR ALTER TRIGGER TR_BieuGiaBac_HopLe ON BieuGiaBac AFTER INSERT, UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @ids TABLE (MaBieuGia INT PRIMARY KEY);
    INSERT @ids SELECT MaBieuGia FROM inserted UNION SELECT MaBieuGia FROM deleted;

    IF EXISTS (SELECT 1 FROM GanBieuGia g JOIN @ids i ON i.MaBieuGia = g.MaBieuGia)
        THROW 51010, N'Biểu giá đã được gán, không sửa bậc. Hãy nhân bản thành Biểu giá mới.', 1;

    IF EXISTS (
        SELECT 1 FROM (
            SELECT b.ThuTu, b.DenSo,
                   LAG(b.DenSo) OVER (PARTITION BY b.MaBieuGia ORDER BY b.ThuTu) AS DenSoTruoc,
                   ROW_NUMBER() OVER (PARTITION BY b.MaBieuGia ORDER BY b.ThuTu)  AS rn,
                   COUNT(*)     OVER (PARTITION BY b.MaBieuGia)                   AS n
            FROM BieuGiaBac b JOIN @ids i ON i.MaBieuGia = b.MaBieuGia) t
        WHERE t.ThuTu <> t.rn                                              -- ThuTu liên tục từ 1
           OR (t.rn = t.n AND t.DenSo IS NOT NULL)                         -- bậc cuối phải vô hạn
           OR (t.rn < t.n AND t.DenSo IS NULL)                             -- bậc giữa không được vô hạn
           OR (t.DenSo IS NOT NULL AND t.DenSoTruoc IS NOT NULL AND t.DenSo <= t.DenSoTruoc))  -- tăng nghiêm ngặt
        THROW 51011, N'Bậc giá không hợp lệ: cận trên phải tăng dần, chỉ bậc cuối được bỏ trống.', 1;
END;
```
Biểu giá không có bậc nào hoặc Dịch vụ không phải đồng hồ có nhiều hơn một bậc do `sp_BieuGia_Luu` chặn (kiểm trên toàn khối trước khi ghi).

### 7.4 Hợp đồng (mở rộng) và bảng liên quan

```sql
ALTER TABLE HopDong ADD
    MaDonDangKy      INT NULL REFERENCES DonDangKy(MaDon),
    MaHopDongTruoc   INT NULL REFERENCES HopDong(MaHopDong),
    MaHopDongGoc     INT NULL REFERENCES HopDong(MaHopDong),      -- gốc của chuỗi; NULL = chính nó
    LyDoTao          VARCHAR(12) NOT NULL CONSTRAINT DF_HD_LyDoTao DEFAULT 'MOI',   -- MOI | GIA_HAN | CHUYEN_PHONG
    GiaNiemYet       DECIMAL(18,2) NULL,                          -- chụp tại ngày đề xuất
    SoTienGiam       DECIMAL(18,2) NOT NULL CONSTRAINT DF_HD_Giam DEFAULT 0,   -- = GiaNiemYet - GiaPhong
    LyDoGiam         NVARCHAR(300) NULL,
    DonViTinhGia     VARCHAR(5) NOT NULL CONSTRAINT DF_HD_DV DEFAULT 'THANG',
    TienCoc          DECIMAL(18,2) NOT NULL CONSTRAINT DF_HD_Coc DEFAULT 0,
    SoNguoiO         TINYINT NOT NULL CONSTRAINT DF_HD_SoNguoi DEFAULT 1,
    NgayTinhTienTu   DATE NULL,                                   -- NULL = NgayBatDau
    NgayTinhTienDen  DATE NULL,                                   -- NULL = NgayTraPhong/NgayKetThuc
    HanGiuCho        DATETIME2 NULL,
    DangGiuGiuong    BIT NOT NULL CONSTRAINT DF_HD_Giu DEFAULT 0,
    NguoiDeXuat      INT NULL, NgayDeXuat DATETIME2 NULL,
    NguoiDuyetGia    INT NULL, NgayDuyetGia DATETIME2 NULL,
    KhachXacNhanLuc  DATETIME2 NULL, KhachXacNhanIP VARCHAR(45) NULL, KhachXacNhanHash VARBINARY(32) NULL,
    ThongTinKhachChup NVARCHAR(MAX) NULL,                         -- JSON bản chụp định danh tại thời điểm ký
    NgayNhanPhong    DATE NULL, NgayTraPhong DATE NULL, LyDoKetThuc NVARCHAR(300) NULL,
    RowVer           ROWVERSION;

ALTER TABLE HopDong ADD CONSTRAINT CK_HD_Gia    CHECK (GiaPhong > 0);   -- thay CK_HopDong_GiaPhong (>= 0)
ALTER TABLE HopDong ADD CONSTRAINT CK_HD_Coc    CHECK (TienCoc >= 0 AND SoNguoiO BETWEEN 1 AND 8);
ALTER TABLE HopDong ADD CONSTRAINT CK_HD_DonVi  CHECK (DonViTinhGia IN ('THANG','NGAY'));
ALTER TABLE HopDong ADD CONSTRAINT CK_HD_LyDoTao CHECK (LyDoTao IN ('MOI','GIA_HAN','CHUYEN_PHONG'));
ALTER TABLE HopDong ADD CONSTRAINT CK_HD_NgayTinh CHECK (
    (NgayTinhTienTu IS NULL OR NgayTinhTienTu >= NgayBatDau)
    AND (NgayTinhTienDen IS NULL OR NgayTinhTienTu IS NULL OR NgayTinhTienDen >= NgayTinhTienTu));
ALTER TABLE HopDong ADD CONSTRAINT CK_HD_TrangThai CHECK (TrangThai IN
    ('ChoAdminDuyet','ChoKhachXacNhan','ChoDatCoc','CoHieuLuc','ChoQuyetToan',
     'DaThanhLy','DaThayThe','AdminTuChoi','KhachTuChoi','HetHanGiuCho','DaHuy'));
ALTER TABLE HopDong ADD CONSTRAINT CK_HD_Giu CHECK (
    (TrangThai IN ('ChoAdminDuyet','ChoKhachXacNhan','ChoDatCoc','CoHieuLuc') AND DangGiuGiuong = 1)
 OR (TrangThai NOT IN ('ChoAdminDuyet','ChoKhachXacNhan','ChoDatCoc','CoHieuLuc') AND DangGiuGiuong = 0));

CREATE UNIQUE INDEX UX_HopDong_Giuong_Giu ON HopDong(MaGiuong) WHERE DangGiuGiuong = 1;
CREATE UNIQUE INDEX UX_HopDong_Khach_Giu  ON HopDong(MaKhach)  WHERE DangGiuGiuong = 1;   -- MaSinhVien cũ đổi thành MaKhach
CREATE INDEX IX_HopDong_HanGiuCho ON HopDong(HanGiuCho) WHERE DangGiuGiuong = 1 AND HanGiuCho IS NOT NULL;
```
Ghi chú: `GiaPhong` giữ tên cũ để FE/SP hiện có đọc được, ngữ nghĩa là **Giá thuê**. `CK_HopDong_GiaPhong` cũ (`02_Constraints.sql:122-126`) được thay bằng `> 0`. Dữ liệu cũ chưa có `ThongTinKhachChup` được bù khi migrate.

```sql
CREATE TABLE HopDongLichSu (
    MaLichSu   BIGINT IDENTITY(1,1) PRIMARY KEY,
    MaHopDong  INT NOT NULL REFERENCES HopDong(MaHopDong),
    TuTrangThai VARCHAR(20) NULL, DenTrangThai VARCHAR(20) NOT NULL,
    NguoiThucHien INT NULL, VaiTro VARCHAR(10) NULL,   -- NULL khi job/hệ thống
    LyDo       NVARCHAR(300) NULL,
    Snapshot   NVARCHAR(MAX) NULL,                     -- JSON Giá thuê, cọc, Dịch vụ, Biểu giá điện nước tại thời điểm chuyển
    ThoiGian   DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_HDLS_Json CHECK (Snapshot IS NULL OR ISJSON(Snapshot) = 1)
);
CREATE INDEX IX_HDLS_HopDong ON HopDongLichSu(MaHopDong, ThoiGian);

CREATE TABLE HopDongDichVu (
    MaHDDV     INT IDENTITY(1,1) PRIMARY KEY,
    MaHopDong  INT NOT NULL REFERENCES HopDong(MaHopDong),
    MaDichVu   INT NOT NULL REFERENCES DichVu(MaDichVu),
    SoLuong    DECIMAL(9,2) NOT NULL DEFAULT 1,        -- số xe, số thiết bị
    TuNgay     DATE NOT NULL,
    DenNgay    DATE NULL,                              -- ngày cuối còn hiệu lực; NULL = đang mở
    GiaChot    DECIMAL(18,2) NULL,                     -- NULL = theo Biểu giá; không dùng cho DONG_HO
    LyDoGiaChot NVARCHAR(300) NULL, NguoiDuyetGia INT NULL,
    TrangThai  VARCHAR(10) NOT NULL DEFAULT 'HieuLuc',
    NguoiTao   INT NULL, NgayTao DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_HDDV_SL   CHECK (SoLuong > 0),
    CONSTRAINT CK_HDDV_Ngay CHECK (DenNgay IS NULL OR DenNgay >= TuNgay),
    CONSTRAINT CK_HDDV_Gia  CHECK (GiaChot IS NULL OR GiaChot >= 0),
    CONSTRAINT CK_HDDV_TT   CHECK (TrangThai IN ('HieuLuc','DaHuy'))
);
CREATE UNIQUE INDEX UX_HDDV_Mo ON HopDongDichVu(MaHopDong, MaDichVu) WHERE DenNgay IS NULL AND TrangThai = 'HieuLuc';
CREATE INDEX IX_HDDV_DichVu ON HopDongDichVu(MaDichVu, TuNgay);

CREATE TABLE DichVuSuDung (       -- Dịch vụ theo lượt
    MaSuDung   BIGINT IDENTITY(1,1) PRIMARY KEY,
    MaHopDong  INT NOT NULL REFERENCES HopDong(MaHopDong),
    MaDichVu   INT NOT NULL REFERENCES DichVu(MaDichVu),
    NgaySuDung DATE NOT NULL,
    SoLuong    DECIMAL(9,2) NOT NULL CHECK (SoLuong > 0),
    DonGia     DECIMAL(18,2) NOT NULL CHECK (DonGia >= 0),     -- chụp tại thời điểm ghi
    GhiNhanBoi INT NOT NULL,
    MaChiTiet  INT NULL REFERENCES ChiTietHoaDon(MaChiTiet),   -- NULL = chưa tính vào hóa đơn
    TrangThai  VARCHAR(10) NOT NULL DEFAULT 'HieuLuc'
);
CREATE INDEX IX_DVSD_ChuaTinh ON DichVuSuDung(MaHopDong) WHERE MaChiTiet IS NULL AND TrangThai = 'HieuLuc';

-- Nguyện vọng thuê (mở rộng DonDangKy, MaSinhVien đổi thành MaKhach)
ALTER TABLE DonDangKy ADD LoaiPhongMongMuon NVARCHAR(50) NULL, NgayVaoDuKien DATE NULL, ThoiHanThang TINYINT NULL;
CREATE TABLE DonDangKyDichVu (
    MaDon INT NOT NULL REFERENCES DonDangKy(MaDon),
    MaDichVu INT NOT NULL REFERENCES DichVu(MaDichVu),
    SoLuong DECIMAL(9,2) NOT NULL DEFAULT 1 CHECK (SoLuong > 0),
    PRIMARY KEY (MaDon, MaDichVu));
-- Mỗi khách tối đa một đơn đang mở (TrangThai ASCII: Moi | DangXuLy | DaXepPhong | TuChoi | KhachHuy):
CREATE UNIQUE INDEX UX_DonDangKy_Mo ON DonDangKy(MaKhach) WHERE TrangThai IN ('Moi','DangXuLy') AND IsDeleted = 0;
```

### 7.5 Kỳ thu, chỉ số, chốt đồng hồ

```sql
CREATE TABLE KyThu (
    Nam SMALLINT NOT NULL, Thang TINYINT NOT NULL,
    TrangThai VARCHAR(12) NOT NULL DEFAULT 'Mo',     -- Mo | DaChotChiSo | DaKhoa
    NgayChotChiSo DATETIME2 NULL, NguoiChotChiSo INT NULL,
    NgayKhoa DATETIME2 NULL, NguoiKhoa INT NULL,
    PRIMARY KEY (Nam, Thang),
    CONSTRAINT CK_KyThu_Thang CHECK (Thang BETWEEN 1 AND 12),
    CONSTRAINT CK_KyThu_TT CHECK (TrangThai IN ('Mo','DaChotChiSo','DaKhoa'))
);

ALTER TABLE ChiSoDienNuoc ADD
    NgayGhi DATE NULL,
    LoaiChiSo VARCHAR(10) NOT NULL CONSTRAINT DF_CS_Loai DEFAULT 'THUONG',          -- KHOI_TAO | THUONG
    ThayDongHo BIT NOT NULL CONSTRAINT DF_CS_Thay DEFAULT 0,
    ChiSoDienCuoiDongHoCu INT NULL, ChiSoDienDauDongHoMoi INT NULL,
    ChiSoNuocCuoiDongHoCu INT NULL, ChiSoNuocDauDongHoMoi INT NULL;
CREATE UNIQUE INDEX UX_ChiSo_PhongKy ON ChiSoDienNuoc(MaPhong, Nam, Thang) WHERE IsDeleted = 0;   -- bổ sung DB-18

CREATE TABLE ChotDichVuDongHo (
    MaChot       INT IDENTITY(1,1) PRIMARY KEY,
    MaDichVu     INT NOT NULL REFERENCES DichVu(MaDichVu),
    MaPhong      INT NOT NULL REFERENCES Phong(MaPhong),
    Nam SMALLINT NOT NULL, Thang TINYINT NOT NULL,
    MaBieuGia    INT NOT NULL REFERENCES BieuGia(MaBieuGia),     -- Biểu giá tra tại ngày 1 của kỳ
    ChiSoDau INT NOT NULL, ChiSoCuoi INT NOT NULL,
    TieuThu      DECIMAL(12,3) NOT NULL, TieuThuTinh DECIMAL(12,3) NOT NULL,
    SoNgayKy     TINYINT NOT NULL, TongNguoiNgay INT NOT NULL,
    TongTien     DECIMAL(18,2) NOT NULL,
    ChiTietBac   NVARCHAR(MAX) NULL,                    -- JSON từng bậc: số đơn vị, đơn giá, thành tiền
    TrangThai    VARCHAR(8) NOT NULL DEFAULT 'Nhap',     -- Nhap | Chot | Huy
    NgayTao      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_Chot_Json CHECK (ChiTietBac IS NULL OR ISJSON(ChiTietBac) = 1),
    CONSTRAINT CK_Chot_Tien CHECK (TongTien >= 0 AND TieuThu >= 0)
);
CREATE UNIQUE INDEX UX_Chot_Ky ON ChotDichVuDongHo(MaDichVu, MaPhong, Nam, Thang) WHERE TrangThai <> 'Huy';
```

### 7.6 Hóa đơn, chi tiết, Biên lai

```sql
ALTER TABLE HoaDon ADD
    LoaiHoaDon     VARCHAR(12) NOT NULL CONSTRAINT DF_HoaDon_Loai DEFAULT 'HANG_THANG',   -- COC | HANG_THANG | PHAT | KHAC
    LoaiPhat       VARCHAR(12) NULL,                                                       -- KY_LUAT | TRE_HAN
    MaHoaDonGoc    INT NULL REFERENCES HoaDon(MaHoaDon),                                   -- hóa đơn gốc của phạt trễ
    PhatHanhLuc    DATETIME2 NULL, PhatHanhBoi INT NULL,
    SoTienDaThu    DECIMAL(18,2) NOT NULL CONSTRAINT DF_HoaDon_DaThu DEFAULT 0,
    SoTienGiamTru  DECIMAL(18,2) NOT NULL CONSTRAINT DF_HoaDon_Giam DEFAULT 0,
    HuyLuc DATETIME2 NULL, HuyBoi INT NULL, LyDoHuy NVARCHAR(300) NULL,
    RowVer ROWVERSION;
ALTER TABLE HoaDon ADD CONSTRAINT CK_HoaDon_Loai CHECK (LoaiHoaDon IN ('COC','HANG_THANG','PHAT','KHAC'));
ALTER TABLE HoaDon ADD CONSTRAINT CK_HoaDon_TT   CHECK (TrangThai IN ('Nhap','ChuaThanhToan','MotPhan','DaThanhToan','DaHuy'));
ALTER TABLE HoaDon ADD CONSTRAINT CK_HoaDon_Tien CHECK
    (TongTien >= 0 AND TongTien = ROUND(TongTien, 0) AND SoTienDaThu >= 0 AND SoTienGiamTru >= 0 AND SoTienGiamTru <= TongTien);
ALTER TABLE HoaDon ADD CONSTRAINT CK_HoaDon_PhatHanh CHECK (TrangThai = 'Nhap' OR PhatHanhLuc IS NOT NULL OR TrangThai = 'DaHuy');
-- HANG_THANG bắt buộc có MaHopDong (kiểm trong SP; dữ liệu cũ có thể NULL nên chưa đặt CHECK)
CREATE UNIQUE INDEX UX_HoaDon_HangThang ON HoaDon(MaHopDong, Nam, Thang) WHERE LoaiHoaDon = 'HANG_THANG' AND TrangThai <> 'DaHuy';
CREATE UNIQUE INDEX UX_HoaDon_Coc       ON HoaDon(MaHopDong)             WHERE LoaiHoaDon = 'COC'        AND TrangThai <> 'DaHuy';
CREATE UNIQUE INDEX UX_HoaDon_PhatTre   ON HoaDon(MaHoaDonGoc, Nam, Thang) WHERE LoaiHoaDon = 'PHAT' AND LoaiPhat = 'TRE_HAN' AND TrangThai <> 'DaHuy';
CREATE INDEX IX_HoaDon_Han ON HoaDon(TrangThai, HanThanhToan) WHERE TrangThai IN ('ChuaThanhToan','MotPhan');
CREATE INDEX IX_HoaDon_HopDong ON HoaDon(MaHopDong);

ALTER TABLE ChiTietHoaDon ALTER COLUMN SoLuong DECIMAL(18,3) NOT NULL;      -- hiện INT (01_Tables.sql:373)
ALTER TABLE ChiTietHoaDon ADD
    LoaiDong  VARCHAR(10) NOT NULL CONSTRAINT DF_CTHD_Loai DEFAULT 'KHAC',   -- THUE | DICH_VU | DIEN | NUOC | COC | PHAT | KHAC
    MaDichVu  INT NULL REFERENCES DichVu(MaDichVu),
    MaHopDong INT NULL REFERENCES HopDong(MaHopDong),
    TuNgay DATE NULL, DenNgay DATE NULL,
    MaChot    INT NULL REFERENCES ChotDichVuDongHo(MaChot),
    CongThuc  NVARCHAR(400) NULL;
ALTER TABLE ChiTietHoaDon ADD CONSTRAINT CK_CTHD_Loai CHECK (LoaiDong IN ('THUE','DICH_VU','DIEN','NUOC','COC','PHAT','KHAC'));
ALTER TABLE ChiTietHoaDon ADD CONSTRAINT CK_CTHD_Tien CHECK (ThanhTien >= 0 AND ThanhTien = ROUND(ThanhTien, 0));

ALTER TABLE BienLaiThu ADD
    SoBienLai   VARCHAR(20) NULL,                          -- BL-2027-000123, từ SEQUENCE seq_SoBienLai
    TrangThai   VARCHAR(10) NOT NULL CONSTRAINT DF_BL_TT DEFAULT 'HieuLuc',     -- HieuLuc | DaHuy
    NguonThu    VARCHAR(12) NOT NULL CONSTRAINT DF_BL_Nguon DEFAULT 'TIEN_MAT', -- TIEN_MAT | CHUYEN_KHOAN | ONLINE | TRU_COC
    MaThamChieu NVARCHAR(60) NULL,                         -- mã giao dịch ngân hàng/cổng, chống thu trùng
    HuyLuc DATETIME2 NULL, HuyBoi INT NULL, LyDoHuy NVARCHAR(300) NULL,
    RowVer ROWVERSION;
ALTER TABLE BienLaiThu ADD CONSTRAINT CK_BL_SoTien CHECK (SoTienThu > 0 AND SoTienThu = ROUND(SoTienThu, 0));
ALTER TABLE BienLaiThu ADD CONSTRAINT CK_BL_TT CHECK (TrangThai IN ('HieuLuc','DaHuy'));
ALTER TABLE BienLaiThu ADD CONSTRAINT CK_BL_Nguon CHECK (NguonThu IN ('TIEN_MAT','CHUYEN_KHOAN','ONLINE','TRU_COC'));
CREATE UNIQUE INDEX UX_BL_SoBienLai ON BienLaiThu(SoBienLai) WHERE SoBienLai IS NOT NULL;
CREATE UNIQUE INDEX UX_BL_ThamChieu ON BienLaiThu(MaThamChieu) WHERE MaThamChieu IS NOT NULL AND TrangThai = 'HieuLuc';
CREATE SEQUENCE seq_SoBienLai AS BIGINT START WITH 1 INCREMENT BY 1;
```

Trigger khóa (phác thảo):

```sql
CREATE OR ALTER TRIGGER TR_HoaDon_Khoa ON HoaDon AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM deleted d JOIN inserted i ON i.MaHoaDon = d.MaHoaDon
               WHERE d.PhatHanhLuc IS NOT NULL
                 AND (i.TongTien <> d.TongTien OR i.Thang <> d.Thang OR i.Nam <> d.Nam
                      OR ISNULL(i.MaHopDong,0) <> ISNULL(d.MaHopDong,0) OR i.LoaiHoaDon <> d.LoaiHoaDon
                      OR ISNULL(i.MaKhach,0) <> ISNULL(d.MaKhach,0)))
        THROW 51001, N'Hóa đơn đã phát hành không được sửa. Dùng phiếu điều chỉnh hoặc hủy hóa đơn.', 1;
END;
-- TR_ChiTietHoaDon_Khoa: tương tự, chặn INSERT/UPDATE/DELETE dòng của hóa đơn có PhatHanhLuc IS NOT NULL.
```

### 7.7 Điều chỉnh, chi tiền, quyết toán

```sql
CREATE TABLE PhieuDieuChinh (
    MaPhieu INT IDENTITY(1,1) PRIMARY KEY,
    MaHoaDon INT NOT NULL REFERENCES HoaDon(MaHoaDon),
    SoTien DECIMAL(18,2) NOT NULL CHECK (SoTien > 0 AND SoTien = ROUND(SoTien, 0)),   -- số tiền giảm trừ
    LyDo NVARCHAR(300) NOT NULL,
    TrangThai VARCHAR(10) NOT NULL DEFAULT 'ChoDuyet' CHECK (TrangThai IN ('ChoDuyet','DaDuyet','TuChoi')),
    NguoiLap INT NOT NULL, NgayLap DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    NguoiDuyet INT NULL, NgayDuyet DATETIME2 NULL, LyDoTuChoi NVARCHAR(300) NULL
);

CREATE TABLE PhieuChi (
    MaPhieuChi INT IDENTITY(1,1) PRIMARY KEY,
    SoPhieu VARCHAR(20) NOT NULL,
    MaHopDong INT NULL REFERENCES HopDong(MaHopDong),
    MaQuyetToan INT NULL,
    LoaiChi VARCHAR(15) NOT NULL CHECK (LoaiChi IN ('HOAN_COC','HOAN_THU_THUA')),
    SoTien DECIMAL(18,2) NOT NULL CHECK (SoTien > 0 AND SoTien = ROUND(SoTien, 0)),
    PhuongThuc NVARCHAR(50) NOT NULL, NgayChi DATE NOT NULL,
    TrangThai VARCHAR(10) NOT NULL DEFAULT 'HieuLuc' CHECK (TrangThai IN ('HieuLuc','DaHuy')),
    NguoiLap INT NOT NULL, NguoiDuyet INT NOT NULL, GhiChu NVARCHAR(300) NULL
);
CREATE UNIQUE INDEX UX_PhieuChi_So ON PhieuChi(SoPhieu);

CREATE TABLE QuyetToan (
    MaQuyetToan INT IDENTITY(1,1) PRIMARY KEY,
    MaHopDong INT NOT NULL REFERENCES HopDong(MaHopDong),     -- Hợp đồng cuối của chuỗi; cọc lấy theo MaHopDongGoc
    NgayTraPhong DATE NOT NULL,
    TienCocDaThu DECIMAL(18,2) NOT NULL CHECK (TienCocDaThu >= 0),
    TongKhauTru DECIMAL(18,2) NOT NULL CHECK (TongKhauTru >= 0),
    SoTienHoan DECIMAL(18,2) NOT NULL CHECK (SoTienHoan >= 0),
    SoTienThuThem DECIMAL(18,2) NOT NULL CHECK (SoTienThuThem >= 0),
    TrangThai VARCHAR(14) NOT NULL DEFAULT 'Nhap'
        CHECK (TrangThai IN ('Nhap','ChoAdminDuyet','DaDuyet','HoanTat','DaHuy')),
    NguoiLap INT NOT NULL, NgayLap DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    NguoiDuyet INT NULL, NgayDuyet DATETIME2 NULL, GhiChu NVARCHAR(500) NULL,
    CONSTRAINT CK_QT_CanBang CHECK (TongKhauTru - TienCocDaThu = SoTienThuThem - SoTienHoan
                                    AND (SoTienHoan = 0 OR SoTienThuThem = 0))
);
CREATE UNIQUE INDEX UX_QT_HopDong ON QuyetToan(MaHopDong) WHERE TrangThai <> 'DaHuy';

CREATE TABLE QuyetToanChiTiet (
    MaCT INT IDENTITY(1,1) PRIMARY KEY,
    MaQuyetToan INT NOT NULL REFERENCES QuyetToan(MaQuyetToan),
    Loai VARCHAR(15) NOT NULL CHECK (Loai IN ('HOA_DON_TON','HOA_DON_CUOI','DEN_BU','PHAT_BAO_TRUOC','KHAC')),
    MaHoaDon INT NULL REFERENCES HoaDon(MaHoaDon),
    SoTien DECIMAL(18,2) NOT NULL CHECK (SoTien > 0),
    MoTa NVARCHAR(300) NOT NULL
);
```

### 7.8 Nhật ký kiểm toán

```sql
CREATE TABLE NhatKyKiemToan (
    MaNhatKy   BIGINT IDENTITY(1,1) PRIMARY KEY,
    ThoiGian   DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    MaTaiKhoan INT NULL, VaiTro VARCHAR(10) NULL,
    Nguon      VARCHAR(8) NOT NULL DEFAULT 'SP',          -- SP | TRIGGER | JOB
    HanhDong   VARCHAR(40) NOT NULL,
    BangDoiTuong VARCHAR(40) NOT NULL, MaDoiTuong BIGINT NULL,
    MaHopDong INT NULL, MaKhach INT NULL,
    SoTien     DECIMAL(18,2) NULL,
    GiaTriCu   NVARCHAR(MAX) NULL, GiaTriMoi NVARCHAR(MAX) NULL,   -- JSON
    LyDo       NVARCHAR(300) NULL,
    DiaChiIP   VARCHAR(45) NULL, MaYeuCau VARCHAR(40) NULL,
    HashTruoc  VARBINARY(32) NULL, HashDong VARBINARY(32) NULL,
    CONSTRAINT CK_NK_Json CHECK ((GiaTriCu IS NULL OR ISJSON(GiaTriCu) = 1) AND (GiaTriMoi IS NULL OR ISJSON(GiaTriMoi) = 1))
);
CREATE INDEX IX_NK_DoiTuong ON NhatKyKiemToan(BangDoiTuong, MaDoiTuong);
CREATE INDEX IX_NK_HopDong  ON NhatKyKiemToan(MaHopDong, ThoiGian) WHERE MaHopDong IS NOT NULL;
CREATE INDEX IX_NK_ThoiGian ON NhatKyKiemToan(ThoiGian);
-- Login của ứng dụng: GRANT INSERT, SELECT; DENY UPDATE, DELETE.
```

### 7.9 View

- `vw_HoaDonCongNo`: `HoaDon` + `ConNo = TongTien - SoTienGiamTru - SoTienDaThu`, `QuaHan`, `SoNgayQuaHan`, `TrangThaiHienThi`.
- `vw_TienCoc`: cọc đang giữ theo chuỗi Hợp đồng.
- `vw_GiuongTrangThai`: trạng thái giường tính từ Hợp đồng (đối chiếu `Giuong.TrangThai` lưu).
- `vw_NguoiNgayPhongKy`: người-ngày theo phòng, kỳ, theo `NgayTinhTienTu/Den` (đầu vào của 5.4).
- `vw_BieuGiaPhongHienTai`: Biểu giá điện/nước hiện hành và sắp hiệu lực của từng phòng (cho màn hình quản lý và khách).

### 7.10 Danh sách SP mới hoặc đổi

Mọi SP ghi dữ liệu: `SET XACT_ABORT ON`, `BEGIN TRY ... BEGIN CATCH` (kiểm `@@TRANCOUNT`/`XACT_STATE()` rồi `THROW`), kiểm `@@ROWCOUNT`, gọi `sp_NhatKy_Ghi` trong cùng transaction. Người thao tác **không** nhận qua tham số từ client: ứng dụng đặt `SESSION_CONTEXT` (`sp_set_session_context 'MaTaiKhoan', ...`, `'VaiTro'`, `'IP'`) ngay sau khi mở kết nối, SP đọc bằng `SESSION_CONTEXT` (pooling reset context nên đặt lại mỗi lần mở).

| SP | Chữ ký (rút gọn) | Mục đích | Txn / khóa |
|----|------------------|----------|-----------|
| `sp_BangGiaPhong_Them` | `@MaPhong?, @LoaiPhong?, @ApDungTu, @GiaThang, @GiaNgay?, @GiaSan, @SoThangCoc` | Thêm phiên bản giá niêm yết | Txn; từ chối `ApDungTu` ≤ kỳ đã khóa |
| `sp_DichVu_Tao` / `_Sua` | `@MaCode, @Ten, @LoaiTinh, @CachChia, ...` | Quản lý danh mục Dịch vụ | Txn |
| `sp_BieuGia_Luu` | `@MaBieuGia?, @MaDichVu, @Ten, @MoTa, @SanTieuThu, @CanCuPhapLy, @BacJson` | Tạo/sửa **nguyên khối** Biểu giá + Bậc giá; kiểm hợp lệ (7.3, 4.4); từ chối sửa nếu đã gán | Txn; `UPDLOCK` trên `BieuGia` |
| `sp_BieuGia_NhanBan` | `@MaBieuGia, @Ten, @HeSo = 1` | Sao chép Biểu giá, nhân cận trên với `@HeSo` (ví dụ ×4 cho phòng 4 người) | Txn |
| `sp_BieuGia_XemTruoc` | `@MaBieuGia, @SoTieuThu, @NguoiNgayJson?` | Tính thử tiền theo bậc và chia thử cho các người ở; không ghi | Không ghi |
| `sp_BieuGia_LuuTru` | `@MaBieuGia` | Ẩn Biểu giá không còn được gán hiện hành | Txn |
| `sp_BieuGia_Gan` | `@MaDichVu, @MaPhong?, @MaToaNha?, @MaBieuGia?, @NgayYeuCau?, @ApDungTuYeuCau?, @LyDo` | Gán Biểu giá; đặt `ApDungTu` = ngày 1 tháng sau (C3), trả `ApDungTu` thực tế | Txn; từ chối nếu đã có dòng cùng khóa |
| `sp_BieuGia_GanHangLoat` | `@MaDichVu, @MaBieuGia?, @MaToaNha?, @Tang?, @LoaiPhong?, @DanhSachPhongJson?, @NgayYeuCau?` | Gán nhiều phòng một lần, trả phòng bị bỏ qua | Txn |
| `sp_Phong_SoDo` | `@MaToaNha?, @NgayVao, @GioiTinh?` | Sơ đồ phòng/giường theo trạng thái thật + giá niêm yết + Biểu giá điện/nước | Đọc; nên bật `READ_COMMITTED_SNAPSHOT` |
| `sp_XepPhong_XemTruoc` | `@MaKhach, @MaGiuong, @NgayBatDau, @NgayKetThuc, @GiaPhong, @TienCoc, @DichVuJson` | Trả dòng hóa đơn tháng đầu (prorate), cọc, Biểu giá điện nước hiện hành, cờ `CanAdminDuyet` | Không ghi |
| `sp_XepPhong_DeXuat` | cùng tham số, thêm `@LyDoGiam, @MaDonDangKy?` | Tạo Hợp đồng giữ chỗ + Dịch vụ + lịch sử | Txn; `UPDLOCK, HOLDLOCK` trên `Giuong`; bắt lỗi 2601/2627 |
| `sp_XepPhong_AdminDuyet` | `@MaHopDong, @QuyetDinh ('DUYET'/'TU_CHOI'), @LyDo, @RowVer` | Quản trị viên duyệt/từ chối, đặt lại hạn giữ chỗ | Txn; `UPDLOCK` trên `HopDong`; kiểm `RowVer` |
| `sp_XepPhong_KhachXacNhan` | `@MaHopDong, @DongY BIT, @LyDo, @IP, @NoiDungHash` | Khách xác nhận/từ chối; phát hành hóa đơn cọc; `@MaKhach` lấy từ `SESSION_CONTEXT` | Txn; kiểm Hợp đồng thuộc khách, chưa hết hạn, hash khớp bản chụp |
| `sp_XepPhong_NhaGiuChoHetHan` | `@MaGiuong?` | Nhả giữ chỗ quá hạn, hủy hóa đơn cọc chưa thu | Txn; job hằng giờ và đầu `DeXuat` |
| `sp_HopDong_KichHoat` | `@MaHopDong` | Khi đủ cọc: `CoHieuLuc`, giường `Đã có người`; gọi `sp_KhachThue_ChuyenDangO` nếu đủ điều kiện | Txn; gọi từ `sp_BienLaiThu_Create`, không từ API |
| `sp_HopDong_NhanPhong` | `@MaHopDong, @NgayNhanPhong` | Thủ tục nhận phòng (sau xác minh thẻ gốc mức 2): `NgayNhanPhong`, `sp_KhachThue_ChuyenDangO`, `sp_KhaiBaoCuTru_TaoTuHopDong` | Txn |
| `sp_HopDong_DatTrangThai` | `@MaHopDong, @TrangThaiMoi, @LyDo` | Cửa duy nhất đổi trạng thái Hợp đồng và `DangGiuGiuong`, ghi `HopDongLichSu` | Txn |
| `sp_HopDong_GiaHan` | `@MaHopDong, @NgayKetThucMoi, @GiaMoi?, @LyDo` | Gia hạn (cùng giá hoặc tạo Hợp đồng kế tiếp) | Txn; khóa Hợp đồng |
| `sp_HopDong_ChuyenPhong` | `@MaHopDong, @MaGiuongMoi, @NgayChuyen, @GiaMoi?, @LyDo` | Chuyển phòng (3.7, C4); đặt `NgayTinhTienTu/Den` | Txn; khóa hai giường theo `MaGiuong` tăng dần |
| `sp_HopDong_TraPhong` | `@MaHopDong, @NgayTra, @LyDo` | Đóng Dịch vụ, nhả giường, sinh hóa đơn kỳ cuối nháp | Txn; khóa giường và Hợp đồng |
| `sp_HopDong_HetHan` | `@Ngay` | Job: đưa Hợp đồng quá hạn về `ChoQuyetToan` | Txn từng Hợp đồng |
| `sp_HopDong_DichVu_DangKy` | `@MaHopDong, @MaDichVu, @SoLuong, @TuNgay, @GiaChot?, @LyDo?` | Đăng ký Dịch vụ (khách yêu cầu, nhân viên duyệt hoặc nhân viên tạo); từ chối `@GiaChot` cho Dịch vụ đồng hồ | Txn; chặn chồng ngày |
| `sp_HopDong_DichVu_Huy` | `@MaHDDV, @TheoKieuHuy` | Hủy theo `KieuHuy` | Txn |
| `sp_DichVuSuDung_Ghi` | `@MaHopDong, @MaDichVu, @NgaySuDung, @SoLuong` | Ghi Dịch vụ theo lượt, chụp đơn giá | Txn |
| `sp_Ky_Mo` / `_ChotChiSo` / `_Khoa` / `_MoLai` | `@Nam, @Thang, @LyDo?` | Vòng đời kỳ thu | Txn; `sp_getapplock` theo kỳ |
| `sp_ChiSoDienNuoc_Create` / `_Update` (sửa) | như cũ + `@ThayDongHo...` | Kiểm kỳ chưa khóa, `≥ kỳ trước`, không trùng kỳ, phòng tồn tại | Txn |
| `sp_HoaDon_SinhHangThang` (thay `sp_TaoHoaDonHangThang` và alias `sp_HoaDon_GenerateMonthly`) | `@Nam, @Thang, @MaToaNha?, @ChiXemTruoc BIT` | Sinh hóa đơn `Nhap` theo Hợp đồng (set-based, 5.2 đến 5.5, Biểu giá tại ngày 1 của kỳ), trả danh sách ngoại lệ (thiếu chỉ số, chưa gán Biểu giá, tiêu thụ bất thường) | Txn; `sp_getapplock('SinhHoaDon', kỳ)`; chỉ xóa/tạo lại hóa đơn `Nhap` |
| `sp_HoaDon_SinhKyCuoi` | `@MaHopDong` | Hóa đơn kỳ cuối khi trả phòng | Txn |
| `sp_HoaDon_PhatHanh` | `@MaHoaDon` hoặc `@Nam, @Thang` | Phát hành hóa đơn, đặt hạn, thông báo | Txn; `UPDLOCK` |
| `sp_HoaDon_Huy` | `@MaHoaDon, @LyDo` | Hủy hóa đơn (chưa có Biên lai hiệu lực) | Txn |
| `sp_HoaDon_TinhLaiThanhToan` | `@MaHoaDon` | Nơi duy nhất ghi `SoTienDaThu`/`TrangThai` | Gọi trong txn của bên gọi |
| `sp_BienLaiThu_Create` (viết lại) | `@MaHoaDon, @SoTienThu, @NgayThu, @PhuongThuc, @NguonThu, @MaThamChieu?, @GhiChu?` | Thu tiền (6.3) | Txn; `UPDLOCK, ROWLOCK` trên hóa đơn |
| `sp_BienLaiThu_Huy` | `@MaBienLai, @LyDo` | Hủy Biên lai, tính lại | Txn |
| `sp_PhieuDieuChinh_Lap` / `_Duyet` | `@MaHoaDon, @SoTien, @LyDo` / `@MaPhieu, @QuyetDinh` | Điều chỉnh giảm | Txn; khóa hóa đơn |
| `sp_HoaDon_TaoPhatTre` | `@Ngay` | Job phạt trễ (5.7) | Txn từng hóa đơn |
| `sp_QuyetToan_Lap` / `_ThemDong` / `_Duyet` | xem 6.6 | Quyết toán cọc | Txn; `_Duyet` tạo Biên lai `TRU_COC`, `PhieuChi`, thanh lý Hợp đồng |
| `sp_PhieuChi_Huy` | `@MaPhieuChi, @LyDo` | Hủy phiếu chi (quản trị viên) | Txn |
| `sp_NhatKy_Ghi` | `@HanhDong, @Bang, @MaDoiTuong, @Cu, @Moi, @SoTien, @LyDo, ...` | Ghi nhật ký (mục 10) | Gọi trong txn của bên gọi |
| `sp_Giuong_DongBoTrangThai` | `@MaPhong` | Tính lại trạng thái giường/phòng từ Hợp đồng | Gọi trong txn |

**Bỏ hoặc hạn chế**: `sp_HopDong_Create/Insert/Update/Delete/Confirm` (thay bằng các SP trên; `06_SP_HopDong.sql:84-275`, `:391-503`, `:510-523`); `sp_HoaDon_Create/Insert/Update/Delete` (chỉ giữ cho hóa đơn `KHAC` thủ công có kiểm), `sp_ChiTietHoaDon_Create/Update/Delete` (chỉ cho hóa đơn `Nhap`), `sp_BienLaiThu_Update/Delete`, `sp_TinhTienDien/Nuoc` (dùng `fn_TinhTienBac`), `sp_TaoHoaDonHangThang` và `sp_HoaDon_GenerateMonthly`, `sp_BacGia_*` và `sp_CauHinhPhi_*` (thay bằng `sp_BieuGia_*`), phần tạo Hợp đồng trong `sp_DonDangKy_Update` (`10:151-223`).

**Khóa và transaction cần nhấn mạnh**: `sp_XepPhong_DeXuat`, `sp_XepPhong_KhachXacNhan`, `sp_HopDong_KichHoat`, `sp_HopDong_ChuyenPhong`, `sp_HopDong_TraPhong`, `sp_BieuGia_Gan(HangLoat)`, `sp_HoaDon_SinhHangThang`, `sp_BienLaiThu_Create`, `sp_QuyetToan_Duyet`, `sp_Ky_Khoa`. Thứ tự khóa thống nhất tránh deadlock: `Giuong` (theo `MaGiuong` tăng) → `HopDong` → `HoaDon` → `BienLaiThu`. Nên bật `READ_COMMITTED_SNAPSHOT` để màn hình xem không chặn thao tác ghi.

### 7.11 Chỉ mục bổ sung cho truy vấn tiền

`HoaDon(MaKhach, Nam, Thang)`, `BienLaiThu(MaHoaDon) WHERE TrangThai = 'HieuLuc'`, `ChiTietHoaDon(MaHopDong, MaDichVu)`, `HopDong(TrangThai)`, `HopDong(MaGiuong, NgayBatDau, NgayKetThuc)`, `GanBieuGia(MaDichVu, ApDungTu)`. (Bổ sung cho `Database/03_Indexes.sql`, theo DB-28.)

---

## 8. API & ma trận quyền

Qua Gateway Ocelot: `/admin/{...}` tới KTX-Admin (8001), `/user/{...}` tới KTX-NguoiDung (8002) (`KTX-Gateway/KTX-Gateway/ocelot.json:3-23`). Gateway chỉ cho phép `GET, POST, PUT, DELETE, OPTIONS` (`ocelot.json:5`, `:12`, `:19`), không có `PATCH`, nên mọi hành động chuyển trạng thái dùng `POST` trên sub-route. Gateway không xác thực; mỗi service tự `[Authorize(Roles = ...)]`. Vai trò `Tenant` thay `Student` ở các controller NguoiDung (hiện `[Authorize(Roles = "Student")]`, ví dụ `KTX-NguoiDung/KTX-NguoiDung/Controllers/ContractsController.cs:12`). Giữ kiến trúc 3 service ([ADR 0001](../adr/0001-giu-kien-truc-3-service.md)); logic tiền nằm ở SP nên cả hai service gọi chung.

### 8.1 Bảng API (đề xuất)

**Giá, Dịch vụ, Biểu giá**

| Method | Route (qua gateway) | Service | Vai trò | Mô tả |
|--------|---------------------|---------|---------|-------|
| GET | `/admin/api/pricing/rooms?maPhong=&ngay=` | Admin | Admin, Officer | Giá niêm yết hiệu lực của phòng/loại phòng |
| GET | `/admin/api/pricing/rooms/history?maPhong=` | Admin | Admin, Officer | Lịch sử giá niêm yết |
| POST | `/admin/api/pricing/rooms` | Admin | Admin | Thêm phiên bản giá niêm yết (thay `Phong.GiaPhong`) |
| GET | `/admin/api/services` | Admin | Admin, Officer | Danh mục Dịch vụ (thay `/api/fees`) |
| POST, PUT | `/admin/api/services`, `/admin/api/services/{id}` | Admin | Admin | Tạo/sửa Dịch vụ |
| GET | `/admin/api/tariffs?maDichVu=` | Admin | Admin, Officer | Danh sách Biểu giá |
| GET | `/admin/api/tariffs/{id}` | Admin | Admin, Officer | Chi tiết Biểu giá + các bậc + các phòng đang dùng |
| POST | `/admin/api/tariffs` | Admin | Admin | Tạo Biểu giá, **nguyên khối** (header + mảng bậc), validate toàn bộ (thay `PriceTiersController`) |
| PUT | `/admin/api/tariffs/{id}` | Admin | Admin | Thay nguyên khối bậc; `409` nếu Biểu giá đã được gán |
| POST | `/admin/api/tariffs/{id}/clone` | Admin | Admin | Nhân bản, `{ten, heSo?}` (nhân cận trên với hệ số) |
| POST | `/admin/api/tariffs/{id}/archive` | Admin | Admin | Lưu trữ Biểu giá không còn gán hiện hành |
| POST | `/admin/api/tariffs/{id}/preview` | Admin | Admin, Officer | Xem trước tiền theo số tiêu thụ thử: `{soTieuThu, nguoiNgay?: [{nhan, ngay}]}` trả từng bậc, tổng, chia thử |
| GET | `/admin/api/tariffs/assignments?maPhong=&maToaNha=&maDichVu=` | Admin | Admin, Officer | Lịch sử gán |
| POST | `/admin/api/tariffs/assignments` | Admin | Admin | Gán cho một phòng/tòa/mặc định: `{maDichVu, maPhong?, maToaNha?, maBieuGia|null, ngayYeuCau?, apDungTu?}`; trả `apDungTu` thực tế (ngày 1 tháng sau) |
| POST | `/admin/api/tariffs/assignments/bulk` | Admin | Admin | Gán hàng loạt theo tòa/tầng/loại phòng/danh sách phòng |
| GET | `/admin/api/rooms/{id}/tariffs?ngay=` | Admin | Admin, Officer | Biểu giá điện/nước hiện hành và sắp hiệu lực của phòng |
| GET, PUT | `/admin/api/settings` | Admin | Admin | Đọc/sửa `CauHinhHeThong` |

**Duyệt xếp phòng và Hợp đồng**

| Method | Route | Service | Vai trò | Mô tả |
|--------|-------|---------|---------|-------|
| GET | `/admin/api/registrations`, `/{id}` | Admin | Admin, Officer | Nguyện vọng thuê của khách (có sẵn, `RegistrationController.cs:47`, `:69`), mở rộng trường |
| GET | `/admin/api/rooms/floor-plan?toaNha=&ngayVao=&gioiTinh=` | Admin | Admin, Officer | Sơ đồ phòng/giường theo trạng thái, giá niêm yết, Biểu giá |
| POST | `/admin/api/placements/preview` | Admin | Admin, Officer | Xem trước hóa đơn tháng đầu, cọc, cờ cần quản trị viên |
| POST | `/admin/api/placements` | Admin | Admin, Officer | Gửi đề xuất xếp phòng (giữ chỗ) |
| GET | `/admin/api/placements?trangThai=&maKhach=` | Admin | Admin, Officer | Danh sách đề xuất/Hợp đồng chờ |
| GET | `/admin/api/placements/{id}` | Admin | Admin, Officer | Chi tiết + lịch sử + Dịch vụ + xem trước |
| POST | `/admin/api/placements/{id}/approve` | Admin | Admin | Duyệt (kèm `rowVer`) |
| POST | `/admin/api/placements/{id}/reject` | Admin | Admin | Từ chối (lý do bắt buộc) |
| POST | `/admin/api/placements/{id}/cancel` | Admin | Admin, Officer (đề xuất của mình) | Hủy đề xuất, nhả giữ chỗ |
| GET | `/admin/api/contracts`, `/{id}` | Admin | Admin, Officer | Danh sách/chi tiết (có sẵn, `ContractsController.cs:21`, `:58`) |
| POST | `/admin/api/contracts/{id}/check-in` | Admin | Admin, Officer | Nhận phòng (sau xác minh thẻ gốc mức 2) |
| POST | `/admin/api/contracts/{id}/extend` | Admin | Admin (đổi giá), Officer (cùng giá, trong ngưỡng) | Gia hạn (hiện `ContractsController.cs:231`) |
| POST | `/admin/api/contracts/{id}/transfer` | Admin | Admin, Officer | Chuyển phòng (cũng được gọi khi duyệt yêu cầu chuyển phòng ở `ChangeRequestsController`) |
| POST | `/admin/api/contracts/{id}/terminate` | Admin | Admin, Officer | Trả phòng/chấm dứt |
| POST | `/admin/api/contracts/{id}/services` | Admin | Admin, Officer | Đăng ký Dịch vụ cho Hợp đồng |
| POST | `/admin/api/contracts/{id}/services/{hdDvId}/cancel` | Admin | Admin, Officer | Hủy Dịch vụ |
| POST | `/admin/api/contracts/{id}/service-usage` | Admin | Admin, Officer | Ghi Dịch vụ theo lượt |

Bỏ `POST /api/contracts` và `PUT /api/contracts/{id}` nhận giá từ body (`ContractsController.cs:96-171`).

**Kỳ thu, hóa đơn, thanh toán**

| Method | Route | Service | Vai trò | Mô tả |
|--------|-------|---------|---------|-------|
| GET | `/admin/api/periods` | Admin | Admin, Officer | Trạng thái các kỳ |
| POST | `/admin/api/periods/{nam}/{thang}/close-meters` | Admin | Admin, Officer | Chốt chỉ số |
| POST | `/admin/api/periods/{nam}/{thang}/lock` | Admin | Admin | Khóa sổ |
| POST | `/admin/api/periods/{nam}/{thang}/reopen` | Admin | Admin | Mở lại (lý do bắt buộc) |
| POST, PUT | `/admin/api/meter-readings`, `/{id}` | Admin | Admin, Officer | Nhập/sửa chỉ số (kỳ chưa khóa) |
| POST | `/admin/api/bills/generate` | Admin | Admin, Officer | Sinh hóa đơn nháp, `{nam, thang, maToaNha?, xemTruoc}` (thay `calculate-monthly`, `BillsController.cs:250`) |
| GET | `/admin/api/bills`, `/{id}`, `/{id}/details` | Admin | Admin, Officer | Xem (có sẵn) |
| POST | `/admin/api/bills/issue` | Admin | Admin | Phát hành hàng loạt theo kỳ/danh sách |
| POST | `/admin/api/bills/{id}/issue` | Admin | Admin | Phát hành một hóa đơn |
| POST | `/admin/api/bills/{id}/void` | Admin | Admin | Hủy hóa đơn đã phát hành |
| DELETE | `/admin/api/bills/{id}` | Admin | Admin, Officer | Chỉ cho hóa đơn `Nhap` |
| POST | `/admin/api/bills/{id}/adjustments` | Admin | Admin, Officer | Lập phiếu điều chỉnh giảm |
| POST | `/admin/api/adjustments/{id}/approve`, `/reject` | Admin | Admin | Duyệt/từ chối điều chỉnh |
| POST | `/admin/api/receipts` | Admin | Admin, Officer | Lập Biên lai (`SoTienThu`, `NguonThu`, `MaThamChieu`) |
| POST | `/admin/api/receipts/{id}/void` | Admin | Admin | Hủy Biên lai |
| POST | `/admin/api/settlements` | Admin | Admin, Officer | Lập quyết toán |
| POST | `/admin/api/settlements/{id}/lines` | Admin | Admin, Officer | Thêm dòng đền bù/khấu trừ |
| POST | `/admin/api/settlements/{id}/approve` | Admin | Admin | Duyệt (trừ cọc, hoàn, thanh lý) |
| POST | `/admin/api/settlements/{id}/refund` | Admin | Admin | Lập phiếu chi hoàn cọc |
| GET | `/admin/api/audit-logs?bang=&maDoiTuong=&tu=&den=` | Admin | Admin | Tra nhật ký |

Bỏ: `PUT /api/bills/{id}`, `POST/PUT/DELETE /api/bills/{id}/details...`, `PUT /api/receipts/{id}`, `DELETE /api/receipts/{id}`, `/api/price-tiers`, `/api/fee-configs`, `/api/fees` (thay bằng `services` và `tariffs`).

**Khách (NguoiDung, 8002)**

| Method | Route | Vai trò | Mô tả |
|--------|-------|---------|-------|
| GET, POST | `/user/api/registrations/my-registrations`, `/user/api/registrations` | Tenant | Nguyện vọng thuê của tôi (có sẵn `RegistrationController.cs:46`, `:78`), chỉ khi `DaXacMinh` |
| GET | `/user/api/placements/my`, `/my/{id}` | Tenant | Đề xuất xếp phòng của tôi: phòng, giá niêm yết, Giá thuê (kèm lý do giảm), Dịch vụ, Biểu giá điện/nước của phòng, cọc, xem trước hóa đơn đầu, hạn giữ chỗ |
| POST | `/user/api/placements/my/{id}/accept` | Tenant | Xác nhận (kèm hash điều khoản, OTP tùy chọn) |
| POST | `/user/api/placements/my/{id}/decline` | Tenant | Từ chối |
| GET | `/user/api/contracts/my`, `/my/current` | Tenant | Có sẵn (`ContractsController.cs:22`, `:66`); bỏ `PUT my/{id}/confirm` (`:121`) |
| GET | `/user/api/rooms/current/tariffs` | Tenant | Biểu giá điện/nước phòng tôi đang ở và lịch thay đổi sắp tới |
| GET | `/user/api/services` | Tenant | Danh mục Dịch vụ khách được tự đăng ký + giá hiện hành |
| GET | `/user/api/services/my` | Tenant | Dịch vụ đang dùng |
| POST | `/user/api/services/my` | Tenant | Yêu cầu đăng ký Dịch vụ (chờ nhân viên duyệt nếu cấu hình) |
| POST | `/user/api/services/my/{hdDvId}/cancel` | Tenant | Hủy Dịch vụ theo `KieuHuy` |
| GET | `/user/api/bills/my`, `/my/{id}`, `/my/{id}/details` | Tenant | Có sẵn (`BillsController.cs:21`, `:67`, `:122`); thêm dòng công thức, trạng thái hiển thị |
| GET | `/user/api/bills/my/{id}/pay-info` | Tenant | QR chuyển khoản và số còn nợ |
| GET | `/user/api/receipts/my` | Tenant | Có sẵn (`ReceiptsController.cs:21`) |
| GET | `/user/api/deposit/my` | Tenant | Cọc đang giữ |
| GET | `/user/api/settlement/my` | Tenant | Bản quyết toán (khi trả phòng) |
| POST | `/user/api/payments/intents` | Tenant | (P3) Tạo yêu cầu thanh toán online |
| POST | `/user/api/payments/webhook` | Ẩn danh + chữ ký HMAC | (P3) Nhận kết quả thanh toán |

Mọi route khách lấy `MaKhach` từ token phía server, không nhận từ body hoặc đường dẫn.

### 8.2 Ma trận quyền (tiền)

`C` = được; `—` = không; `Đề nghị` = lập, chờ quản trị viên duyệt. Mọi quyền đều ghi nhật ký.

| Thao tác | Nhân viên (`Officer`) | Quản trị viên (`Admin`) | Khách (`Tenant`) |
|----------|----------------------|-------------------------|------------------|
| Xem giá niêm yết, Dịch vụ, Biểu giá | C | C | Chỉ Biểu giá phòng mình và giá Dịch vụ được đăng ký |
| Tạo/sửa Biểu giá, Dịch vụ, giá niêm yết, cấu hình | — | C | — |
| Gán Biểu giá cho phòng (đơn lẻ, hàng loạt, mặc định) | — | C | — |
| Xem trước tiền theo Biểu giá | C | C | — |
| Đề xuất xếp phòng trong ngưỡng (giảm `≤ 10%`, không dưới `GiaSan`) | C | C | — |
| Đề xuất ngoài ngưỡng (giảm sâu, giảm cọc, dưới sàn) | Đề nghị (Hợp đồng vào `ChoAdminDuyet`) | C (tự duyệt) | — |
| Phụ thu cao hơn giá niêm yết | C (lý do bắt buộc) | C | Thấy rõ khi xác nhận |
| Duyệt/từ chối đề xuất | — | C | — |
| Xác nhận/từ chối đề xuất | — | — | C (chỉ của mình) |
| Nhận phòng | C | C | — |
| Gia hạn cùng giá | C (trong cấu hình) | C | — |
| Gia hạn đổi giá, hủy Hợp đồng đang hiệu lực | — | C | — |
| Chuyển phòng | C (giữ nguyên giá) | C (đổi giá được) | — |
| Đăng ký/hủy Dịch vụ cho Hợp đồng | C | C | Dịch vụ cho phép tự đăng ký, theo `KieuHuy` |
| Giá chốt Dịch vụ thấp hơn Biểu giá | Đề nghị | C | — |
| Nhập/sửa chỉ số điện nước (kỳ mở) | C | C | — |
| Chốt chỉ số | C | C | — |
| Sinh hóa đơn nháp | C | C | — |
| Phát hành hóa đơn | — | C | — |
| Khóa sổ, mở lại sổ | — | C | — |
| Hủy hóa đơn đã phát hành | — | C (lý do bắt buộc) | — |
| Xóa hóa đơn `Nhap` | C | C | — |
| Lập Biên lai | C | C | — |
| Sửa Biên lai | — (không còn thao tác sửa) | — | — |
| Hủy Biên lai | — | C (lý do bắt buộc) | — |
| Lập phiếu điều chỉnh giảm | Đề nghị | C | — |
| Duyệt điều chỉnh, miễn phạt trễ | — | C | — |
| Lập quyết toán, thêm dòng | C | C | — |
| Duyệt quyết toán, lập phiếu chi hoàn cọc | — | C | — |
| Xem nhật ký kiểm toán | — | C | — |
| Xem hóa đơn, Biên lai, cọc, quyết toán của mình | — | — | C |

Điều kiện kèm theo: một người không vừa lập vừa duyệt cùng một phiếu điều chỉnh/quyết toán, trừ khi hệ thống chỉ có một quản trị viên (ghi nhận trong nhật ký). Hiện `FeesController` và `PriceTiersController` cho `Admin,Officer` sửa bảng giá (`FeesController.cs:11`, `PriceTiersController.cs:11`); các controller thay thế chỉ đặt `Admin` cho thao tác ghi. Vai trò kế toán riêng là tùy chọn (Q11).

### 8.3 Bảo mật tối thiểu cho API tiền (hệ thống ra Internet)

- Giá, số tiền, trạng thái, người thao tác luôn do server/SP quyết định.
- `Idempotency-Key` cho `POST /receipts`, `POST /payments/*`: lưu khóa để request gửi lại không tạo Biên lai thứ hai (bổ sung cho `MaThamChieu`).
- Kiểm `rowVer` (optimistic concurrency) khi duyệt, hủy, phát hành, gán Biểu giá để hai người thao tác chồng nhau không ghi đè.
- Giới hạn tần suất trên endpoint xác nhận và thanh toán (rule của Cloudflare ở tunnel hoặc middleware, theo đặc tả định danh mục 8).
- Thông điệp lỗi không trả nguyên văn lỗi SQL ra client (hiện `ex.Message` được trả ở mọi catch, ví dụ `ContractsController.cs:117`).

---

## 9. Màn hình FE

Hiện FE có `pages/admin/Contracts.tsx` (form tạo Hợp đồng nhập tay `giaPhong`, `trangThai`: `Contracts.tsx:20-26`, `:105-130`), `pages/admin/Registrations.tsx` (duyệt đơn chỉ `PUT trangThai`: `:100-108`), `pages/admin/Bills.tsx`, `Receipts.tsx`, `Fees.tsx`, `PriceTiers.tsx`, `FeeConfigs.tsx`, `Rooms.tsx`, `pages/student/Contract.tsx`, `Bills.tsx`, `Fees.tsx`, `Services.tsx` (danh sách cứng, `Services.tsx:26-60`). Route đăng ký ở `Frontend-React/src/App.tsx:83-101` (admin), `:114-125` (student), `:138-145` (officer); endpoint ở `Frontend-React/src/utils/constants.ts:36`, `:42`, `:123-128`. Nhãn hiển thị tiếng Việt ánh xạ từ mã ASCII ở FE.

### 9.1 Nhân viên: màn hình "Xếp phòng" (`/officer/placements/new`, cũng dùng cho quản trị viên)

Quy trình bốn bước trên một trang, bên phải luôn hiện bản xem trước:

```
+-------------------------------------------------------------------------------+
| Xếp phòng cho: Nguyễn Văn A  (CCCD ****1234, DaXacMinh)   Nguyện vọng: phòng 4  |
+------------------------------+------------------------------------------------+
| 1. Chọn giường               | Xem trước (cập nhật theo nhập liệu)            |
|  Tòa [A v] Tầng [1 v]        |  Giường: A101-02   Giá niêm yết 500.000/tháng  |
|  A101 (Nam)  [■][■][□][▨]    |  Giá thuê: [450.000]  (-10,0%, trong ngưỡng)   |
|  A102 (Nữ)   [■][■][■][■]    |  Lý do giảm: [............]                    |
|  A103 (Tự do)[□][□]          |  Cọc: [900.000] (2 tháng)  Hạn giữ chỗ: 72 giờ  |
|  □ trống ■ có người ▨ giữ chỗ |  Cần quản trị viên duyệt: KHÔNG                |
| 2. Thời hạn  [01/07/2027]    |  Điện: Biểu giá "Điện miễn 400 số" (cả phòng)  |
|              [30/06/2028]    |  Nước: Biểu giá "Nước phẳng 15.000"            |
| 3. Giá & cọc                 |  Hóa đơn tháng đầu (T7/2027, dự kiến)          |
| 4. Dịch vụ                   |   Thuê 450.000 | Internet 50.000 | Rác ~10.000  |
|  [x] Điện (tự động)          |   Điện/nước: theo chỉ số cuối kỳ               |
|  [x] Nước (tự động)          |  Cọc phải đóng: 900.000                        |
|  [x] Rác  40.000/phòng       |  Cảnh báo: phòng Nam, khách Nam: hợp lệ        |
|  [ ] Internet 50.000/tháng   |                                                |
|  [ ] Gửi xe 100.000/xe  SL[1]|            [Hủy]  [Gửi đề xuất]                |
+------------------------------+------------------------------------------------+
```

Hành vi:
- **Sơ đồ**: từ `GET /admin/api/rooms/floor-plan`; ô giường ba màu (`Trống`, `Giữ chỗ`, `Đã có người`), lọc theo tòa/tầng/giới tính/loại phòng, tooltip giá niêm yết, số người đang ở và **Biểu giá điện/nước của phòng**. Giường đang giữ chỗ bị vô hiệu hóa.
- **Giá gợi ý**: điền sẵn giá niêm yết; hiển thị `%` chênh lệch, vạch ngưỡng nhân viên (10%) và `GiaSan`; vượt ngưỡng thì nhãn "Sẽ chuyển quản trị viên duyệt" và bắt buộc lý do.
- **Dịch vụ**: Dịch vụ bắt buộc/tự gắn đã tích và khóa; Dịch vụ tùy chọn có số lượng, ngày bắt đầu, ô "giá chốt" chỉ mở khi có quyền; điện, nước chỉ hiển thị Biểu giá (không nhập giá cho từng khách, theo mục 4.5).
- **Xem trước hóa đơn tháng đầu**: `POST /placements/preview` mỗi khi đổi dữ liệu (debounce); prorate rõ, điện nước dạng "theo chỉ số cuối kỳ".
- **Chặn gửi** khi: khách không còn `DaXacMinh`, giới tính phòng không khớp, giường vừa bị giữ (lỗi 409 làm tươi sơ đồ và hiện thông báo), ngày không hợp lệ.
- Sơ đồ tự làm tươi 30 giây một lần và khi nhận lỗi giữ chỗ.

Các màn hình nhân viên khác:
- **Hàng chờ xếp phòng** (`/officer/placements`): hai tab "Khách chờ xếp phòng" (khách `DaXacMinh`, nguyện vọng từ `DonDangKy`) và "Đề xuất đang xử lý" (lọc trạng thái, đếm ngược `HanGiuCho`, Hủy).
- **Chi tiết đề xuất/Hợp đồng**: dòng thời gian từ `HopDongLichSu`, giá niêm yết so với Giá thuê, Dịch vụ, cọc, hóa đơn liên quan; nút Nhận phòng, Gia hạn, Chuyển phòng (chọn giường mới và ngày chuyển, hiện rõ "tháng này tính theo phòng cũ, từ tháng sau tính phòng mới" và `NgayTinhTienTu`), Trả phòng.
- **Chỉ số điện nước theo kỳ** (đã có `officer/MeterReadings.tsx`): thêm thanh trạng thái kỳ, danh sách phòng thiếu chỉ số hoặc chưa gán Biểu giá, cảnh báo tiêu thụ bất thường, nút "Chốt chỉ số".
- **Sinh hóa đơn**: bước 1 xem trước và danh sách ngoại lệ, bước 2 tạo nháp, bước 3 quản trị viên phát hành; liệt kê hóa đơn nháp với tổng theo phòng để rà soát.
- **Thu tiền**: tìm khách/hóa đơn, nhập số tiền (mặc định còn nợ), nguồn thu, mã tham chiếu; sau khi thu hiện trạng thái mới và nút in Biên lai.
- **Quyết toán trả phòng**: dòng khấu trừ, tổng, hoàn/thu thêm, gửi quản trị viên duyệt.

### 9.2 Quản trị viên

- **Hàng chờ duyệt** (`/admin/placements?trangThai=ChoAdminDuyet`): so sánh giá niêm yết, Giá thuê, % giảm, lý do, người đề xuất, lịch sử khách; nút Duyệt/Từ chối (lý do bắt buộc khi từ chối).
- **Trình soạn Biểu giá** (thay `PriceTiers.tsx`, `FeeConfigs.tsx`; trang mới `/admin/tariffs`):

```
Biểu giá: [Điện miễn 400 số]   Dịch vụ: [Điện v]   Tối thiểu tính: [0]   Căn cứ: [........]
Trạng thái: Chưa gán (sửa được)                          [Nhân bản ×[ 1 ]]  [Lưu]

 Bậc | Từ (tự tính) | Đến số        | Đơn giá (đ/kWh)
  1  |  0           | [  400 ]      | [      0 ]   ← miễn phí
  2  |  400         | [ ∞ (cuối) ]  | [  3.000 ]
 [+ Thêm bậc]   Lỗi nhập: "Đến số" phải tăng dần; chỉ bậc cuối để ∞

Xem trước: số tiêu thụ thử [ 450 ]      Chia cho: ( ) 1 người  (•) 4 người: 30/30/30/15 ngày
   Bậc 1: 400 × 0        =        0
   Bậc 2:  50 × 3.000    =  150.000      Tổng cả phòng 150.000
   Chia: A 42.857 | B 42.857 | C 42.857 | D 21.429

Đang dùng bởi: 0 phòng        [Gán cho phòng / tòa / mặc định...]
```
  Cột "Từ" chỉ đọc, tính từ bậc trước, nên không thể nhập hở/chồng. Sau khi gán, bậc thành chỉ đọc kèm nút "Nhân bản để chỉnh sửa".
- **Gán Biểu giá**: chọn Dịch vụ, phạm vi (một phòng, nhiều phòng theo tòa/tầng/loại phòng, mặc định của tòa, mặc định chung), Biểu giá, ngày yêu cầu; màn hình hiển thị dòng chữ cố định "Có hiệu lực từ 01/MM/YYYY (tháng này vẫn tính theo Biểu giá cũ)", danh sách phòng sẽ đổi và Biểu giá hiện tại của chúng trước khi xác nhận.
- **Form phòng** (`Rooms.tsx`): thêm tab "Điện nước" với Biểu giá điện, nước hiện hành, các thay đổi đã lên lịch, lịch sử gán, nút "Gán Biểu giá mới" (cùng quy tắc ngày hiệu lực), cùng giá niêm yết và giới tính phòng.
- **Giá phòng và Dịch vụ** (thay `Fees.tsx`): tab giá niêm yết, danh mục Dịch vụ; thêm phiên bản mới có `ApDungTu`; không có nút sửa dòng cũ.
- **Kỳ thu**: bảng 12 tháng với trạng thái, nút Phát hành, Khóa sổ, Mở lại.
- **Điều chỉnh/hủy/miễn phạt**, **Quyết toán chờ duyệt**, **Nhật ký kiểm toán** (lọc theo đối tượng, người, thời gian, xem JSON trước/sau).
- **Báo cáo công nợ** dùng `vw_HoaDonCongNo` và sửa DB-15.

### 9.3 Khách (Tenant)

- **Đề xuất của tôi** (`/tenant/placement`): thẻ trên trang chủ khi có đề xuất; hiển thị phòng, tòa, giường, ngày vào/ra, giá niêm yết, **Giá thuê** (kèm lý do nếu có giảm), cọc, Dịch vụ với giá, **Biểu giá điện/nước của phòng** (ví dụ "cả phòng miễn 400 số đầu, từ số 401 tính 3.000 đ/số, chia theo số ngày ở"), **bản xem trước hóa đơn tháng đầu**, hạn giữ chỗ đếm ngược. Nút "Xác nhận" (hộp thoại tóm tắt điều khoản, ô tích đồng ý, OTP nếu bật) và "Từ chối". Sau xác nhận hiện hướng dẫn đóng cọc (QR chuyển khoản, số tiền, nội dung).
- **Hợp đồng** (`student/Contract.tsx` đổi tên): trạng thái, thời hạn, Giá thuê, cọc, Dịch vụ, nút yêu cầu trả phòng/chuyển phòng.
- **Dịch vụ của tôi** (thay `student/Services.tsx` danh sách cứng): Dịch vụ đang dùng (từ ngày, số lượng, giá), danh mục có thể đăng ký, hủy theo `KieuHuy` (hiển thị ngày có hiệu lực); mục "Điện nước phòng tôi" hiện Biểu giá hiện hành và lịch thay đổi ("từ 01/07 áp dụng Biểu giá X").
- **Hóa đơn** (`student/Bills.tsx`): danh sách có trạng thái hiển thị (gồm "Quá hạn"), chi tiết từng dòng kèm công thức ("Điện: 450 kWh cả phòng, phần của bạn 30/105 ngày ở"), số đã thu, còn nợ, các Biên lai, nút "Thanh toán" (QR).
- **Cọc và quyết toán**: số cọc đang giữ; khi trả phòng xem bảng khấu trừ và số hoàn/thu thêm.
- Khách không thấy giá niêm yết hay lý do giảm của người khác.

---

## 10. Nhật ký kiểm toán

### 10.1 Nguyên tắc

- **Ghi trong cùng transaction** với thay đổi (qua `sp_NhatKy_Ghi`): không có thay đổi tiền nào thiếu dấu vết, giao dịch rollback thì nhật ký rollback.
- Người thực hiện lấy từ `SESSION_CONTEXT('MaTaiKhoan')` do ứng dụng đặt từ JWT sau xác thực, không nhận từ body (hiện `NguoiTao` có thể do client gửi: `ReceiptsController.cs:135-157`). Bổ sung IP (theo đặc tả định danh mục 8.2) và `MaYeuCau` (correlation id từ middleware).
- **Chỉ thêm, không sửa, không xóa**: login ứng dụng chỉ có `INSERT, SELECT` trên `NhatKyKiemToan`. Tùy chọn chuỗi băm (`HashDong = SHA2_256(HashTruoc + nội dung dòng)`, tuần tự hóa bằng `sp_getapplock`) để phát hiện chỉnh sửa trực tiếp trong DB; chi phí chấp nhận được ở quy mô ký túc xá.
- **Lưới an toàn**: trigger `AFTER INSERT, UPDATE, DELETE` trên `HoaDon`, `ChiTietHoaDon`, `BienLaiThu`, `HopDong`, `HopDongDichVu`, `BangGiaPhong`, `BieuGia`, `BieuGiaBac`, `GanBieuGia`, `CauHinhHeThong`, `QuyetToan`, `PhieuChi`, `PhieuDieuChinh` ghi `Nguon = 'TRIGGER'` khi thay đổi **không** đi qua SP (phát hiện bằng cờ `SESSION_CONTEXT('QuaSP')` do SP đặt), để thấy chỉnh sửa trực tiếp hoặc mã cũ chưa chuyển.
- Thời hạn lưu: cần xác nhận với kế toán/pháp lý (thường nhiều năm); không dọn nhật ký tự động.

### 10.2 Sự kiện cần ghi

| Nhóm | `HanhDong` | Dữ liệu trước/sau tối thiểu |
|------|-----------|------------------------------|
| Giá | `GIA_PHONG_THEM`, `DICH_VU_SUA`, `CAU_HINH_SUA` | Phiên bản giá, `ApDungTu`, giá cũ/mới |
| Biểu giá | `BIEU_GIA_TAO`, `BIEU_GIA_NHAN_BAN`, `BIEU_GIA_LUU_TRU`, `BIEU_GIA_GAN`, `BIEU_GIA_GAN_HANG_LOAT` | Toàn bộ bậc (JSON), phòng/tòa, Biểu giá cũ/mới, `ApDungTu` thực tế, lý do |
| Duyệt xếp phòng | `XEP_PHONG_DE_XUAT`, `XEP_PHONG_ADMIN_DUYET`, `XEP_PHONG_ADMIN_TU_CHOI`, `XEP_PHONG_KHACH_XAC_NHAN`, `XEP_PHONG_KHACH_TU_CHOI`, `XEP_PHONG_HET_HAN`, `XEP_PHONG_HUY` | Bản chụp giá niêm yết, Giá thuê, giảm, cọc, Dịch vụ, Biểu giá điện nước, người duyệt, hash điều khoản, IP |
| Hợp đồng | `HOP_DONG_KICH_HOAT`, `HOP_DONG_NHAN_PHONG`, `HOP_DONG_GIA_HAN`, `HOP_DONG_CHUYEN_PHONG`, `HOP_DONG_TRA_PHONG`, `HOP_DONG_THANH_LY` | Trạng thái cũ/mới, ngày, giá, `NgayTinhTienTu/Den` |
| Dịch vụ | `DICH_VU_DANG_KY`, `DICH_VU_HUY`, `DICH_VU_GIA_CHOT`, `DICH_VU_LUOT_GHI` | Dịch vụ, số lượng, từ/đến ngày, giá chốt, lý do |
| Chỉ số và kỳ | `CHI_SO_GHI`, `CHI_SO_SUA`, `KY_CHOT_CHI_SO`, `KY_KHOA`, `KY_MO_LAI` | Giá trị cũ/mới, lý do (mở lại) |
| Hóa đơn | `HOA_DON_SINH`, `HOA_DON_PHAT_HANH`, `HOA_DON_HUY`, `HOA_DON_PHAT_TRE_TAO`, `HOA_DON_PHAT_TRE_MIEN` | Mã hóa đơn, tổng tiền, khách, lý do |
| Thu chi | `BIEN_LAI_TAO`, `BIEN_LAI_HUY`, `PHIEU_CHI_TAO`, `PHIEU_CHI_HUY`, `THANH_TOAN_ONLINE` | Số tiền, nguồn, mã tham chiếu, trạng thái hóa đơn trước/sau |
| Điều chỉnh/quyết toán | `DIEU_CHINH_LAP`, `DIEU_CHINH_DUYET`, `QUYET_TOAN_LAP`, `QUYET_TOAN_DUYET`, `HOAN_COC` | Số tiền, các dòng khấu trừ |
| Truy cập nhạy cảm | `NHAT_KY_XEM`, `DOI_QUYEN` | Ai xem nhật ký, thay đổi vai trò |

### 10.3 Truy vấn và báo cáo

- Màn hình quản trị viên tra theo đối tượng (hóa đơn, Hợp đồng, khách, phòng), người, khoảng thời gian, hành động; hiển thị JSON trước/sau dạng so sánh.
- Báo cáo định kỳ: tổng giảm giá theo nhân viên/tháng; số lần hủy Biên lai/hóa đơn; số lần mở lại kỳ; thay đổi Biểu giá và phòng nào đổi Biểu giá; Biên lai tiền mặt lớn bất thường.
- Cảnh báo: nhân viên có tỷ lệ đề xuất giảm sát ngưỡng cao hoặc hủy nhiều Biên lai.

---

## 11. Đề xuất điều chỉnh giả định chung

| # | Giả định chung | Đề xuất | Lý do |
|---|----------------|---------|-------|
| A1 | Vai trò `Admin`, `Officer`, `Tenant` | Giữ. Controller NguoiDung đổi `Student` sang `Tenant`; `CK_TaiKhoan_VaiTro` (`Database/02_Constraints.sql:113-117`) bỏ `'User'`. Vai trò kế toán là tùy chọn (Q11). | Chuẩn hóa vai trò. |
| A2 | Trạng thái khách `ChoXacMinh → DaXacMinh → DangO → DaTraPhong` (+ `TuChoi`, `Khoa`) | Đồng ý và bổ sung quan hệ với Hợp đồng: `DaXacMinh` giữ nguyên khi có Hợp đồng giữ chỗ; Hợp đồng `CoHieuLuc` **chưa** đồng nghĩa `DangO`, chỉ `DangO` khi nhân viên nhận phòng và đã xác minh mức 2 (`CK_KhachThue_DangO`). Thuê lại sau `DaTraPhong` phải tái xác minh (theo đặc tả định danh). | Khớp ràng buộc ở đặc tả định danh. |
| A3 | `KhachThue` thay `SinhVien`, khóa `MaKhach`, `SoCCCD CHAR(12)` | Giữ. Đổi khóa ngoại `MaSinhVien` thành `MaKhach` ở `HopDong`, `HoaDon`, `ThongBaoQuaHan`, `KyLuat`, `DonDangKy`, `YeuCauChuyenPhong`. `Lop`, `Khoa`, `MSSV` không dùng cho tính tiền. | Đồng bộ đặc tả định danh. |
| A4 | (chưa nêu) Giá thuê là **đồng/giường/tháng** | Bổ sung giả định, suy từ seed (`17:77-80`, `:569-570`). | Thống nhất bảng giá. |
| A5 | (chưa nêu) Hợp đồng một khách một giường ở P1 | Bổ sung. Thuê nguyên phòng/cặp đôi/gia đình ở P3 qua `HopDongGiuong`. | Giảm rủi ro P1 (Q1). |
| A6 | (chưa nêu) Phòng có giới hạn giới tính | Thêm `Phong.GioiTinhQuyDinh`; dùng `KhachThue.GioiTinh` có sẵn. | Ký túc xá thường tách nam/nữ. |
| A7 | (chưa nêu) Hồ sơ `DaXacMinh` là điều kiện duy nhất để xếp phòng | Bổ sung: khách còn nợ quá hạn vượt `NGUONG_NO_CHAN_GIA_HAN` không được xếp phòng/gia hạn mới. | Chặn rủi ro tài chính. |
| A8 | (chưa nêu) Múi giờ | Mọi "hôm nay" theo `SE Asia Standard Time` qua `fn_HomNay()`; mốc thời gian UTC (`DATETIME2`). | Máy chủ sau tunnel có thể chạy UTC. |
| A9 | (chưa nêu) Tiền VND không thập phân | Làm tròn đồng; ràng buộc `CHECK`. | Tổng hóa đơn khớp từng đồng. |
| A10 | (chưa nêu) Bảng tiền không xóa mềm | `IsDeleted` không dùng cho `HoaDon`, `BienLaiThu`, `HopDong`, `QuyetToan`, `PhieuChi`; dùng trạng thái hủy. | Chứng từ truy vết được. |
| A11 | (chưa nêu) Biểu giá điện nước gắn với phòng, bất biến sau khi gán, có hiệu lực từ ngày 1 kỳ sau | Ghi nhận theo C1 đến C3. | Quyết định của chủ dự án. |
| A12 | (chưa nêu) Mã trạng thái ASCII cho bảng tiền | Theo D2 của đặc tả định danh; riêng `Giuong/Phong.TrangThai` giữ chuỗi cũ để FE hiện tại không vỡ. | Nhất quán, ít rủi ro. |
| A13 | Thông báo | Một kênh thông báo chung cho "đề xuất xếp phòng", "hóa đơn mới", "quá hạn", "hết hạn giữ chỗ", "thay đổi Biểu giá". Hiện `ThongBaoQuaHan` gắn `MaSinhVien`/`MaHoaDon` (`01_Tables.sql:390-405`); nên tách bảng `ThongBao` (DB-37). | Đủ nhu cầu mới. |
| A14 | Dùng chung SP giữa hai service | KTX-Admin và KTX-NguoiDung gọi cùng SP; service chỉ xác thực, kiểm quyền, đặt `SESSION_CONTEXT`. | Giữ 3 service, không nhân đôi logic tiền. |

---

## 12. Câu hỏi cần chủ dự án quyết định

Các quyết định C1 đến C4 đã chốt (mục 1.1) không còn là câu hỏi. Còn lại, xếp theo mức ảnh hưởng; mỗi câu có đề xuất mặc định (đang dùng trong tài liệu).

| # | Câu hỏi | Đề xuất mặc định |
|---|---------|-------------------|
| **Q20** | **Tiền thuê chỗ ở trong tháng chuyển phòng** (chưa chốt): (A) giá của Hợp đồng cũ cả tháng, giá Hợp đồng mới từ tháng sau; hay (B) chia theo ngày thực tế (giá cũ đến ngày trước ngày chuyển, giá mới từ ngày chuyển)? Ví dụ 5.9d: A cho 500.000, B cho 475.000. | **(A)**: nhất quán với quy tắc đã chốt "cả tháng tính theo phòng cũ, tháng sau mới giá mới", chỉ một dòng thuê, không phát sinh khiếu nại về ngày. Nếu chọn (B), cần thêm cặp ngày tính tiền riêng cho tiền thuê (`NgayTinhThueTu/Den`) tách khỏi ngày tính điện nước, vì điện nước vẫn theo phòng cũ cả kỳ. |
| Q23 | **Quy tắc chia điện nước trong tháng chuyển** (khuyến nghị đã dùng ở 5.8): khách tính vào phòng cũ cả kỳ, không tính vào phòng mới. Chủ có chấp nhận hệ quả người ở phòng mới gánh toàn bộ điện nước phòng mới của tháng đó (ví dụ 5.9d: +7.143 mỗi người) và khách có thể trả cao hơn hoặc thấp hơn chia theo ngày? | Chấp nhận, vì nhất quán một kỳ một phòng; ghi rõ trên màn hình chuyển phòng. |
| Q3 | **Hạn mức điện nước**: đã chốt theo phòng (C2). Phương án thay thế để cân nhắc về sau: "miễn X số **mỗi người**" (hạn mức = X × người-tháng quy đổi của phòng, nghĩa là phòng 4 người miễn 4X). Cần thêm cờ `CheDoHanMuc` trên Biểu giá; `fn_TinhTienBac` đã có tham số `@HeSo` nên thêm phương án này không đổi kiến trúc. Có cần cho phép hai chế độ cùng tồn tại, theo từng Biểu giá? | Chỉ theo phòng như đã chốt; chủ dùng "nhân bản ×số giường" để tạo Biểu giá riêng cho từng cỡ phòng. |
| Q21 | **Ưu đãi riêng cho một khách** về điện nước (ví dụ miễn điện tháng đầu) khi Biểu giá gắn với phòng: cho ghi đè Biểu giá ở mức Hợp đồng (làm hai khách cùng phòng chịu hai biểu cho một đồng hồ), hay xử lý bằng phiếu điều chỉnh/dòng giảm trừ ở Hợp đồng? | Không cho ghi đè; dùng phiếu điều chỉnh/giảm trừ do quản trị viên duyệt. |
| Q22 | **Sửa sai Biểu giá đã dùng** (gán nhầm cho kỳ đang chạy): chỉ cho phép "mở lại kỳ + phiếu điều chỉnh", hay cho quản trị viên một thao tác "gán lùi ngày" có nhật ký? | Chỉ mở lại kỳ + điều chỉnh; không gán lùi. |
| Q4 | **Biểu giá điện thật và pháp lý bán lại điện**: nhập Biểu giá nào (biểu 6 bậc hiện hành hay biểu 5 bậc từ 1/11/2026 chưa xác minh được số liệu), giá thu của khách có được cao hơn giá nhà nước, có cộng VAT không? | Dùng đúng bảng giá của quyết định hiện hành, chưa cộng VAT; cần xác minh với điện lực/kế toán. |
| Q1 | **Đơn vị thuê**: chỉ theo giường hay có thuê nguyên phòng/cặp đôi/gia đình? Hai người trong một Hợp đồng thì Giá thuê và cọc tính sao? | Giường ở P1; nguyên phòng ở P3 (`SoNguoiO` đã sẵn). |
| Q2 | **Trả trước hay trả sau**: hiện hóa đơn tháng T phát hành sau khi chốt chỉ số (trả sau, `13:315`). Có muốn thu tiền thuê và Dịch vụ cố định **trước**, chỉ điện nước trả sau? | Trả sau toàn bộ, cọc 2 tháng bảo đảm. |
| Q5 | **Biểu giá nước**: giá phẳng, bậc, hay khoán theo phòng; chia theo người-ngày có ổn không? | Biểu giá tùy phòng, chia theo người-ngày. |
| Q6 | **Phạt trễ hạn**: có áp không, mức, ân hạn, trần; có chặn gia hạn/xếp phòng khi nợ quá hạn không? | `0,05%/ngày`, trần 10%, ân hạn 3 ngày; không chặn tự động. Cần xác nhận mức phạt hợp lý và pháp lý. |
| Q7 | **Cách tính ngày**: ngày vào và ngày ra cùng tính tiền (đang dùng) và chia theo số ngày thực của tháng, hay chuẩn 30 ngày? Tiền thuê tính từ `NgayBatDau` hay từ ngày nhận phòng thực tế? | Cả hai ngày, số ngày thực của tháng, tính từ `NgayBatDau`. |
| Q8 | **Chu kỳ thu và hợp đồng ngắn hạn**: có khách ở theo tuần/ngày (giá ngày)? Có thu theo quý? | Có giá ngày (`DonViTinhGia = 'NGAY'`); quý để P3. |
| Q9 | **Chính sách cọc**: số tháng cọc, có mất cọc khi trả trước hạn hoặc không báo trước `30` ngày không, có dùng cọc bù tiền thuê tháng cuối không, thời hạn hoàn cọc sau trả phòng. | Cọc 2 tháng, mất cọc nếu vi phạm báo trước (bật/tắt bằng cấu hình), không bù tháng cuối, hoàn trong 7 ngày làm việc sau quyết toán. |
| Q10 | **Xác nhận online**: chỉ đăng nhập và bấm xác nhận, hay cần OTP (SMS/email) hoặc ký số? Giá trị pháp lý của Hợp đồng điện tử cần tham vấn pháp lý. | Đăng nhập + OTP email, lưu hash điều khoản và IP. |
| Q11 | **Vai trò kế toán** riêng (lập Biên lai, đối soát, không đổi giá/hủy)? | Chưa; xem lại khi có nhiều nhân viên. |
| Q12 | **Ngưỡng duyệt**: mức giảm tối đa của nhân viên (10%?), Hợp đồng dài trên `X` tháng bắt buộc quản trị viên duyệt, hạn mức giảm theo tháng cho mỗi nhân viên? | 10%, 12 tháng tối đa, chưa có hạn mức tháng. |
| Q13 | **Giữ chỗ**: chờ quản trị viên duyệt 48 giờ, khách xác nhận 72 giờ, đóng cọc 72 giờ có hợp lý? Cho gia hạn giữ chỗ? | Như trên; gia hạn một lần cùng thời lượng. |
| Q14 | **Thanh toán online**: cổng nào (VNPay, MoMo, SePay/VietQR đối soát tự động), ai chịu phí; hay chỉ chuyển khoản thủ công ở P1? | Chuyển khoản thủ công trước, cổng ở P3. |
| Q15 | **Hóa đơn điện tử/thuế**: đơn vị đăng ký kinh doanh hay cá nhân cho thuê, có phải xuất hóa đơn VAT? Ảnh hưởng thuế suất và mẫu in. | Chưa; chỉ Biên lai nội bộ. |
| Q16 | **Danh mục Dịch vụ và giá thật**: danh sách, giá, đơn vị, ai được tự đăng ký, Dịch vụ nào bắt buộc. | Bảng mẫu 4.2. |
| Q17 | **Dữ liệu cũ**: hóa đơn/Biên lai hiện có (seed 13 hóa đơn, 5 Biên lai) quy đổi sang cấu trúc mới hay làm lại từ đầu? Số bậc cũ lệch 1 đơn vị (`0..50` bị tính 51) nên khi chuyển sang `DenSo` có đổi số tiền không? | Chuyển: `LoaiHoaDon = 'HANG_THANG'`, trạng thái theo Biên lai; không tính lại kỳ cũ; bậc cũ chuyển thành `DenSo = 50, 100, 200, 300, NULL`. |
| Q18 | **Tiêu thụ phòng trống và tổn thất**: phần điện nước khi không ai ở do chủ chịu (đang dùng) hay chia cho người đang ở? | Chủ chịu. |
| Q19 | **Giới tính phòng**: tách phòng nam/nữ và phòng "tự do" cho khách nói chung? | Có, `Phong.GioiTinhQuyDinh`. |
