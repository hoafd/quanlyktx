# Báo cáo rà soát: KTX-Admin (cơ sở vật chất, phí, điện nước, đăng ký, kỷ luật)

Phạm vi: `KTX-Admin/KTX-Admin/Controllers/` gồm `BuildingsController`, `RoomsController`, `BedsController`, `FeesController`, `CauHinhPhiController`, `PriceTiersController`, `MeterReadingsController`, `RegistrationController`, `ChangeRequestsController`, `ViolationsController`, `DisciplineScoresController`; `Models/Responses/*.cs` và các model liên quan. Đối chiếu với `Database/StoredProcedures/04, 06, 07, 08, 09, 10, 11, 13`, `Database/01_Tables.sql`, `Database/02_Constraints.sql` và `Database/SeedData/17_SeedData_Sample.sql`.

Quy ước đường dẫn: `KTX-Admin/...` là `KTX-Admin/KTX-Admin/...`; `SP/NN_xxx.sql` là `Database/StoredProcedures/NN_xxx.sql`. Chỉ đọc mã, không build hay chạy. Các điểm chưa chạy thử được ghi là "Cần xác minh".

---

## 1. Tóm tắt

- Tổng 28 phát hiện: 3 Nghiêm trọng, 10 Cao, 9 Trung bình, 6 Thấp.
- Nghiêm trọng nằm ở logic nghiệp vụ trong stored procedure, không nằm ở controller.
  - Duyệt chuyển phòng không đánh dấu giường mới là "Đã có người", không có transaction, và còn gửi thông báo khi chưa chuyển được gì.
  - Duyệt đơn đăng ký vẫn đặt đơn "Đã duyệt" khi không có giường hoặc không tạo được hợp đồng.
  - Tính điện/nước tính tiền cả phòng cho từng sinh viên trong phòng.
- Lỗi chung của cả 11 controller. Kiểm tra `rowsAffected == 0` không bao giờ đúng vì mọi SP đều `SET NOCOUNT ON`, nên `ExecuteNonQuery` trả `-1`. Hậu quả: PUT/DELETE trên id không tồn tại vẫn trả 200 "thành công" (Update còn trả dữ liệu giả `data = model`). Mọi `catch` đều trả `ex.Message` ra client; lỗi nghiệp vụ `RAISERROR` từ SP bị biến thành HTTP 500.
- Phân quyền chưa phân tầng. 10/11 controller dùng `Admin,Officer` cho cả ghi/xóa, nên Officer sửa được giá phí, bậc giá và xóa tòa/phòng/giường. Chỉ `CauHinhPhiController` giới hạn `Admin`.
- Cấu hình giá có lỗi nghiệp vụ.
  - Bậc giá seed `TuSo=0..50` bị tính 51 đơn vị cho bậc 1 (lệch 1).
  - Seed có 2 dòng "Phí phòng" cùng active, nên hóa đơn lấy giá tùy ý.
  - Hóa đơn phạt kỷ luật làm sp_TaoHoaDonHangThang bỏ qua hóa đơn tháng của sinh viên đó.
  - `sp_KyLuat_Create` trả nhầm ID hóa đơn thay vì ID kỷ luật.
- Điểm tốt:
  - Không có SQL ghép chuỗi. Các truy vấn thô trong import Excel đều dùng tham số.
  - Connection, command và reader đều có `using`.
  - Async/await dùng đúng.
  - Tên SP và tên tham số C# khớp ở mọi action (xem mục 3). Lệch chỉ là thiếu tham số audit (`@NguoiTao`, `@NguoiCapNhat`, `@TrangThai`).

---

## 2. Phát hiện

| ID | Mức độ | File:dòng | Vấn đề | Hậu quả | Đề xuất sửa |
|---|---|---|---|---|---|
| ADM2-01 | Nghiêm trọng | `SP/10_SP_DonDangKy_YeuCauChuyenPhong.sql:395-521` | `sp_YeuCauChuyenPhong_Update` (duyệt chuyển phòng) không có `BEGIN TRAN`. Giường mới (`@GiuongMoi`) không bao giờ được set "Đã có người". Phòng cũ đang "Đã đầy" mà đã có giường trống vẫn giữ "Đã đầy" (`ELSE TrangThai`, dòng 485-487). Vẫn tạo thông báo "đã được chuyển" khi sinh viên không có hợp đồng hiệu lực (dòng 464-518). | Giường mới bị cấp trùng cho người khác. Phòng mới không bao giờ lên "Đã đầy". Phòng cũ biến mất khỏi `GET /api/rooms/empty`. Lỗi giữa chừng để lại dữ liệu nửa vời. Sinh viên nhận thông báo sai. | Bọc `SET XACT_ABORT ON; BEGIN TRAN…COMMIT`, khóa giường (`UPDLOCK, HOLDLOCK`), set giường mới "Đã có người", tính lại trạng thái cả hai phòng bằng công thức hai chiều. Chỉ thông báo khi chuyển thật. Trả lỗi rõ khi không có giường hoặc hợp đồng. |
| ADM2-02 | Nghiêm trọng | `SP/10_SP_DonDangKy_YeuCauChuyenPhong.sql:113-224`; `KTX-Admin/Controllers/RegistrationController.cs:137-147` | `sp_DonDangKy_Update` cập nhật `TrangThai='Đã duyệt'` trước (dòng 140-149), ngoài transaction. Nếu không có giường trống (`@MaGiuong IS NULL`, dòng 204) thì không tạo hợp đồng nhưng vẫn `COMMIT` và đơn giữ "Đã duyệt". Chọn giường (dòng 178-201) không khóa, và giường vẫn "Trống" cho đến khi `sp_HopDong_Confirm`. Hai đơn duyệt đồng thời có thể được cùng một giường. Nếu `INSERT HopDong` lỗi thì `ROLLBACK` không hoàn lại đơn đã "Đã duyệt". | Đơn "Đã duyệt" mà sinh viên không có hợp đồng hay giường. Khó phát hiện vì không có lỗi. Trùng giường giữa các hợp đồng "Chờ duyệt". | Đưa toàn bộ (kiểm tra, chọn giường với `UPDLOCK, ROWLOCK, READPAST`, cập nhật đơn, insert hợp đồng) vào một transaction. Hết giường thì `RAISERROR`/`THROW` và giữ đơn "Chờ duyệt". Cân nhắc giữ chỗ giường khi tạo hợp đồng. |
| ADM2-03 | Nghiêm trọng | `SP/13_SP_BusinessLogic.sql:127-132, 170-189, 233-258, 303-318` (gọi từ `ReportsController.cs:228`, `BillsController.cs:258`) | `sp_TaoHoaDonHangThang` lặp theo từng sinh viên (`SinhVien WHERE MaPhong IS NOT NULL`) nhưng chỉ số điện/nước lấy theo phòng. Mức tiêu thụ cả phòng được tính bậc giá rồi ghi vào hóa đơn của mỗi sinh viên. Không chia theo số người trong phòng. | Phòng 4 người thì tổng thu điện nước gấp 4 lần thực tế. Cần xác minh chính sách, nhưng mã hiện tại gần chắc là sai. | Gom theo phòng, tính tiền một lần theo bậc rồi chia cho số sinh viên có hợp đồng hiệu lực trong tháng (hoặc cho phép cấu hình). Ghi `DonGia` thật vào `ChiTietHoaDon` (hiện `DonGia = 0`, dòng 344, 350). |
| ADM2-04 | Cao | `Buildings:151-153, 203-205`; `Rooms:164-166, 218-220`; `Beds:149-151, 200-202`; `Fees:159-161, 212-214`; `CauHinhPhi:188-190, 239-241`; `PriceTiers:146-148, 194-196`; `MeterReadings:168-169, 222-223`; `Registration:146-147, 175-176`; `ChangeRequests:138-139, 182-183`; `Violations:156-157, 185-186`; `DisciplineScores:202-204, 255-257` | Mọi SP Update/Delete đều `SET NOCOUNT ON` nên `ExecuteNonQueryAsync()` trả `-1`. `if (rows == 0) return NotFound` không bao giờ chạy. Nếu `GetById` sau Update không có dòng, code trả `Ok(... data = model)` (ví dụ `Buildings:181`). | PUT/DELETE id không tồn tại hoặc đã xóa vẫn trả 200 "thành công". Update trả dữ liệu giả từ request. Frontend không phân biệt được. | Dùng `if (rows == 0)` chỉ khi SP trả `@@ROWCOUNT` (`SELECT @@ROWCOUNT` rồi `ExecuteScalar`), hoặc dùng `OUTPUT`/`THROW 50001` khi không có dòng. Sau Update mà `GetById` rỗng thì trả 404. |
| ADM2-05 | Cao | `SP/11_SP_KyLuat_DiemRenLuyen.sql:155-165, 194`; `SP/07_SP_HoaDon_BienLaiThu_ChiTiet.sql:104`; `Violations:117-118, 120-132` | `sp_KyLuat_Create` gọi `sp_HoaDon_Create` khi `MucPhat > 0`. SP đó `SELECT SCOPE_IDENTITY() AS MaHoaDon`, nên result set đầu tiên là `MaHoaDon`. `ExecuteScalarAsync()` đọc result set đầu nên `createdId` là mã hóa đơn, không phải mã kỷ luật. Logic này chạy qua alias `sp_KyLuat_Insert`. | Khi có tiền phạt, `POST /api/violations` trả 201 với `Location` và `data` của bản ghi sai (kỷ luật có `MaKyLuat` trùng số hóa đơn, hoặc 404 rồi rơi về `data = model` với id 0). | Trong SP, lưu kết quả `EXEC` vào biến (`INSERT … EXEC` vào bảng tạm hoặc đổi `sp_HoaDon_Create` có `OUTPUT` param). Chỉ `SELECT @MaKyLuat` cuối cùng. |
| ADM2-06 | Cao | `SP/11_SP_KyLuat_DiemRenLuyen.sql:151-165`; `SP/13_SP_BusinessLogic.sql:305-312` | Hóa đơn phạt tạo với `Thang/Nam` = tháng vi phạm. `sp_TaoHoaDonHangThang` coi "đã có hóa đơn" nếu có bất kỳ `HoaDon` của (SinhVien, Thang, Nam), không phân loại (dòng 307-312). | Sinh viên bị phạt trong tháng X sẽ không được xuất hóa đơn tiền phòng, điện, nước tháng X. Mất doanh thu mà không có cảnh báo. | Thêm cột loại hóa đơn (hoặc nhận biết qua `MaHopDong IS NULL`/GhiChu) và chỉ chặn trùng trong cùng loại. Hoặc gộp tiền phạt vào hóa đơn tháng. |
| ADM2-07 | Cao | `SP/13_SP_BusinessLogic.sql:44-45, 92-93, 213-214, 282-283`; seed `SeedData/17_SeedData_Sample.sql:543-551`; `PriceTiers:96-124, 126-178` | Số lượng mỗi bậc = `DenSo - TuSo + 1`. Seed điện bậc 1 là `0..50` thành 51 kWh (đúng là 50), nước `0..10` thành 11 m3. Các bậc sau (`51..100`) đúng nên cả hệ lệch. Controller không kiểm tra `TuSo <= DenSo`, chồng lấn, `ThuTu` trùng, hoặc `Loai` ∈ {Điện, Nước}. SP so khớp `Loai = N'Điện'/N'Nước'`, trong khi comment model ghi `Dien/Nuoc` (`Models/BacGia.cs`). | Mỗi hóa đơn bị tính dư bậc 1 (ví dụ 100 kWh tính 51×1800+49×2000). Nhập `Loai="Dien"` thì không tìm thấy bậc nào và tiền = 0. Bậc chồng lấn cho tổng sai. | Tính theo ngưỡng tích lũy (`DenSo - ISNULL(prevDenSo,0)` hoặc sửa seed `1..50`, `51..100`). Thêm validate ở `PriceTiersController`: `Loai` thuộc danh mục cố định, `TuSo <= DenSo`, không chồng lấn trong cùng `Loai`, `ThuTu` duy nhất (kèm unique index). |
| ADM2-08 | Cao | `SP/13_SP_BusinessLogic.sql:148-150, 184-186, 253-255`; seed `SeedData/17_SeedData_Sample.sql:517-518`; `Fees:107-136`; `CauHinhPhi:142-168` | SP chọn tiền phòng bằng `SELECT @TongTienPhong = GiaTien FROM MucPhi WHERE LoaiPhi=N'Phí phòng' AND TrangThai=1`, không có điều kiện duy nhất. Seed có 2 dòng active (500000 và 300000), nên biến nhận dòng quét cuối. `CauHinhPhi` cũng không ràng buộc một dòng active cho mỗi `Loai`. Controller cho tạo trùng và `LoaiPhi` tự do. Tiền phòng lấy từ `MucPhi`, trong khi `Phong.GiaPhong` và `HopDong.GiaPhong` là giá khác. | Tiền phòng trên hóa đơn không xác định, không theo loại phòng. Hai nguồn giá (MucPhi vs `Phong.GiaPhong`) dễ lệch. Cần xác minh nguồn đúng theo nghiệp vụ. | Chọn một nguồn giá (khuyến nghị `HopDong.GiaPhong` hoặc `Phong.GiaPhong`). Thêm unique filtered index (`LoaiPhi`/`Loai` khi `IsDeleted=0 AND TrangThai=1`). Validate `LoaiPhi` theo danh mục. |
| ADM2-09 | Cao | `Buildings:11`, `Rooms:11`, `Beds:11`, `Fees:11`, `PriceTiers:11`, `MeterReadings:13`, `Registration:12`, `ChangeRequests:11`, `Violations:13`, `DisciplineScores:11` so với `CauHinhPhi:11` (`Admin`) | Phân quyền theo class, không phân theo hành động. Officer được POST/PUT/DELETE tòa nhà, phòng, giường, mức phí, bậc giá. Riêng cấu hình phí (cùng nhóm giá) lại chỉ `Admin`. | Nhân viên có thể đổi giá và xóa cơ sở vật chất. Phân quyền không nhất quán trong cùng nhóm tính phí. | Đề xuất ma trận: GET cho Admin+Officer. POST/PUT/DELETE của buildings, rooms, beds, fees, price-tiers, fee-configs chỉ `Admin`. Officer được ghi cho meter-readings, registrations, change-requests, violations, discipline-scores. Dùng `[Authorize(Roles="Admin")]` ở từng action. |
| ADM2-10 | Cao | `MeterReadings:68-99, 146-169`; `Database/01_Tables.sql:346-362`; `SP/09_SP_ChiSoDienNuoc.sql:76-124`; `SP/13_SP_BusinessLogic.sql:170-177` | `POST/PUT /api/meter-readings` không kiểm tra trùng (MaPhong, Thang, Nam), chỉ số giảm so với tháng trước, `Thang` 1-12, `MaPhong` tồn tại. Bảng không có unique index. Chỉ có đường import mới kiểm tra trùng (dòng 284-294). Khi trùng, `sp_TaoHoaDonHangThang` dùng `SELECT @var = … FROM …` nhiều dòng nên lấy dòng cuối tùy ý. | Hai bản ghi cùng phòng, tháng cho hóa đơn không ổn định. Chỉ số giảm gây tiêu thụ âm (SP rơi về `MucToiThieu`). Lỗi FK/CHECK trả 500 kèm chi tiết SQL. | Thêm unique index `(MaPhong, Thang, Nam) WHERE IsDeleted=0`. Validate ở controller/SP: không trùng, `ChiSo >= chỉ số tháng trước`, `Thang` 1-12, `Nam` hợp lý. Trả 400/409. |
| ADM2-11 | Cao | `Buildings:189-213`; `Rooms:204-228`; `Beds:62-210`; `Rooms:110-139`; `SP/04_SP_ToaNha_Phong_Giuong.sql:79-116, 196-237, 387-422` | Xóa tòa/phòng/giường chỉ là soft delete đơn thuần, không kiểm tra phụ thuộc. Phòng và giường cho sửa tay `TrangThai` (chuỗi tự do) và `MaPhong`/`MaToaNha`. `Phong.SoGiuong` không đồng bộ số bản ghi `Giuong`. Trạng thái do hợp đồng/chuyển phòng quản lý ("Trống", "Đã có người", "Đã đầy") bị ghi đè bằng tay. | Xóa tòa nhà làm phòng, giường ẩn khỏi mọi truy vấn có `INNER JOIN … IsDeleted = 0` trong khi sinh viên và hợp đồng vẫn tham chiếu (mồ côi). Sửa tay "Trống" trên giường đang có người dẫn tới cấp trùng giường. | Chặn xóa khi còn phòng/giường/hợp đồng hiệu lực hoặc sinh viên (kiểm tra trong SP, trả 409). Giới hạn `TrangThai` theo danh mục và chỉ cho đổi qua SP nghiệp vụ. Validate `SoGiuong` khi tạo phòng. |
| ADM2-12 | Cao | mọi `catch` trong 11 controller, ví dụ `Buildings:57-60`, `Registration:63-66`; `SP/10_SP_DonDangKy_YeuCauChuyenPhong.sql:162-171` | `catch (Exception)` trả `500` kèm `ex.Message`. Lỗi nghiệp vụ `RAISERROR(...,16,1)` (ví dụ "Sinh viên đã có hợp đồng đang có hiệu lực") cũng thành 500 "Lỗi server: ...". Không có exception middleware. Lỗi FK/CHECK lộ tên bảng, ràng buộc. | Lộ thông tin lược đồ DB. Client không phân biệt lỗi người dùng (nên 400/409) với lỗi hệ thống. Ngoài ra `catch` lặp ở ~60 action. | Thêm middleware `UseExceptionHandler`. Bắt `SqlException` có `Number` (547 FK, 2627/2601 unique, 50000 `RAISERROR` tự định nghĩa) để ánh xạ 409/400 với message an toàn. Log chi tiết phía server. Bỏ `try/catch` lặp. |
| ADM2-13 | Cao | `SP/11_SP_KyLuat_DiemRenLuyen.sql:84-195, 198-238`; `Violations:140-193` | `sp_KyLuat_Create` thực hiện 4 bước (insert kỷ luật, trừ điểm, tạo hóa đơn phạt, thông báo) không có transaction. Update/Delete kỷ luật không đảo ngược điểm đã trừ, hóa đơn phạt, thông báo. Trừ điểm dùng `LIKE` trên chuỗi tự do (dòng 110-117), mặc định 5 điểm. Chỉ trừ khi đã có bản ghi `DiemRenLuyen` của đúng tháng (dòng 120-137), không thì bỏ qua âm thầm. | Lỗi giữa chừng để kỷ luật không có hóa đơn hoặc điểm không trừ. Xóa/sửa kỷ luật làm điểm và công nợ sai. Cùng loại vi phạm nhập khác chữ cho điểm trừ khác. | Bọc transaction. Tạo bảng danh mục loại vi phạm (điểm trừ) thay `LIKE`. Cho sửa/xóa kỷ luật hoàn điểm và hủy/điều chỉnh hóa đơn. Tạo hoặc báo thiếu `DiemRenLuyen` của tháng. |
| ADM2-14 | Trung bình | `MeterReadings:232-320` | Import Excel: (a) không giới hạn kích thước/số dòng, chỉ dựa vào giới hạn mặc định của Kestrel; (b) kiểm tra đuôi phân biệt hoa/thường (`EndsWith(".xlsx")`, dòng 240), `.XLSX` bị từ chối; không kiểm tra nội dung thật; (c) không `RegisterProvider(CodePagesEncodingProvider)` (grep không thấy) nên `.xls` có thể lỗi trên .NET 8, Cần xác minh khi chạy; (d) workbook rỗng gây `Tables[0]` ném lỗi (dòng 246); (e) `row[5]?.ToString() ?? "Import Excel"` không thay `DBNull` (dòng 265); (f) `ex.Message` từng dòng và tổng thể bị trả về (dòng 309, 318); (g) trả `success=true` ngay cả khi 0 dòng thành công (dòng 314); (h) không transaction, 3 round-trip/dòng; (i) kiểm tra `nam` cố định 2020-2030 (dòng 267), khác với CHECK DB (`>= 2000`); (j) không kiểm tra chỉ số tăng dần. | Có thể bị upload file lớn. Báo cáo kết quả sai lệch. Import dở dang không rollback. | Giới hạn `[RequestSizeLimit]`, tối đa số dòng. So khớp đuôi `OrdinalIgnoreCase`. Đăng ký encoding provider. Dùng transaction hoặc `SqlBulkCopy` cho bảng tạm rồi merge. Trả lỗi theo dòng có cấu trúc, `success=false` khi 0 dòng, không lộ `ex.Message`. Dùng đúng một thư viện Excel. |
| ADM2-15 | Trung bình | `Rooms:129, 162`; `Fees:125, 157`; `MeterReadings:88`; `Registration:106, 145`; `DisciplineScores:168, 200`; `CauHinhPhi:157, 186, 237`; `ChangeRequests:111` | `NguoiTao/NguoiCapNhat` lấy từ body (client tự khai) ở 6 controller. `CauHinhPhi` ghi `MaTaiKhoan` (số) vào cột tên. `ChangeRequests` dùng `User.Identity?.Name ?? "Admin"`. Các action khác (Buildings, Beds, PriceTiers, Violations, mọi Delete, nhiều Update) không truyền, nên SP ghi NULL. | Audit trail bị giả mạo hoặc rỗng. Giá trị không thống nhất (tên người dùng, mã số, "Admin"). | Tạo một helper `CurrentUser` (từ `ClaimTypes.Name`) và luôn truyền `@NguoiTao/@NguoiCapNhat` từ token, bỏ khỏi model request. |
| ADM2-16 | Trung bình | `Buildings:117-120, 145-149`; `SP/04_SP_ToaNha_Phong_Giuong.sql:86, 96` | Create/Update tòa nhà không truyền `@TrangThai`. SP có `@TrangThai BIT = 1` nên mọi lần PUT đặt lại `TrangThai = 1`. | Không thể ngừng hoạt động tòa nhà qua API, và mọi sửa đổi vô tình bật lại. | Truyền `model.TrangThai` (kiểm soát bởi Admin) và `@NguoiCapNhat`. |
| ADM2-17 | Trung bình | tất cả `[FromBody]` model trong `Models/*.cs` | Chỉ có ràng buộc `[Required]` ngầm của kiểu `string` không-null (bật `Nullable`), không có `[Range]`, `[StringLength]`. Không kiểm tra: `Thang` 1-12, `Nam`, `SoGiuong > 0`, `GiaPhong/GiaTien/MucPhat >= 0`, `DiemSo` 0-100, độ dài chuỗi, `TrangThai` thuộc danh mục. | Giá trị sai gây lỗi CHECK/FK DB rồi 500 kèm chi tiết, hoặc cắt âm thầm khi SP khai báo độ dài nhỏ hơn (xem ADM2-26). Đơn có thể tạo với `TrangThai` bất kỳ. | Thêm data annotations hoặc FluentValidation, dùng DTO request riêng cho Create/Update, enum cho `TrangThai`. |
| ADM2-18 | Trung bình | `DisciplineScores:158-168, 189-200`; `SP/11_SP_KyLuat_DiemRenLuyen.sql:346-388`; `Database/01_Tables.sql:279-293` | Điểm rèn luyện: `XepLoai` do client gửi, không tính từ `DiemSo`, trong khi SP kỷ luật tính theo ngưỡng 90/80/70/60 (dòng 125-131). Fallback `model.XepLoai ?? "Không xếp loại"` là mã chết vì chuỗi không-null. Không unique (MaSinhVien, Thang, Nam), nên có thể có nhiều dòng một tháng và kỷ luật trừ điểm tất cả dòng. | Xếp loại và điểm không nhất quán. Trùng dòng làm trừ điểm sai. | Tính `XepLoai` ở SP/C# theo `DiemSo`, bỏ khỏi request. Thêm unique index (MaSinhVien, Thang, Nam). Validate `DiemSo` 0-100. |
| ADM2-19 | Trung bình | `Registration:92-128, 130-164`; `ChangeRequests:96-120, 122-171` | Create nhận `TrangThai` từ body, nên có thể tạo thẳng "Đã duyệt" mà không qua logic duyệt (chỉ Update mới chạy). Update nhận `MaSinhVien`, `PhongHienTai` từ body (đổi chủ đơn, sai phòng hiện tại). Không chặn đơn trùng đang "Chờ duyệt", không chặn chuyển sang cùng phòng. `MaPhongDeXuat` không thể xóa về NULL (`ISNULL(@MaPhongDeXuat, MaPhongDeXuat)`, `SP/10:135`). Không có endpoint duyệt/từ chối riêng. | Dữ liệu duyệt không nhất quán, dễ lạm dụng. | Create luôn "Chờ duyệt". Tách `POST /{id}/approve` và `/reject`, chỉ cho chuyển trạng thái hợp lệ ("Chờ duyệt" → "Đã duyệt"/"Từ chối"). Kiểm tra `PhongHienTai` theo hợp đồng thực. |
| ADM2-20 | Trung bình | `ChangeRequests:28-49, 70-85`; `SP/10_SP_DonDangKy_YeuCauChuyenPhong.sql:308-315, 350-357` | SP trả thêm `TenSinhVien, MSSV, Lop, Khoa, PhongHienTaiSo, ToaNhaHienTai, PhongMongMuonSo, ToaNhaMongMuon` nhưng controller dùng model `YeuCauChuyenPhong` không có các trường này nên bỏ hết (khác `Registration` có `DonDangKyResponse`). | Danh sách yêu cầu chuyển phòng chỉ có mã số, UI không hiển thị tên/phòng. Cần xác minh cách frontend xử lý. | Tạo `YeuCauChuyenPhongResponse` giống `DonDangKyResponse`. |
| ADM2-21 | Trung bình | `Violations:49-69` | `GET /api/violations` lọc `maSinhVien`, `loaiViPham` trong bộ nhớ sau khi tải toàn bộ kỷ luật. Có sẵn `sp_KyLuat_GetBySinhVien` (SP/11:242-273) nhưng không dùng. | Tốn bộ nhớ và thời gian khi dữ liệu lớn. | Truyền tham số lọc xuống SP, thêm phân trang. |
| ADM2-22 | Trung bình | `MeterReadings:93` | `Create` trả `CreatedAtAction(..., model)`, thiếu bao `{ success, data }` khác với các controller còn lại (ví dụ `Rooms:134`). | Frontend phải xử lý riêng, gây lỗi khi đọc `data`. | Đổi thành `new { success = true, data = model }`. |
| ADM2-23 | Thấp | `Rooms:83-98, 178-193`; `Beds`; `MeterReadings`; `PriceTiers:39-48, 225-239` | Hình dạng response không đồng nhất. `GetAll` phòng có `TenToaNha` nhưng `GetById`/`Update` bỏ (dù SP có trả). Giường và chỉ số điện nước bỏ `SoPhong`, `TenToaNha` mà SP trả. `PriceTiers` GetAll/GetById chỉ map một phần trường, `by-type` map đầy đủ. | UI nhận dữ liệu thiếu hoặc khác nhau tùy endpoint. | Một hàm map dùng chung và DTO response thống nhất. |
| ADM2-24 | Thấp | 11 controller (~2.777 dòng) | Khối `new X { ... reader.GetXxx ... }` được lặp 2-4 lần mỗi controller (ví dụ `Buildings:39-52, 80-93, 165-178`), cùng với khung connect/command. Khai báo chuỗi kết nối và `try/catch` lặp lại. | Sửa một cột phải sửa nhiều chỗ (nguyên nhân gốc của ADM2-23). | Tách hàm `Map(reader)` và lớp truy cập dữ liệu chung (hoặc Dapper) cho CRUD; base controller xử lý lỗi. |
| ADM2-25 | Thấp | `SP/08_SP_MucPhi_CauHinhPhi_BacGia.sql:365-376, 408-420`; `SP/04_SP_ToaNha_Phong_Giuong.sql:428-468` | `sp_BacGia_Delete` không lọc `IsDeleted = 0` (dòng 375). `sp_MucPhi_Insert` khai báo `@DonVi` bắt buộc (không có default) và `@LoaiPhi NVARCHAR(50)` trong khi Create là 100. Có SP không dùng: `sp_MucPhi_GetByType`, `sp_Phong_GetAvailable`, `sp_Phong_GetCurrentBySinhVien`, `sp_KyLuat_GetBySinhVien`, `sp_DiemRenLuyen_GetBySinhVienAndMonth`. | Cắt chuỗi âm thầm, SP rác. | Đồng bộ độ dài/mặc định; xóa SP không dùng hoặc dùng chúng. |
| ADM2-26 | Thấp | `SP/11_SP_KyLuat_DiemRenLuyen.sql:487, 502`; `SP/08:415` | Alias `Insert` khai báo `@GhiChu NVARCHAR(500)`, bản `Create` là 1000. `@LoaiPhi` 50 so với 100. Tham số RPC dài hơn sẽ bị cắt âm thầm khi gán vào tham số. | Mất dữ liệu ghi chú khi dài trên 500 ký tự, không báo lỗi. | Dùng cùng độ dài, hoặc gọi Create trực tiếp từ C#. |
| ADM2-27 | Thấp | `Database/01_Tables.sql:37-52, 59-72, 166-179`; ví dụ `Buildings:46-47`, `Rooms:48`, `PriceTiers:47` | Nhiều cột `TrangThai`, `IsDeleted`, `NgayTao` khai báo nullable với DEFAULT. Controller đọc bằng `GetBoolean`/`GetString`/`GetDateTime` không kiểm tra `DBNull`. | Nếu có dòng NULL (nhập tay/import), toàn bộ danh sách ném `SqlNullValueException` và trả 500. | Đặt `NOT NULL` kèm DEFAULT, hoặc dùng `IsDBNull`. |
| ADM2-28 | Thấp | `ChangeRequests:111`; các `Create` (ví dụ `Buildings:122-125`); `PriceTiers:9-249`, `DisciplineScores` | `User.Identity?.Name ?? "Admin"` che việc thiếu danh tính. Khi `newId` null thì id = 0 mà vẫn trả 201. Một số file trộn tab/dấu cách. | Che lỗi, định dạng khó đọc. | Trả 500/ném lỗi khi không lấy được id; dùng formatter (`dotnet format`). |

### Chi tiết các phát hiện Nghiêm trọng và Cao

**ADM2-01 — Duyệt chuyển phòng làm sai trạng thái giường/phòng.**
Trong `SP/10_SP_DonDangKy_YeuCauChuyenPhong.sql`, nhánh duyệt (dòng 433-520) chỉ giải phóng giường cũ (dòng 456-460) và gán `HopDong.MaGiuong = @GiuongMoi` (dòng 466-471). Không có câu lệnh nào đổi `Giuong.TrangThai` của `@GiuongMoi` sang "Đã có người" (so với `sp_HopDong_Confirm` ở `SP/06_SP_HopDong.sql:465-469`). Phòng cũ chỉ về "Trống" khi mọi giường đều trống (dòng 485-487), còn không thì `ELSE TrangThai` giữ nguyên, nên phòng "Đã đầy" đã có giường trống vẫn là "Đã đầy". Thông báo (dòng 517-518) và cập nhật trạng thái phòng chạy cả khi `@MaHopDong IS NULL` (sinh viên không có hợp đồng hiệu lực, dòng 464 bỏ qua). Toàn SP không có transaction.
Cách sửa:
```sql
SET XACT_ABORT ON;
BEGIN TRAN;
  SELECT TOP 1 @GiuongMoi = MaGiuong FROM Giuong WITH (UPDLOCK, ROWLOCK, READPAST)
   WHERE MaPhong=@PhongMongMuon AND TrangThai=N'Trống' AND IsDeleted=0;
  IF @GiuongMoi IS NULL OR @MaHopDong IS NULL THROW 50001, N'Không có giường trống hoặc không có hợp đồng hiệu lực', 1;
  UPDATE Giuong SET TrangThai=N'Đã có người' WHERE MaGiuong=@GiuongMoi;
  UPDATE Giuong SET TrangThai=N'Trống'       WHERE MaGiuong=@GiuongCu;
  -- đặt lại trạng thái hai phòng: 'Đã đầy' nếu 0 giường trống, ngược lại 'Trống'
COMMIT;
```
Controller bắt `SqlException.Number = 50001` và trả 409 (xem ADM2-12).

**ADM2-02 — Duyệt đơn đăng ký có thể để lại đơn "Đã duyệt" không có hợp đồng.**
Đơn được ghi `TrangThai = @TrangThai` ở dòng 140-149, sau đó mới tìm giường (dòng 178-201). Khi `@MaGiuong IS NULL`, khối tạo hợp đồng (dòng 204-215) bị bỏ qua nhưng `COMMIT TRAN` vẫn chạy và không báo lỗi. `ROLLBACK` trong `CATCH` (dòng 220) không hoàn lại câu `UPDATE` đã chạy trước `BEGIN TRAN`. Việc chọn giường không có khóa, trong khi giường chỉ chuyển "Đã có người" ở `sp_HopDong_Confirm`.
Cách sửa: chuyển `BEGIN TRAN` lên trước `UPDATE DonDangKy`; nếu `@MaGiuong IS NULL` thì `THROW 50002, N'Không còn giường trống', 1` (rollback cả cập nhật đơn). Dùng `WITH (UPDLOCK, ROWLOCK, READPAST)` khi chọn giường. Ở controller, gửi `NguoiCapNhat` từ token (hiện lấy từ body, `Registration:145`, nên `NguoiTao` của hợp đồng có thể NULL).

**ADM2-03 — Tính điện/nước nhân theo số sinh viên.**
```sql
-- 13_SP_BusinessLogic.sql:127-132, 170-189
DECLARE sinhvien_cursor CURSOR FOR SELECT ... FROM SinhVien s WHERE s.IsDeleted=0 AND s.MaPhong IS NOT NULL;
...
SELECT @ChiSoDienHienTai = ISNULL(ChiSoDien,0) FROM ChiSoDienNuoc WHERE MaPhong=@MaPhong AND Thang=@Thang AND Nam=@Nam ...
DECLARE @SoKwhTieuThu INT = @ChiSoDienHienTai - @ChiSoDienThangTruoc;   -- số của CẢ PHÒNG
```
Số kWh cả phòng được tính theo bậc giá rồi ghi nguyên vào hóa đơn của từng sinh viên. Thêm vào đó: không có chỉ số tháng trước thì mặc định 0, nên toàn bộ chỉ số lũy kế bị tính. Thiếu chỉ số tháng này thì `ChiSoDienHienTai = 0` cho hiệu âm rồi rơi về `MucToiThieu`. `DonGia` trong `ChiTietHoaDon` ghi cứng 0 (dòng 344, 350).
Cách sửa: tính tiền theo phòng một lần (bậc áp cho tổng phòng), chia đều theo sinh viên có hợp đồng hiệu lực trong tháng, làm tròn và dồn phần dư. Nếu thiếu chỉ số hiện tại, bỏ qua hoặc báo lỗi thay vì tính 0.

**ADM2-04 — `rowsAffected == 0` không bao giờ đúng.**
Ví dụ `Buildings.cs:151-153` và `SP/04:90` (`SET NOCOUNT ON`). Do cờ này, ADO.NET nhận số dòng `-1`. Mã đúng cần một trong các cách:
```sql
-- cuối SP Update/Delete
IF @@ROWCOUNT = 0 THROW 50004, N'Không tìm thấy bản ghi', 1;
```
và ở controller bắt `SqlException.Number == 50004` trả 404. Sau Update, nếu `GetById` không có dòng thì trả `NotFound`, không trả `data = model`.

**ADM2-05 — `sp_KyLuat_Create` trả sai ID.**
```sql
-- 11_SP:155-165
EXEC sp_HoaDon_Create @MaSinhVien=..., @TongTien=@MucPhat, ...;  -- 07:104 SELECT SCOPE_IDENTITY() AS MaHoaDon
...
SELECT @MaKyLuat AS MaKyLuat;   -- result set thứ 2 (dòng 194)
```
`ExecuteScalarAsync()` (`Violations.cs:117`) lấy ô đầu của result set đầu = `MaHoaDon`.
Cách sửa: thay lời gọi bằng `INSERT INTO HoaDon ... ; SET @MaHoaDonPhat = SCOPE_IDENTITY();` trực tiếp, hoặc `INSERT #t EXEC sp_HoaDon_Create ...` để nuốt result set. Phương án đầu cũng bỏ được truy vấn `SELECT TOP 1 ... LIKE` (dòng 168-175), vốn dễ lấy nhầm hóa đơn.

**ADM2-06 — Hóa đơn phạt chặn hóa đơn tháng.**
`sp_TaoHoaDonHangThang` dòng 307-312 đếm mọi `HoaDon` của (MaSinhVien, Thang, Nam). Hóa đơn phạt (`11_SP:155-165`) có cùng khóa nên sinh viên vi phạm trong tháng bị bỏ qua. Sửa bằng cách thêm cột `LoaiHoaDon` ('HangThang'/'Phat') vào `HoaDon` và lọc `AND LoaiHoaDon = N'HangThang'`, hoặc dùng `MaHopDong IS NOT NULL`.

**ADM2-07 — Lệch bậc giá và thiếu validate.**
```sql
-- 13:44-45 (tương tự 92-93, 213-214, 282-283)
IF @SoKwhConLai >= (@DenSo - @TuSo + 1) SET @SoKwhTrongBac = @DenSo - @TuSo + 1;
-- seed: (N'Điện',1,0,50,1800), (N'Điện',2,51,100,2000)  -> bậc 1 = 51 kWh
```
Sửa seed `TuSo=1` hoặc đổi công thức thành `DenSo - @DenSoBacTruoc`. Nếu `DenSo` là NULL (bậc cuối mở, controller cho phép NULL ở `PriceTiers:110-111`) thì phép so sánh NULL hiện rơi vào `ELSE`, tình cờ đúng, nên cần ghi rõ quy ước (hoặc dùng 999999 như seed). Trong `PriceTiersController` thêm kiểm tra:
```csharp
if (!new[] { "Điện", "Nước" }.Contains(model.Loai)) return BadRequest(...);
if (model.DenSo is not null && model.TuSo > model.DenSo) return BadRequest(...);
// kiểm tra chồng lấn với các bậc cùng Loai qua SP
```
Chống trùng `ThuTu` bằng unique index `(Loai, ThuTu) WHERE IsDeleted=0`.

**ADM2-08 — Giá phòng/cấu hình trùng gây kết quả bất định.**
Seed `17_SeedData_Sample.sql:517-518` có hai dòng `Phí phòng` active; SP 13:148-150 không có `TOP 1`/`ORDER BY` nên giá lấy từ dòng quét cuối. Sửa nguồn: dùng `HopDong.GiaPhong` (đã lưu theo hợp đồng) hoặc chọn bằng khóa phân loại phòng; thêm unique filtered index và validate danh mục `LoaiPhi` ở `FeesController`/`CauHinhPhiController`.

**ADM2-09 — Đề xuất ma trận phân quyền** (Officer = nhân viên vận hành):

| Nhóm | Đọc | Ghi (POST/PUT/DELETE) |
|---|---|---|
| buildings, rooms, beds | Admin, Officer | Admin |
| fees, fee-configs, price-tiers | Admin, Officer (fee-configs hiện chỉ Admin) | Admin |
| meter-readings (kể cả import) | Admin, Officer | Admin, Officer |
| registrations, change-requests | Admin, Officer | Admin, Officer (duyệt) |
| violations, discipline-scores | Admin, Officer | Admin, Officer (xóa: Admin) |

Cần xác minh với chủ dự án vì không có tài liệu quyền chính thức trong phạm vi này. Có thể áp dụng bằng `[Authorize(Roles="Admin")]` ở từng action ghi.

**ADM2-10 — Chỉ số điện nước không được kiểm soát.**
Kiểm tra trùng chỉ có ở import (`MeterReadings:284-294`) và là kiểm tra-rồi-chèn (có race). Đề xuất unique index và SP validate:
```sql
CREATE UNIQUE INDEX UX_ChiSo_Phong_Thang ON ChiSoDienNuoc(MaPhong,Thang,Nam) WHERE IsDeleted=0;
-- trong sp_ChiSoDienNuoc_Create/Update:
IF EXISTS (SELECT 1 FROM ChiSoDienNuoc WHERE MaPhong=@MaPhong AND ((Nam*12+Thang) < (@Nam*12+@Thang)) AND IsDeleted=0
           AND ChiSoDien > @ChiSoDien) THROW 50005, N'Chỉ số điện nhỏ hơn kỳ trước', 1;
```

**ADM2-11 — Xóa không kiểm tra phụ thuộc, sửa tay trạng thái.**
Thêm kiểm tra vào `sp_ToaNha_Delete`, `sp_Phong_Delete`, `sp_Giuong_Delete`: còn `Phong`/`Giuong` con, `HopDong` hiệu lực, `SinhVien.MaPhong` thì `THROW` (409). Với `TrangThai` giường/phòng: bỏ khỏi request `Update` hoặc kiểm tra: không cho đặt "Trống" khi còn hợp đồng hiệu lực trỏ vào giường đó.

**ADM2-12 — Lỗi hệ thống và nghiệp vụ lẫn lộn.**
Ví dụ (`Registration.cs:63-66`): `return StatusCode(500, new { ..., message = $"Lỗi server: {ex.Message}" });`. Đề xuất middleware:
```csharp
app.UseExceptionHandler(a => a.Run(async ctx => {
    var ex = ctx.Features.Get<IExceptionHandlerFeature>()?.Error;
    var (code,msg) = ex is SqlException { Number: >= 50000 } s ? (409, s.Message)
                   : ex is SqlException { Number: 547 or 2627 or 2601 } ? (409, "Dữ liệu vi phạm ràng buộc")
                   : (500, "Lỗi hệ thống");
    ctx.Response.StatusCode = code; await ctx.Response.WriteAsJsonAsync(new { success = false, message = msg });
}));
```
Chỉ trả message SP khi `Number >= 50000` (do mình định nghĩa). Ghi log đầy đủ phía server. Việc gom vào `Program.cs` do agent khác phụ trách, cần phối hợp.

**ADM2-13 — Kỷ luật không atomic và không hoàn tác.**
Bọc `sp_KyLuat_Create` trong `SET XACT_ABORT ON; BEGIN TRAN…COMMIT`. Với `sp_KyLuat_Update/Delete` (dòng 198-238), chưa có logic hoàn điểm hoặc hủy hóa đơn phạt; cần quyết định nghiệp vụ (hoàn điểm khi xóa, điều chỉnh hóa đơn khi đổi `MucPhat`). Thay `LIKE` bằng bảng danh mục `LoaiViPham(TenLoai, SoDiemTru, MucPhatMacDinh)` để người dùng chọn thay vì gõ tự do.

---

## 3. Lệch C# ↔ Stored Procedure

Kết quả đối chiếu: tên SP và tên tham số C# khớp với định nghĩa SP ở mọi action. Không có SP thiếu, không có tham số thừa hay sai tên. Lệch duy nhất là các tham số audit/trạng thái bị bỏ (SP có default NULL/1 nên không lỗi, xem ADM2-15, ADM2-16), và cột SP trả ra mà C# không đọc.

| Controller.Action | SP | Vấn đề |
|---|---|---|
| Buildings.Create | `sp_ToaNha_Insert` (alias của `_Create`) | Không truyền `@TrangThai` (mặc định 1) và `@NguoiTao` (NULL). |
| Buildings.Update | `sp_ToaNha_Update` | Không truyền `@TrangThai` (mặc định 1, reset mỗi lần sửa) và `@NguoiCapNhat`. |
| Buildings.Delete | `sp_ToaNha_Delete` | Không truyền `@NguoiCapNhat`. |
| Rooms.Create/Update | `sp_Phong_Insert`/`_Update` | Truyền đủ tham số, nhưng `@NguoiTao/@NguoiCapNhat` lấy từ body. |
| Rooms.GetById, Update (fetch lại) | `sp_Phong_GetById` | SP trả `TenToaNha` nhưng C# không đọc (khác `GetAll` có đọc, `Rooms:54`). |
| Rooms.Delete | `sp_Phong_Delete` | Không truyền `@NguoiCapNhat`. |
| Beds.Create | `sp_Giuong_Insert` | Không truyền `@NguoiTao`. |
| Beds.Update | `sp_Giuong_Update` | Không truyền `@NguoiCapNhat`. |
| Beds.GetAll/GetById | `sp_Giuong_GetAll`/`_GetById` | SP trả `SoPhong`, `TenToaNha` nhưng model `Giuong` không có. |
| Beds.Delete | `sp_Giuong_Delete` | Không truyền `@NguoiCapNhat`. |
| Fees.Delete | `sp_MucPhi_Delete` | Không truyền `@NguoiCapNhat`. |
| Fees.GetByLoaiPhi | `sp_MucPhi_GetByLoaiPhi` | Khớp (SP trùng `sp_MucPhi_GetByType` không dùng). |
| CauHinhPhi.* | `sp_CauHinhPhi_*` | Khớp; `@NguoiTao/@NguoiCapNhat` lấy `MaTaiKhoan` (số) vào cột tên. |
| PriceTiers.Create | `sp_BacGia_Insert` | Không truyền `@NguoiTao`. SP có `@TuSo/@DenSo INT` không default (C# truyền `DBNull` được). |
| PriceTiers.Update/Delete | `sp_BacGia_Update`/`_Delete` | Không truyền `@NguoiCapNhat`. `sp_BacGia_Delete` không lọc `IsDeleted` (SP/08:375). |
| PriceTiers.GetAll/GetById | `sp_BacGia_GetAll`/`_GetById` | SP không trả `IsDeleted, NgayTao`...; C# chỉ map một phần (khớp). `GetByLoai` map đầy đủ. |
| MeterReadings.Create | `sp_ChiSoDienNuoc_Create` | Khớp đủ. |
| MeterReadings.Update | `sp_ChiSoDienNuoc_Update` | Không truyền `@NguoiCapNhat`. |
| MeterReadings.Delete | `sp_ChiSoDienNuoc_Delete` | Không truyền `@NguoiCapNhat`. |
| MeterReadings.ImportFromExcel | `sp_ChiSoDienNuoc_Insert` + 2 `SELECT COUNT(*)` | Không truyền `@NguoiTao`, `@TrangThai`, `@GhiChu`; `@NgayGhi` của alias bị bỏ qua trong SP. |
| MeterReadings.GetAll/GetById/GetByPhong/GetByThangNam | `sp_ChiSoDienNuoc_*` | SP trả `SoPhong`, `TenToaNha` nhưng model không có. |
| Registration.Create | `sp_DonDangKy_Create` (không phải `_Insert`) | Khớp; `@NguoiTao` từ body. |
| Registration.Update | `sp_DonDangKy_Update` | `@NguoiCapNhat` từ body; SP chứa logic duyệt/tạo hợp đồng (ADM2-02). |
| Registration.Delete | `sp_DonDangKy_Delete` | Không truyền `@NguoiCapNhat`. |
| ChangeRequests.Create | `sp_YeuCauChuyenPhong_Insert` | Khớp; `@NguoiTao` từ token. |
| ChangeRequests.Update | `sp_YeuCauChuyenPhong_Update` | Không truyền `@NguoiCapNhat` (SP dùng cho thông báo/giường); SP chứa logic chuyển phòng (ADM2-01). |
| ChangeRequests.GetAll/GetById | `sp_YeuCauChuyenPhong_GetAll`/`_GetById` | SP trả `TenSinhVien, MSSV, Lop, Khoa, PhongHienTaiSo, ToaNhaHienTai, PhongMongMuonSo, ToaNhaMongMuon` nhưng C# bỏ hết (ADM2-20). |
| ChangeRequests.Delete | `sp_YeuCauChuyenPhong_Delete` | Không truyền `@NguoiCapNhat`. |
| Violations.Create | `sp_KyLuat_Insert` | Không truyền `@NguoiTao`; `ExecuteScalar` đọc nhầm result set (ADM2-05). |
| Violations.Update | `sp_KyLuat_Update` | Không truyền `@NguoiCapNhat`. |
| Violations.Delete | `sp_KyLuat_Delete` | Không truyền `@NguoiCapNhat`. |
| Violations.GetAll | `sp_KyLuat_GetAll` | Lọc trong bộ nhớ; `sp_KyLuat_GetBySinhVien` không dùng. |
| DisciplineScores.Create/Update | `sp_DiemRenLuyen_Insert`/`_Update` | `@NguoiTao/@NguoiCapNhat` từ body; `@XepLoai` từ client. |
| DisciplineScores.GetAll/GetById/GetByStudent | `sp_DiemRenLuyen_*` | SP trả `TenSinhVien, MSSV, Lop, Khoa, SoPhong, TenToaNha` nhưng model `DiemRenLuyen` không có. |
| DisciplineScores.Delete | `sp_DiemRenLuyen_Delete` | Không truyền `@NguoiCapNhat`. |

Kiểu dữ liệu: các kiểu đọc `GetInt32/GetDecimal/GetString/GetBoolean/GetDateTime` khớp với kiểu cột (`DATE` và `DATETIME` đều đọc bằng `GetDateTime`). `COUNT(*)` (`SoGiuongTrong`) đọc `GetInt32` đúng. Rủi ro NULL ở ADM2-27.

---

## 4. Kiểm kê (dữ kiện để viết tài liệu)

Route đầy đủ ghi theo controller (`[Route("api/...")]`). Qua Gateway, frontend gọi thêm tiền tố `/admin` (ví dụ `/admin/api/fee-configs`, theo `Frontend-React/src/utils/constants.ts:57-79`). Mọi response theo dạng `{ success, data?, message? }` (xem ADM2-22 về ngoại lệ). Mọi truy vấn dùng tham số, không có SQL ghép chuỗi.

### 4.1 Bảng endpoint

| Method | Route đầy đủ | Role | SP gọi | Mô tả |
|---|---|---|---|---|
| GET | `/api/buildings` | Admin, Officer | `sp_ToaNha_GetAll` | Danh sách tòa nhà chưa xóa. |
| GET | `/api/buildings/{id}` | Admin, Officer | `sp_ToaNha_GetById` | Chi tiết tòa nhà. |
| POST | `/api/buildings` | Admin, Officer | `sp_ToaNha_Insert` | Tạo tòa nhà. |
| PUT | `/api/buildings/{id}` | Admin, Officer | `sp_ToaNha_Update`, `sp_ToaNha_GetById` | Sửa tòa nhà, trả bản ghi mới. |
| DELETE | `/api/buildings/{id}` | Admin, Officer | `sp_ToaNha_Delete` | Xóa mềm tòa nhà. |
| GET | `/api/rooms` | Admin, Officer | `sp_Phong_GetAll` | Danh sách phòng kèm tên tòa. |
| GET | `/api/rooms/{id}` | Admin, Officer | `sp_Phong_GetById` | Chi tiết phòng. |
| POST | `/api/rooms` | Admin, Officer | `sp_Phong_Insert` | Tạo phòng. |
| PUT | `/api/rooms/{id}` | Admin, Officer | `sp_Phong_Update`, `sp_Phong_GetById` | Sửa phòng. |
| DELETE | `/api/rooms/{id}` | Admin, Officer | `sp_Phong_Delete` | Xóa mềm phòng. |
| GET | `/api/rooms/empty` | Admin, Officer | `sp_Phong_GetEmpty` | Phòng trạng thái "Trống" kèm số giường trống. |
| GET | `/api/beds` | Admin, Officer | `sp_Giuong_GetAll` | Danh sách giường. |
| GET | `/api/beds/{id}` | Admin, Officer | `sp_Giuong_GetById` | Chi tiết giường. |
| POST | `/api/beds` | Admin, Officer | `sp_Giuong_Insert` | Tạo giường. |
| PUT | `/api/beds/{id}` | Admin, Officer | `sp_Giuong_Update`, `sp_Giuong_GetById` | Sửa giường. |
| DELETE | `/api/beds/{id}` | Admin, Officer | `sp_Giuong_Delete` | Xóa mềm giường. |
| GET | `/api/fees` | Admin, Officer | `sp_MucPhi_GetAll` | Danh sách mức phí. |
| GET | `/api/fees/{id}` | Admin, Officer | `sp_MucPhi_GetById` | Chi tiết mức phí. |
| GET | `/api/fees/by-type/{loaiPhi}` | Admin, Officer | `sp_MucPhi_GetByLoaiPhi` | Mức phí theo loại. |
| POST | `/api/fees` | Admin, Officer | `sp_MucPhi_Insert` | Tạo mức phí. |
| PUT | `/api/fees/{id}` | Admin, Officer | `sp_MucPhi_Update`, `sp_MucPhi_GetById` | Sửa mức phí. |
| DELETE | `/api/fees/{id}` | Admin, Officer | `sp_MucPhi_Delete` | Xóa mềm mức phí. |
| GET | `/api/fee-configs` | Admin | `sp_CauHinhPhi_GetAll` | Cấu hình phí (mức tối thiểu điện/nước). |
| GET | `/api/fee-configs/{id}` | Admin | `sp_CauHinhPhi_GetById` | Chi tiết cấu hình. |
| GET | `/api/fee-configs/by-type/{loai}` | Admin | `sp_CauHinhPhi_GetByLoai` | Cấu hình theo loại. |
| POST | `/api/fee-configs` | Admin | `sp_CauHinhPhi_Insert` | Tạo cấu hình. |
| PUT | `/api/fee-configs/{id}` | Admin | `sp_CauHinhPhi_Update`, `sp_CauHinhPhi_GetById` | Sửa cấu hình. |
| DELETE | `/api/fee-configs/{id}` | Admin | `sp_CauHinhPhi_Delete` | Xóa mềm cấu hình. |
| GET | `/api/price-tiers` | Admin, Officer | `sp_BacGia_GetAll` | Danh sách bậc giá điện nước. |
| GET | `/api/price-tiers/{id}` | Admin, Officer | `sp_BacGia_GetById` | Chi tiết bậc giá. |
| GET | `/api/price-tiers/by-type/{loai}` | Admin, Officer | `sp_BacGia_GetByLoaiPhi` | Bậc giá theo loại (Điện/Nước), sắp theo `ThuTu`. |
| POST | `/api/price-tiers` | Admin, Officer | `sp_BacGia_Insert` | Tạo bậc giá. |
| PUT | `/api/price-tiers/{id}` | Admin, Officer | `sp_BacGia_Update`, `sp_BacGia_GetById` | Sửa bậc giá. |
| DELETE | `/api/price-tiers/{id}` | Admin, Officer | `sp_BacGia_Delete` | Xóa mềm bậc giá. |
| GET | `/api/meter-readings` | Admin, Officer | `sp_ChiSoDienNuoc_GetAll` | Tất cả chỉ số điện nước. |
| GET | `/api/meter-readings/{id}` | Admin, Officer | `sp_ChiSoDienNuoc_GetById` | Chi tiết một chỉ số. |
| GET | `/api/meter-readings/by-room/{maPhong}` | Admin, Officer | `sp_ChiSoDienNuoc_GetByPhong` | Chỉ số theo phòng. |
| GET | `/api/meter-readings/by-month/{thang}/{nam}` | Admin, Officer | `sp_ChiSoDienNuoc_GetByThangNam` | Chỉ số theo tháng/năm. |
| POST | `/api/meter-readings` | Admin, Officer | `sp_ChiSoDienNuoc_Create` | Nhập một chỉ số. |
| PUT | `/api/meter-readings/{id}` | Admin, Officer | `sp_ChiSoDienNuoc_Update`, `sp_ChiSoDienNuoc_GetById` | Sửa chỉ số. |
| DELETE | `/api/meter-readings/{id}` | Admin, Officer | `sp_ChiSoDienNuoc_Delete` | Xóa mềm chỉ số. |
| POST | `/api/meter-readings/import-excel` | Admin, Officer | `sp_ChiSoDienNuoc_Insert` + 2 `SELECT COUNT(*)` (inline, tham số hóa) | Import chỉ số từ `.xlsx/.xls` (multipart, trường `file`). |
| GET | `/api/meter-readings/template` | Admin, Officer | (không có) | Tải file mẫu Excel (EPPlus). |
| GET | `/api/registrations` | Admin, Officer | `sp_DonDangKy_GetAll` | Danh sách đơn đăng ký kèm tên sinh viên, phòng đề xuất. |
| GET | `/api/registrations/{id}` | Admin, Officer | `sp_DonDangKy_GetById` | Chi tiết đơn. |
| POST | `/api/registrations` | Admin, Officer | `sp_DonDangKy_Create`, `sp_DonDangKy_GetById` | Tạo đơn đăng ký. |
| PUT | `/api/registrations/{id}` | Admin, Officer | `sp_DonDangKy_Update`, `sp_DonDangKy_GetById` | Sửa/duyệt đơn (chuyển "Đã duyệt" thì tạo hợp đồng "Chờ duyệt"). |
| DELETE | `/api/registrations/{id}` | Admin, Officer | `sp_DonDangKy_Delete` | Xóa mềm đơn. |
| GET | `/api/change-requests` | Admin, Officer | `sp_YeuCauChuyenPhong_GetAll` | Danh sách yêu cầu chuyển phòng. |
| GET | `/api/change-requests/{id}` | Admin, Officer | `sp_YeuCauChuyenPhong_GetById` | Chi tiết yêu cầu. |
| POST | `/api/change-requests` | Admin, Officer | `sp_YeuCauChuyenPhong_Insert` | Tạo yêu cầu. |
| PUT | `/api/change-requests/{id}` | Admin, Officer | `sp_YeuCauChuyenPhong_Update`, `sp_YeuCauChuyenPhong_GetById` | Sửa/duyệt (duyệt thì chuyển giường, phòng, thông báo). |
| DELETE | `/api/change-requests/{id}` | Admin, Officer | `sp_YeuCauChuyenPhong_Delete` | Xóa mềm yêu cầu. |
| GET | `/api/violations?maSinhVien=&loaiViPham=` | Admin, Officer | `sp_KyLuat_GetAll` | Danh sách kỷ luật, lọc trong bộ nhớ. |
| GET | `/api/violations/{id}` | Admin, Officer | `sp_KyLuat_GetById` | Chi tiết kỷ luật. |
| POST | `/api/violations` | Admin, Officer | `sp_KyLuat_Insert` (→`_Create`), `sp_KyLuat_GetById` | Ghi nhận kỷ luật, trừ điểm, tạo hóa đơn phạt, thông báo. |
| PUT | `/api/violations/{id}` | Admin, Officer | `sp_KyLuat_Update`, `sp_KyLuat_GetById` | Sửa kỷ luật (không tính lại điểm/phạt). |
| DELETE | `/api/violations/{id}` | Admin, Officer | `sp_KyLuat_Delete` | Xóa mềm kỷ luật. |
| GET | `/api/discipline-scores` | Admin, Officer | `sp_DiemRenLuyen_GetAll` | Danh sách điểm rèn luyện. |
| GET | `/api/discipline-scores/{id}` | Admin, Officer | `sp_DiemRenLuyen_GetById` | Chi tiết điểm. |
| GET | `/api/discipline-scores/by-student/{studentId}` | Admin, Officer | `sp_DiemRenLuyen_GetBySinhVien` | Điểm theo sinh viên. |
| POST | `/api/discipline-scores` | Admin, Officer | `sp_DiemRenLuyen_Insert` | Nhập điểm. |
| PUT | `/api/discipline-scores/{id}` | Admin, Officer | `sp_DiemRenLuyen_Update`, `sp_DiemRenLuyen_GetById` | Sửa điểm. |
| DELETE | `/api/discipline-scores/{id}` | Admin, Officer | `sp_DiemRenLuyen_Delete` | Xóa mềm điểm. |

Quy ước chung của cả nhóm:
- Xóa là xóa mềm (`IsDeleted = 1`).
- Sau Update, controller đọc lại bằng `GetById` để trả bản ghi mới.
- Create trả 201 kèm `Location` tới `GetById`.
- Response lỗi 404/500 có dạng `{ success:false, message }`.

### 4.2 Quy trình nghiệp vụ (mô tả theo mã hiện tại)

**Tính tiền điện nước theo bậc giá**
1. Nhập chỉ số tháng: Officer/Admin nhập chỉ số cộng dồn `ChiSoDien`, `ChiSoNuoc` theo phòng và tháng (`POST /api/meter-readings` hoặc import Excel với các cột `MaPhong, Thang, Nam, ChiSoDien, ChiSoNuoc, NguoiGhi`, dòng đầu là tiêu đề). Import chỉ chặn phòng không tồn tại và trùng (phòng, tháng, năm).
2. Cấu hình: bảng `BacGia` (mỗi `Loai` = "Điện"/"Nước" có các bậc `ThuTu, TuSo, DenSo, DonGia`, chỉ dùng bậc `TrangThai=1`). `CauHinhPhi` giữ `MucToiThieu` theo `Loai` (số kWh/m3 tối thiểu tính tiền).
3. Tính (SP `sp_TaoHoaDonHangThang`, gọi từ `ReportsController`/`BillsController` qua `sp_HoaDon_GenerateMonthly`):
   - Với mỗi sinh viên đang ở (`SinhVien.MaPhong NOT NULL`): lấy chỉ số tháng này và tháng trước của phòng, `tiêu thụ = hiện tại − tháng trước`; nếu nhỏ hơn `MucToiThieu` thì nâng lên bằng `MucToiThieu`.
   - Duyệt các bậc theo `ThuTu`: mỗi bậc dùng `min(còn lại, DenSo − TuSo + 1)` đơn vị nhân `DonGia`, cộng dồn. Lệch bậc 1: ADM2-07.
   - Tiền phòng lấy từ `MucPhi` có `LoaiPhi = 'Phí phòng'` đang hoạt động. Tổng = phòng + điện + nước; tạo `HoaDon` (hạn thanh toán = cuối tháng + 7 ngày), `ChiTietHoaDon`, thông báo. Bỏ qua sinh viên đã có hóa đơn cùng tháng.
   - Các `sp_TinhTienDien(@SoKwh,@Thang,@Nam)` và `sp_TinhTienNuoc` là SP tính riêng (gọi qua `ReportsController`).
4. Các lỗi nghiệp vụ liên quan: ADM2-03, 06, 07, 08, 10.

**Duyệt đơn đăng ký**
1. Sinh viên/Admin tạo đơn (`POST /api/registrations`, trạng thái mặc định "Chờ duyệt", có thể đề xuất `MaPhongDeXuat`).
2. Admin/Officer gọi `PUT /api/registrations/{id}` với `TrangThai = "Đã duyệt"`. SP `sp_DonDangKy_Update` cập nhật đơn, rồi (khi chuyển sang "Đã duyệt"):
   - Nếu sinh viên đã có hợp đồng "Có hiệu lực": đơn bị đổi thành "Từ chối" kèm ghi chú và SP `RAISERROR` (controller trả 500).
   - Tìm giường trống ("Trống") trong phòng đề xuất; nếu không có, chọn giường trống ở phòng rẻ nhất chưa "Đã đầy". Nếu có thì tạo `HopDong` trạng thái "Chờ duyệt" (6 tháng từ hôm nay, giá phòng lấy từ phòng). Giường chưa bị chiếm.
3. Bước tiếp theo: `sp_HopDong_Confirm` (ContractsController, ngoài phạm vi) chuyển hợp đồng sang "Có hiệu lực", giường thành "Đã có người", đồng bộ trạng thái phòng và `SinhVien.MaPhong`.
4. Sai sót đã nêu: ADM2-02, 12, 19.

**Duyệt chuyển phòng**
1. Tạo yêu cầu (`POST /api/change-requests`) với `MaSinhVien, PhongHienTai, PhongMongMuon, LyDo`, trạng thái "Chờ duyệt".
2. `PUT /api/change-requests/{id}` với `TrangThai = "Đã duyệt"` (và `PhongMongMuon` khác NULL). `sp_YeuCauChuyenPhong_Update` (không transaction):
   - Tìm giường "Trống" bất kỳ ở phòng mong muốn; nếu không có thì không làm gì, đơn vẫn "Đã duyệt".
   - Lấy hợp đồng "Có hiệu lực" còn hạn của sinh viên; đặt giường cũ "Trống"; gán hợp đồng sang giường mới; cập nhật `SinhVien.MaPhong`.
   - Cập nhật trạng thái phòng cũ (về "Trống" khi mọi giường trống) và phòng mới ("Đã đầy" khi hết giường trống).
   - Ghi `ThongBaoQuaHan` cho sinh viên.
3. Giường mới không được đánh dấu "Đã có người"; xem ADM2-01.
