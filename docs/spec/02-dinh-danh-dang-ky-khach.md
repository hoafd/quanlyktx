# Đặc tả thay đổi: Định danh khách bằng CCCD & tự đăng ký

Phạm vi tài liệu này: định danh khách thuê, tự đăng ký, vòng đời tài khoản/hồ sơ, dữ liệu phục vụ khai báo lưu trú/tạm trú, bảo mật khi đưa hệ thống lên Internet qua Cloudflare Tunnel.
Ngoài phạm vi (chỉ định nghĩa giao diện bàn giao ở mục 10): xếp phòng, hợp đồng, giá, dịch vụ, hóa đơn; danh sách file phải sửa. Hệ thống **chưa có dữ liệu cũ** và chỉ phục vụ khách mới (đã chốt), nên tài liệu này không có phần migrate dữ liệu.

Quy ước: đường dẫn file viết tương đối từ gốc dự án, dạng `đường/dẫn/file:dòng`. Tuyên bố pháp lý hoặc kỹ thuật bên ngoài đều kèm URL nguồn. Chỗ chưa chắc ghi **Cần kiểm chứng**. Tài liệu này không phải tư vấn pháp lý; chủ dự án tự kiểm chứng với cơ quan có thẩm quyền hoặc luật sư.

Ngày soạn: 2026-12-21. Các văn bản pháp luật dưới đây được tra theo tình trạng đến thời điểm này.

---

## 1. Tóm tắt & quyết định chính

Hệ thống chuyển từ "Sinh viên định danh bằng MSSV, tài khoản tạo sẵn mật khẩu = MSSV" sang "Khách thuê định danh bằng CCCD, tự đăng ký, nhân viên xác minh rồi mới xếp phòng". Vì hệ thống đưa lên Internet, luồng đăng ký công khai trở thành bề mặt tấn công chính, và ảnh thẻ CCCD là dữ liệu cá nhân nhạy cảm theo danh mục của Nghị định 356/2025/NĐ-CP (mục 8.7).

| # | Quyết định | Lý do ngắn |
|---|---|---|
| D1 | Thực thể `KhachThue(MaKhach, SoCCCD CHAR(12) UNIQUE)` thay `SinhVien`. MSSV, trường, lớp chuyển sang bảng tùy chọn `ThongTinSinhVien` (1-1). | Khách không phải sinh viên vẫn thuê được. |
| D2 | Dùng mã trạng thái ASCII (`Nhap`, `ChoXacMinh`, `DaXacMinh`, `DangO`, `DaTraPhong`, `TuChoi`, `Khoa`) thay vì chuỗi có dấu như `N'Chờ duyệt'` hiện tại. | Tránh lỗi collation/encoding; FE tự ánh xạ sang nhãn tiếng Việt. |
| D3 | Dữ liệu từ QR trên thẻ chỉ dùng để điền sẵn hồ sơ, không bao giờ coi là bằng chứng. Hai mức xác minh: mức 1 là nhân viên rà soát dữ liệu quét, cờ cảnh báo, trùng CCCD và **xác minh SĐT** (cộng đối chiếu ảnh nếu bật mô-đun giấy tờ); mức 2 là nhân viên đối chiếu **thẻ gốc** khi khách nhận phòng. Chỉ chuyển `DangO` khi đạt mức 2. | QR là chuỗi văn bản thuần, ai cũng tạo được (mục 3.5); mức 1 không còn ảnh nên yếu hơn, mức 2 là chốt chặn. |
| D4 | Không tích hợp API nhà nước, không đọc chip NFC trong phiên bản 1. Khai báo lưu trú/tạm trú do nhân viên nộp thủ công; hệ thống lưu dữ liệu và xuất danh sách. | Trình duyệt không đọc được chip CCCD; không có API công khai đã xác nhận (mục 3.6, 4). |
| D5 | **Luồng đăng ký một bước, không OTP, không nhập tay định danh:** khách chụp mặt có mã QR của CCCD hoặc tải ảnh có QR → server giải mã bằng QR Server (D17) và trả các trường **chỉ đọc** kèm `scanToken` → khách nhập SĐT, email (tùy chọn), mật khẩu, đồng ý xử lý dữ liệu, giải Turnstile → tạo `KhachThue` `Nhap` + tài khoản → đăng nhập bằng SĐT → nộp hồ sơ → `ChoXacMinh` → nhân viên **xác minh SĐT thủ công qua Zalo** (mục 5.7) và rà soát dữ liệu. Bản nháp quá 7 ngày không nộp bị xóa tự động. | OWASP: không có endpoint upload ẩn danh; chống rác; OTP không đáng chi phí với quy mô nhỏ (mục 5.7). |
| D6 | Endpoint công khai (quét CCCD, đăng ký, upload) đặt ở **KTX-NguoiDung**; đăng nhập/làm mới token giữ ở **KTX-Admin** (`/auth/*`); duyệt hồ sơ đặt ở **KTX-Admin**. Gateway bỏ route catch-all `/auth/{everything}`, dùng whitelist route tường minh. | Tách bề mặt ẩn danh khỏi service phát hành token; sửa GW-03. |
| D7 | **Xóa hẳn** `POST /api/auth/register`. Tài khoản nhân viên chỉ do Admin tạo qua endpoint riêng; tài khoản `Tenant` chỉ sinh ra từ SP đăng ký do chính khách tự quét và đăng ký (D19); nhân viên không tạo tài khoản khách hộ. Vai trò do client gửi không bao giờ được tin. | Sửa ADM1-01/GW-01. |
| D8 | **Khách thuê đăng nhập bằng số điện thoại di động** (chuẩn hóa về dạng `0xxxxxxxxx`, kiểm tra đầu số). Email là trường tùy chọn, không dùng để đăng nhập. Không dùng CCCD làm tên đăng nhập hay mật khẩu. **Nhân viên/Admin giữ tên đăng nhập chữ-số như hiện tại** (bắt đầu bằng chữ cái, mục 6.3). | Chủ dự án quyết định (SĐT bắt buộc thu để liên hệ). CCCD bán công khai, dễ đoán; tách hai không gian tên đăng nhập để SĐT khách không trùng tên nhân viên. |
| D13 | **Không dùng OTP ở bất kỳ bước nào.** Chống bot ở đăng ký và đăng nhập chỉ bằng Cloudflare Turnstile (xác minh phía server) + rate limit. SĐT được **nhân viên xác minh thủ công qua Zalo** (nút mở `https://zalo.me/<SĐT>`, tùy chọn mã đối chiếu 6 số do khách gửi qua Zalo, hoặc gọi điện); "đã xác minh SĐT" là điều kiện bắt buộc để chuyển `DaXacMinh` (mục 5.7). SMS brandname, Zalo ZNS, Firebase Phone Auth đã so sánh chi phí và loại. | Chủ dự án quyết định; chi phí và thủ tục (pháp nhân, brandname, OA) không tương xứng với dự án nhỏ dùng riêng; hồ sơ nào cũng qua nhân viên nên bước này không tốn thêm quy trình. |
| D14 | **Báo trùng không lộ thông tin.** CCCD trùng: bản nháp không bị ràng buộc unique, trùng chỉ phát hiện khi nộp hồ sơ và chuyển cho nhân viên đối chiếu (gọi cả hai SĐT), người đăng ký không biết. SĐT trùng tài khoản đang hoạt động: trả phản hồi trung tính, không tạo gì. Rủi ro dư R1/R2 được nêu rõ ở mục 8.8. | Không có kênh đã xác thực (email không bắt buộc, không OTP) để báo cho chủ hồ sơ cũ. |
| D15 | **Nhóm Zalo tòa nhà: nhân viên tự xử lý ngoài hệ thống (đã chốt).** Hệ thống chỉ cung cấp link `https://zalo.me/<SĐT>`, `ToaNha.LinkNhomZalo` (tùy chọn) và cờ đánh dấu "đã thêm vào nhóm" trên `KhachThue`. Không thiết kế quy trình xin đồng ý hiển thị SĐT. Việc thêm chỉ làm được **sau khi đã xếp phòng** (biết khách ở tòa nào) nên bàn giao sang luồng xếp phòng (mục 10.5). | Chủ dự án quyết định. |
| D16 | **Quên mật khẩu: không tự phục vụ.** Không có endpoint `forgot`/`reset` công khai, không link, không OTP. Nhân viên đặt lại tại quầy sau khi đối chiếu thẻ CCCD gốc: hệ thống sinh mật khẩu tạm hiển thị một lần, buộc đổi ở lần đăng nhập đầu, ghi nhật ký (mục 5.9). Trang đăng nhập chỉ hiện "liên hệ quầy". | Chủ dự án quyết định; loại bỏ cả vector chiếm tài khoản qua kênh khôi phục. |
| D17 | **Đăng ký chỉ bằng quét QR trên CCCD, không nhập tay ở bất kỳ vai trò nào (đã chốt, kể cả nhân viên tại quầy), và chỉ khách tự quét (D19).** Khách chụp bằng camera hoặc **tải ảnh có QR**; backend (KTX-NguoiDung) chuyển ảnh thô tới **QR Server** (service tự host) để giải mã, tự parse 7 trường và kiểm tra chéo. Trình duyệt không gọi QR Server. Các trường lấy từ QR hiển thị chỉ đọc; server đóng gói chúng cùng chuỗi QR thô vào `scanToken` (mã hóa, hạn 20 phút, dùng một lần) và khi đăng ký chỉ dùng dữ liệu trong token. QR không đọc được thì khách chụp lại hoặc tải ảnh khác; nhân viên không quét, không tải ảnh QR và không nhập hộ khách (D19). | Chủ dự án quyết định. Lợi ích: không ai sửa được trường định danh bằng cách can thiệp request. Giới hạn: QR không có chữ ký nên **không chống được QR giả**, nhân viên vẫn phải đối chiếu thẻ gốc (mục 3.5). |
| D18 | **QR Server chạy cục bộ, chỉ nhận lời gọi từ backend:** nghe `127.0.0.1`, bắt buộc đặt `API_KEYS`, không có route trong Cloudflare Tunnel, không dùng chế độ `url`, thu nhỏ cache giải mã, cấu hình cho máy 1 lõi, có health check `/readyz` (mục 8.12). | Ảnh CCCD là dữ liệu nhạy cảm; mặc định của QR Server là nghe `0.0.0.0` và mở không khóa. |
| D19 | **Chỉ khách tự quét hoặc tải ảnh QR khi đăng ký tài khoản (đã chốt).** Luồng đăng ký chỉ tồn tại ở phía khách (trang công khai ở KTX-NguoiDung). Nhân viên không quét, không tải ảnh QR, không tạo hồ sơ hay tài khoản khách và không chỉnh định danh hộ khách; KTX-Admin không có endpoint quét hay tạo khách. Khách chưa có thiết bị thì tự thao tác trên thiết bị do quầy cho mượn (nhân viên chỉ chỉ dẫn bằng lời, mục 5.3). Nhân viên chỉ rà soát, xác minh SĐT, xử lý trùng, đối chiếu thẻ gốc bằng mắt ở mức 2 và đặt lại mật khẩu. | Chủ dự án quyết định. Mọi chuỗi QR đều đi qua phiên quét của chính khách và `scanToken`; nhân viên không thể "đăng ký hộ" để lách quy trình; KTX-Admin không cần khóa QR Server riêng. |
| D20 | **Chuỗi QR thô lưu thành danh sách lịch sử chỉ-thêm (đã chốt).** Bảng `LichSuQuetCCCD(MaQuet, MaKhach, QrRaw, NgayQuet, NgayDangKy, NgayXoaCCCD, ...)` (mục 6.7). Nhân viên và ứng dụng không sửa/xóa được dòng nào; khách bị từ chối, bản nháp bị dọn, đăng ký lại: dòng cũ vẫn giữ. Không có chính sách tự động xóa theo thời hạn. **Ngoại lệ duy nhất là thao tác khách tự xóa (D21).** | Chủ dự án quyết định. Rủi ro pháp lý còn lại ghi ở R4 (mục 8.7, Q22). |
| D21 | **Khách tự xóa dữ liệu CCCD, có hiệu lực tức thì, và việc này đồng nghĩa xóa tài khoản (đã chốt).** Khách đăng nhập (tài khoản vẫn còn sau khi rời đi) gửi yêu cầu trong tài khoản; không chờ nhân viên duyệt. **Chỉ cho xóa sau khi trả phòng** (không còn hợp đồng hiệu lực, không `DangO`, không yêu cầu thuê/duyệt xếp phòng đang chờ); đang ở thì nút xóa bị khóa kèm lý do. Một SP riêng `sp_KhachThue_XoaCCCD` làm trong một transaction: đặt NULL chuỗi raw ở mọi dòng `LichSuQuetCCCD` của khách (giữ dòng, giữ `NgayDangKy`, thêm `NgayXoaCCCD`) và các trường định danh ở `KhachThue` (số CCCD, CMND cũ, ngày sinh, giới tính, địa chỉ thường trú, ngày cấp, ngày hết hạn; họ tên thay bằng `(đã xóa)`; SĐT, email, nơi học/làm việc, ghi chú nội bộ cũng bị xóa); tài khoản chuyển `IsDeleted = 1`, `TrangThai = 0`, `TenDangNhap` đổi thành `da_xoa_<MaTaiKhoan>`, mọi phiên bị thu hồi. SĐT và số CCCD được giải phóng để **đăng ký tài khoản mới từ đầu (quét QR)**; dòng `KhachThue` cũ vẫn còn với `MaKhach` cũ nên hợp đồng/hóa đơn tham chiếu không gãy. Chỉ chính khách làm được (lấy từ JWT), nhập lại mật khẩu và xác nhận không hoàn tác; có trang hướng dẫn xóa (mục 5.10). | Chủ dự án quyết định; đáp ứng quyền xóa theo yêu cầu của chủ thể dữ liệu. Nghĩa vụ lưu hồ sơ tạm trú **cần xác minh** (R4). |
| D22 | **Khách cũ đã trả phòng giữ tài khoản và thuê lại bằng chính tài khoản đó (đã chốt).** Đăng nhập, bấm "Gửi yêu cầu thuê" (`DaTraPhong` → `ChoXacMinh`) như lần đầu, chỉ khác là có sẵn tài khoản: không đăng ký lại và (mặc định) không quét lại QR. Hàng chờ nhân viên có badge "Khách quay lại" (mục 5.11). **Khuyến nghị (chưa chốt, Q24):** bắt quét lại khi thẻ đã hết hạn hoặc nhân viên từ chối kèm "cần quét lại"; mức 2 (thẻ gốc) làm lại ở mỗi lần nhận phòng. | Chủ dự án quyết định. |
| D23 | **Chứng từ cũ không bị xóa theo; giữ trong lịch sử hợp đồng (đã chốt).** Lúc lập/kích hoạt hợp đồng, bên xếp phòng chụp lại (snapshot) `HoTenKhach`, `SDTKhach`, `DiaChiKhach` (địa chỉ thường trú) vào bản ghi hợp đồng/lịch sử hợp đồng; hóa đơn và biên lai hiển thị từ snapshot, không join sang `KhachThue`. **Số CCCD không nằm trong snapshot** (bị xóa theo D21). Chi tiết ở mục 10.6. | Chủ dự án quyết định; chứng từ phải đọc được sau khi hồ sơ khách đã bị xóa dữ liệu. Chặn xóa khi còn hóa đơn chưa thanh toán: khuyến nghị chặn, chưa chốt (Q23). |
| D9 | Cloudflare Tunnel là đường vào duy nhất. Lớp phòng thủ: Cloudflare WAF/Rate Limiting → Turnstile → rate limit ASP.NET Core ở Gateway → khóa tài khoản theo số lần sai. IP thật lấy từ `CF-Connecting-IP`, chỉ tin khi request đi qua tunnel (mục 8.1-8.4). | Yêu cầu của chủ dự án. |
| D10 | Cloudflare Access cho khu vực nhân viên là tùy chọn, **khuyến nghị bật** vì khu vực này xem được ảnh CCCD (mục 8.5). | Thêm một lớp xác thực độc lập với JWT của ứng dụng. |
| D11 | Mọi lần nhân viên xem số CCCD đầy đủ, chuỗi QR thô (và ảnh giấy tờ nếu bật mô-đun) đều ghi nhật ký (`LichSuXacMinh`). CCCD che mặc định, chỉ hiện đủ khi bấm "hiện" (có ghi nhật ký). | Dữ liệu nhạy cảm; chống lạm quyền nội bộ. |
| D12 | **Không lưu ảnh QR/CCCD (đã chốt).** Ảnh quét chỉ nằm trong RAM lúc giải mã. Hệ thống lưu **chuỗi QR thô** (bảng chỉ-thêm `LichSuQuetCCCD.QrRaw`, D20; dạng `cccd\|\|họ tên\|ngày sinh\|giới tính\|địa chỉ\|ngày cấp`) cùng các trường đã tách ở `KhachThue`. Chuỗi thô là dữ liệu cá nhân: không log, không trả cho khách, Officer chỉ thấy bản che, Admin xem có nhật ký (mục 6.7, 8.7). Mô-đun ảnh giấy tờ (mã hóa AES-GCM, ngoài webroot, mục 6.4 và 8.6) là **tùy chọn, tắt mặc định**. | Giảm thiểu dữ liệu nhạy cảm (Luật 91/2025); chủ dự án quyết định. |


**Các quyết định chốt gần nhất của chủ dự án (đã đưa vào toàn bộ tài liệu):**
1. **Không có nhập tay**, kể cả nhân viên tại quầy khi QR hỏng; đăng ký bắt buộc quét bằng camera hoặc tải ảnh chứa QR. Quét hỏng thì chụp lại hoặc tải ảnh khác.
2. **Không có dữ liệu cũ**, chỉ phục vụ khách mới: không backfill, không giữ đăng nhập bằng MSSV, không có nhánh `MigrateSinhVien`.
3. **Nhóm Zalo và việc xin đồng ý hiển thị SĐT do nhân viên tự xử lý** ngoài hệ thống; hệ thống chỉ cung cấp link `zalo.me/<SĐT>`, link nhóm của tòa và cờ đánh dấu.
4. **Không lưu ảnh QR**; lưu **chuỗi văn bản thô giải mã từ QR** (`LichSuQuetCCCD.QrRaw`) cùng các trường đã tách; chuỗi thô là dữ liệu cá nhân nên không log, che khi hiển thị cho vai trò thấp.
5. **Chỉ khách tự quét hoặc tải ảnh QR** khi đăng ký tài khoản; nhân viên không quét hay tải ảnh QR hộ khách; luồng đăng ký chỉ có ở phía khách (D19).
6. **Chuỗi QR thô giữ thành danh sách lịch sử chỉ-thêm**, mỗi bản ghi kèm ngày đăng ký, `MaKhach` và thời điểm quét; nhân viên và ứng dụng không sửa/xóa được; không có chính sách xóa theo thời hạn (D20).
7. **Khách có quyền tự xóa dữ liệu CCCD**, hiệu lực **tức thì** (dữ liệu thành NULL, không chờ nhân viên duyệt), ngay trong tài khoản; là ngoại lệ duy nhất của quyết định 6; có trang hướng dẫn xóa; chỉ chính khách làm được, nhập lại mật khẩu và xác nhận không hoàn tác; ghi nhật ký không chứa dữ liệu CCCD (D21, mục 5.10).
8. **Chỉ cho xóa sau khi trả phòng** (không còn hợp đồng hiệu lực, đang ở, hoặc yêu cầu thuê/duyệt xếp phòng đang chờ); đang ở thì nút xóa bị khóa kèm lý do.
9. **Khách cũ đã rời đi giữ tài khoản**, đăng nhập lại và gửi yêu cầu thuê một lần nữa bằng chính tài khoản đó, không đăng ký lại, không quét lại QR (khuyến nghị quét lại khi thẻ hết hạn); hàng chờ nhân viên hiển thị "Khách quay lại" (D22, mục 5.11).
10. **Xóa CCCD đồng nghĩa xóa tài khoản:** sau khi xóa, tài khoản không đăng nhập được; muốn thuê lại phải đăng ký tài khoản mới từ đầu (quét QR); SĐT và số CCCD được giải phóng (mục 5.10, 6.3).
11. **Họ tên, SĐT, địa chỉ trên hợp đồng, hóa đơn, biên lai cũ không bị xóa theo**: giữ trong lịch sử hợp đồng bằng snapshot lập lúc lập/kích hoạt hợp đồng; hóa đơn, biên lai hiển thị từ snapshot; số CCCD không nằm trong snapshot (D23, mục 10.6).

Hệ quả cần chủ dự án xác nhận (Q16): vì không còn lưu ảnh nào, "xác minh mức 1" chỉ là rà soát dữ liệu quét + xác minh SĐT, còn **thẻ gốc ở mức 2 là bằng chứng duy nhất** về danh tính. Mô-đun tải ảnh giấy tờ vẫn được mô tả (mục 6.4, 8.6) nhưng **tắt mặc định**.

---

## 2. Hiện trạng liên quan (ngắn, có file:dòng)

**Thực thể và DB**
- `SinhVien` định danh bằng `MSSV NVARCHAR(20) NOT NULL UNIQUE`, `Lop`, `Khoa` đều `NOT NULL`: `Database/01_Tables.sql:78-98`. Ràng buộc MSSV 5-20 ký tự chữ hoa/số: `Database/02_Constraints.sql:69-74`.
- `TaiKhoan` chứa `MaSinhVien` (FK), `SoLanDangNhapSai`, `NgayKhoa` (có cột nhưng không dùng): `Database/01_Tables.sql:105-122`. `TenDangNhap NVARCHAR(50) NOT NULL UNIQUE` (unique tính cả bản ghi đã xóa mềm, `Database/01_Tables.sql:107`) và chỉ cho `[a-zA-Z0-9_]`, độ dài 3-50 (`Database/02_Constraints.sql:88-93`); chuỗi 10 chữ số của SĐT vẫn hợp lệ với ràng buộc này nhưng không chứa được ký tự `@` của email. `VaiTro IN ('Admin','Officer','Student','User')`: `Database/02_Constraints.sql:113-117`.
- `ToaNha` (`MaToaNha`, `TenToaNha`, `DiaChi`, `SoTang`, `MoTa`, `TrangThai`, `IsDeleted`, các cột audit) chưa có trường nào liên quan Zalo: `Database/01_Tables.sql:18-31`.
- Index unique: `IX_SinhVien_Email_Unique`, `IX_TaiKhoan_Email_Unique`, `IX_TaiKhoan_MaSinhVien_Unique` trong `Database/02_Constraints.sql:171-224`.
- `sp_SinhVien_Create` tự tạo tài khoản với `TenDangNhap = MatKhau = MSSV` (plaintext): `Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:114-120`. API Admin còn in rõ điều này trong phản hồi: `KTX-Admin/KTX-Admin/Controllers/StudentsController.cs:150` (theo `docs/audit/02-admin-core-finance.md`, ADM1-12).
- `DonDangKy.MaSinhVien INT NOT NULL` FK sang `SinhVien`: `Database/01_Tables.sql:300-315`. Bảng `AdminDefault`, `OfficerDefault` ở `Database/01_Tables.sql:412-429` và seed `Database/SeedData/14_SeedData_Admin.sql` cần đổi mật khẩu trước khi lên Internet.

**Xác thực**
- `POST /api/auth/register` không có `[Authorize]`, nhận `VaiTro` và `MaSinhVien` từ body: `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:114-139`, `RegisterRequest` ở `:509-517`. Đây là ADM1-01/GW-01 (Nghiêm trọng).
- Login: `SELECT *` (`:36`), đọc `TrangThai` nhưng không kiểm tra (`:48`), fallback so sánh plaintext rồi mới băm (`:66-81`), không đếm lần sai, không rate limit, JWT 24 giờ (`:105`).
- JWT: secret có giá trị mặc định cứng trong mã (`:460-466`), claim chứa `MaSinhVien` (`:479`). Secret dùng chung ba service và nằm trong `appsettings.json` (GW-02).
- Frontend lưu token trong `localStorage`: `Frontend-React/src/api/apiClient.ts:157`, `Frontend-React/src/contexts/AuthContext.tsx:100-101`. Hằng `REGISTER: '/auth/register'` ở `Frontend-React/src/utils/constants.ts:10` nhưng không có trang đăng ký nào (`Frontend-React/src/App.tsx:70` chỉ có `/login`).
- Vai trò `Student` được hard-code ở `Frontend-React/src/App.tsx:108` và `[Authorize(Roles="Student")]` ở mọi controller NguoiDung (xem `docs/audit/04-nguoidung-gateway.md`, mục 6).

**Gateway và mạng**
- Ba route catch-all, không route nào có `AuthenticationOptions`; route `/auth/{everything}` → Admin không xác thực: `KTX-Gateway/KTX-Gateway/ocelot.json:2-24` (GW-03).
- CORS `AllowAnyOrigin` ở cả ba service: `KTX-Admin/KTX-Admin/Program.cs:52-60`, `KTX-NguoiDung/KTX-NguoiDung/Program.cs:45-53`.
- Mọi `catch` trả `ex.Message` ra client (ADM1-11, USR-07).

Kết luận: các điều kiện tiên quyết P0 trước khi mở Internet (ngoài phạm vi tài liệu này nhưng ảnh hưởng trực tiếp): xoay JWT secret và đưa vào biến môi trường (GW-02/ADM1-02), middleware lỗi toàn cục (ADM1-11), whitelist route Gateway (GW-03), đổi mật khẩu `admin`/`officer` mặc định.

---

## 3. QR CCCD: định dạng, cách quét, giới hạn tin cậy (có nguồn)

### 3.1 Định dạng chuỗi QR của CCCD gắn chip

**Đã đối chiếu với thẻ thật.** Chủ dự án cung cấp cấu trúc chuỗi quét từ một thẻ thật (giá trị cá nhân đã che): `cccd||họ và tên|123456|Nữ|Địa chỉ|123456`. Chuỗi gồm **7 trường ngăn cách bằng dấu `|`**, theo thứ tự: (1) số CCCD, (2) số CMND cũ (**rỗng** trên thẻ mẫu nên hai dấu `|` đứng liền nhau), (3) họ và tên, (4) ngày sinh, (5) giới tính (`Nữ`/`Nam`), (6) địa chỉ (nơi thường trú), (7) ngày cấp. Cấu trúc này khớp với mô tả của các bài báo pháp lý và mã nguồn cộng đồng bên dưới.

**Còn thiếu một lần quét thật:** hai trường ngày bị che thành `123456` nên **định dạng ngày chưa được xác nhận**. Giữ giả định `ddMMyyyy` (8 chữ số liền) và chấp nhận thêm `dd/MM/yyyy`. Trước khi chốt parser: quét một thẻ thật, ghi lại chuỗi thô (tự che họ tên, số, địa chỉ nhưng **giữ nguyên dạng ngày**) và đối chiếu (Q17). Nếu định dạng ngày không đọc được, thiết kế mới (không nhập tay) sẽ chặn đăng ký, nên đây là việc phải làm trước khi viết mã. Loại thẻ của mẫu (CCCD gắn chip hay thẻ căn cước mới) chưa được nêu; cấu trúc 7 trường là của CCCD gắn chip.

Căn cứ pháp lý được các bài viết nêu là Thông tư 59/2021/TT-BCA (Điều 12) và Thông tư 06/2021/TT-BCA (vị trí QR ở mặt trước, góc phải trên).
Nguồn: [Thư viện Pháp luật - Mã QR trên thẻ CCCD gắn chip](https://thuvienphapluat.vn/hoi-dap-phap-luat/ma-qr-tren-the-cccd-gan-chip-co-thong-tin-gi-344590.html), [Tuổi Trẻ](https://tuoitre.vn/plo/quet-ma-qr-tren-the-cccd-cong-dan-co-duoc-nhung-thong-tin-gi-109625557.htm).

| Thuộc tính | Giá trị | Mức chắc chắn |
|---|---|---|
| Ký tự phân cách | `\|` (dấu gạch đứng) | **Đã xác nhận** bằng thẻ thật; khớp mã nguồn cộng đồng. |
| Số trường | 7 | **Đã xác nhận** bằng thẻ thật. |
| Trường 2 (CMND cũ) | Rỗng trên thẻ mẫu; có thể là 9 chữ số ở thẻ khác | Rỗng: đã xác nhận. Có giá trị: theo nguồn cộng đồng, parser chấp nhận cả hai. |
| Giới tính | `Nam` / `Nữ` | `Nữ`: đã xác nhận. `Nam`: theo nguồn cộng đồng. |
| Định dạng ngày | `ddMMyyyy` liền nhau (ví dụ `11121995`) | **Chưa xác nhận** (mẫu bị che). Tuổi Trẻ chỉ giải mã ví dụ thành "11-12-1995" và "27-02-2021" mà không đưa chuỗi thô. |
| Họ tên, địa chỉ | Chữ có dấu, họ tên thường in hoa | Trung bình. |

Quy tắc dung sai của parser (mục 3.3): bỏ ký tự rộng-không và BOM, cắt khoảng trắng đầu/cuối từng trường, gộp khoảng trắng liên tiếp; trường 2 rỗng hoặc có giá trị lạ đều không gây lỗi; **số trường khác 7 thì từ chối** (khách chụp lại hoặc tải ảnh khác; không có nhập tay) và chỉ ghi log số trường, không ghi nội dung, để phát hiện loại thẻ mới.

Ví dụ minh họa cấu trúc (dữ liệu giả, không phải người thật):
```
001095000123||NGUYEN VAN A|11121995|Nam|Phường X, Quận Y, Thành phố Z|27022021
```
Nguồn cộng đồng: [bachthuthusinh/CCCD-Scan-v1.51](https://github.com/bachthuthusinh/CCCD-Scan-v1.51), [trunghieu1109/identification-ocr](https://github.com/trunghieu1109/identification-ocr), [hanhchinhtythongquanghy/hocsinhhq](https://github.com/hanhchinhtythongquanghy/hocsinhhq).

### 3.2 Thẻ căn cước mới (từ 01/7/2024)

Theo Điều 6 Thông tư 16/2024/TT-BCA (do các bài báo trích), QR trên **thẻ căn cước** nằm ở **mặt sau** và mở rộng thêm: số định danh, họ tên, ngày sinh, giới tính, nơi cư trú, ngày cấp, số CMND 9 số (nếu có), số định danh đã hủy. Một bài đăng trên cổng Hà Nội mô tả khác (có thông tin gia đình) nhưng có vẻ dựa trên bản đề xuất.
Nguồn: [Thông tin được mã hóa QR trên thẻ căn cước từ 01/7/2024](https://thuvienphapluat.vn/chinh-sach-phap-luat-moi/vn/ho-tro-phap-luat/chinh-sach-moi/65776/thong-tin-duoc-ma-hoa-qr-tren-the-can-cuoc-tu-ngay-01-7-2024).

**Cần kiểm chứng:** thứ tự trường và dấu phân cách trên QR của **thẻ căn cước mới** (QR ở mặt sau, nhiều trường hơn). Mẫu chủ dự án cung cấp là cấu trúc 7 trường, nên phiên bản 1 chỉ hỗ trợ đúng 7 trường; nếu quét thẻ căn cước mới cho số trường khác, parser từ chối và loại thẻ đó chưa đăng ký được cho đến khi có mẫu thật để bổ sung (không có nhập tay thay thế). Parser dựa vào vị trí các trường 1-7 và không đoán khi kiểm tra chéo (mục 3.3) không khớp.

### 3.3 Cấu trúc số CCCD và các ràng buộc kiểm tra

Số định danh cá nhân gồm 12 chữ số: 3 chữ số đầu là mã tỉnh/quốc gia nơi đăng ký khai sinh, chữ số thứ 4 là mã thế kỷ sinh kết hợp giới tính, 2 chữ số tiếp là hai số cuối năm sinh, 6 chữ số cuối ngẫu nhiên. Căn cứ: Điều 7 Thông tư 07/2016/TT-BCA.
Nguồn: [Ý nghĩa 12 số trên thẻ CCCD - Công an tỉnh Đồng Tháp](https://congan.dongthap.gov.vn/en/chi-tiet-bai-viet/-/asset_publisher/wbj7qfWZntAi/content/id/5265534), [azlaw.vn](https://azlaw.vn/y-nghia-12-so-tren-can-cuoc-cong-dan.htm).

Quy tắc kiểm tra đề xuất (chạy ở cả client và server; server là bản có hiệu lực):

| Kiểm tra | Quy tắc | Khi sai |
|---|---|---|
| Định dạng | `^\d{12}$`, giữ nguyên dạng chuỗi (không ép số, giữ số 0 đầu) | **Từ chối** |
| Giới tính | Chữ số thứ 4 chẵn → Nam, lẻ → Nữ (0 = nam TK20, 1 = nữ TK20, 2 = nam TK21, 3 = nữ TK21...) phải khớp trường giới tính trong QR | **Cảnh báo** (mặc định `Registration:CrossCheckMode = Flag`, hiện cho nhân viên khi xác minh); đặt `Reject` nếu chủ dự án muốn từ chối (Q19). Vì không có đường nhập tay, `Reject` sẽ chặn hẳn khách có thẻ ngoại lệ |
| Năm sinh | `năm = (19 + floor(d4/2))*100 + 2 số cuối` (d4 = 0,1 → 19xx; 2,3 → 20xx) phải bằng năm của ngày sinh trong QR | **Cảnh báo** như trên (cấu hình `Flag`/`Reject`) |
| Mã tỉnh | 3 chữ số đầu nằm trong Phụ lục 1 Thông tư 07/2016/TT-BCA | **Chỉ cảnh báo** |
| Tuổi | Dưới 18 tuổi: không cho tự đăng ký online, chuyển quầy (cần ý kiến cha mẹ/người giám hộ khi tạm trú, xem mục 4) | **Từ chối** (chủ dự án quyết, câu hỏi Q9) |
| Ngày hợp lệ | Ngày sinh và ngày cấp là ngày lịch hợp lệ, ngày sinh trong quá khứ | **Từ chối** |
| Ngày cấp | Ngày cấp ≥ ngày sinh + 14 năm; ngày cấp không ở tương lai | Cảnh báo |

Vì sao DB không `CHECK` cứng các kiểm tra chéo (khác với việc server từ chối ở bước quét): nếu công dân điều chỉnh thông tin sau khi cấp số, số định danh có thể vẫn giữ nguyên trong khi ngày sinh đã đổi (**Cần kiểm chứng** với quy định hiện hành); mã tỉnh có thể thay đổi sau sắp xếp đơn vị hành chính năm 2025 (nguồn trên cũng lưu ý cần kiểm tra văn bản mới nhất của Bộ Công an). DB chỉ ép định dạng 12 chữ số; kết quả lệch lưu vào cờ `CanhBaoSoCCCD` (kèm mã lý do trong `LichSuXacMinh`) để nhân viên chú ý khi xác minh. Kiểm tra chéo chạy tại server trên dữ liệu quét (khách không sửa được), nên lệch giới tính/năm sinh nghĩa là QR bất thường hoặc thẻ ngoại lệ; mặc định ta không chặn mà báo cho nhân viên, vì không có đường nhập tay thay thế cho thẻ ngoại lệ.

Parser chạy **ở server** (chỉ KTX-NguoiDung, vì chỉ khách quét, D19), đây là bản có hiệu lực. Mã mẫu C# (giả mã minh họa, cần viết lại gọn và có unit test):
```csharp
public sealed record CccdQr(string Raw, string SoCccd, string? SoCmndCu, string HoTen, DateOnly NgaySinh,
                            string GioiTinh, string DiaChi, DateOnly? NgayCap, IReadOnlyList<string> CanhBao);

public static class CccdQrParser
{
    static readonly Regex ZeroWidth = new("[\uFEFF\u200B-\u200D]", RegexOptions.Compiled);
    static string Clean(string s) =>
        Regex.Replace(ZeroWidth.Replace(s, ""), @"\s+", " ").Trim().Normalize(NormalizationForm.FormC);

    static DateOnly? Ngay(string s) =>
        DateOnly.TryParseExact(s, new[] { "ddMMyyyy", "dd/MM/yyyy" }, CultureInfo.InvariantCulture,
                               DateTimeStyles.None, out var d) ? d : null;

    public static CccdQr Parse(string raw, DateOnly homNay, bool tuChoiKhiLech)
    {
        var chuoi = ZeroWidth.Replace(raw, "").Trim();                       // đây là QrRaw sẽ lưu
        if (chuoi.Length > 1000) throw new QrLoi("QR_FORMAT");               // khớp độ dài cột QrRaw
        var p = chuoi.Split('|').Select(Clean).ToArray();
        if (p.Length != 7) throw new QrLoi("QR_FORMAT", soTruong: p.Length); // chỉ log số trường, không log nội dung
        var (soCccd, truong2, hoTen, sinhRaw, gtRaw, diaChi, capRaw) = (p[0], p[1], p[2], p[3], p[4], p[5], p[6]);
        if (!Regex.IsMatch(soCccd, @"^\d{12}$")) throw new QrLoi("QR_CCCD");
        var sinh = Ngay(sinhRaw) ?? throw new QrLoi("QR_NGAY_SINH");        // chưa đọc được ngày -> chặn
        if (sinh >= homNay) throw new QrLoi("QR_NGAY_SINH");
        var gt = gtRaw.ToLowerInvariant() switch { "nam" => "Nam", "nữ" => "Nữ", _ => throw new QrLoi("QR_GIOI_TINH") };
        if (homNay.AddYears(-18) < sinh) throw new QrLoi("QR_DUOI_18");       // Q9: chưa nhận dưới 18 tuổi
        var canhBao = new List<string>();
        int d4 = soCccd[3] - '0';
        if ((d4 % 2 == 0 ? "Nam" : "Nữ") != gt)
            { if (tuChoiKhiLech) throw new QrLoi("QR_LECH_GIOI_TINH"); canhBao.Add("LECH_GIOI_TINH"); }
        if ((19 + d4 / 2) * 100 + int.Parse(soCccd[4..6]) != sinh.Year)
            { if (tuChoiKhiLech) throw new QrLoi("QR_LECH_NAM_SINH"); canhBao.Add("LECH_NAM_SINH"); }
        var cap = Ngay(capRaw);
        if (cap is null || cap > homNay || cap < sinh.AddYears(14)) canhBao.Add("NGAY_CAP");
        if (!MaTinh.HopLe(soCccd[..3])) canhBao.Add("MA_TINH_LA");           // chỉ cảnh báo
        var cmnd = Regex.IsMatch(truong2, @"^\d{9}$") ? truong2 : null;      // rỗng hoặc lạ -> null
        return new CccdQr(chuoi, soCccd, cmnd, hoTen, sinh, gt, diaChi, cap, canhBao);
    }
}
```
Bộ unit test tối thiểu: trường 2 rỗng, trường 2 có 9 số, khoảng trắng/ký tự rộng-không thừa, 6 và 8 trường, ngày sai lịch, hai định dạng ngày, lệch giới tính, lệch năm sinh, dưới 18 tuổi, ví dụ một thẻ thật đã ẩn danh sau khi có mẫu (Q17).

### 3.4 Cách quét: ảnh chụp, giải mã ở server bằng QR Server

Chủ dự án chốt (**đã chốt**): khách **quét QR để đăng ký, không nhập tay** định danh, và **không có đường nhập tay ở bất kỳ vai trò nào**, kể cả nhân viên tại quầy. Việc giải mã dùng service riêng "QR Server API" (Node/Fastify, tự host, `hoafd/QR_Server_API`). Các đặc điểm của service được rút từ tài liệu và mã nguồn của chính project đó (`QR_Server_API/API.md`, `QR_Server_API/src/...`; chỉ đọc, chưa chạy):

| Đặc điểm | Chi tiết | Nguồn trong project QR Server |
|---|---|---|
| Endpoint | `POST /v1/qr/decode`; nhận multipart `file`, **raw binary `image/*`** (cách nhanh nhất, không overhead), hoặc JSON `base64`/`dataUri`/`url` | `API.md` mục 4; `src/routes/qr-decode.js` (nhánh `Buffer.isBuffer(request.body)`) |
| Tham số | `multi` (mặc định false), `enableHardFallback` (true), `parsePayload` (true; ta đặt **false**, chỉ lấy chuỗi thô) | `API.md` mục 4 |
| Phản hồi 200 | `{ ok, count, codes:[{ text, format, position, ... }], engine, stage, imageMeta, durationMs, cached }` | `API.md` mục 4 |
| Lỗi | `422 NO_QR_FOUND`, `413 FILE_TOO_LARGE` (> `MAX_FILE_SIZE_MB`, mặc định 10), `415 INVALID_IMAGE` (kiểm tra magic bytes, > 16 MP), `429 RATE_LIMITED`, `503 QUEUE_OVERLOADED`, `504 TIMEOUT` (task > 10 s) | `API.md` mục 11; `src/app.js` (`setErrorHandler`) |
| Tầng giải mã | 4 tầng: ZXing WASM → Sharp tiền xử lý → ZBar → WeChat/SAHI. Ảnh chụp điện thoại thật khoảng 40-90 ms, ảnh khó hoặc không có QR chạy hết 4 tầng khoảng 0,9-1,5 s trên 1 lõi | `API.md` mục 4, 10 |
| Xác thực | `X-API-Key` hoặc `Authorization: Bearer`, **chỉ bật khi `API_KEYS` khác rỗng**; để trống thì mở hoàn toàn | `API.md` mục 2; `src/services/auth.js` (`verifyApiKeyHook`) |
| Rate limit | Mặc định 120 yêu cầu/60 s, **khóa theo API key nếu có key** (nghĩa là toàn bộ lưu lượng của ta dùng chung một xô) | `API.md` mục 3; `src/services/auth.js` (`getRateLimitKey`) |

**Luồng kỹ thuật:**
1. **Trình duyệt** (trang `/dang-ky`) có hai đường vào: (a) mở camera sau bằng `<input type="file" accept="image/*" capture="environment">` hoặc luồng `getUserMedia` có khung hướng dẫn (cần HTTPS; Cloudflare đáp ứng, [MDN - getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)); (b) **tải ảnh có sẵn** từ thư viện (`<input type="file" accept="image/*">` không có `capture`), dùng khi camera trực tiếp khó lấy nét. Ảnh được vẽ lên canvas, thu nhỏ cạnh dài về khoảng **1600 px**, xuất JPEG chất lượng 0,85 (cũng xóa EXIF/GPS). Nếu server trả `QR_KHONG_THAY`, FE được thử **một lần** với bản 2400 px trước khi tính là thất bại.
2. FE gửi `POST /user/api/public/registration/scan-cccd`, **thân là byte ảnh thô** (`Content-Type: image/jpeg`), token Turnstile ở header `X-Turnstile-Token` (action `scan_cccd`). Không dùng multipart để tránh việc ASP.NET Core tự đệm form ra tệp tạm trên đĩa khi vượt ngưỡng bộ nhớ (**Cần kiểm chứng** hành vi `FormOptions` của phiên bản đang dùng).
3. **KTX-NguoiDung** xác minh Turnstile phía server (mục 8.3), đọc thân vào bộ nhớ có giới hạn (6 MB), kiểm tra magic bytes JPEG/PNG, rồi xin một "chỗ" trong bộ giới hạn đồng thời (tối đa 2 yêu cầu quét cùng lúc, không xếp hàng; hết chỗ trả 503 ngay) để máy 1 lõi không bị dồn.
4. Backend gọi QR Server qua `HttpClient` có timeout (12 s, lớn hơn task timeout 10 s của QR Server): `POST {QrServer:BaseUrl}/v1/qr/decode?multi=false&parsePayload=false`, `Content-Type: image/jpeg`, `X-API-Key`. **Không** dùng chế độ `url` (tránh SSRF) và không dùng multipart/base64.
5. Backend lấy `codes[].text`, chạy `CccdQrParser` (mục 3.3) trên từng chuỗi, nhận phần tử đầu tiên parse được; không có phần tử nào parse được thì trả `QR_KHONG_PHAI_CCCD`.
6. Trả về các trường đã điền (số CCCD, họ tên, ngày sinh, giới tính, địa chỉ, ngày cấp, cảnh báo nhẹ) **kèm `scanToken`**. FE hiển thị chỉ đọc. Chuỗi QR thô **không** gửi về trình duyệt; nó chỉ nằm trong `scanToken` để cuối cùng được ghi thêm vào bảng `LichSuQuetCCCD` (chỉ-thêm, mục 6.7).
7. **Ảnh (đã chốt: không lưu)**: nằm trong `byte[]` suốt vòng đời yêu cầu rồi bị bỏ; không ghi đĩa, không ghi DB, không ghi log. Thứ được lưu là **chuỗi văn bản thô giải mã từ QR** (`LichSuQuetCCCD.QrRaw`, giữ đến khi khách tự xóa, D20/D21; ví dụ dạng `cccd||họ tên|ngày sinh|giới tính|địa chỉ|ngày cấp`) và các trường đã tách (mục 6.1). Ảnh không lưu vì upload ẩn danh bị cấm (D5) và vì giảm thiểu dữ liệu nhạy cảm.

**Xử lý lỗi và thử lại (backend, phía QR Server → phía khách):**

| QR Server trả | Backend làm | Backend trả khách (mã lỗi nghiệp vụ) | Lời nhắn UI |
|---|---|---|---|
| 200, có QR parse được | Tạo `scanToken` | 200 | Hiện dữ liệu chỉ đọc |
| 422 `NO_QR_FOUND` | Không thử lại | 422 `QR_KHONG_THAY` | "Không thấy mã QR. Chụp lại: thẻ lấp đầy khung, đủ sáng, không lóa" (tính vào bộ đếm thất bại) |
| 200 nhưng chuỗi không đúng 7 trường / sai CCCD | Không thử lại | 422 `QR_KHONG_PHAI_CCCD`, `QR_CCCD_KHONG_HOP_LE` | "Mã này không phải mã QR trên CCCD. Mặt có mã QR hình vuông nhỏ" |
| Parser từ chối (ngày không đọc được, số CCCD sai định dạng, dưới 18; thêm lệch giới tính/năm sinh nếu cấu hình `Reject`) | Không thử lại | 422 `QR_CCCD_KHONG_HOP_LE`, `QR_DUOI_18` | "Không đọc được thông tin trên thẻ, hãy chụp lại hoặc tải ảnh khác" (dưới 18: "Hiện chưa nhận đăng ký dưới 18 tuổi, vui lòng liên hệ quầy") |
| 413, 415 | Không thử lại | 413/415 `ANH_KHONG_HOP_LE` | "Ảnh không đọc được, chụp lại" |
| 429 `RATE_LIMITED` hoặc 503 `QUEUE_OVERLOADED`/`SERVICE_UNAVAILABLE` | Chờ theo `Retry-After` (tối đa 5 s mỗi lần), **tối đa 2 lần thử lại** | Hết lượt: 503 `QUET_TAM_THOI_KHONG_KHA_DUNG` | "Tạm thời không quét được, thử lại sau hoặc đến quầy" |
| 504 `TIMEOUT` | Không thử lại (ảnh nặng) | 503 `QUET_QUA_THOI_GIAN` | "Ảnh khó đọc, chụp lại rõ hơn hoặc đến quầy" |
| 401, 403, 5xx khác, từ chối kết nối, timeout `HttpClient` | Ghi log mức Error và cảnh báo vận hành (không kèm nội dung ảnh), không thử lại | 503 `QUET_TAM_THOI_KHONG_KHA_DUNG` | Như trên, **không nêu lý do kỹ thuật** |

Quét thất bại không có đường thoát bằng nhập tay. UI gợi ý theo lỗi: chụp lại với ánh sáng tốt, thẻ lấp đầy khung, tránh lóa, thử mặt còn lại của thẻ, tải ảnh khác hoặc dùng thiết bị khác; sau 3 lần thất bại liên tiếp trong một phiên UI hiện thêm liên hệ quầy để được hướng dẫn thao tác (nhân viên chỉ hỗ trợ chụp/quét, không nhập hộ). Server cũng đếm thất bại theo IP (mục 8.4). `GET /user/api/public/config` trả thêm cờ `quetKhaDung` do một kiểm tra định kỳ `GET {QrServer:BaseUrl}/readyz` (mục 8.12) để FE báo trước khi khách mất công chụp.

**`scanToken` (chống sửa trường "chỉ đọc"):** phía server tạo bằng ASP.NET Core Data Protection dạng giới hạn thời gian (`IDataProtector.ToTimeLimitedDataProtector()`, `Protect(..., lifetime)`; hết hạn thì `Unprotect` ném `CryptographicException`), purpose chuỗi `KTX.DangKy.ScanToken.v1`, **hạn 20 phút**. Nguồn: [Microsoft Learn - Limit the lifetime of protected payloads](https://learn.microsoft.com/en-us/aspnet/core/security/data-protection/consumer-apis/limited-lifetime-payloads). Dữ liệu trong token được mã hóa và xác thực nên khách không đọc/sửa/ghép được. Nội dung: `jti` (GUID), **chuỗi QR thô**, các trường QR đã chuẩn hóa, cờ cảnh báo, tiền tố IP lúc quét (`/64` với IPv6) để ghi vào nhật ký, thời điểm phát hành. Khi đăng ký:
- Server `Unprotect`, **lấy toàn bộ trường định danh từ token**; DTO đăng ký không có các trường này và bị từ chối nếu thừa trường (`JsonUnmappedMemberHandling.Disallow`, **Cần kiểm chứng** có trong .NET 8 đang dùng).
- Token **dùng một lần**: `sp_KhachThue_DangKy` chèn `jti` vào bảng `PhienQuetCCCD` (khóa chính), trùng thì từ chối `PHIEN_QUET_DA_DUNG` (mục 6.7). Chặn việc dùng lại một lần quét để tạo nhiều tài khoản.
- Khóa Data Protection phải lưu bền (thư mục cấu hình ngoài webroot, bảo vệ bằng DPAPI/chứng chỉ): mất khóa chỉ làm các token đang chờ (tối đa 20 phút) mất hiệu lực. Cấu hình `SetApplicationName` cố định. **Cần kiểm chứng** cách lưu khóa trên máy chủ thực tế.
- Token hết hạn hoặc không hợp lệ: 400 `PHIEN_QUET_HET_HAN`, FE đưa khách về bước chụp ảnh (thông tin này không nhạy cảm nên không cần phản hồi trung tính).

**Quầy:** nhân viên **không quét, không tải ảnh QR và không tạo hồ sơ hộ khách** (D19, đã chốt): không có `POST /admin/api/customers/scan-cccd`, KTX-Admin không gọi QR Server và không có cấu hình `QrServer__*`. Khách chưa có thiết bị tự quét trên thiết bị do quầy cho mượn, qua cùng trang công khai, cùng Turnstile và rate limit (mục 5.3). Ở mức 2, nhân viên chỉ xem thẻ gốc và đối chiếu bằng mắt với hồ sơ đã có. Mọi lần khách quét lại định danh ghi `LichSuXacMinh` (và một dòng `LichSuQuetCCCD`) kèm `jti`.

**Phương án không chọn:** giải mã trong trình duyệt bằng `qr-scanner` (MIT, [github.com/nimiq/qr-scanner](https://github.com/nimiq/qr-scanner)) hoặc `html5-qrcode` (Apache-2.0, đang "maintenance mode", [github.com/mebjas/html5-qrcode](https://github.com/mebjas/html5-qrcode)). Ưu điểm: ảnh thẻ không rời máy khách, không cần QR Server. Nhược điểm quyết định: FE gửi lên chuỗi thô hoặc trường đã tách mà server không kiểm chứng được là từ quét hay do khách gõ, nên không thể ép "không nhập tay". Có thể quay lại phương án này nếu chủ dự án nới ràng buộc đó.

### 3.5 Hạn chế của dữ liệu QR

- QR là văn bản thuần, đọc được bằng mọi ứng dụng (xem các repo ở 3.1 đều tách chuỗi trực tiếp). Các kết quả tìm kiếm của tôi **không xác nhận** QR có hoặc không có chữ ký số; nhưng vì chuỗi đọc ra là văn bản có thể đọc bằng bất kỳ công cụ nào, ta phải coi người dùng tự tạo QR chứa dữ liệu tùy ý là kịch bản có thật.
- Do đó: dữ liệu quét chỉ giúp nhập nhanh và giảm lỗi gõ. **Không** dùng làm căn cứ chấp nhận.
- Giải mã ở server (mục 3.4) **không tăng độ xác thực** của dữ liệu so với giải mã ở trình duyệt. Kẻ gian vẫn có thể tạo mã QR chứa dữ liệu tùy ý rồi chụp màn hình hay in ra để gửi lên. Cái ta có được là: khách thật không sửa được trường định danh, bớt lỗi gõ, và kiểm tra chéo cấu trúc số CCCD chạy ở server. Lớp chốt chặn vẫn là nhân viên đối chiếu ảnh (mức 1) và thẻ gốc (mức 2, mục 3.6).

### 3.6 Đánh giá phương án xác thực mạnh hơn

| Phương án | Khả thi trên web | Đánh giá |
|---|---|---|
| Nhân viên rà soát dữ liệu quét, cờ cảnh báo, hồ sơ trùng và xác minh SĐT (mức 1); đối chiếu ảnh thẻ/chân dung chỉ khi bật mô-đun giấy tờ | Có | **Chọn cho mức 1.** Yếu vì không còn ảnh để so; chỉ chặn được nhập bừa và trùng lặp, không chặn được QR giả hay mượn thẻ. |
| Nhân viên đối chiếu **thẻ gốc** tại quầy khi nhận phòng | Có | **Chọn cho mức 2 (bắt buộc trước `DangO`).** Biện pháp chống mạo danh hiệu quả nhất vì khách vẫn phải đến nhận phòng. |
| Đọc chip NFC (ICAO 9303: BAC/PACE, DG1/DG2/DG13, passive authentication) | **Không bằng trình duyệt.** Web NFC chỉ làm việc với thẻ NDEF, chip CCCD không chứa NDEF; cần ứng dụng native (Android/iOS) hoặc SDK. | Để pha sau, nếu cần. **Cần kiểm chứng** về quyền pháp lý của tổ chức tư nhân khi đọc chip và lưu dữ liệu sinh trắc học. Nguồn kỹ thuật: [react-native-nfc-passport](https://github.com/ducnq2398/react-native-nfc-passport), [Vietnamese-Identity-Chip-Lab](https://github.com/devbinhnv/Vietnamese-Identity-Chip-Lab), [Didit - NFC trên web](https://didit.me/blog/nfc-passport-verification-deep-dive/). |
| VNeID / API xác thực định danh điện tử của nhà nước | Không có API công khai đã xác nhận trong phạm vi tra cứu | **Không đề xuất** theo yêu cầu của chủ dự án. Khách tự dùng VNeID để khai báo của chính họ (mục 4). |
| OCR ảnh thẻ để so với khai | Có nhưng cần dịch vụ ngoài hoặc mô hình riêng | Không đưa vào phiên bản 1. |
| So khớp khuôn mặt tự động (selfie so ảnh thẻ) | Có nhưng phát sinh dữ liệu sinh trắc học (nhạy cảm) | Không đưa vào phiên bản 1; nhân viên so bằng mắt. |

Biện pháp bổ trợ chống mạo danh: cảnh báo khi cùng một SĐT hoặc cùng một IP tạo nhiều hồ sơ với CCCD khác nhau (từ `NhatKyDangKy`); cảnh báo trùng CCCD (mục 5.4); nhân viên **luôn gọi điện** tới SĐT đã khai khi xác minh (mục 5.7), và gọi cả số trên hồ sơ cũ nếu CCCD trùng với hồ sơ đã có.

---

## 4. Dữ liệu tạm trú/lưu trú (có nguồn)

> Tất cả nội dung dưới đây cần chủ dự án tự kiểm chứng pháp lý, nhất là với các văn bản có hiệu lực từ 01/7/2026 (Luật 118/2025/QH15). Tôi không tìm được nguồn xác nhận Luật Cư trú sửa đổi có giữ nguyên ngưỡng 30 ngày hay không.

### 4.1 Phân biệt hai thủ tục

| | Thông báo lưu trú | Đăng ký tạm trú |
|---|---|---|
| Khi nào | Ở lại qua đêm tại nơi không phải thường trú/tạm trú, **dưới 30 ngày** (khoản 6 Điều 2 Luật Cư trú 2020). | Đến sống ở chỗ ở hợp pháp ngoài đơn vị hành chính cấp xã nơi đăng ký thường trú, để lao động, học tập hoặc mục đích khác, **từ 30 ngày trở lên** (Điều 27). |
| Ai thực hiện | Từ 01/7/2026, theo Điều 30 sửa đổi bởi Luật 118/2025/QH15, người quản lý các cơ sở lưu trú khác như **ký túc xá**, căn hộ dịch vụ phải thông báo cho cơ quan đăng ký cư trú. | Công dân tự đăng ký. Với **khu nhà tập trung (ký túc xá...)** việc đăng ký thực hiện qua cơ quan, tổ chức quản lý chỗ ở: lập danh sách người tạm trú kèm tờ khai từng người và văn bản đề nghị. |
| Thời hạn | Trước 23 giờ ngày bắt đầu lưu trú; đến sau 23 giờ thì trước 08 giờ sáng hôm sau. | Cơ quan xử lý trong 03 ngày làm việc kể từ khi nhận hồ sơ đủ; thời hạn tạm trú tối đa 02 năm, gia hạn nhiều lần; làm gia hạn trong 15 ngày trước ngày hết hạn. |
| Nội dung | Họ tên, ngày sinh, số định danh cá nhân hoặc số hộ chiếu, lý do, thời gian, địa chỉ lưu trú. | Tờ khai thay đổi thông tin cư trú mẫu CT01 (mẫu hiện hành ban hành kèm Thông tư 53/2025/TT-BCA), giấy tờ chứng minh chỗ ở hợp pháp (hợp đồng thuê/văn bản cho ở nhờ không cần công chứng). |
| Kênh | Trực tiếp, điện thoại, email của cơ quan đăng ký cư trú, ứng dụng VNeID, cổng dịch vụ công. | Trực tiếp hoặc trực tuyến qua [Cổng dịch vụ công Bộ Công an](https://dichvucong.bocongan.gov.vn). |
| Xử phạt | Nghị định 282/2025/NĐ-CP, Điều 10: cơ sở không thông báo bị phạt theo số người (2-4 triệu cho 1-3 người; 4-8 triệu cho 4-8 người; 8-12 triệu cho từ 9 người); cá nhân vi phạm bị cảnh cáo hoặc phạt 500.000-1.000.000 đồng. | Không đăng ký dù đủ điều kiện có thể bị phạt 500.000-1.000.000 đồng. |

Nguồn:
- [Quy định về thông báo lưu trú từ 1/7 - Sức khỏe & Đời sống](https://phapluat.suckhoedoisong.vn/quy-dinh-ve-thong-bao-luu-tru-tu-1-7-nguoi-dan-can-biet-de-tranh-bi-phat-279766.html) (Luật 118/2025/QH15 sửa Điều 30; liệt kê ký túc xá; thời hạn 23 giờ/8 giờ; nội dung; Điều 10 NĐ 282/2025).
- [Dân trí - cách thông báo lưu trú trên VNeID](https://dantri.com.vn/cong-nghe/cach-thong-bao-luu-tru-tren-vneid-khi-co-nguoi-o-lai-qua-dem-20260707035636514.htm) (kênh khai báo; các bước VNeID; bài không nêu đích danh ký túc xá).
- [Công an Thanh Hóa - hồ sơ, thủ tục đăng ký tạm trú](https://conganthanhhoa.gov.vn/de-an-06/dieu-kien-ho-so-thu-tuc-va-quy-dinh-dang-ky-tam-tru-va-huong-dan-nguoi-dan-cac-buoc-thuc-hien-dang-ky-tam-tru-qua-dich-v.html) (khu nhà tập trung/ký túc xá lập danh sách gồm họ tên, ngày sinh, giới tính; cổng DVC; điều kiện 30 ngày).
- [Thư viện Pháp luật - thông báo lưu trú, tối đa 30 ngày](https://thuvienphapluat.vn/phap-luat/co-the-thong-bao-luu-tru-bang-nhung-cach-nao-phai-thong-bao-luu-tru-truoc-bao-nhieu-gio-thoi-gian-l-980246-178892.html) (Điều 15 Thông tư 55/2021/TT-BCA sửa bởi Thông tư 66/2023/TT-BCA).
- [Thông tư 53/2025/TT-BCA sửa đổi Thông tư 55/2021/TT-BCA](https://thuvienphapluat.vn/van-ban/Quyen-dan-su/Thong-tu-53-2025-TT-BCA-sua-doi-Thong-tu-55-2021-TT-BCA-huong-dan-Luat-Cu-tru-664569.aspx) (mẫu CT01 mới; Điều 15 mới có vẻ đã đổi nội dung).

### 4.2 Điểm cần kiểm chứng pháp lý

1. Cơ sở của chủ dự án có thuộc diện "người quản lý cơ sở lưu trú khác như ký túc xá" phải thông báo, hay chỉ là nhà cho thuê thông thường (hộ gia đình/chủ nhà)? Phụ thuộc mô hình pháp lý của bên vận hành (trường, doanh nghiệp, hộ kinh doanh, cá nhân). Q1.
2. Sau Luật 118/2025/QH15, ngưỡng "dưới 30 ngày" vẫn phân biệt lưu trú và tạm trú? Điều 30 mới nhắc "qua đêm". Tôi chưa tìm được nguồn xác nhận.
3. Thông tư 53/2025/TT-BCA sửa Điều 15 của Thông tư 55/2021: quy định về thông báo lưu trú nay nằm ở điều nào? Cần đọc toàn văn.
4. Khách có thường trú **trong cùng đơn vị hành chính cấp xã** với địa chỉ ký túc xá thì không thuộc diện đăng ký tạm trú. Điều kiện này hệ thống không tự tính được vì địa chỉ là chuỗi văn bản (nhất là sau sáp nhập đơn vị hành chính); nhân viên đánh dấu `CanTamTru` thủ công.
5. Khách dưới 18 tuổi cần ý kiến cha mẹ/người giám hộ trong tờ khai tạm trú (khoản 1 Điều 28).
6. Danh sách trường chính xác trong mẫu CT01 hiện hành. Bài tôi đọc chỉ nêu tên mẫu; danh sách trường ở 4.3 là mức tối thiểu hợp lý, cần đối chiếu với mẫu thật.

### 4.3 Dữ liệu hệ thống cần lưu để phục vụ khai báo

| Trường | Lưu ở | Dùng cho | Ghi chú |
|---|---|---|---|
| Họ, chữ đệm, tên | `KhachThue.HoTen` | Cả hai | Giữ nguyên chữ có dấu như trên thẻ. |
| Ngày sinh | `KhachThue.NgaySinh` | Cả hai | `DATE`. |
| Giới tính | `KhachThue.GioiTinh` | Danh sách tạm trú ký túc xá | |
| Số định danh | `KhachThue.SoCCCD` | Cả hai | Hộ chiếu nếu có khách nước ngoài: câu hỏi Q10. |
| Nơi thường trú | `KhachThue.DiaChiThuongTru` | Xác định có phải tạm trú; CT01 | Chuỗi như in trên thẻ. |
| SĐT liên hệ, email | `KhachThue.SDT`, `Email` | CT01 (liên hệ) | SĐT bắt buộc (cũng là tên đăng nhập của khách); email tùy chọn. |
| Nghề nghiệp/nơi học/nơi làm việc | `KhachThue.NoiHocLamViec` | Lý do tạm trú: học tập/lao động | Tùy chọn. |
| Lý do lưu trú/tạm trú | `KhaiBaoCuTru.LyDo` | Cả hai | `HocTap`, `LaoDong`, `Khac`. |
| Thời gian | `KhaiBaoCuTru.NgayBatDau`, `NgayKetThuc` | Cả hai | Lấy từ hợp đồng (bàn giao ở mục 10). |
| Địa chỉ nơi ở | `KhaiBaoCuTru.DiaChiLuuTru` | Cả hai | Snapshot: tên cơ sở, tòa, phòng, địa chỉ, tại thời điểm lập. |
| Người đại diện/quản lý cơ sở | cấu hình hệ thống | Văn bản đề nghị của cơ sở | Cấu hình, không lưu theo khách. |
| Cần tạm trú hay không | `KhaiBaoCuTru.LoaiKhaiBao` | Phân luồng | `ThongBaoLuuTru` hoặc `DangKyTamTru`. |
| Trạng thái đã khai | `KhaiBaoCuTru.TrangThai`, `MaTiepNhan`, `NgayKhai`, `NguoiKhai` | Theo dõi hạn | `MaTiepNhan` là mã hồ sơ/phiếu tiếp nhận do Cổng DVC trả về, nhân viên nhập tay. |

### 4.4 Hệ thống xuất ra gì

Không tích hợp API nhà nước. Hệ thống:
1. Tạo **danh sách cần khai** theo hạn: `ThongBaoLuuTru` có hạn 23:00 ngày bắt đầu (hoặc 08:00 hôm sau nếu đến muộn); `DangKyTamTru` nhắc gia hạn 15 ngày trước khi hết hạn tạm trú.
2. **Xuất XLSX/CSV** theo mẫu: STT, họ tên, ngày sinh, giới tính, số định danh, nơi thường trú, SĐT, địa chỉ nơi ở (tòa/phòng), từ ngày, đến ngày, lý do. Nhân viên dùng làm căn cứ nhập vào VNeID hoặc Cổng DVC, hoặc đính kèm danh sách theo hướng dẫn cho khu nhà tập trung.
3. **Phiếu thông tin cho khách** (PDF/trang in): giúp khách tự khai tạm trú của chính mình bằng VNeID, kèm xác nhận chỗ ở của cơ sở. Mẫu "xác nhận chỗ ở" có hợp lệ làm "giấy tờ chứng minh chỗ ở hợp pháp" hay không: **Cần kiểm chứng** với công an địa phương.
4. Sau khi nộp, nhân viên bấm "Đánh dấu đã khai", nhập mã tiếp nhận, hệ thống ghi nhật ký.

File xuất chứa số CCCD đầy đủ nên bị coi là dữ liệu nhạy cảm: sinh theo yêu cầu, không lưu trên máy chủ, ghi nhật ký người tải (mục 8.7).

---

## 5. Luồng nghiệp vụ (sequence + state diagram)

### 5.1 Tự đăng ký (khách vào trang công khai)

```mermaid
sequenceDiagram
    autonumber
    actor K as Khách
    participant FE as Frontend React
    participant CF as Cloudflare (WAF, Turnstile)
    participant GW as KTX-Gateway
    participant ND as KTX-NguoiDung
    participant QR as QR Server (127.0.0.1:3717)
    participant AD as KTX-Admin
    participant DB as SQL Server

    K->>FE: Mở trang đăng ký, đọc thông báo dữ liệu, đồng ý xác minh danh tính
    FE->>CF: Tải widget Turnstile
    K->>FE: Chụp mặt có mã QR của CCCD hoặc tải ảnh có QR
    FE->>FE: Thu nhỏ khoảng 1600 px, xuất JPEG
    FE->>GW: POST /user/api/public/registration/scan-cccd (ảnh thô, X-Turnstile-Token)
    GW->>ND: chuyển tiếp (đã áp rate limit theo IP)
    ND->>CF: siteverify (secret, token, IP, action scan_cccd)
    CF-->>ND: success hoặc lỗi
    ND->>QR: POST /v1/qr/decode?multi=false&parsePayload=false (ảnh thô, X-API-Key)
    QR-->>ND: codes[].text (hoặc 422/429/503/504)
    ND->>ND: CccdQrParser, kiểm tra chéo, tạo scanToken (20 phút), bỏ ảnh
    ND-->>FE: các trường chỉ đọc + scanToken
    K->>FE: Nhập SĐT (email tùy chọn), loại khách, đồng ý từng mục đích, đặt mật khẩu
    FE->>FE: Kiểm tra đầu số SĐT, chuẩn hóa về 0xxxxxxxxx
    K->>FE: Giải Turnstile, bấm Đăng ký
    FE->>GW: POST /user/api/public/registrations (scanToken, SĐT, ..., Turnstile)
    ND->>CF: siteverify (action register_submit)
    ND->>ND: Unprotect scanToken, lấy định danh từ token, băm mật khẩu BCrypt
    ND->>DB: sp_KhachThue_DangKy (jti dùng một lần, giới hạn theo SĐT, KhachThue Nhap, LichSuQuetCCCD thêm một dòng QrRaw, TaiKhoan Tenant, DongY)
    alt SĐT chưa có tài khoản
        DB-->>ND: CREATED
    else SĐT đã có tài khoản hoặc vượt giới hạn
        DB-->>ND: SDT_TON_TAI hoặc BLOCKED (không tạo gì)
    end
    ND-->>FE: 202 phản hồi giống nhau, kèm hướng dẫn đăng nhập
    K->>FE: Đăng nhập bằng SĐT
    FE->>GW: POST /auth/login (Turnstile)
    GW->>AD: chuyển tiếp
    AD->>DB: sp_TaiKhoan_GetForLogin, kiểm tra khóa, BCrypt
    AD-->>FE: access token 15 phút, refresh cookie httpOnly
    Note over K,DB: Không tải ảnh giấy tờ (mô-đun giấy tờ tắt mặc định); ảnh quét đã bị bỏ khỏi RAM
    K->>FE: Bấm Nộp hồ sơ
    FE->>GW: POST /user/api/tenant/profile/submit
    ND->>DB: sp_KhachThue_NopHoSo (kiểm tra trùng CCCD, sinh mã đối chiếu, Nhap sang ChoXacMinh)
    ND-->>FE: 200
```

Ghi chú:
- Đăng ký **một bước**, không OTP, không có `regToken`. Hai lớp chặn bot là Turnstile (mỗi hành động một `action`, mỗi token dùng một lần nên FE `turnstile.reset` sau mỗi lần gửi) và rate limit (mục 8.4).
- Khách **không nhập** số CCCD, họ tên, ngày sinh, giới tính, địa chỉ, ngày cấp; các trường này đến từ `scanToken` (mục 3.4). Khách chỉ nhập: SĐT (bắt buộc), email (tùy chọn), mật khẩu, loại khách, nơi học/làm việc, thông tin sinh viên (nếu có), lựa chọn đồng ý.
- Phản hồi 202 luôn có nội dung: "Đã tiếp nhận. Hãy đăng nhập bằng SĐT và mật khẩu vừa đặt. Nếu không đăng nhập được, vui lòng liên hệ quầy." (mục 8.8 giải thích vì sao trung tính).
- Bản nháp (`Nhap`) quá 7 ngày không nộp bị `sp_Job_DonBanNhap` xóa, đồng thời giải phóng SĐT đã chiếm (mục 8.8, R2).
- Email nếu trùng email của tài khoản khác: SP bỏ email (lưu NULL), ghi chú nội bộ, vẫn phản hồi như thành công, không lộ trùng.

### 5.2 Nhân viên xác minh

```mermaid
sequenceDiagram
    autonumber
    actor NV as Nhân viên
    participant FE as Frontend (khu nhân viên)
    participant CFA as Cloudflare Access (tùy chọn)
    participant GW as KTX-Gateway
    participant AD as KTX-Admin
    participant DB as SQL Server
    participant ZL as Zalo (trên thiết bị nhân viên)

    NV->>CFA: Truy cập khu nhân viên
    CFA-->>NV: Đăng nhập và MFA (nếu bật)
    NV->>FE: Mở hàng chờ xác minh
    FE->>GW: GET /admin/api/customers?status=ChoXacMinh
    GW->>AD: kèm Cf-Access-Jwt-Assertion nếu có
    AD->>DB: sp_KhachThue_GetQueue (CCCD đã che, badge Trùng CCCD)
    NV->>FE: Mở một hồ sơ
    FE->>GW: GET /admin/api/customers/{id}
    AD->>DB: sp_KhachThue_GetById (CCCD che; lịch sử quét che)
    AD-->>FE: dữ liệu quét, cờ cảnh báo, hồ sơ trùng (no-store)
    NV->>NV: Rà soát dữ liệu quét và cờ cảnh báo
    opt Hồ sơ có cờ Trùng CCCD
        NV->>FE: So sánh hai hồ sơ, gọi hoặc nhắn cả hai SĐT
        FE->>GW: POST /admin/api/customers/{id}/resolve-duplicate
        AD->>DB: sp_KhachThue_GopHoSoTrung
    end
    NV->>ZL: Bấm "Mở Zalo" (https://zalo.me/SĐT), xem tên/ảnh đại diện, nhận mã đối chiếu nếu bật
    FE->>GW: POST /admin/api/customers/{id}/phone-check (cách, mã đối chiếu)
    AD->>DB: sp_KhachThue_XacMinhSDT
    alt Hợp lệ và SĐT đã xác minh
        FE->>GW: POST /admin/api/customers/{id}/verify (rowVersion)
        AD->>DB: sp_KhachThue_XacMinh (mức 1)
    else Không hợp lệ
        FE->>GW: POST /admin/api/customers/{id}/reject (lý do, cho nộp lại?)
        AD->>DB: sp_KhachThue_TuChoi
    end
    Note over NV,DB: Khách xem kết quả khi đăng nhập (không gửi email/SMS). Khi nhận phòng, nhân viên đối chiếu thẻ gốc và gọi verify-original (mức 2)
```

`sp_KhachThue_XacMinh` từ chối nếu `SDTDaXacMinh = 0` hoặc `TrungVoiMaKhach IS NOT NULL` (chưa giải quyết trùng).

### 5.3 Nhân viên không tạo hồ sơ hộ khách (đã chốt)

Chỉ **khách** tự quét hoặc tải ảnh QR khi đăng ký tài khoản (mục 5.1, D19). Nhân viên không quét, không tải ảnh QR, không tạo hồ sơ hay tài khoản khách và không sửa định danh; hệ thống không có endpoint nào cho các việc đó.

1. **Khách chưa có thiết bị hoặc không rành công nghệ:** quầy cho mượn một thiết bị mở trang đăng ký công khai; **khách tự** chụp thẻ hoặc tải ảnh, tự nhập SĐT và mật khẩu, tự tích đồng ý. Nhân viên chỉ chỉ dẫn bằng lời, không cầm thẻ quét hộ và không gõ hộ. Cùng Turnstile và rate limit như mọi khách. Lưu ý: nhiều khách dùng chung một thiết bị hoặc mạng thì ngưỡng theo IP (mục 8.4) có thể bị chạm, **cần theo dõi khi vận hành**.
2. **Tài khoản đăng nhập** luôn sinh ra lúc khách đăng ký (tên đăng nhập là SĐT, mật khẩu do khách đặt). Không có "cấp tài khoản", mã kích hoạt hay mật khẩu mặc định.
3. **Khi nhận phòng (mức 2):** nhân viên xem thẻ gốc, đối chiếu bằng mắt với dữ liệu hồ sơ, rồi bấm `verify-original`. Không quét lại thẻ.
4. **Dữ liệu quét sai** (khách quét nhầm thẻ người khác, hoặc thẻ ngoại lệ lệch dữ liệu): nhân viên **từ chối** hồ sơ kèm lý do và quyền nộp lại; khách tự quét lại (`rescan-identity`) hoặc đăng ký lại. Nhân viên không sửa tay và không quét hộ. Các dòng quét cũ vẫn nằm trong `LichSuQuetCCCD` (D20).
5. **SĐT đang bị bản nháp khác giữ:** nhân viên "giải phóng SĐT" (mục 8.8). **Quên mật khẩu:** đặt lại tại quầy (mục 5.9). Hai việc này không liên quan đến quét QR. Nhân viên cũng **không xóa dữ liệu CCCD hộ khách**: khách mất mật khẩu thì được đặt lại mật khẩu tại quầy rồi tự xóa (mục 5.10).

### 5.4 Xử lý trùng CCCD, trùng SĐT và khách quay lại

| Tình huống | Xử lý | Người đăng ký thấy gì |
|---|---|---|
| Đăng ký mới, SĐT chưa có tài khoản, CCCD chưa có hồ sơ | Tạo `KhachThue` `Nhap` + `TaiKhoan`. | Hướng dẫn đăng nhập. |
| **SĐT** đã là tên đăng nhập của tài khoản đang hoạt động | Không tạo gì; ghi `NhatKyDangKy` kết quả `SDT_TON_TAI`. | Phản hồi 202 chung (giống thành công). |
| **CCCD** trùng hồ sơ đã tồn tại | Bản nháp không bị ràng buộc unique nên vẫn tạo. Khi **nộp hồ sơ**, `sp_KhachThue_NopHoSo` tìm hồ sơ khác cùng `SoCCCD` ở trạng thái khác `Nhap`; nếu có, ghi `TrungVoiMaKhach` và vẫn chuyển `ChoXacMinh` với badge "Trùng CCCD". | "Hồ sơ đã nộp, đang chờ xác minh" như mọi người (không biết trùng). |
| Nhân viên xử lý hồ sơ trùng | Màn hình so sánh hai hồ sơ cạnh nhau (dữ liệu quét, SĐT, ngày tạo, trạng thái), gọi hoặc nhắn cả hai SĐT, rồi chọn qua `sp_KhachThue_GopHoSoTrung`: (a) **Gộp**: cùng một người (ví dụ mất SĐT cũ): nếu hồ sơ cũ chưa có tài khoản hoạt động thì `TaiKhoan` mới trỏ về hồ sơ cũ; nếu đã có tài khoản thì giữ tài khoản cũ, dùng đặt lại mật khẩu hoặc đổi SĐT tại quầy (5.9) và vô hiệu hồ sơ mới; (b) **Từ chối hồ sơ mới** (trùng/không hợp lệ, không cho nộp lại); (c) **Từ chối hồ sơ cũ** khi phát hiện hồ sơ cũ mới là giả (chỉ Admin). Chưa giải quyết thì không `DaXacMinh` được. | Thấy trạng thái cuối khi đăng nhập; không được báo ai là hồ sơ còn lại. |
| Khách cũ `DaTraPhong` quay lại | **Không đăng ký lại.** Khách đăng nhập bằng tài khoản cũ và gửi yêu cầu thuê (mục 5.11); hồ sơ cũ giữ nguyên `MaKhach`, vì thế không sinh ra trùng CCCD. Nếu khách đã **xóa CCCD** (mục 5.10) thì tài khoản cũ không còn; khách đăng ký tài khoản mới từ đầu, hệ thống coi là khách mới và **không** nối với lịch sử cũ. | Trang "Chào mừng quay lại" (khách còn tài khoản) hoặc luồng đăng ký mới (khách đã xóa). |
| Nhiều hồ sơ cùng SĐT (khi chưa có tài khoản, ví dụ người thân cùng dùng một SĐT) | Cho phép (`KhachThue.SDT` không unique); cảnh báo mềm cho nhân viên khi xác minh. Chỉ **một** tài khoản hoạt động được dùng SĐT làm tên đăng nhập. | Không liên quan. |
| Hai nhân viên cùng duyệt một hồ sơ | Dùng `RowVer` (tối ưu đồng thời), người sau nhận lỗi 409. | Không liên quan. |

Lý do chọn "trùng chỉ nhân viên biết" thay vì báo thẳng "CCCD đã tồn tại": nếu báo thẳng, kẻ có CCCD của người khác (số CCCD bán công khai) có thể dò ai đang ở cơ sở của bạn. Vì không có kênh đã xác thực để báo cho chủ hồ sơ cũ (email không bắt buộc, không OTP), thông tin trùng đi **duy nhất** tới nhân viên. Đánh đổi: quy trình thủ công khi trùng; nhưng vì CCCD đến từ ảnh quét và hồ sơ nào cũng qua nhân viên, số ca trùng thực tế nhỏ. Rủi ro dư xem mục 8.8.

### 5.5 Sơ đồ trạng thái hồ sơ

```mermaid
stateDiagram-v2
    [*] --> Nhap: Đăng ký xong (đã quét QR, có tài khoản)
    Nhap --> ChoXacMinh: Khách nộp hồ sơ (đã đồng ý; đủ ảnh nếu bật mô-đun giấy tờ)
    Nhap --> [*]: Quá 7 ngày không nộp, tự xóa
    ChoXacMinh --> DaXacMinh: Nhân viên xác minh mức 1 (đã xác minh SĐT, hết trùng CCCD)
    ChoXacMinh --> TuChoi: Nhân viên từ chối kèm lý do
    ChoXacMinh --> Nhap: Khách rút hồ sơ
    TuChoi --> ChoXacMinh: Khách nộp lại (nếu được phép, tối đa 3 lần)
    TuChoi --> [*]: Hết lượt nộp lại, xóa theo chính sách
    DaXacMinh --> DangO: Hợp đồng hiệu lực và xác minh thẻ gốc mức 2
    DaXacMinh --> ChoXacMinh: Đổi thông tin định danh
    DangO --> DaTraPhong: Kết thúc hợp đồng, trả phòng
    DaTraPhong --> ChoXacMinh: Khách gửi yêu cầu thuê lại (dùng lại tài khoản, mục 5.11)
    DaTraPhong --> [*]: Khách tự xóa CCCD (đồng nghĩa xóa tài khoản, mục 5.10)
    Nhap --> [*]: Khách tự xóa CCCD (mục 5.10)
    TuChoi --> [*]: Khách tự xóa CCCD (mục 5.10)
    ChoXacMinh --> Khoa: Admin khóa
    DaXacMinh --> Khoa: Admin khóa
    DangO --> Khoa: Admin khóa
    DaTraPhong --> Khoa: Admin khóa
    Khoa --> DaXacMinh: Admin mở khóa (về trạng thái trước khóa)
```

Ghi chú: `Khoa` lưu `TrangThaiTruocKhoa` để mở khóa trả về đúng trạng thái trước đó (sơ đồ rút gọn mũi tên mở khóa). Chuyển sang `DangO` và `DaTraPhong` do SP của bên xếp phòng gọi (mục 10); hệ thống danh tính chỉ chặn chuyển trái điều kiện.

### 5.6 Trạng thái tài khoản đăng nhập

Tài khoản (`TaiKhoan.TrangThai`: bật/tắt) khác hồ sơ (`KhachThue.TrangThaiHoSo`). Đăng nhập thành công chỉ khi `TaiKhoan.TrangThai = 1`, `IsDeleted = 0`, `NgayKhoa` đã qua. Thông báo lý do khóa chỉ hiện **sau khi** mật khẩu đã đúng, để không lộ sự tồn tại tài khoản. Tài khoản có `BatBuocDoiMatKhau = 1` (mật khẩu tạm do nhân viên cấp, mục 5.9) đăng nhập được nhưng token chỉ có phạm vi "đổi mật khẩu" cho đến khi khách đặt mật khẩu mới; mật khẩu tạm quá hạn (`MatKhauTamHetHan`) thì không đăng nhập được và khách phải ra quầy lần nữa.

| Trạng thái hồ sơ | Đăng nhập được? | Khách thấy và làm được gì |
|---|---|---|
| `Nhap` | Có | Quét lại CCCD (không sửa tay), sửa email, nộp hồ sơ. Thanh tiến độ "còn thiếu gì". |
| `ChoXacMinh` | Có | Chỉ xem (không sửa định danh), xem tiến độ và mã đối chiếu SĐT (nếu bật), rút hồ sơ, đổi mật khẩu, sửa email. Đổi SĐT (cũng là tên đăng nhập) chỉ làm tại quầy. |
| `TuChoi` | Có | Xem lý do, nếu `ChoPhepNopLai` thì sửa và nộp lại. Có nút liên hệ quầy. |
| `DaXacMinh` | Có | Thông báo "đã xác minh, chờ xếp phòng"; gửi nguyện vọng thuê (phần của bên xếp phòng); xem hợp đồng đề nghị; không thấy các trang phòng/hóa đơn của người đang ở. |
| `DangO` | Có | Toàn bộ cổng khách thuê hiện có (phòng, hợp đồng, hóa đơn, thanh toán, yêu cầu chuyển phòng...). Sửa định danh vẫn qua "yêu cầu thay đổi". |
| `DaTraPhong` | Có (chỉ đọc) | Lịch sử hợp đồng/hóa đơn, nợ còn lại (nếu có), nút "Gửi yêu cầu thuê" (mục 5.11) và nút "Xóa dữ liệu CCCD" (mục 5.10; khóa kèm lý do nếu còn ràng buộc). |
| `Khoa` | Không | Sau khi mật khẩu đúng: "Tài khoản đang bị tạm khóa, vui lòng liên hệ quầy". Không trả lý do nội bộ. |

Quyền được kiểm tra bằng **trạng thái trong DB** ở mỗi request (tra cứu ngắn hạn, tối đa 30 giây bộ nhớ đệm), không dựa vào claim trong JWT, vì token sống 15 phút và trạng thái có thể đổi giữa chừng. Hiện controller NguoiDung đã tra DB mỗi request trong `GetCurrentStudentId` (10 bản sao theo USR-10); nên gom thành một service `ITenantContext` kiểm tra thêm `TrangThai`, `IsDeleted`, `TrangThaiHoSo`.

### 5.7 Xác minh SĐT thủ công qua Zalo (không OTP)

**Mục tiêu.** SĐT là tên đăng nhập, kênh liên hệ khi có vấn đề và dữ liệu khai báo cư trú, nên phải biết SĐT có người dùng thật. Quyết định của chủ dự án: **không dùng OTP**; nhân viên xác minh thủ công ở bước `ChoXacMinh`. "Đã xác minh SĐT" là **điều kiện bắt buộc** để chuyển sang `DaXacMinh` (ràng buộc DB `CK_KhachThue_SDTXacMinh` và kiểm tra trong `sp_KhachThue_XacMinh`, mục 6.1).

**Trên màn hình chi tiết hồ sơ** (mục 9, item 12) có panel "Xác minh SĐT":
1. SĐT hiển thị đầy đủ (không che; nhân viên cần gọi/nhắn), nút "Sao chép", nút "Gọi" (`tel:`) và nút **"Mở Zalo"** mở đường link `https://zalo.me/<SĐT>` trong tab mới (`target="_blank"`, `rel="noopener noreferrer"`). Link được dựng **ở trình duyệt nhân viên**, SĐT không đi qua dịch vụ nào khác của ta.
2. Nhân viên tra SĐT trên Zalo và so tên/ảnh đại diện với họ tên khai (chỉ là gợi ý, không phải bằng chứng).
3. (Tùy chọn, cấu hình `Sdt:MaDoiChieu`) Khách thấy trên trang trạng thái hồ sơ một **mã đối chiếu 6 số** và được hướng dẫn nhắn mã đó cho quầy bằng Zalo. Nhân viên nhập mã vào ô "Mã khách gửi"; server so sánh hằng thời gian, sai tối đa 5 lần thì khóa mã. Mã chứng minh cùng một người điều khiển cả tài khoản web lẫn SĐT/Zalo đó, không tốn chi phí. Mã hết hạn sau 72 giờ, khách có thể xin mã mới (giới hạn).
4. Không tìm thấy hoặc nghi ngờ: nhân viên **gọi điện** tới SĐT.
5. Nhân viên chọn cách đã dùng rồi bấm "Xác nhận SĐT": `sp_KhachThue_XacMinhSDT` lưu `SDTDaXacMinh = 1`, `SDTXacMinhLuc`, `SDTXacMinhBoi`, `SDTXacMinhCach` (`ZaloTraCuu`, `ZaloMa`, `GoiDien`, `TaiQuay`) và ghi `LichSuXacMinh` (`XacMinhSDT`).

**Chuẩn hóa và dựng link.** SĐT lưu dạng chuẩn `0xxxxxxxxx` (10 chữ số, chấp nhận khi nhập `+84...`/`84...` rồi đổi về `0...`) và kiểm tra đầu số di động Việt Nam bằng danh sách cấu hình (mục 6.1). Dạng link: đa số hướng dẫn dùng `https://zalo.me/0xxxxxxxxx` (ví dụ [seongon.com](https://seongon.com/tools/tao-link-zalo/), [oazns.vn](https://www.oazns.vn/tao-link-zalo/)); một số bài khác dùng `https://zalo.me/84xxxxxxxxx` (bỏ số 0 đầu, ví dụ [QuanTriMang](https://quantrimang.com/cong-nghe/cach-lay-link-zalo-ca-nhan-179543)); các nguồn này đều không phải tài liệu chính thức của Zalo nên **Cần kiểm chứng** bằng cách bấm thử với một SĐT thật. Cấu hình `Zalo:KieuLinkSdt` (`0` mặc định hoặc `84`) để đổi không cần sửa mã. Cũng **Cần kiểm chứng** cách link mở trên máy tính (Zalo Web hay ứng dụng) so với điện thoại.

**Giới hạn cần nói thẳng:**
- Link chỉ ra kết quả khi tài khoản Zalo của SĐT đó **cho phép tìm kiếm bằng số điện thoại**; nếu khách đã tắt, người lạ chỉ thấy "Số điện thoại chưa đăng ký tài khoản hoặc không cho phép tìm kiếm" ([CellphoneS](https://cellphones.com.vn/sforum/chan-tim-kiem-zalo), [Download.com.vn](https://download.com.vn/cach-chan-tim-kiem-va-ket-ban-zalo-bang-so-dien-thoai-164222)). Khi đó nhân viên gọi điện hoặc dùng mã đối chiếu.
- Tra cứu Zalo cho biết **có một tài khoản Zalo gắn với số này**, chưa chứng minh người đăng ký đang nắm số. Mã đối chiếu (bước 3) và cuộc gọi là hai cách bù. Chủ dự án đã chấp nhận tra cứu là đủ; tài liệu đề xuất bật mã đối chiếu vì chi phí bằng không (Q4).
- Số điện thoại có thể đã đổi chủ (số được cấp lại): xác minh SĐT không thay thế đối chiếu thẻ gốc ở mức 2.

**OTP đã cân nhắc và loại.** Chi phí lấy từ trang nhà cung cấp/đại lý, thay đổi theo thời điểm nên đều **Cần kiểm chứng** trước khi dựa vào:

| Phương án | Chi phí tham khảo | Điều kiện | Kết luận |
|---|---|---|---|
| SMS brandname gửi OTP | Cước khoảng 500-780 đ/tin tùy nhà mạng; khai báo brandname 50.000 đ/nhà mạng, duy trì 50.000 đ/tháng/nhà mạng (một số đại lý tính 200.000 đ/tháng); lĩnh vực tài chính cao hơn | Cần đăng ký brandname với từng nhà mạng, thường cần pháp nhân | Loại: chi phí cố định hàng tháng, thủ tục. [Viettel Solution](https://viettelsolution.vn/products/tin-nhan-thuong-hieu-sms-brandname-viettel), [V9](https://v9.com.vn/gia-dich-vu-sms-brandname/) |
| Zalo ZNS (mẫu OTP) | Khoảng 400 đ/tin (một số trang ghi 300 đ hoặc mức cũ), chưa gồm VAT; mỗi mẫu phải được Zalo duyệt | Phải có Zalo OA **đã xác thực** (3-7 ngày làm việc); có thể yêu cầu pháp nhân, **Cần kiểm chứng** với OA cá nhân | Loại: thủ tục OA và chi phí. [Incom](https://saigon.incom.vn/tin-tuc/zbs-la-gi/), [Adtek](https://adtek.agency/zalo-oa-zns-crm/), [Chat247](https://chat247.vn/bang-gia-zalo-zns/) |
| Firebase Phone Auth | Khoảng 0,13 USD/SMS đi Việt Nam theo một bài tổng hợp (nguồn không chính thức); cần gói Blaze, miễn phí 10 SMS/ngày | Dữ liệu SĐT qua Google; phải bật vùng Việt Nam trong chính sách SMS | Loại: đắt và nguồn giá lẻ. [DEV Community](https://dev.to/willette_samer/firebase-phone-auth-testing-in-flutter-test-numbers-vs-real-sms-59jn), [SuperTokens](https://supertokens.com/blog/firebase-pricing) |
| **Không OTP, nhân viên xác minh (chọn)** | 0 đ | Thao tác của nhân viên (đằng nào hồ sơ cũng qua nhân viên) | Chọn |

Nếu sau này có lạm dụng (ví dụ nhiều SĐT không chính chủ lọt qua), có thể thêm OTP qua ZNS/SMS mà không đổi mô hình dữ liệu ở trên (`SDTXacMinhCach` thêm giá trị `OTP`). Đây là khả năng mở rộng, không thuộc phiên bản 1.

### 5.8 Nhóm Zalo tòa nhà (nhân viên tự xử lý ngoài hệ thống)

**Đã chốt:** việc thêm khách vào nhóm Zalo của tòa nhà, cũng như việc báo hoặc xin ý kiến khách về chuyện thành viên nhóm thấy SĐT của nhau, do **nhân viên tự xử lý ngoài hệ thống**. Hệ thống không thiết kế quy trình xin đồng ý và không chặn theo đồng ý. Hệ thống chỉ cung cấp ba thứ:
- Link `https://zalo.me/<SĐT>` dựng trên trình duyệt nhân viên (cách dựng và giới hạn như mục 5.7).
- `ToaNha.LinkNhomZalo` (tùy chọn) để nhân viên sao chép link mời nhóm gửi cho khách khi cần. Định dạng link nhóm thường gặp là `https://zalo.me/g/...`; **Cần kiểm chứng** (chưa tìm được nguồn xác nhận) nên DB chỉ kiểm tra bắt đầu bằng `https://zalo.me/`.
- Cờ ghi nhận trên `KhachThue`: `DaThemNhomZalo`, `NgayThemNhomZalo`, `NguoiThemNhomZalo`, `MaToaNhaNhomZalo`, qua `sp_KhachThue_DanhDauThemNhomZalo(@MaKhach, @MaToaNha, @NguoiThucHien)` và `sp_KhachThue_DatLaiNhomZalo(@MaKhach, @NguoiThucHien, @LyDo)` (khi khách chuyển tòa hoặc trả phòng để nhân viên làm lại).

Việc thêm chỉ làm được **sau khi đã xếp phòng** (biết khách ở tòa nào) nên không nằm ở bước `ChoXacMinh`; phần việc và dữ liệu cần thiết được bàn giao ở mục 10.5. Hệ thống **không** tích hợp API Zalo; cách Zalo cho thêm thành viên (cần kết bạn hay không) và việc người trong nhóm thấy tên/SĐT nhau: **Cần kiểm chứng**, thuộc phần nhân viên tự xử lý.

### 5.9 Quên mật khẩu: nhân viên đặt lại tại quầy

Không có quên mật khẩu tự phục vụ: **không có** endpoint `forgot`/`reset` công khai, không email, không SMS/OTP, không link. Trang đăng nhập chỉ hiện dòng "Quên mật khẩu? Liên hệ quầy" (kèm SĐT/Zalo của quầy lấy từ cấu hình).

**Quy trình:**
1. Khách đến quầy. Nhân viên đối chiếu **thẻ CCCD gốc** với hồ sơ (số CCCD, ảnh, họ tên). Không đặt lại qua điện thoại, tin nhắn hay Zalo (chống mạo danh bằng lời).
2. Nhân viên mở hồ sơ, bấm "Đặt lại mật khẩu", tích ô "Đã đối chiếu thẻ gốc" (bắt buộc) và ghi chú: `POST /admin/api/customers/{id}/reset-password`.
3. Server sinh **mật khẩu tạm ngẫu nhiên** (12 ký tự, CSPRNG, bỏ ký tự dễ nhầm), lưu băm BCrypt, đặt `BatBuocDoiMatKhau = 1`, `MatKhauTamHetHan` (72 giờ), tăng `TokenVersion`, thu hồi toàn bộ refresh token, xóa `SoLanDangNhapSai`/`NgayKhoa`. Phản hồi trả mật khẩu tạm **đúng một lần** (`Cache-Control: no-store`); không lưu dạng đọc được, không gửi đi đâu. Nhân viên đưa trực tiếp cho khách.
4. Khách đăng nhập bằng SĐT + mật khẩu tạm; hệ thống buộc đặt mật khẩu mới (theo chính sách mục 8.9) trước khi dùng bất kỳ chức năng nào khác.
5. **Ghi nhật ký** mỗi lần: `LichSuXacMinh` hành động `DatLaiMatKhau` kèm nhân viên, IP, ghi chú, **không** kèm mật khẩu. Nhật ký này có cảnh báo nếu một nhân viên đặt lại quá 20 lần/giờ hoặc nhiều lần cho cùng một hồ sơ trong ngày.

**Liên quan:** khách mất SĐT cũ cũng đến quầy: nhân viên đối chiếu thẻ gốc, đổi SĐT bằng `sp_KhachThue_DoiSDT` (cập nhật đồng thời `KhachThue.SDT` và `TaiKhoan.TenDangNhap` trong một transaction, đặt lại `SDTDaXacMinh = 0` và xác minh lại theo 5.7, tăng `TokenVersion`).
**Tài khoản nhân viên/Admin** không tự phục vụ và không do `Officer` đặt lại: chỉ một Admin khác đặt lại (`POST /admin/api/users/{id}/reset-password`, cùng cơ chế mật khẩu tạm). Nếu mất Admin duy nhất, chủ dự án khôi phục bằng script SQL chạy trực tiếp trên máy chủ (ghi trong sổ vận hành, ngoài phạm vi ứng dụng). Đánh đổi: khách ở xa không tự khôi phục được; chấp nhận cho quy mô cơ sở có quầy (Q18).

### 5.10 Khách tự xóa dữ liệu CCCD (đồng nghĩa xóa tài khoản)

Quyết định đã chốt: D21, D23 (mục 1). Khách xóa **trực tiếp trong tài khoản**, hiệu lực **tức thì**, không qua nhân viên. Trang hướng dẫn công khai `/huong-dan-xoa-du-lieu` (FE tĩnh, không chứa dữ liệu cá nhân) nêu điều kiện, hậu quả và các bước; có liên kết ở chân trang, trang đăng nhập và chính sách xử lý dữ liệu.

**Ai và khi nào.**

| Trạng thái hồ sơ | Xóa được? | Ghi chú hiển thị cho khách |
|---|---|---|
| `Nhap`, `TuChoi` | Có | Chưa thuê phòng nên không có ràng buộc. |
| `DaTraPhong` | Có, nếu qua kiểm tra bên dưới | Trường hợp chính của quyết định (sau khi trả phòng). |
| `ChoXacMinh` | Không | "Hãy rút hồ sơ trước" (rút về `Nhap` rồi xóa). |
| `DaXacMinh` | Không | "Hồ sơ đang chờ xếp phòng." |
| `DangO` | Không | "Bạn đang ở; cần CCCD cho khai báo tạm trú. Xóa được sau khi trả phòng." |
| `Khoa` | Không | Liên hệ quầy để mở khóa (khách không đăng nhập được). |

Ngoài trạng thái, SP gọi hàm do bên xếp phòng cung cấp `fn_KhachDangRangBuocThue(@MaKhach)` (mục 10.6), trả mã lý do: `HOP_DONG_HIEU_LUC`, `YEU_CAU_THUE_DANG_CHO`, và (khuyến nghị, cấu hình `XoaCCCD:ChanKhiConNo`, mặc định bật, **chưa chốt**, Q23) `HOA_DON_CHUA_THANH_TOAN`. Có mã thì nút xóa bị khóa và hiện lý do bằng lời; gọi API trực tiếp trả 409 cùng mã. Trang tài khoản gọi cùng logic (`GET /user/api/tenant/profile/delete-identity/eligibility`) để hiện nút đúng trạng thái.

**Luồng.**

1. Khách vào "Quyền riêng tư và dữ liệu" trong tài khoản, đọc danh sách sẽ xóa, tích "Tôi hiểu việc này không hoàn tác được và tài khoản sẽ bị xóa", **nhập lại mật khẩu**, bấm "Xóa vĩnh viễn".
2. `POST /user/api/tenant/profile/delete-identity` (mục 7.2). **`MaKhach` lấy từ JWT, không nhận từ body hay URL**; tài khoản được tra từ `sub`. Mật khẩu kiểm lại bằng băm; sai mật khẩu tính vào bộ đếm khóa đăng nhập (mục 8.4). Giới hạn 3 lần/giờ/tài khoản.
3. `sp_KhachThue_XoaCCCD(@MaTaiKhoan, @IpGoc)` chạy một transaction (`UPDLOCK` trên hồ sơ), kiểm tra điều kiện, rồi thực hiện bảng dưới. Không có tham số `MaKhach`.
4. Trả 200 kèm **tên** các nhóm trường đã xóa (không kèm giá trị); FE xóa token và đưa về trang chủ. Phiên đang mở không dùng tiếp được (xem dưới).

**Cái gì bị xóa, cái gì giữ lại.**

| Nơi | Trường | Xử lý |
|---|---|---|
| `LichSuQuetCCCD` | `QrRaw` của **mọi** dòng thuộc `MaKhach` | `NULL`. Giữ dòng: `MaQuet`, `MaKhach`, `Jti`, `NgayQuet`, `NgayDangKy`, `LoaiSuKien`, `IpGoc`, `PhienBanParser`; thêm `NgayXoaCCCD`. Không `DELETE` dòng nào. |
| `KhachThue` | `SoCCCD`, `SoCMNDCu`, `NgaySinh`, `GioiTinh`, `DiaChiThuongTru`, `NgayCapCCCD`, `NgayHetHanCCCD` | `NULL` |
| `KhachThue` | `HoTen` | Đặt `N'(đã xóa)'` (cột `NOT NULL`, giữ để màn hình không vỡ) |
| `KhachThue` | `SDT`, `MaDoiChieuSDT`, `Email`, `NoiHocLamViec`, `GhiChuNoiBo` | `NULL`; `SDTDaXacMinh = 0` |
| `KhachThue` | `DaAnDanh = 1`, `NgayXoaCCCD = now`, `CanhBaoSoCCCD = 0`, `TrungVoiMaKhach = NULL` | Hồ sơ khác đang trỏ `TrungVoiMaKhach` về hồ sơ này cũng được gỡ và ghi nhật ký |
| `ThongTinSinhVien` | Cả dòng (MSSV, trường, lớp) | Xóa vật lý (không chứng từ nào tham chiếu; **cần phối hợp** với bên xếp phòng) |
| `TaiKhoan` | `IsDeleted = 1`, `TrangThai = 0`, `TenDangNhap = 'da_xoa_<MaTaiKhoan>'`, băm mật khẩu ghi đè giá trị không thể khớp, `TokenVersion + 1` | Xóa tài khoản (mục 6.3); `RefreshToken` của tài khoản bị thu hồi hết |
| `HoSoGiayTo` (chỉ khi bật mô-đun) | Ảnh và metadata | Xóa vật lý |
| **Giữ** | `MaKhach`, `TrangThaiHoSo`, `NgayTao`, `NgayXoaCCCD`; `DongYXuLyDuLieu` (bằng chứng đồng ý, không chứa CCCD; **cần xác minh** có giữ `IpGoc` không); `KhaiBaoCuTru` (địa chỉ cơ sở lưu trú, không phải dữ liệu thẻ; nghĩa vụ lưu hồ sơ tạm trú **cần xác minh**); snapshot họ tên/SĐT/địa chỉ trong lịch sử hợp đồng do bên xếp phòng giữ (D23, mục 10.6) | Hợp đồng, hóa đơn cũ vẫn tham chiếu `MaKhach` |

**Sau khi xóa.**

- Tài khoản không đăng nhập được nữa: `sp_TaiKhoan_GetForLogin` lọc `IsDeleted = 0` (kết quả y như tài khoản không tồn tại), refresh token bị thu hồi, `TokenVersion` tăng và quyền được kiểm tra bằng trạng thái trong DB mỗi request (mục 5.6) nên access token đang sống (tối đa 15 phút) cũng mất hiệu lực ngay ở lần gọi kế tiếp.
- **SĐT và số CCCD được giải phóng**; muốn thuê lại khách đăng ký tài khoản mới từ đầu bằng quét QR (mục 5.1). Cách giải phóng (có giải thích ở mục 6.3): unique có lọc `UX_TaiKhoan_TenDangNhap ... WHERE IsDeleted = 0` loại tài khoản đã xóa khỏi ràng buộc, và tên đăng nhập được đổi để dữ liệu SĐT không còn nằm ở tài khoản đã xóa; `UX_KhachThue_SoCCCD` chỉ xét `SoCCCD IS NOT NULL` nên số CCCD đã `NULL` không còn chiếm chỗ. Hồ sơ mới không bị đánh dấu trùng và **không được nối** với lịch sử cũ.
- Không thể hoàn tác. Muốn khôi phục phải nhờ bản sao lưu (không khuyến nghị; xem R4 ở mục 8.7).

**Nhật ký.** `LichSuXacMinh` ghi `HanhDong = 'XoaCCCD'`: `NguoiThucHien` = tài khoản khách, `VaiTroNguoi = 'Tenant'`, `IpGoc`, `ThoiDiem`. `ChiTiet` chỉ chứa **tên các nhóm trường** và **số dòng** `LichSuQuetCCCD` bị đặt NULL, tuyệt đối không có giá trị. Các nhật ký ghi trước đó chỉ có CCCD đã che (4 số cuối), nên không khôi phục được số; việc có cần xóa cả các dòng đó **cần xác minh** (Q22).

**Vì sao không qua nhân viên duyệt:** đây là quyền của chủ thể dữ liệu; việc chờ duyệt vừa chậm vừa tạo thêm người chạm vào dữ liệu. Điều kiện kinh doanh (còn ở, còn nợ) đã được kiểm bằng hàm ở DB, không cần phán đoán của nhân viên. Nhân viên không xóa hộ khách (D19).

### 5.11 Khách cũ quay lại thuê lại (dùng lại tài khoản)

Quyết định đã chốt: D22. Áp dụng cho khách `DaTraPhong` còn tài khoản (chưa xóa CCCD).

1. Khách đăng nhập bằng SĐT và mật khẩu cũ; trang "Chào mừng quay lại" hiện lịch sử các lần thuê, nợ còn lại (bên xếp phòng cung cấp), SĐT hiện có, và nút **"Gửi yêu cầu thuê"**. Nếu `NgayHetHanCCCD` đã qua, nút chuyển thành "Cập nhật CCCD": khách tự quét lại QR (`rescan-identity` được phép ở `DaTraPhong` trong trường hợp này), xong mới gửi yêu cầu. **Đây là khuyến nghị (Q24), không phải quyết định đã chốt**; mặc định của quyết định D22 là không quét lại.
2. Khách xác nhận SĐT/email còn đúng (đổi SĐT chỉ tại quầy, mục 5.7) và đồng ý chính sách xử lý dữ liệu (ghi dòng `DongYXuLyDuLieu` mới nếu phiên bản chính sách đã đổi).
3. `POST /user/api/tenant/profile/reapply` → `sp_KhachThue_GuiYeuCauThueLai(@MaTaiKhoan, @DongYJson, @IpGoc)`: chỉ chạy khi `TrangThaiHoSo = 'DaTraPhong'`, `DaAnDanh = 0`, tài khoản đang hoạt động. Đặt `ChoXacMinh`, `LanYeuCauThue + 1`, `MucXacMinh = 0`, `NgayNopHoSo = now`; giữ `SDTDaXacMinh = 1` nếu SĐT không đổi và lần xác minh gần nhất còn trong hạn (`QuayLai:HanXacMinhSDTThang`, mặc định 12 tháng), ngược lại đặt 0 để nhân viên xác minh lại (mục 5.7). Kiểm tra trùng CCCD chạy lại như `sp_KhachThue_NopHoSo` (không tự trùng với chính mình).
4. Hàng chờ nhân viên (`sp_KhachThue_GetQueue`) hiển thị badge **"Khách quay lại"** khi `LanYeuCauThue > 0`, kèm số lần thuê trước, ngày trả phòng gần nhất và nợ còn lại (hai thông tin sau do bên xếp phòng cung cấp, mục 10).
5. Chuyển trạng thái: `DaTraPhong` → (gửi yêu cầu thuê) → `ChoXacMinh` → (nhân viên mức 1) → `DaXacMinh` → (bên xếp phòng quyết định phòng/giá/dịch vụ, hợp đồng) → `DangO` (mức 2: nhân viên đối chiếu thẻ gốc lại khi nhận phòng, vì thẻ có thể đã đổi) → `DaTraPhong`. Bị từ chối thì `TuChoi` và nộp lại như thường (mục 5.2).
6. Khách không phải đăng ký lại, không quét lại QR (mặc định) và không phát sinh hồ sơ trùng. Mỗi lần thuê có hợp đồng và snapshot riêng (mục 10.6).

---

## 6. Mô hình dữ liệu (DDL phác thảo + SP)

Quy ước giữ nguyên như dự án: xóa mềm `IsDeleted`, audit `NgayTao/NguoiTao/NgayCapNhat/NguoiCapNhat`. Thêm `RowVer ROWVERSION` ở bảng hồ sơ cho tối ưu đồng thời. Phần dưới là bản phác thảo, bên tác động mã nguồn (agent khác) sẽ viết script DDL thật; chưa có dữ liệu cũ nên không có script migrate.

### 6.1 `KhachThue`

```sql
CREATE TABLE KhachThue (
    MaKhach            INT IDENTITY(1,1) PRIMARY KEY,
    SoCCCD             CHAR(12)      NULL,           -- NULL chỉ khi đã ẩn danh hoặc khách tự xóa (DaAnDanh = 1, D21)
    SoCMNDCu           CHAR(9)       NULL,
    HoTen              NVARCHAR(200) NOT NULL,       -- sau khi khách tự xóa: N'(đã xóa)'
    NgaySinh           DATE          NULL,           -- NULL chỉ khi DaAnDanh = 1 (khách tự xóa hoặc ẩn danh)
    GioiTinh           NVARCHAR(10)  NULL,           -- như trên
    DiaChiThuongTru    NVARCHAR(500) NULL,           -- như trên
    NgayCapCCCD        DATE          NULL,
    NgayHetHanCCCD     DATE          NULL,
    SDT                NVARCHAR(15)  NULL,           -- dạng chuẩn 0xxxxxxxxx; cũng là tên đăng nhập của khách
    Email              NVARCHAR(100) NULL,           -- tùy chọn; không dùng để đăng nhập hay khôi phục; không xác thực
    LoaiKhach          VARCHAR(20)   NOT NULL DEFAULT 'Khac',
    NoiHocLamViec      NVARCHAR(200) NULL,
    TrangThaiHoSo      VARCHAR(20)   NOT NULL DEFAULT 'Nhap',
    TrangThaiTruocKhoa VARCHAR(20)   NULL,
    LyDoTuChoi         NVARCHAR(500) NULL,
    ChoPhepNopLai      BIT           NOT NULL DEFAULT 0,
    SoLanNopLai        TINYINT       NOT NULL DEFAULT 0,
    MucXacMinh         TINYINT       NOT NULL DEFAULT 0,   -- 0 chưa, 1 đối chiếu ảnh, 2 đối chiếu thẻ gốc
    TrungVoiMaKhach    INT           NULL REFERENCES KhachThue(MaKhach),  -- hồ sơ này trùng CCCD với hồ sơ nào (chờ nhân viên giải quyết)
    CanhBaoSoCCCD      BIT           NOT NULL DEFAULT 0,   -- mã tỉnh lạ, ngày cấp bất thường, lệch giới tính/năm sinh (khi CrossCheckMode = Flag)
    -- Xác minh SĐT thủ công (mục 5.7)
    SDTDaXacMinh       BIT           NOT NULL DEFAULT 0,
    SDTXacMinhLuc      DATETIME2     NULL,
    SDTXacMinhBoi      INT           NULL,                 -- MaTaiKhoan nhân viên
    SDTXacMinhCach     VARCHAR(12)   NULL,                 -- ZaloTraCuu, ZaloMa, GoiDien, TaiQuay
    MaDoiChieuSDT      CHAR(6)       NULL,                 -- tùy chọn: mã 6 số khách gửi qua Zalo (cấu hình Sdt:MaDoiChieu)
    MaDoiChieuHetHan   DATETIME2     NULL,
    SoLanSaiMaDoiChieu TINYINT       NOT NULL DEFAULT 0,
    -- Nhóm Zalo tòa nhà (mục 5.8; việc thêm xảy ra sau khi xếp phòng, mục 10.5)
    DaThemNhomZalo     BIT           NOT NULL DEFAULT 0,
    NgayThemNhomZalo   DATETIME2     NULL,
    NguoiThemNhomZalo  INT           NULL,                 -- MaTaiKhoan nhân viên
    MaToaNhaNhomZalo   INT           NULL REFERENCES ToaNha(MaToaNha),
    NgayNopHoSo        DATETIME2     NULL,
    NgayXacMinh        DATETIME2     NULL,
    NguoiXacMinh       INT           NULL,                 -- MaTaiKhoan
    NgayXacMinhGoc     DATETIME2     NULL,
    NguoiXacMinhGoc    INT           NULL,
    GhiChuNoiBo        NVARCHAR(1000) NULL,
    NgayDonHetHan      DATE          NULL,                 -- mốc xóa bản nháp / hết hạn lưu
    DaAnDanh           BIT           NOT NULL DEFAULT 0,
    NgayXoaCCCD        DATETIME2     NULL,                 -- khách tự xóa dữ liệu CCCD lúc này (D21, mục 5.10)
    LanYeuCauThue      TINYINT       NOT NULL DEFAULT 0,   -- 0 = lần đầu; từ 1 = khách quay lại gửi yêu cầu thuê (mục 5.11)
    IsDeleted          BIT           NOT NULL DEFAULT 0,
    NgayTao            DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    NguoiTao           NVARCHAR(100) NULL,
    NgayCapNhat        DATETIME2     NULL,
    NguoiCapNhat       NVARCHAR(100) NULL,
    RowVer             ROWVERSION,
    CONSTRAINT CK_KhachThue_SoCCCD   CHECK (SoCCCD IS NULL OR (LEN(SoCCCD) = 12 AND SoCCCD NOT LIKE '%[^0-9]%')),
    CONSTRAINT CK_KhachThue_AnDanh   CHECK (SoCCCD IS NOT NULL OR DaAnDanh = 1),
    CONSTRAINT CK_KhachThue_DinhDanh CHECK ((NgaySinh IS NOT NULL AND GioiTinh IS NOT NULL AND DiaChiThuongTru IS NOT NULL) OR DaAnDanh = 1),
    CONSTRAINT CK_KhachThue_XoaCCCD  CHECK (NgayXoaCCCD IS NULL OR (DaAnDanh = 1 AND SoCCCD IS NULL AND SDT IS NULL)),
    CONSTRAINT CK_KhachThue_CMND     CHECK (SoCMNDCu IS NULL OR (LEN(SoCMNDCu) = 9 AND SoCMNDCu NOT LIKE '%[^0-9]%')),
    CONSTRAINT CK_KhachThue_GioiTinh CHECK (GioiTinh IN (N'Nam', N'Nữ', N'Khác')),
    CONSTRAINT CK_KhachThue_HoTen    CHECK (LEN(HoTen) BETWEEN 2 AND 200),
    -- SĐT bắt buộc, đúng 10 chữ số bắt đầu bằng 0; NULL chỉ khi đã ẩn danh hoặc khách tự xóa. Kiểm tra đầu số ở ứng dụng (cấu hình được).
    CONSTRAINT CK_KhachThue_SDT      CHECK (SDT LIKE '0[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'
                                            OR (SDT IS NULL AND DaAnDanh = 1)),
    CONSTRAINT CK_KhachThue_Email    CHECK (Email IS NULL OR Email LIKE '%_@_%._%'),
    CONSTRAINT CK_KhachThue_TrangThai CHECK (TrangThaiHoSo IN ('Nhap','ChoXacMinh','DaXacMinh','DangO','DaTraPhong','TuChoi','Khoa')),
    CONSTRAINT CK_KhachThue_Loai     CHECK (LoaiKhach IN ('SinhVien','NguoiLaoDong','Khac')),
    CONSTRAINT CK_KhachThue_Muc      CHECK (MucXacMinh IN (0,1,2)),
    CONSTRAINT CK_KhachThue_Trung    CHECK (TrungVoiMaKhach IS NULL OR TrungVoiMaKhach <> MaKhach),
    CONSTRAINT CK_KhachThue_DangO    CHECK (TrangThaiHoSo <> 'DangO' OR MucXacMinh = 2),
    CONSTRAINT CK_KhachThue_SDTXacMinh CHECK (SDTDaXacMinh = 0 OR (SDTXacMinhLuc IS NOT NULL AND SDTXacMinhBoi IS NOT NULL
                                              AND SDTXacMinhCach IN ('ZaloTraCuu','ZaloMa','GoiDien','TaiQuay'))),
    -- Đã xác minh SĐT là điều kiện để vào DaXacMinh/DangO
    CONSTRAINT CK_KhachThue_DaXM_SDT CHECK (TrangThaiHoSo NOT IN ('DaXacMinh','DangO') OR SDTDaXacMinh = 1),
    CONSTRAINT CK_KhachThue_Zalo     CHECK (DaThemNhomZalo = 0 OR (NgayThemNhomZalo IS NOT NULL AND NguoiThemNhomZalo IS NOT NULL AND MaToaNhaNhomZalo IS NOT NULL))
);
-- CCCD chỉ unique giữa các hồ sơ ĐÃ NỘP và chưa bị đánh dấu trùng; bản nháp (Nhap) không chiếm số (mục 5.4)
CREATE UNIQUE INDEX UX_KhachThue_SoCCCD ON KhachThue(SoCCCD)
    WHERE SoCCCD IS NOT NULL AND TrungVoiMaKhach IS NULL AND TrangThaiHoSo <> 'Nhap';   -- KHÔNG lọc IsDeleted
CREATE UNIQUE INDEX UX_KhachThue_Email ON KhachThue(Email) WHERE Email IS NOT NULL AND DaAnDanh = 0 AND IsDeleted = 0;
CREATE INDEX IX_KhachThue_SoCCCD ON KhachThue(SoCCCD) WHERE SoCCCD IS NOT NULL;         -- tra cứu, tìm trùng khi nộp
CREATE INDEX IX_KhachThue_SDT ON KhachThue(SDT) WHERE SDT IS NOT NULL;                  -- không unique, cảnh báo mềm
CREATE INDEX IX_KhachThue_TrangThai ON KhachThue(TrangThaiHoSo, NgayNopHoSo) WHERE IsDeleted = 0;
CREATE INDEX IX_KhachThue_HetHan ON KhachThue(NgayDonHetHan) WHERE NgayDonHetHan IS NOT NULL;
```

Điểm thiết kế:
- Unique `SoCCCD` **không** lọc `IsDeleted`: khác với `SinhVien.MSSV UNIQUE` hiện tại có vấn đề tương tự ADM1-23, ở đây xóa mềm không giải phóng số. Khi cần xóa theo quyền của chủ thể dữ liệu thì **ẩn danh** (`SoCCCD = NULL`, `DaAnDanh = 1`, xóa họ tên/địa chỉ/liên hệ trong `KhachThue`; **không** chạm `LichSuQuetCCCD`, ngoại lệ duy nhất là khách tự xóa theo D21, mục 5.10), không xóa vật lý để giữ khóa ngoại với hóa đơn/hợp đồng (còn nghĩa vụ lưu chứng từ, mục 8.7).
- Bản nháp `Nhap` không chiếm số CCCD, nên việc đăng ký không tiết lộ "CCCD này đã có hồ sơ" (mục 5.4, 8.8). `sp_KhachThue_NopHoSo` tìm trùng dưới khóa `UPDLOCK, HOLDLOCK` và đặt `TrungVoiMaKhach`; chỉ mục unique là lưới chặn cuối cho trường hợp hai lần nộp đồng thời.
- `SDT` không unique ở `KhachThue` (người thân có thể dùng chung SĐT khi chưa có tài khoản); tính duy nhất của SĐT được đảm bảo ở `TaiKhoan.TenDangNhap` (mục 6.3).
- Đầu số di động Việt Nam kiểm ở ứng dụng, mặc định `^0(3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-46-9])\d{7}$` đặt trong cấu hình (nhà mạng có thể được cấp thêm đầu số); đăng ký từ chối SĐT sai đầu số. **Cần kiểm chứng** danh sách với bảng phân bổ đầu số do cơ quan quản lý viễn thông công bố. Khách dùng SĐT nước ngoài: Q10.
- Constraint CHECK cho SĐT/email kế thừa quy tắc cũ của `SinhVien` (`Database/02_Constraints.sql:41-56`) nhưng SĐT nay bắt buộc.
- `CK_KhachThue_DangO` chặn ở tầng DB việc vào `DangO` mà chưa xác minh thẻ gốc; `CK_KhachThue_DaXM_SDT` chặn việc vào `DaXacMinh` khi SĐT chưa được nhân viên xác minh.
- **Chuỗi QR thô không nằm ở `KhachThue`** mà ở bảng chỉ-thêm `LichSuQuetCCCD` (mục 6.7, đã chốt D20): mỗi lần khách đăng ký hoặc quét lại là một dòng mới; chuỗi "hiện hành" của một hồ sơ là dòng có `MaQuet` lớn nhất của `MaKhach` đó. Nội dung lưu đúng chuỗi văn bản giải mã từ QR sau khi bỏ ký tự rộng-không và cắt khoảng trắng đầu/cuối, dạng `cccd||họ tên|ngày sinh|giới tính|địa chỉ|ngày cấp` (7 trường, mục 3.1). **Độ dài `NVARCHAR(1000)`**: ước tính tối đa khoảng 765 ký tự (CCCD 12 + CMND 9 + họ tên ≤ 200 + hai ngày ≤ 10 + giới tính 3 + địa chỉ ≤ 500 + 6 dấu `|`); parser từ chối chuỗi dài hơn 1000. Mục đích: lưu vết nguyên văn thứ đã quét (đối soát khi sửa parser hoặc có tranh chấp), vì ảnh không được lưu. Đây là dữ liệu cá nhân không kém các trường đã tách: **không log, không đưa vào URL/thông báo lỗi/file xuất, không trả cho khách hay trình duyệt**; Officer chỉ thấy bản che, Admin xem đầy đủ qua `GET /admin/api/customers/{id}/qr-history` sau khi bấm "hiện" (nhật ký `XemQrRaw`). Bảo vệ ở mức đĩa/DB bằng BitLocker/TDE (mục 8.1, 8.7).
- `MaDoiChieuSDT` lưu rõ vì khách cần xem lại trên trang trạng thái; giá trị thấp (6 số, 72 giờ, sai 5 lần thì khóa) và chỉ có tác dụng khi nhân viên nhập đúng vào ô xác minh.
- Nếu muốn nhận khách nước ngoài: thêm cột `LoaiGiayTo`/`SoGiayTo` thay cho `SoCCCD` cố định, Q10.

### 6.2 `ThongTinSinhVien` (tùy chọn, 1-1)

```sql
CREATE TABLE ThongTinSinhVien (
    MaKhach     INT PRIMARY KEY REFERENCES KhachThue(MaKhach),
    MSSV        NVARCHAR(20)  NULL,
    Truong      NVARCHAR(200) NULL,
    Lop         NVARCHAR(50)  NULL,
    Khoa        NVARCHAR(100) NULL,
    NienKhoa    NVARCHAR(20)  NULL,
    EmailTruong NVARCHAR(100) NULL,
    NgayTao     DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    NgayCapNhat DATETIME2 NULL,
    CONSTRAINT CK_TTSV_MSSV CHECK (MSSV IS NULL OR (LEN(MSSV) BETWEEN 3 AND 20 AND MSSV NOT LIKE '%[^A-Za-z0-9]%'))
);
CREATE UNIQUE INDEX UX_TTSV_Truong_MSSV ON ThongTinSinhVien(Truong, MSSV) WHERE MSSV IS NOT NULL AND Truong IS NOT NULL;
```
Quy tắc ràng buộc cũ `CK_SinhVien_MSSVFormat` chỉ cho chữ hoa và số (`Database/02_Constraints.sql:69-74`); bản mới nới ra vì mã sinh viên giữa các trường khác nhau.

### 6.3 `TaiKhoan` (sửa)

```sql
ALTER TABLE TaiKhoan ADD
    MaKhach            INT NULL REFERENCES KhachThue(MaKhach),
    BatBuocDoiMatKhau  BIT NOT NULL DEFAULT 0,
    MatKhauTamHetHan   DATETIME2 NULL,              -- mật khẩu tạm do nhân viên cấp có hạn (mục 5.9)
    TokenVersion       INT NOT NULL DEFAULT 0,      -- tăng khi đổi mật khẩu/khóa/đổi vai trò/đổi SĐT để thu hồi token
    NgayDoiMatKhau     DATETIME2 NULL,
    LanDangNhapCuoi    DATETIME2 NULL,
    IpDangNhapCuoi     VARCHAR(45) NULL;

-- Khách đăng nhập bằng SĐT (10 chữ số, mục 5.7); nhân viên/Admin giữ tên đăng nhập chữ-số bắt đầu bằng chữ cái.
-- 1) Bỏ UNIQUE cấp cột của TenDangNhap (Database/01_Tables.sql:107, tính cả bản ghi đã xóa mềm; tên ràng buộc do SQL Server tự đặt,
--    script DDL tra qua sys.key_constraints), thay bằng unique có lọc:
CREATE UNIQUE INDEX UX_TaiKhoan_TenDangNhap ON TaiKhoan(TenDangNhap) WHERE IsDeleted = 0;
-- 2) Hai không gian tên không bao giờ giao nhau. Chưa có dữ liệu cũ nên kiểm tra ngay; xóa các tài khoản Student mẫu trong dữ liệu seed trước khi áp dụng.
ALTER TABLE TaiKhoan ADD CONSTRAINT CK_TaiKhoan_TenDangNhap_KhongGian CHECK (
    (VaiTro = 'Tenant' AND (IsDeleted = 1 OR TenDangNhap LIKE '0[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'))
 OR (VaiTro <> 'Tenant' AND TenDangNhap LIKE '[A-Za-z]%'));
-- 3) Vai trò
ALTER TABLE TaiKhoan DROP CONSTRAINT CK_TaiKhoan_VaiTro;
ALTER TABLE TaiKhoan ADD CONSTRAINT CK_TaiKhoan_VaiTro CHECK (VaiTro IN ('Admin','Officer','Tenant'));
ALTER TABLE TaiKhoan ADD CONSTRAINT CK_TaiKhoan_VaiTro_Khach
    CHECK ((VaiTro = 'Tenant' AND MaKhach IS NOT NULL) OR (VaiTro <> 'Tenant' AND MaKhach IS NULL));
CREATE UNIQUE INDEX UX_TaiKhoan_MaKhach ON TaiKhoan(MaKhach) WHERE MaKhach IS NOT NULL AND IsDeleted = 0;
-- Chưa có dữ liệu cũ: DROP luôn cột MaSinhVien và index IX_TaiKhoan_MaSinhVien_Unique.
```
- **Không** cần `ALTER COLUMN TenDangNhap` rộng hơn và **không** nới ràng buộc định dạng: chuỗi 10 chữ số đã hợp lệ với `CK_TaiKhoan_TenDangNhapFormat` hiện có (`[a-zA-Z0-9_]`, 3-50 ký tự, `Database/02_Constraints.sql:88-93`).
- Email của khách nằm ở `KhachThue.Email` (một nguồn duy nhất); `TaiKhoan.Email` để NULL cho khách. Index `IX_TaiKhoan_Email_Unique` hiện có (`Database/02_Constraints.sql:182-188`, đã lọc `Email IS NOT NULL AND IsDeleted = 0`) giữ nguyên cho nhân viên. Vì không có OTP, email **không được xác thực** và không dùng để đăng nhập hay khôi phục; do đó không cần cột `EmailXacThucLuc`.
- `TaiKhoan.TenDangNhap` của khách phải luôn bằng `KhachThue.SDT`; không có ràng buộc chéo bảng nên mọi thay đổi SĐT đi qua `sp_KhachThue_DoiSDT` (một transaction cập nhật cả hai).
- Giữ `SoLanDangNhapSai`, `NgayKhoa` (đã có ở `Database/01_Tables.sql:119-120`) và bắt đầu dùng thật. `TrangThai` giữ nghĩa "đang bật".
- **Xóa tài khoản khi khách tự xóa CCCD (D21, mục 5.10).** `sp_KhachThue_XoaCCCD` đặt `IsDeleted = 1`, `TrangThai = 0`, đổi `TenDangNhap` thành `da_xoa_<MaTaiKhoan>` (vẫn hợp lệ với `CK_TaiKhoan_TenDangNhapFormat`; ràng buộc "Tenant = 10 chữ số" ở trên được nới bằng `OR IsDeleted = 1`), ghi đè băm mật khẩu bằng giá trị không thể khớp, tăng `TokenVersion` và thu hồi `RefreshToken`. `MaKhach` **giữ nguyên** để hợp đồng/hóa đơn cũ vẫn tham chiếu được.
- **Giải phóng SĐT và số CCCD, cách chọn và lý do.** (a) **SĐT:** cơ chế chính là unique có lọc `UX_TaiKhoan_TenDangNhap ... WHERE IsDeleted = 0` (đã có ở trên): tài khoản đã xóa nằm ngoài chỉ mục nên SĐT cũ đăng ký tài khoản mới được ngay. Việc đổi tên đăng nhập là lớp thứ hai, chỉ để SĐT không còn nằm ở tài khoản đã xóa (xóa dữ liệu thật, không chỉ ẩn). Không dùng đổi tên làm cơ chế duy nhất vì nếu lỡ thiếu bước đổi tên thì unique vẫn đúng. (b) **Số CCCD:** `SoCCCD` được đặt `NULL` và `UX_KhachThue_SoCCCD` chỉ xét `SoCCCD IS NOT NULL`, nên không cần sửa chỉ mục; không dùng `IsDeleted` của `KhachThue` vì hồ sơ **không** bị xóa mềm (giữ `MaKhach`, và chỉ mục này cố ý không lọc `IsDeleted`). (c) `UX_TaiKhoan_MaKhach` và `UX_KhachThue_Email` đã loại `IsDeleted = 1` và `DaAnDanh = 1`. Hồ sơ đăng ký mới nhận `MaKhach` mới.
- Vai trò `User` và `Student` bị loại ngay, không có giai đoạn song song (chưa có dữ liệu cũ); bỏ tài khoản Student mẫu khỏi dữ liệu seed.
- Hàm `sp_TaiKhoan_Insert` đang khai báo tham số rộng hơn bảng (ADM1-37); khi sửa cần đồng bộ độ rộng với cột mới.

### 6.4 `HoSoGiayTo` (ảnh CCCD) - mô-đun tùy chọn, tắt mặc định

> **Đã chốt:** hệ thống không lưu ảnh QR/CCCD. Bảng và các SP/endpoint `documents` dưới đây chỉ dùng nếu sau này chủ dự án bật mô-đun giấy tờ (`GiayTo:Bat = true`, ví dụ để lưu ảnh chân dung) (Q16). Khi tắt, `sp_KhachThue_NopHoSo` không đòi ảnh và các route `documents` không được đăng ký.

```sql
CREATE TABLE HoSoGiayTo (
    MaGiayTo      BIGINT IDENTITY(1,1) PRIMARY KEY,
    MaKhach       INT NOT NULL REFERENCES KhachThue(MaKhach),
    Loai          VARCHAR(20) NOT NULL,                 -- CCCD_MatTruoc, CCCD_MatSau, ChanDung, Khac
    KhoaLuuTru    UNIQUEIDENTIFIER NOT NULL,            -- tên file ngẫu nhiên; đường dẫn gốc nằm trong cấu hình, không ở DB
    KichThuoc     INT NOT NULL,
    Mime          VARCHAR(30) NOT NULL,                 -- image/jpeg hoặc image/png sau khi re-encode
    Rong          SMALLINT NOT NULL,
    Cao           SMALLINT NOT NULL,
    Sha256        BINARY(32) NOT NULL,                  -- băm nội dung đã chuẩn hóa, phát hiện ảnh dùng lại
    KeyId         TINYINT NOT NULL,                     -- phiên bản khóa mã hóa
    Nonce         BINARY(12) NOT NULL,                  -- AES-GCM
    TrangThai     VARCHAR(15) NOT NULL DEFAULT 'ChoDuyet', -- ChoDuyet, HopLe, KhongHopLe, ThayThe, DaXoa
    GhiChu        NVARCHAR(300) NULL,
    NgayTai       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    NguoiTai      INT NULL,                             -- MaTaiKhoan
    NgayHetHanLuu DATE NULL,                            -- hạn xóa theo chính sách lưu
    NgayXoaVatLy  DATETIME2 NULL,
    CONSTRAINT CK_GiayTo_Loai CHECK (Loai IN ('CCCD_MatTruoc','CCCD_MatSau','ChanDung','Khac')),
    CONSTRAINT CK_GiayTo_TT   CHECK (TrangThai IN ('ChoDuyet','HopLe','KhongHopLe','ThayThe','DaXoa')),
    CONSTRAINT CK_GiayTo_Mime CHECK (Mime IN ('image/jpeg','image/png'))
);
CREATE UNIQUE INDEX UX_GiayTo_KhoaLuuTru ON HoSoGiayTo(KhoaLuuTru);
CREATE UNIQUE INDEX UX_GiayTo_Khach_Loai ON HoSoGiayTo(MaKhach, Loai) WHERE TrangThai IN ('ChoDuyet','HopLe');
CREATE INDEX IX_GiayTo_Sha256 ON HoSoGiayTo(Sha256);
CREATE INDEX IX_GiayTo_HetHan ON HoSoGiayTo(NgayHetHanLuu) WHERE NgayXoaVatLy IS NULL;
```
Không lưu tên file gốc của người dùng (tránh XSS qua tên file và lộ thông tin thiết bị).

### 6.5 `LichSuXacMinh` (audit, chỉ thêm)

```sql
CREATE TABLE LichSuXacMinh (
    MaLichSu      BIGINT IDENTITY(1,1) PRIMARY KEY,
    MaKhach       INT NOT NULL REFERENCES KhachThue(MaKhach),
    MaGiayTo      BIGINT NULL,
    HanhDong      VARCHAR(30) NOT NULL,     -- DangKy, NopHoSo, XacMinh, TuChoi, NopLai, XacMinhBanGoc, Khoa, MoKhoa,
                                            -- SuaDinhDanh, XemGiayTo, XemCCCDDayDu, TaiXuatKhaiBao, YeuCauXoa, AnDanh,
                                            -- XacMinhSDT, GopHoSoTrung, DatLaiMatKhau, DoiSDT, GiaiPhongSDT, XemQrRaw, QuetLaiDinhDanh, XoaCCCD, YeuCauThueLai,
                                            -- ThemNhomZalo, DatLaiNhomZalo
    TuTrangThai   VARCHAR(20) NULL,
    DenTrangThai  VARCHAR(20) NULL,
    LyDo          NVARCHAR(500) NULL,
    NguoiThucHien INT NULL,                 -- MaTaiKhoan; NULL = hệ thống hoặc chính khách chưa có tài khoản
    VaiTroNguoi   VARCHAR(10) NULL,
    IpGoc         VARCHAR(45) NULL,         -- từ CF-Connecting-IP đã xác thực (mục 8.2)
    UserAgent     NVARCHAR(300) NULL,
    ChiTiet       NVARCHAR(MAX) NULL,       -- JSON diff, số CCCD đã che
    ThoiDiem      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_LSXM_Khach ON LichSuXacMinh(MaKhach, ThoiDiem DESC);
CREATE INDEX IX_LSXM_NguoiXem ON LichSuXacMinh(NguoiThucHien, HanhDong, ThoiDiem DESC);
-- Chỉ INSERT: thu hồi UPDATE/DELETE của tài khoản ứng dụng trên bảng này (DENY UPDATE, DELETE).
```

### 6.6 `DongYXuLyDuLieu` (sự đồng ý)

```sql
CREATE TABLE DongYXuLyDuLieu (
    MaDongY         BIGINT IDENTITY(1,1) PRIMARY KEY,
    MaKhach         INT NOT NULL REFERENCES KhachThue(MaKhach),
    PhienBanChinhSach VARCHAR(20) NOT NULL,
    MucDich         VARCHAR(30) NOT NULL,    -- XacMinhDanhTinh (gồm giải mã QR, lưu chuỗi QR thô, xác minh SĐT qua Zalo/gọi điện),
                                             -- KhaiBaoCuTru, LuuAnhGiayTo (chỉ khi bật mô-đun giấy tờ), ThongBaoDichVu (tùy chọn)
    DongY           BIT NOT NULL,
    ThoiDiem        DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    IpGoc           VARCHAR(45) NULL,
    BamNoiDung      BINARY(32) NULL          -- SHA-256 của văn bản chính sách đã hiển thị
);
CREATE INDEX IX_DongY_Khach ON DongYXuLyDuLieu(MaKhach, MucDich, ThoiDiem DESC);
```
Đồng ý lưu **theo từng mục đích**, mỗi lần đổi/rút đồng ý là một dòng mới (không sửa dòng cũ).

### 6.7 Bảng hỗ trợ đăng ký và cột Zalo của tòa nhà

Không có bảng OTP. Hai bảng nhỏ phục vụ chống lạm dụng đăng ký, một bảng lịch sử chuỗi QR thô (chỉ-thêm, D20) và một cột cho tòa nhà:

```sql
CREATE TABLE PhienQuetCCCD (                -- chống dùng lại scanToken (mục 3.4)
    Jti           UNIQUEIDENTIFIER PRIMARY KEY,
    HetHan        DATETIME2 NOT NULL,
    DaDungLuc     DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE NhatKyDangKy (                 -- đếm lượt quét/đăng ký theo SĐT và IP, phục vụ phân tích lạm dụng
    MaNhatKy      BIGINT IDENTITY(1,1) PRIMARY KEY,
    Loai          VARCHAR(10) NOT NULL,     -- Quet, DangKy
    KetQua        VARCHAR(30) NOT NULL,     -- OK, QR_KHONG_THAY, QR_KHONG_PHAI_CCCD, QR_CCCD_KHONG_HOP_LE, CREATED, SDT_TON_TAI, BLOCKED...
    SDTHash       BINARY(32) NULL,          -- HMAC-SHA256(SĐT chuẩn hóa, pepper trong biến môi trường); không lưu SĐT thô
    IpGoc         VARCHAR(45) NULL,         -- từ CF-Connecting-IP đã xác thực (mục 8.2)
    ThoiDiem      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_NKDK_Sdt ON NhatKyDangKy(SDTHash, ThoiDiem) WHERE SDTHash IS NOT NULL;
CREATE INDEX IX_NKDK_Ip  ON NhatKyDangKy(IpGoc, Loai, ThoiDiem);

CREATE TABLE LichSuQuetCCCD (               -- CHỈ THÊM (D20); ngoại lệ duy nhất: sp_KhachThue_XoaCCCD đặt QrRaw = NULL (D21)
    MaQuet         BIGINT IDENTITY(1,1) PRIMARY KEY,
    MaKhach        INT NOT NULL,            -- tham chiếu mềm, CỐ Ý không có FOREIGN KEY: dọn bản nháp (sp_Job_DonBanNhap) xóa dòng KhachThue
                                            -- mà không được xóa hay bị chặn bởi dòng lịch sử; IDENTITY không tái sử dụng nên MaKhach vẫn duy nhất
    QrRaw          NVARCHAR(1000) NULL,     -- chuỗi QR thô: DỮ LIỆU CÁ NHÂN, không log, không trả cho khách; NULL chỉ sau khi khách tự xóa
    Jti            UNIQUEIDENTIFIER NOT NULL, -- jti của scanToken đã dùng cho lần ghi này
    NgayQuet       DATETIME2 NOT NULL,      -- thời điểm server giải mã (iat của scanToken)
    NgayDangKy     DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),  -- thời điểm đăng ký (hoặc xác nhận quét lại) được ghi nhận
    LoaiSuKien     VARCHAR(10) NOT NULL,    -- DangKy, QuetLai
    IpGoc          VARCHAR(45) NULL,        -- từ CF-Connecting-IP đã xác thực (mục 8.2)
    PhienBanParser VARCHAR(10) NULL,
    NgayXoaCCCD    DATETIME2 NULL,          -- dấu mốc khách tự xóa; NOT NULL khi và chỉ khi QrRaw IS NULL
    CONSTRAINT UQ_LSQuet_Jti  UNIQUE (Jti),
    CONSTRAINT CK_LSQuet_Loai CHECK (LoaiSuKien IN ('DangKy','QuetLai')),
    CONSTRAINT CK_LSQuet_Raw  CHECK ((QrRaw IS NOT NULL AND LEN(QrRaw) > 0 AND NgayXoaCCCD IS NULL)
                                  OR (QrRaw IS NULL AND NgayXoaCCCD IS NOT NULL))
);
CREATE INDEX IX_LSQuet_Khach ON LichSuQuetCCCD(MaKhach, MaQuet DESC);
-- Tài khoản ứng dụng không được sửa/xóa trực tiếp:
DENY UPDATE, DELETE ON LichSuQuetCCCD TO <vai_tro_ung_dung>;
GO
-- Chặn DELETE tuyệt đối (kể cả chủ sở hữu); chặn mọi UPDATE trừ đúng một thay đổi: QrRaw có giá trị -> NULL kèm NgayXoaCCCD
CREATE TRIGGER TR_LSQuet_KhongXoa ON LichSuQuetCCCD INSTEAD OF DELETE AS
BEGIN
    THROW 51001, N'LichSuQuetCCCD không cho phép xóa dòng.', 1;
END;
GO
CREATE TRIGGER TR_LSQuet_ChiXoaRaw ON LichSuQuetCCCD AFTER UPDATE AS
BEGIN
    IF EXISTS (SELECT 1 FROM inserted i JOIN deleted d ON d.MaQuet = i.MaQuet
               WHERE i.MaKhach <> d.MaKhach OR i.Jti <> d.Jti OR i.NgayQuet <> d.NgayQuet OR i.NgayDangKy <> d.NgayDangKy
                  OR i.LoaiSuKien <> d.LoaiSuKien OR ISNULL(i.IpGoc,'') <> ISNULL(d.IpGoc,'') OR ISNULL(i.PhienBanParser,'') <> ISNULL(d.PhienBanParser,'')
                  OR d.QrRaw IS NULL OR i.QrRaw IS NOT NULL OR i.NgayXoaCCCD IS NULL)
        THROW 51002, N'LichSuQuetCCCD chỉ cho phép đặt QrRaw = NULL (khách tự xóa).', 1;
END;
GO

ALTER TABLE ToaNha ADD LinkNhomZalo NVARCHAR(500) NULL;          -- tùy chọn (mục 5.8)
ALTER TABLE ToaNha ADD CONSTRAINT CK_ToaNha_LinkNhomZalo
    CHECK (LinkNhomZalo IS NULL OR LinkNhomZalo LIKE 'https://zalo.me/%');   -- định dạng link nhóm: Cần kiểm chứng
```
Quy tắc: tối đa 3 lượt đăng ký/SĐT/24 giờ (kiểm tra trong `sp_KhachThue_DangKy` qua `NhatKyDangKy`); `PhienQuetCCCD` và `NhatKyDangKy` bị `sp_Job_DonHetHan` xóa sau 24 giờ và 7 ngày. **`LichSuQuetCCCD` không bị job nào xóa.** Chỉ có ba SP chạm vào bảng này: `sp_LichSuQuetCCCD_Them` (INSERT, gọi từ `sp_KhachThue_DangKy` và `sp_KhachThue_QuetLaiDinhDanh`), `sp_LichSuQuetCCCD_ListByKhach` (đọc) và `sp_KhachThue_XoaCCCD` (ngoại lệ D21, chỉ đặt `QrRaw = NULL` và `NgayXoaCCCD`). Nhân viên và ứng dụng không có SP/endpoint sửa hay xóa. Chỉ ghi dòng khi đăng ký hoặc quét lại **được xác nhận** (một lần quét chưa dùng, hết hạn 20 phút, không được ghi). **Cách cho phép đúng một ngoại lệ (cần xác minh trên bản SQL Server đang dùng):** tài khoản ứng dụng bị `DENY UPDATE, DELETE`; `sp_KhachThue_XoaCCCD` khai báo `WITH EXECUTE AS OWNER` (chủ sở hữu là một người dùng riêng không có đăng nhập, chỉ được `UPDATE` ba bảng cần thiết) hoặc ký module bằng chứng chỉ, để SP có quyền mà người gọi thì không. Cần kiểm tra thực tế rằng `DENY` của người gọi không cản SP chạy dưới `EXECUTE AS OWNER`, rằng không phải bật `TRUSTWORTHY`, và rằng trigger `TR_LSQuet_ChiXoaRaw` vẫn kích hoạt và chấp nhận đúng thay đổi hợp lệ. Trigger là lớp chốt cuối: dù SP hay tài khoản chủ sở hữu bị lạm dụng, vẫn không sửa được gì ngoài đặt `QrRaw = NULL`. Hạn chế: `DENY` và trigger không ràng được `sysadmin`/`db_owner` (họ có thể tắt trigger), nên sao lưu và quyền quản trị DB phải được giữ chặt (mục 8.7). `ToaNha.LinkNhomZalo` là phần thay đổi duy nhất của bảng `ToaNha` (`Database/01_Tables.sql:18-31`, hiện chưa có cột liên quan), do bên xếp phòng/quản lý tòa nhập ở form tòa nhà (mục 9, item 21).

### 6.8 `KhaiBaoCuTru` (phục vụ khai báo lưu trú/tạm trú)

```sql
CREATE TABLE KhaiBaoCuTru (
    MaKhaiBao      INT IDENTITY(1,1) PRIMARY KEY,
    MaKhach        INT NOT NULL REFERENCES KhachThue(MaKhach),
    MaHopDong      INT NULL,                 -- khóa ngoại thêm sau khi bảng hợp đồng mới ổn định (bên xếp phòng)
    LoaiKhaiBao    VARCHAR(20) NOT NULL,     -- ThongBaoLuuTru, DangKyTamTru, KhongCan
    LyDo           VARCHAR(10) NOT NULL DEFAULT 'HocTap',
    NgayBatDau     DATE NOT NULL,
    NgayKetThuc    DATE NOT NULL,
    DiaChiLuuTru   NVARCHAR(500) NOT NULL,   -- snapshot
    HanKhai        DATETIME2 NULL,           -- 23:00 ngày bắt đầu hoặc 08:00 hôm sau; hoặc ngày nhắc gia hạn
    TrangThai      VARCHAR(15) NOT NULL DEFAULT 'CanKhai',  -- CanKhai, DaKhai, CanGiaHan, HetHan, Huy
    MaTiepNhan     NVARCHAR(50) NULL,
    NgayKhai       DATETIME2 NULL,
    NguoiKhai      INT NULL,
    MaDotXuat      INT NULL,
    GhiChu         NVARCHAR(500) NULL,
    NgayTao        DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_KB_Loai CHECK (LoaiKhaiBao IN ('ThongBaoLuuTru','DangKyTamTru','KhongCan')),
    CONSTRAINT CK_KB_TT   CHECK (TrangThai IN ('CanKhai','DaKhai','CanGiaHan','HetHan','Huy')),
    CONSTRAINT CK_KB_Ngay CHECK (NgayKetThuc >= NgayBatDau)
);
CREATE INDEX IX_KB_Han ON KhaiBaoCuTru(TrangThai, HanKhai);
CREATE TABLE XuatKhaiBao (MaDot INT IDENTITY(1,1) PRIMARY KEY, NguoiXuat INT NOT NULL, ThoiDiem DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(), SoBanGhi INT NOT NULL, BoLoc NVARCHAR(300) NULL);
```

### 6.9 `RefreshToken` (kèm cải tiến xác thực)

```sql
CREATE TABLE RefreshToken (
    MaToken     BIGINT IDENTITY(1,1) PRIMARY KEY,
    MaTaiKhoan  INT NOT NULL REFERENCES TaiKhoan(MaTaiKhoan),
    TokenHash   BINARY(32) NOT NULL UNIQUE,
    HetHan      DATETIME2 NOT NULL,
    ThuHoiLuc   DATETIME2 NULL,
    ThayBoi     BIGINT NULL,                -- token thay thế khi xoay vòng
    IpGoc       VARCHAR(45) NULL,
    NgayTao     DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
```
Refresh token xoay vòng mỗi lần dùng; dùng lại token đã xoay vòng là dấu hiệu bị đánh cắp, thu hồi cả chuỗi. Phần này thuộc cải tiến xác thực chung (ADM1-03), ghi ở đây vì luồng đăng ký phụ thuộc.

### 6.10 Danh sách Stored Procedure (chữ ký và mục đích)

**Đăng ký công khai và khách tự phục vụ (gọi từ KTX-NguoiDung)**

| SP | Chữ ký rút gọn | Mục đích |
|---|---|---|
| `sp_KhachThue_DangKy` | `(@Jti, @QrRaw, @SoCCCD, @SoCMNDCu, @HoTen, @NgaySinh, @GioiTinh, @DiaChiThuongTru, @NgayCapCCCD, @CanhBaoSoCCCD, @SDT, @Email, @LoaiKhach, @NoiHocLamViec, @MatKhauHash, @DongYJson, @SDTHash, @IpGoc)` → `CREATED / SDT_TON_TAI / PHIEN_DA_DUNG / BLOCKED` | Một transaction: ghi `jti` vào `PhienQuetCCCD` và một dòng `LichSuQuetCCCD` (`LoaiSuKien = 'DangKy'`) (trùng thì `PHIEN_DA_DUNG`), kiểm tra giới hạn theo `SDTHash`, kiểm tra SĐT chưa là tên đăng nhập hoạt động (khóa `UPDLOCK, HOLDLOCK`), tạo `KhachThue` `Nhap` (`NguonDinhDanh = 'QR'`, **không** kiểm tra trùng CCCD), tạo `TaiKhoan` `Tenant` (`TenDangNhap` = SĐT), bỏ email nếu trùng, ghi đồng ý và `NhatKyDangKy`. Mọi kết quả đều được service trả ra client như nhau (202). Định danh luôn lấy từ `scanToken`, không từ thân yêu cầu. |
| `sp_KhachThue_GetByTaiKhoan` | `(@MaTaiKhoan)` | Hồ sơ của chính mình (CCCD che), kèm mã đối chiếu SĐT nếu bật. |
| `sp_KhachThue_CapNhatLienHe` | `(@MaKhach, @Email)` | Chỉ sửa email. Đổi SĐT không tự phục vụ (xem `sp_KhachThue_DoiSDT`). |
| `sp_KhachThue_QuetLaiDinhDanh` | `(@MaKhach, @Jti, @QrRaw, @SoCCCD, @HoTen, @NgaySinh, ...)` | **Chỉ do chính khách** (tài khoản `Tenant` của hồ sơ đó) gọi, không có phiên bản nhân viên (D19): thay định danh bằng kết quả **quét lại** (cùng cơ chế `scanToken`, `jti` dùng một lần), ghi thêm một dòng `LichSuQuetCCCD` (`QuetLai`). Ở `Nhap`/`TuChoi` thay trực tiếp; từ `DaXacMinh` trở đi đưa hồ sơ về `ChoXacMinh` kèm diff để nhân viên duyệt (nhân viên chỉ duyệt, không quét); ở `DaTraPhong` chỉ khi thẻ hết hạn (mục 5.11). **Không có đường sửa tay** ở bất kỳ vai trò nào (đã chốt). |
| `sp_KhachThue_XoaCCCD` | `(@MaTaiKhoan, @IpGoc)` | **Khách tự xóa dữ liệu CCCD, tức thì (D21, mục 5.10).** `MaKhach` suy ra từ tài khoản (JWT), không có tham số `MaKhach`. `WITH EXECUTE AS OWNER`; một transaction: kiểm trạng thái và `fn_KhachDangRangBuocThue`, đặt NULL `QrRaw` mọi dòng `LichSuQuetCCCD`, ẩn danh `KhachThue`, xóa tài khoản, thu hồi token, ghi `LichSuXacMinh` (`XoaCCCD`, không có giá trị CCCD). Trả `OK` hoặc mã chặn (`HOP_DONG_HIEU_LUC`, `YEU_CAU_THUE_DANG_CHO`, `HOA_DON_CHUA_THANH_TOAN`, `SAI_TRANG_THAI`). Việc kiểm mật khẩu làm ở tầng ứng dụng trước khi gọi. |
| `sp_KhachThue_GuiYeuCauThueLai` | `(@MaTaiKhoan, @DongYJson, @IpGoc)` | Khách `DaTraPhong` gửi yêu cầu thuê bằng tài khoản sẵn có (mục 5.11): `DaTraPhong` → `ChoXacMinh`, `LanYeuCauThue + 1`, `MucXacMinh = 0`; giữ hoặc đặt lại `SDTDaXacMinh` theo hạn; chạy lại kiểm tra trùng CCCD. |
| `sp_KhachThue_SinhMaDoiChieu` | `(@MaKhach)` | Sinh/làm mới mã 6 số (CSPRNG), hết hạn 72 giờ, giới hạn số lần xin. Chỉ khi bật `Sdt:MaDoiChieu`. |
| `sp_TaiKhoan_DoiMatKhau` | `(@MaTaiKhoan, @MatKhauHashMoi)` | Khách tự đổi hoặc đổi bắt buộc sau mật khẩu tạm: xóa `BatBuocDoiMatKhau`, tăng `TokenVersion`, thu hồi refresh token. |
| `sp_HoSoGiayTo_Them` | `(@MaKhach, @Loai, @KhoaLuuTru, @KichThuoc, @Mime, @Rong, @Cao, @Sha256, @KeyId, @Nonce, @NguoiTai)` | Thêm tài liệu, đánh dấu bản cũ `ThayThe`, trả cờ trùng ảnh. (mô-đun giấy tờ, tắt mặc định) |
| `sp_HoSoGiayTo_ListByKhach` | `(@MaKhach)` | Danh sách metadata (không có đường dẫn). (mô-đun giấy tờ, tắt mặc định) |
| `sp_HoSoGiayTo_Xoa` | `(@MaKhach, @MaGiayTo)` | Chỉ ở `Nhap`/`TuChoi`. (mô-đun giấy tờ, tắt mặc định) |
| `sp_KhachThue_NopHoSo` | `(@MaKhach)` | Kiểm tra đồng ý hợp lệ (và đủ ảnh nếu bật mô-đun giấy tờ); tìm hồ sơ khác cùng `SoCCCD` (khác `Nhap`) và ghi `TrungVoiMaKhach` nếu có; sinh mã đối chiếu SĐT nếu bật; `Nhap/TuChoi` → `ChoXacMinh`; tăng `SoLanNopLai`. |
| `sp_KhachThue_RutHoSo` | `(@MaKhach)` | `ChoXacMinh` → `Nhap`. |
| `sp_YeuCauDuLieu_Tao` | `(@MaKhach, @Loai, @GhiChu)` | Yêu cầu truy cập/xóa/rút đồng ý, tạo việc cho nhân viên (bảng `YeuCauDuLieu` đơn giản, bổ sung khi triển khai). |

**Đăng nhập (KTX-Admin)**

| SP | Chữ ký rút gọn | Mục đích |
|---|---|---|
| `sp_TaiKhoan_GetForLogin` | `(@TenDangNhap)` | Lấy hash, vai trò, `TrangThai`, `NgayKhoa`, `SoLanDangNhapSai`, `TokenVersion`, `BatBuocDoiMatKhau`, `MatKhauTamHetHan`, `MaKhach`, `TrangThaiHoSo` (thay `SELECT *` ở `KTX-Admin/KTX-Admin/Controllers/AuthController.cs:36`). |
| `sp_TaiKhoan_GhiNhanDangNhap` | `(@MaTaiKhoan, @ThanhCong BIT, @IpGoc)` | Tăng/đặt lại `SoLanDangNhapSai`, đặt `NgayKhoa` theo bậc thang. |
| `sp_TaiKhoan_Create` | whitelist `@VaiTro IN ('Admin','Officer')` | Chỉ Admin dùng, thay endpoint `register`. |
| `sp_RefreshToken_Tao/Xoay/ThuHoi` | | Quản lý refresh token. |

**Nhân viên (KTX-Admin)**

| SP | Chữ ký rút gọn | Mục đích |
|---|---|---|
| `sp_KhachThue_GetQueue` | `(@TrangThai, @Keyword, @Page, @PageSize)` | Hàng chờ, CCCD che, badge "Trùng CCCD" và "SĐT chưa xác minh", phân trang. |
| `sp_KhachThue_GetById` | `(@MaKhach)` | Chi tiết (kèm cờ cảnh báo trùng ảnh/CCCD/SĐT). |
| `sp_KhachThue_TimTheoCCCD` | `(@SoCCCD)` | Tra cứu chính xác khi nhân viên xử lý hồ sơ trùng hoặc hỏi thăm; ghi nhật ký. |
| `sp_KhachThue_XacMinhSDT` | `(@MaKhach, @NguoiXacMinh, @Cach, @MaDoiChieu NULL, @GhiChu)` | Đặt `SDTDaXacMinh = 1` và ghi cách xác minh; với `ZaloMa` so sánh mã (hằng thời gian, sai 5 lần thì khóa mã). |
| `sp_KhachThue_XacMinh` | `(@MaKhach, @NguoiXacMinh, @GhiChu, @RowVer)` | `ChoXacMinh` → `DaXacMinh`, `MucXacMinh = 1`. **Từ chối** nếu `SDTDaXacMinh = 0` hoặc `TrungVoiMaKhach IS NOT NULL`. |
| `sp_KhachThue_TuChoi` | `(@MaKhach, @NguoiXacMinh, @LyDo, @ChoPhepNopLai, @RowVer)` | → `TuChoi`. |
| `sp_KhachThue_GopHoSoTrung` | `(@MaKhach, @MaHoSoTrung, @QuyetDinh, @NguoiThucHien, @LyDo)` | `QuyetDinh`: `GopVaoCu`, `TuChoiMoi`, `TuChoiCu` (Admin). Gỡ `TrungVoiMaKhach` hoặc vô hiệu hồ sơ tương ứng, ghi nhật ký cả hai hồ sơ. |
| `sp_KhachThue_XacMinhBanGoc` | `(@MaKhach, @NguoiXacMinh)` | `MucXacMinh = 2` (đối chiếu thẻ gốc). |
| `sp_TaiKhoan_DatLaiMatKhauTaiQuay` | `(@MaKhach NULL, @MaTaiKhoan NULL, @MatKhauTamHash, @HetHan, @NguoiThucHien, @IpGoc, @GhiChu)` | Đúng một trong `@MaKhach` (khách, Admin/Officer gọi) hoặc `@MaTaiKhoan` (nhân viên/Admin, chỉ Admin khác gọi). Đặt mật khẩu tạm, `BatBuocDoiMatKhau = 1`, `TokenVersion++`, thu hồi refresh token, xóa đếm sai, ghi `DatLaiMatKhau`. |
| `sp_KhachThue_DoiSDT` | `(@MaKhach, @SDTMoi, @NguoiThucHien, @LyDo)` | Đổi `KhachThue.SDT` và `TaiKhoan.TenDangNhap` trong một transaction (kiểm tra không trùng tên đăng nhập hoạt động), đặt `SDTDaXacMinh = 0`, `TokenVersion++`. |
| `sp_KhachThue_GiaiPhongSDT` | `(@MaKhach, @NguoiThucHien, @LyDo)` | Cho hồ sơ `Nhap`/bản nháp rác đang giữ SĐT của người khác: xóa tài khoản nháp và giải phóng SĐT (mục 8.8, R2). |
| `sp_KhachThue_Khoa/MoKhoa` | `(@MaKhach, @NguoiThucHien, @LyDo)` | Khóa/mở khóa, thu hồi token (`TokenVersion++`), lưu `TrangThaiTruocKhoa`. |
| `sp_KhachThue_AnDanh` | `(@MaKhach, @NguoiThucHien, @LyDo)` | Admin ẩn danh các trường trong `KhachThue` (khi hết nghĩa vụ giữ chứng từ). **Không** chạm `LichSuQuetCCCD`; chỉ khách tự xóa (`sp_KhachThue_XoaCCCD`) mới đặt NULL chuỗi thô (D20, D21, R4 ở mục 8.7). |
| `sp_LichSuQuetCCCD_Them` | `(@MaKhach, @Jti, @QrRaw, @NgayQuet, @LoaiSuKien, @IpGoc, @PhienBanParser)` | **Chỉ INSERT**, gọi nội bộ từ `sp_KhachThue_DangKy` và `sp_KhachThue_QuetLaiDinhDanh` trong cùng transaction. Không có SP sửa/xóa dùng cho nhân viên hay ứng dụng. |
| `sp_LichSuQuetCCCD_ListByKhach` | `(@MaKhach, @NguoiXem)` | Danh sách dòng lịch sử của một hồ sơ, mới nhất trước; ghi nhật ký `XemQrRaw`; lớp API che chuỗi thô với Officer. |
| `sp_GiayTo_LayChoNhanVien` | `(@MaKhach, @MaGiayTo, @NguoiXem)` | Trả metadata để API giải mã và stream; **ghi nhật ký xem** trong cùng SP. (mô-đun giấy tờ, tắt mặc định) |
| `sp_LichSuXacMinh_Ghi/GetByKhach` | | Audit. |
| `sp_KhachThue_DanhDauThemNhomZalo` | `(@MaKhach, @MaToaNha, @NguoiThucHien)` | Đặt `DaThemNhomZalo = 1` (chỉ khi `DangO`), ghi nhật ký. Không kiểm tra đồng ý (nhân viên tự xử lý ngoài hệ thống). |
| `sp_KhachThue_DatLaiNhomZalo` | `(@MaKhach, @NguoiThucHien, @LyDo)` | Đặt lại cờ khi khách chuyển tòa hoặc trả phòng. |
| `sp_ToaNha_CapNhatLinkZalo` | `(@MaToaNha, @LinkNhomZalo, @NguoiThucHien)` | Cập nhật link nhóm của tòa, kiểm tra định dạng. |
| `sp_KhaiBaoCuTru_Tao/List/DanhDauDaKhai/Export` | | Danh sách cần khai, xuất file, đánh dấu. |
| `sp_Job_DonBanNhap` | | Xóa hồ sơ `Nhap` quá 7 ngày và tài khoản nháp tương ứng (giải phóng SĐT); xóa cả ảnh nếu có mô-đun giấy tờ. **Không** động tới `LichSuQuetCCCD`. |
| `sp_Job_DonHetHan` | | Xóa `PhienQuetCCCD` quá 24 giờ, `NhatKyDangKy` quá 7 ngày, refresh token hết hạn quá 24 giờ. |
| `sp_Job_ApDungChinhSachLuu` | | Đánh dấu và xóa ảnh quá hạn lưu (xóa file do service xử lý). |

**Giao diện sang bên xếp phòng** (mục 10): `sp_KhachThue_ChuyenDangO`, `sp_KhachThue_ChuyenTraPhong`, `sp_KhaiBaoCuTru_TaoTuHopDong`, view `v_KhachChoXepPhong`, view/SP cho nhóm Zalo (mục 10.5).

**Thay đổi so với SP hiện có:** `sp_SinhVien_Create` (`Database/StoredProcedures/05_SP_SinhVien_TaiKhoan.sql:85-123`) bị loại bỏ (nhân viên không tạo khách hộ, D19); hồ sơ và tài khoản khách chỉ sinh ra từ `sp_KhachThue_DangKy`; không còn tạo tài khoản tự động với mật khẩu mặc định. Các SP khác dùng `MaSinhVien` đổi sang `MaKhach` (bên migrate xử lý).

---

## 7. API (bảng)

Tiền tố qua Gateway: `/auth/*` → KTX-Admin (`/api/auth/*`), `/admin/*` → KTX-Admin, `/user/*` → KTX-NguoiDung, theo `KTX-Gateway/KTX-Gateway/ocelot.json:2-24`. Cổng và hostname public chỉ có Gateway; hai service còn lại nghe `127.0.0.1` (mục 8.1).

### 7.1 Công khai (ẩn danh)

Tất cả phải qua Turnstile (trừ `config`), rate limit theo IP (đăng ký còn theo SĐT) và phản hồi **giống nhau** dù SĐT/CCCD tồn tại hay không (mục 8.8). Không có OTP; không có endpoint quên/đặt lại mật khẩu công khai (D13, D16).

| Method | Route qua gateway | Service | Vai trò | Mô tả |
|---|---|---|---|---|
| GET | `/user/api/public/config` | NguoiDung | Ẩn danh | Trả sitekey Turnstile, phiên bản chính sách, quy tắc mật khẩu, giới hạn ảnh quét, cờ `quetKhaDung` (kết quả kiểm tra `/readyz` của QR Server), SĐT/Zalo của quầy. |
| POST | `/user/api/public/registration/scan-cccd` | NguoiDung | Ẩn danh + Turnstile (`scan_cccd`, header `X-Turnstile-Token`) | **Thân là ảnh thô** (`Content-Type: image/jpeg` hoặc `image/png`, tối đa 6 MB; ảnh từ camera hoặc tải lên từ thư viện). Backend gọi QR Server, parse và kiểm tra chéo. 200: `{ truong: { soCccd, hoTen, ngaySinh, gioiTinh, diaChi, ngayCap }, canhBao[], scanToken, hetHanGiay }` (không trả chuỗi QR thô cho trình duyệt). Lỗi nghiệp vụ: `422 QR_KHONG_THAY / QR_KHONG_PHAI_CCCD / QR_CCCD_KHONG_HOP_LE / QR_DUOI_18`, `413/415 ANH_KHONG_HOP_LE`, `429`, `503 QUET_TAM_THOI_KHONG_KHA_DUNG / QUET_QUA_THOI_GIAN` (bảng ở mục 3.4). Không ghi ảnh ở bất kỳ đâu. |
| POST | `/user/api/public/registrations` | NguoiDung | Ẩn danh + `scanToken` + Turnstile (`register_submit`) | Thân JSON: `scanToken`, `sdt`, `email?`, `matKhau`, `loaiKhach`, `noiHocLamViec?`, `sinhVien?`, `dongY[]`. **Không có** trường định danh (từ chối nếu thừa trường). Tạo `KhachThue` (`Nhap`) + `TaiKhoan` (`Tenant`, `TenDangNhap` = SĐT) + ghi đồng ý. Luôn 202 (trừ lỗi dữ liệu đầu vào và `400 PHIEN_QUET_HET_HAN` khi token hết hạn/không hợp lệ/đã dùng). |
| POST | `/auth/login` | Admin | Ẩn danh + Turnstile | Đăng nhập mọi vai trò (`tenDangNhap` là SĐT với khách). Trả access token 15 phút, đặt cookie refresh, kèm cờ `mustChangePassword`. Có khóa tài khoản và rate limit. |
| POST | `/auth/refresh` | Admin | Cookie refresh | Xoay vòng refresh token. |
| POST | `/auth/logout` | Admin | Đã đăng nhập | Thu hồi refresh token. |
| POST | `/auth/change-password` | Admin | Đã đăng nhập (kể cả token phạm vi "đổi mật khẩu") | Đổi mật khẩu (sửa lỗi tên trường JSON, USR-01/USR-02), tăng `TokenVersion`, xóa `BatBuocDoiMatKhau`. |
| ~~POST~~ | ~~`/auth/register`~~ | Admin | | **Xóa** (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:114-139`). |
| ~~POST~~ | ~~`/user/api/public/registrations/otp`, `.../otp/verify`, `/accounts/activate`, `/password/forgot`, `/password/reset`~~ | | | **Không có** (bản đầu của tài liệu có, đã bỏ theo quyết định không OTP và đặt lại mật khẩu tại quầy). |

### 7.2 Khách thuê đã đăng nhập (`Tenant`, mọi trạng thái hồ sơ trừ `Khoa`)

Định danh luôn lấy từ token + DB, không nhận `MaKhach` từ client.

| Method | Route qua gateway | Service | Vai trò | Mô tả |
|---|---|---|---|---|
| GET | `/user/api/tenant/status` | NguoiDung | Tenant | Trạng thái hồ sơ, lý do từ chối, bước tiếp theo, tiến độ, mã đối chiếu SĐT (nếu bật), cờ "đã xác minh SĐT". |
| GET | `/user/api/tenant/profile` | NguoiDung | Tenant | Hồ sơ (CCCD che). |
| PUT | `/user/api/tenant/profile` | NguoiDung | Tenant | Chỉ sửa email, nơi học/làm việc, thông tin sinh viên. **Không** có đường sửa tay định danh hay SĐT. |
| POST | `/user/api/tenant/profile/rescan-identity` | NguoiDung | Tenant (`Nhap`, `TuChoi`) | Quét lại CCCD (thân ảnh thô, cùng cơ chế `scan-cccd`, giới hạn riêng) để thay định danh; trả `scanToken`, xác nhận bằng `PUT` kèm token; mỗi lần xác nhận ghi thêm một dòng `LichSuQuetCCCD` (`QuetLai`). Từ `DaXacMinh` trở đi hồ sơ về `ChoXacMinh` chờ nhân viên duyệt diff; ở `DaTraPhong` chỉ cho khi thẻ hết hạn (mục 5.11). |
| GET | `/user/api/tenant/profile/delete-identity/eligibility` | NguoiDung | Tenant | Trả `choPhep` và mã lý do chặn (`HOP_DONG_HIEU_LUC`, `YEU_CAU_THUE_DANG_CHO`, `HOA_DON_CHUA_THANH_TOAN`, `SAI_TRANG_THAI`) để FE hiện hoặc khóa nút xóa. `no-store`. |
| POST | `/user/api/tenant/profile/delete-identity` | NguoiDung | Tenant | **Khách tự xóa dữ liệu CCCD, tức thì, đồng nghĩa xóa tài khoản (D21, mục 5.10).** Body `{ "matKhau": "...", "xacNhanKhongHoanTac": true }`. **`MaKhach` lấy từ JWT, không nhận từ body/URL.** Sai mật khẩu tính vào bộ đếm khóa; 3 lần/giờ. 200 kèm tên nhóm trường đã xóa (không kèm giá trị); 409 kèm mã chặn. `no-store`. |
| POST | `/user/api/tenant/profile/reapply` | NguoiDung | Tenant (`DaTraPhong`) | Gửi yêu cầu thuê bằng tài khoản sẵn có (D22, mục 5.11). Body `{ "dongY": [...] }`; không có trường định danh. 409 `CAN_QUET_LAI` nếu thẻ đã hết hạn (khuyến nghị, Q24). 3 lần/24 giờ. |
| POST | `/user/api/tenant/documents` | NguoiDung | Tenant (`Nhap`, `TuChoi`) | Tải một ảnh (multipart, trường `loai`). Giới hạn kích thước và tốc độ. **Chỉ khi bật mô-đun giấy tờ (tắt mặc định).** |
| GET | `/user/api/tenant/documents` | NguoiDung | Tenant | Danh sách tài liệu của mình (metadata). **Chỉ khi bật mô-đun giấy tờ (tắt mặc định).** |
| GET | `/user/api/tenant/documents/{id}/content` | NguoiDung | Tenant (chính chủ, `Nhap`/`TuChoi`) | Xem lại ảnh mình tải (thumbnail), `Cache-Control: no-store`. **Chỉ khi bật mô-đun giấy tờ (tắt mặc định).** |
| DELETE | `/user/api/tenant/documents/{id}` | NguoiDung | Tenant (`Nhap`/`TuChoi`) | Xóa ảnh. **Chỉ khi bật mô-đun giấy tờ (tắt mặc định).** |
| POST | `/user/api/tenant/profile/submit` | NguoiDung | Tenant | Nộp hồ sơ. |
| POST | `/user/api/tenant/profile/withdraw` | NguoiDung | Tenant | Rút hồ sơ khi đang chờ. |
| POST | `/user/api/tenant/data-requests` | NguoiDung | Tenant | Yêu cầu truy cập/xóa dữ liệu, rút đồng ý. |
| POST | `/user/api/tenant/consents` | NguoiDung | Tenant | Ghi thay đổi đồng ý theo mục đích. |

Các endpoint hiện có `/user/api/*` (hóa đơn, phòng, hợp đồng...) giữ nguyên nhưng đổi vai trò `Student` → `Tenant` và thêm điều kiện `TrangThaiHoSo` phù hợp (bên tác động mã nguồn xử lý).

### 7.3 Nhân viên (`Admin`, `Officer`)

| Method | Route qua gateway | Service | Vai trò | Mô tả |
|---|---|---|---|---|
| GET | `/admin/api/customers` | Admin | Admin, Officer | Danh sách/hàng chờ (`status`, `q`, `page`), CCCD che. |
| GET | `/admin/api/customers/lookup?cccd=` | Admin | Admin, Officer | Tra cứu chính xác theo CCCD; ghi nhật ký. |
| GET | `/admin/api/customers/{id}` | Admin | Admin, Officer | Chi tiết; `?reveal=true` hiện CCCD đầy đủ và ghi nhật ký. |
| GET | `/admin/api/customers/{id}/documents` | Admin | Admin, Officer | Metadata tài liệu. **Chỉ khi bật mô-đun giấy tờ (tắt mặc định).** |
| GET | `/admin/api/customers/{id}/documents/{docId}/content` | Admin | Admin, Officer | Giải mã và stream ảnh. Ghi nhật ký mỗi lần. `no-store`, `nosniff`. **Chỉ khi bật mô-đun giấy tờ (tắt mặc định).** |
| POST | `/admin/api/customers/{id}/verify` | Admin | Admin, Officer | Xác minh mức 1. Body có `rowVersion`. |
| POST | `/admin/api/customers/{id}/reject` | Admin | Admin, Officer | Từ chối, `lyDo`, `choPhepNopLai`. |
| POST | `/admin/api/customers/{id}/verify-original` | Admin | Admin, Officer | Xác minh thẻ gốc mức 2. |
| ~~POST~~ | ~~`/admin/api/customers/scan-cccd`~~, ~~`POST /admin/api/customers`~~, ~~`/admin/api/customers/{id}/rescan-identity`~~, ~~`/admin/api/customers/{id}/account`~~ | | | **Không có** (quyết định D19): nhân viên không quét, không tải ảnh QR, không tạo hồ sơ/tài khoản khách và không quét lại hộ. Cũng không có endpoint nhân viên xóa CCCD hộ khách (D21). Khách tự dùng các endpoint ở 7.1 và 7.2. |
| GET | `/admin/api/customers/{id}/qr-history` | Admin | Admin (Officer: chỉ bản che) | **Danh sách** chuỗi QR thô đã lưu của hồ sơ (bảng `LichSuQuetCCCD`, mục 6.7), kèm `NgayQuet`, `NgayDangKy`, `LoaiSuKien`, `NgayXoaCCCD` (dòng đã xóa hiện `QrRaw = null`). Admin xem đầy đủ sau khi bấm "hiện", ghi nhật ký `XemQrRaw`; Officer chỉ thấy bản che. Chỉ đọc: không có `PUT`/`DELETE`. |
| POST | `/admin/api/customers/{id}/phone-check` | Admin | Admin, Officer | Xác nhận SĐT: `cach` = `ZaloTraCuu`, `ZaloMa` (kèm `maDoiChieu`), `GoiDien`, `TaiQuay`; ghi nhật ký. Điều kiện để `verify`. |
| POST | `/admin/api/customers/{id}/resolve-duplicate` | Admin | Admin, Officer (`TuChoiCu`: Admin) | Giải quyết hồ sơ trùng CCCD: `GopVaoCu`, `TuChoiMoi`, `TuChoiCu`. |
| POST | `/admin/api/customers/{id}/documents` | Admin | Admin, Officer | Nhân viên tải ảnh giấy tờ (không phải ảnh QR đăng ký, D19) tại quầy. **Chỉ khi bật mô-đun giấy tờ (tắt mặc định).** |
| POST | `/admin/api/customers/{id}/reset-password` | Admin | Admin, Officer | Đặt lại mật khẩu tại quầy sau khi đối chiếu thẻ gốc (body: `daDoiChieuTheGoc: true` bắt buộc, `ghiChu`). Trả mật khẩu tạm một lần; ghi nhật ký `DatLaiMatKhau`; thu hồi token. |
| PUT | `/admin/api/customers/{id}/phone` | Admin | Admin, Officer | Đổi SĐT (cập nhật cả tên đăng nhập, đặt lại xác minh SĐT). |
| POST | `/admin/api/customers/{id}/release-phone` | Admin | Admin, Officer | Giải phóng SĐT đang bị bản nháp rác giữ (mục 8.8, R2). |
| POST / DELETE | `/admin/api/customers/{id}/zalo-group` | Admin | Admin, Officer | Đánh dấu "đã thêm vào nhóm Zalo tòa nhà" / đặt lại cờ (mục 5.8, 10.5). Việc thêm thật do nhân viên tự làm ngoài hệ thống. |
| POST | `/admin/api/customers/{id}/lock` / `unlock` | Admin | Admin | Khóa/mở khóa. |
| GET | `/admin/api/customers/{id}/history` | Admin | Admin, Officer | Lịch sử xác minh/nhật ký. |
| DELETE | `/admin/api/customers/{id}` | Admin | Admin | Ẩn danh theo yêu cầu xóa. |
| GET | `/admin/api/residence-declarations` | Admin | Admin, Officer | Danh sách cần khai, lọc theo hạn/trạng thái. |
| POST | `/admin/api/residence-declarations/export` | Admin | Admin, Officer | Xuất XLSX/CSV, ghi `XuatKhaiBao`. |
| POST | `/admin/api/residence-declarations/{id}/mark-filed` | Admin | Admin, Officer | Đánh dấu đã khai, nhập mã tiếp nhận. |
| GET | `/admin/api/audit/document-access` | Admin | Admin | Nhật ký xem giấy tờ, bất thường. |
| POST | `/admin/api/users` | Admin | Admin | Tạo tài khoản nhân viên (`Officer`/`Admin`), mật khẩu tạm + buộc đổi. Thay `register`. |
| POST | `/admin/api/users/{id}/reset-password` | Admin | Admin (không tự đặt cho mình) | Đặt lại mật khẩu nhân viên/Admin khác, cùng cơ chế mật khẩu tạm. |
| PUT | `/admin/api/buildings/{id}/zalo-group-link` | Admin | Admin | Cập nhật `ToaNha.LinkNhomZalo` (thuộc controller `ToaNha` hiện có). |

Ghi chú: endpoint quản trị `/admin/api/students/*` cũ chuyển thành `customers` hoặc được thay thế (bên tác động mã nguồn quyết định chi tiết).

### 7.4 Gateway, tunnel và route

- Thay ba route catch-all bằng danh sách **whitelist**: `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/change-password`; `/user/api/public/*`; `/user/api/tenant/*` và các nhóm `/user/api/...` hiện có; `/admin/api/*`. Không chuyển `swagger`, `/api/home`, `/api/auth/register`.
- Cấu hình xác thực ở Gateway (`AuthenticationOptions` theo route) cho `/user/api/tenant/*` và `/admin/*`; route công khai khai báo riêng. Giữ `[Authorize]` ở downstream (nhiều lớp).
- Truyền IP thật xuống dịch vụ phía sau bằng `UpstreamHeaderTransform` của Ocelot, ví dụ `"X-Forwarded-For": "{RemoteIpAddress}"`, trong đó `{RemoteIpAddress}` lấy từ `HttpContext.Connection.RemoteIpAddress` (sau khi Gateway đã áp `UseForwardedHeaders`). Nguồn: [Ocelot - Headers Transformation](https://ocelot.readthedocs.io/en/latest/features/headerstransformation.html). Tính năng chỉ áp dụng cho static route (không dùng với dynamic/aggregate route).
- Giới hạn kích thước request ở Gateway và service (ví dụ 8 MB cho route upload, **6 MB cho `scan-cccd`**, 64 KB cho route khác) bằng `[RequestSizeLimit]`/`MaxRequestBodySize` của Kestrel. Route `scan-cccd` nhận thân nhị phân thô; **Cần kiểm chứng** Ocelot chuyển tiếp thân ảnh không đổi và không đệm ra đĩa.
- **QR Server không có route nào** ở Gateway hay trong ingress của tunnel: chỉ KTX-NguoiDung (và KTX-Admin ở quầy) gọi `http://127.0.0.1:3717` (mục 8.12).
- Hai hostname khuyến nghị: `ktx.<miền>` cho khách, `nv.<miền>` cho nhân viên. Gateway chỉ phục vụ nhóm `/admin/*` trên hostname nhân viên (Ocelot có `UpstreamHost` cho route, **Cần kiểm chứng** với phiên bản Ocelot 18.0.0 đang dùng); lợi ích là áp Cloudflare Access gọn trên cả hostname.
- Frontend (React tĩnh) phục vụ cùng hostname với API để cùng origin; khi đó bỏ `AllowAnyOrigin`. Cách phục vụ file tĩnh (Gateway, Caddy/nginx hay Cloudflare Pages) là câu hỏi Q11.

---

## 8. Bảo mật & tuân thủ

### 8.1 Kiến trúc mạng với Cloudflare Tunnel

```mermaid
flowchart LR
    U[Khách / Nhân viên] -->|HTTPS| E[Cloudflare edge: WAF, Rate Limiting, Turnstile, Access]
    E -->|kết nối đi ra do cloudflared mở| T[cloudflared trên máy chủ]
    T -->|HTTP loopback| G[KTX-Gateway 127.0.0.1:8000]
    G --> A[KTX-Admin 127.0.0.1:8001]
    G --> N[KTX-NguoiDung 127.0.0.1:8002]
    A --> S[(SQL Server, không mở ra mạng)]
    N --> S
    N --> F[(Kho ảnh mã hóa ngoài webroot, chỉ khi bật mô-đun giấy tờ)]
    A --> F
    N -->|"X-API-Key, ảnh thô"| Q[QR Server 127.0.0.1:3717]
```

- `cloudflared` chỉ tạo kết nối **đi ra**; có thể chặn mọi lưu lượng vào máy chủ, nên origin chỉ truy cập được qua Cloudflare. Nguồn: [Cloudflare Tunnel - tổng quan](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/). Authenticated Origin Pulls không áp dụng cho hostname qua Tunnel vì origin không có listener inbound (cùng trang).
- Quy tắc triển khai bắt buộc:
  1. Ingress của tunnel trỏ **một** đích: Gateway `http://127.0.0.1:8000`. KTX-Admin (8001), KTX-NguoiDung (8002), QR Server (3717), SQL Server (1433) **không** có route trong tunnel; tường lửa Windows chặn inbound các cổng này từ mọi nguồn trừ loopback. Cấu hình Kestrel `ASPNETCORE_URLS=http://127.0.0.1:<cổng>` rõ ràng ở môi trường production (`launchSettings.json` hiện chỉ dùng cho development).
  2. Token của tunnel (`cloudflared`) có giá trị như chìa khóa vào hệ thống: lưu trong biến môi trường/tài khoản dịch vụ, chạy `cloudflared` như service Windows với tài khoản ít quyền, không commit vào repo.
  3. Bật xác thực hai bước cho tài khoản Cloudflare và giới hạn người có quyền sửa tunnel/WAF/Access (chiếm tài khoản Cloudflare tương đương chiếm đường vào của hệ thống).
  4. Mọi cấu hình như CORS, `AllowedHosts: "*"` (GW-10), swagger ở production cần siết lại (xem audit 04).
- Vì Cloudflare kết thúc TLS, Cloudflare thấy được nội dung các request (kể cả ảnh CCCD khi tải lên). Đây là điểm cần đưa vào đánh giá tuân thủ (mục 8.7, đặc biệt chuyển dữ liệu ra nước ngoài).
- Phản hồi chứa dữ liệu cá nhân/ảnh phải đặt `Cache-Control: no-store`; tạo Cache Rule bypass cho `/user/api`, `/auth`, `/admin/api`. **Cần kiểm chứng** hành vi cache mặc định của Cloudflare với phản hồi động (tôi chưa đọc tài liệu cache).

### 8.2 IP thật của client (`CF-Connecting-IP`)

Cloudflare cung cấp IP client trong `CF-Connecting-IP` (và `X-Forwarded-For`; Cloudflare khuyên dùng `CF-Connecting-IP` vì chỉ chứa một IP, định dạng nhất quán). Tài liệu cảnh báo: header IP của client **không phải thông tin xác thực**; trước khi dùng chúng để chặn hoặc giới hạn tốc độ, phải xác thực kết nối từ Cloudflare tới origin, bằng mTLS (Authenticated Origin Pulls) hoặc **Cloudflare Tunnel và chặn truy cập công khai trực tiếp vào origin**. Nguồn: [Cloudflare - HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/).

Hệ quả thiết kế:
- Chỉ **Gateway** đọc `CF-Connecting-IP`, và chỉ khi kết nối đến từ loopback (tức từ `cloudflared`). Với ASP.NET Core dùng Forwarded Headers Middleware: đặt `ForwardedHeaders = XForwardedFor`, `ForwardedForHeaderName = "CF-Connecting-IP"`, `KnownProxies = { 127.0.0.1, ::1 }`, `ForwardLimit = 1`; mặc định middleware chỉ tin loopback và phải chạy trước các middleware khác (đặc biệt trước rate limiter, log, HSTS). Nguồn: [Microsoft Learn - Configure ASP.NET Core to work with proxy servers](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer?view=aspnetcore-8.0) (tài liệu nêu rõ có thể đổi tên header bằng `ForwardedForHeaderName` và nhắc "Only allow trusted proxies and networks to forward headers").
- Gateway chuyển IP đã xác thực xuống Admin/NguoiDung bằng `X-Forwarded-For` (mục 7.4); hai service này chỉ tin header khi kết nối đến từ loopback (Gateway), giống nhau về cấu hình.
- Ở môi trường dev/staging không có tunnel: tắt tùy chọn `Cloudflare:TrustCfConnectingIp` (mặc định tắt), dùng IP socket. Nếu bật nhầm khi origin có thể bị truy cập trực tiếp, kẻ tấn công giả header để né rate limit và khóa tài khoản, hoặc ghi sai IP vào nhật ký.
- IPv6: gom khóa rate limit theo prefix `/64` để kẻ tấn công không né bằng cách đổi địa chỉ trong cùng một dải.
- Cloudflare Tunnel có thêm `CF-Connecting-IP` vào request tới origin hay không: trang tài liệu tôi đọc **không nói rõ**; **Cần kiểm chứng** bằng cách ghi log header trên staging trước khi dựa vào nó. Nếu không có, dùng `X-Forwarded-For` hoặc cấu hình thêm.
- Các nơi dùng IP thật: khóa tài khoản và rate limit (8.4), cột `IpGoc` ở `LichSuXacMinh`/`NhatKyDangKy`/`DongYXuLyDuLieu`, truyền `remoteip` cho Turnstile.

### 8.3 Cloudflare Turnstile (CAPTCHA)

Áp dụng cho: quét CCCD, đăng ký, đăng nhập. Không áp dụng cho các endpoint đã có token đăng nhập (ngoại lệ: `rescan-identity` dùng rate limit riêng).

Phía client: nhúng `https://challenges.cloudflare.com/turnstile/v0/api.js` (không proxy/cache file này), dùng explicit rendering (`turnstile.render`, `turnstile.reset` khi hết hạn); nếu widget nằm trong `<form>` thì trường ẩn `cf-turnstile-response` chứa token; token hết hạn sau 300 giây và dùng một lần. Nguồn: [Turnstile - client-side rendering](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/).

Phía server (**bắt buộc**, tài liệu nói rõ xác minh phía server là bắt buộc): gọi `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` với `secret`, `response`, tùy chọn `remoteip` và `idempotency_key`; đọc `success`, `hostname`, `action`, `error-codes`. Token trùng/hết hạn trả `timeout-or-duplicate`; việc phát hiện trùng nhất quán sau một khoảng trễ nên không thể coi là chặn tuyệt đối; nên đối chiếu `hostname` và `action`. Nguồn: [Turnstile - server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).

Quy tắc triển khai:
- Secret key chỉ ở biến môi trường server, không bao giờ xuống client.
- Mỗi hành động có `action` riêng (`scan_cccd`, `register_submit`, `login`) và server so khớp. Token dùng một lần: quét và đăng ký mỗi bước cần một token mới (FE gọi `turnstile.reset` sau mỗi lần gửi).
- Server so khớp `hostname` với hostname của mình.
- Lỗi mạng khi gọi `siteverify`: **fail-closed** cho quét CCCD và đăng ký; cho đăng nhập có thể fail-open có kiểm soát (Q12) để sự cố Cloudflare không khóa nhân viên ra khỏi hệ thống, nhưng khi đó áp rate limit nghiêm hơn.
- Vì **không có OTP**, Turnstile + rate limit + nhân viên xác minh là toàn bộ lớp chống bot và lạm dụng của đăng ký. Turnstile không thay thế khóa tài khoản hay rate limit; bản nháp rác bị dọn sau 7 ngày và không vào hàng chờ khi chưa nộp hồ sơ.
- Dùng sitekey/secret thử nghiệm của Cloudflare cho môi trường dev ([trang Testing](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)); trang tôi đọc không liệt kê giá trị.
- Cần cập nhật Content-Security-Policy cho phép script và frame từ `challenges.cloudflare.com` (**Cần kiểm chứng** danh sách nguồn đầy đủ theo tài liệu Turnstile về CSP).

### 8.4 Giới hạn tốc độ và khóa tài khoản (nhiều lớp)

**Lớp 1: Cloudflare WAF Rate Limiting Rules.** Đặt tại edge, chặn trước khi tới máy chủ. Gói Free: tối đa 1 rule, khoảng đếm chỉ 10 giây, thời gian chặn chỉ 10 giây, đếm theo IP, biểu thức chỉ dùng được `Path` và `Verified Bot`; gói Pro 2 rule, đếm tối đa 1 phút, chặn tối đa 1 giờ; gói Business 5 rule. Bộ đếm có thể trễ vài giây nên một số request vượt ngưỡng vẫn tới origin. Nguồn: [Cloudflare - Rate limiting rules](https://developers.cloudflare.com/waf/rate-limiting-rules/). Với gói Free nên dùng **một rule** bao các đường dẫn công khai (ví dụ path bắt đầu bằng `/user/api/public` và `/auth/`) làm lưới thô chống lũ; kiểm soát tinh vi để ở lớp 2.

**Lớp 2: ASP.NET Core Rate Limiting middleware ở Gateway** (`Microsoft.AspNetCore.RateLimiting`, có sẵn từ .NET 7). Bộ đếm nằm trong bộ nhớ từng instance (đủ cho một instance); phân vùng theo IP đã xác thực (không phân vùng theo giá trị người dùng nhập tùy ý vì có thể gây cạn bộ nhớ; tài liệu cảnh báo). Có thể đặt limiter toàn cục phân vùng theo đường dẫn. Nguồn: [Microsoft Learn - Rate limiting middleware](https://learn.microsoft.com/en-us/aspnet/core/performance/rate-limit?view=aspnetcore-8.0).

| Nhóm | Khóa phân vùng | Ngưỡng đề xuất | Ghi chú |
|---|---|---|---|
| Quét CCCD | IP (/64 với IPv6) | 10 / 10 phút và 40 / giờ | Thêm: tối đa 2 yêu cầu quét **đồng thời** toàn hệ thống (máy 1 lõi), 60 yêu cầu/phút toàn cục (thấp hơn xô 120/phút của API key ở QR Server, mục 8.12), 5 lần quét thất bại/IP/30 phút thì khóa quét 30 phút. |
| Quét lại CCCD (đã đăng nhập) | Tài khoản | 5 / giờ | |
| Xóa dữ liệu CCCD | Tài khoản | 3 / giờ (sai mật khẩu tính vào bộ đếm khóa đăng nhập) | Chống kẻ chiếm phiên thử mật khẩu để xóa. |
| Gửi yêu cầu thuê lại | Tài khoản | 3 / 24 giờ | |
| Tạo hồ sơ (đăng ký) | IP | 5 / giờ | Thêm trong SP: 3 lượt đăng ký/SĐT/24 giờ (`NhatKyDangKy`, băm SĐT). Không phân vùng limiter bộ nhớ theo SĐT (tài liệu Microsoft cảnh báo cạn bộ nhớ với khóa do người dùng nhập). |
| Đăng nhập | IP | 10 / 5 phút | Cộng khóa theo tài khoản (dưới). |
| Đặt lại mật khẩu tại quầy | Tài khoản nhân viên | 20 / giờ và cảnh báo khi vượt | Phát hiện lạm quyền; nhiều lần cho một hồ sơ trong ngày cũng cảnh báo. |
| Upload | Tài khoản | 20 / giờ, 5 ảnh/hồ sơ | |
| Nhân viên xem ảnh | Tài khoản | 200 / giờ và cảnh báo khi vượt | Phát hiện duyệt hàng loạt. |
| Toàn cục còn lại | IP | 120 / phút | |

Phản hồi khi vượt: `429` kèm `Retry-After`, thân JSON chung, không nêu lý do chi tiết.

**Lớp 3: khóa theo tài khoản** (dùng `SoLanDangNhapSai`, `NgayKhoa` đã có trong `TaiKhoan`, hiện bị bỏ qua - ADM1-03):
- Sai mật khẩu 5 lần liên tiếp → khóa 15 phút; lần khóa kế 1 giờ; tối đa 24 giờ. Đăng nhập đúng thì đặt lại bộ đếm. Nhân viên/Admin: ngưỡng 3 lần.
- Khi tài khoản không tồn tại, vẫn thực hiện một phép băm giả để thời gian phản hồi không lộ sự tồn tại tài khoản (ADM1-36).
- Khóa theo tài khoản **không** dùng để từ chối người dùng hợp lệ lâu dài: kết hợp Turnstile (hiện widget sau 3 lần sai) để kẻ tấn công không dễ khóa tài khoản của người khác (khóa tài khoản là vector từ chối dịch vụ).
- Không gửi email/SMS khi khóa hoặc đăng nhập lạ (không có kênh đã xác thực). Thay vào đó trang khách hiển thị "đăng nhập gần nhất" (`LanDangNhapCuoi`, `IpDangNhapCuoi` rút gọn) để khách tự phát hiện bất thường.

### 8.5 Cloudflare Access cho khu vực nhân viên (tùy chọn)

Cloudflare Access đặt cổng xác thực (email/IdP, MFA) **trước** ứng dụng, độc lập với JWT của ứng dụng. Chính sách có hành động Allow/Block/Bypass/Service Auth; Access mặc định từ chối nên ai không khớp Allow đều bị chặn; chính sách có thể dựa trên email, email theo miền, IdP, quốc gia, dải IP. Cảnh báo cấu hình: quy tắc "Everyone" hoặc phương thức "One-time PIN" trong chính sách Allow sẽ cho **bất kỳ ai** vào; `Bypass` tắt kiểm soát và không ghi log. Nguồn: [Cloudflare Access policies](https://developers.cloudflare.com/cloudflare-one/policies/access/).

Nếu bật, origin **phải kiểm tra JWT của Access** trong header `Cf-Access-Jwt-Assertion` (chữ ký RS256 bằng khóa công khai lấy từ `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, kiểm tra `iss`, `aud` = AUD tag của ứng dụng, `exp`, `nbf`; không hard-code khóa; so khớp `kid` với `public_certs`; từ chối khi thiếu token hoặc cấu hình). Nguồn: [Cloudflare - Validate JWTs](https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/). Tuy origin đã chỉ truy cập qua tunnel, kiểm tra JWT bảo vệ khỏi cấu hình sai (ví dụ route nhân viên bị lộ ngoài Access).

| | Ưu điểm | Nhược điểm |
|---|---|---|
| Bật Access cho hostname/đường dẫn nhân viên | Lớp xác thực thứ hai có MFA, giảm hẳn rủi ro lộ mật khẩu nhân viên; chặn bot/quét trước khi tới ứng dụng; có thể giới hạn theo email/quốc gia/IP; nhật ký truy cập tập trung. Phù hợp với việc khu này xem được ảnh CCCD. | Nhân viên đăng nhập hai lần; phụ thuộc Cloudflare (sự cố Access = nhân viên không vào được); gọi API từ SPA có thể gặp chuyển hướng đăng nhập khi phiên Access hết hạn (lỗi giống CORS), cần xử lý ở FE; cần quản lý danh sách người dùng Access; hạn mức gói miễn phí theo số người dùng: **Cần kiểm chứng** (trang tôi đọc không nêu). Phải tách đường dẫn/hostname nhân viên để Access không chắn trang đăng ký công khai. |
| Không bật | Đơn giản, ít phụ thuộc. | Toàn bộ bảo vệ khu nhân viên dựa vào mật khẩu + JWT + khóa tài khoản của ứng dụng. |

**Khuyến nghị:** bật cho hostname nhân viên (`nv.<miền>`) khi cho phép nhân viên truy cập từ Internet; nếu số nhân viên ít, dùng danh sách email cụ thể hoặc IdP có MFA, **không** dùng "One-time PIN cho mọi email". Không bắt buộc cho phiên bản 1; chủ dự án quyết (Q12).

### 8.6 Upload ảnh giấy tờ an toàn (chỉ khi bật mô-đun giấy tờ)

> **Đã chốt:** mặc định hệ thống không lưu ảnh QR/CCCD và không có upload ảnh giấy tờ (mục 3.4, 6.4). Mục này chỉ áp dụng nếu bật mô-đun giấy tờ (Q16). Ảnh gửi tới `scan-cccd` không thuộc mục này vì không được lưu.

OWASP nhấn mạnh phòng thủ nhiều lớp: allowlist phần mở rộng, không tin `Content-Type` do client gửi, kiểm tra chữ ký file (magic bytes) kết hợp, đổi tên bằng chuỗi do ứng dụng sinh, ưu tiên lưu ở server khác hoặc ngoài webroot, chỉ người dùng đã xác thực mới upload, giới hạn kích thước, với ảnh thì decode rồi re-encode và xóa metadata, chạy antivirus nếu có, bảo vệ chức năng upload khỏi CSRF. Nguồn: [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

| Biện pháp | Chi tiết áp dụng |
|---|---|
| Xác thực trước khi upload | Upload chỉ có ở endpoint `tenant/documents` (cần `Tenant` đã đăng nhập) và `customers/{id}/documents` (nhân viên). Không có endpoint upload ẩn danh. Ảnh gửi tới `scan-cccd` (ẩn danh) **không phải upload lưu trữ**: chỉ nằm trong RAM trong lúc giải mã rồi bị bỏ (mục 3.4, 8.12). |
| Loại tệp | Chỉ JPEG và PNG. Kiểm tra magic bytes (`FF D8 FF` cho JPEG; `89 50 4E 47 0D 0A 1A 0A` cho PNG), phần mở rộng và `Content-Type` phải khớp nhau; từ chối nếu không khớp. HEIC (iPhone) cần chuyển phía client hoặc từ chối: **Cần kiểm chứng** hành vi `<input capture>` trên iOS. |
| Kích thước | Tối đa 5 MB/ảnh, tối đa 8 MB/request; tối đa 3 ảnh bắt buộc + 2 tùy chọn/khách; kích thước giải mã ≤ 6000×6000 điểm ảnh (chống bom giải nén ảnh). FE nén ảnh về cạnh dài ≤ 1600 px trước khi gửi. |
| Re-encode | Giải mã bằng thư viện ảnh được bảo trì (`SkiaSharp` hoặc `ImageSharp`; cần kiểm tra giấy phép của `ImageSharp` theo quy mô sử dụng: **Cần kiểm chứng**), ghi lại thành JPEG/PNG mới, xóa EXIF (có thể chứa GPS). Hash SHA-256 tính trên bản đã chuẩn hóa. |
| Tên và vị trí | Tên file = GUID ngẫu nhiên, không lấy tên người dùng. Lưu ngoài thư mục có `UseStaticFiles`, ngoài webroot, trên ổ không chia sẻ; đường dẫn gốc đọc từ cấu hình; chỉ ghi GUID vào DB. Thư mục không có quyền thực thi. KTX-NguoiDung và KTX-Admin cùng dùng một thư mục cấu hình (hoặc lưu `VARBINARY(MAX)` trong DB nếu muốn tránh chia sẻ thư mục: Q11). |
| Mã hóa lưu trữ | Mã hóa từng file bằng AES-256-GCM, mỗi file một nonce, khóa lấy từ biến môi trường/kho bí mật (không trong `appsettings.json`), có `KeyId` để xoay khóa. Bổ sung BitLocker/TDE cho ổ và cơ sở dữ liệu. |
| Phục vụ | Chỉ qua endpoint có phân quyền; giải mã khi stream; header `Cache-Control: no-store`, `Content-Type` cố định theo `Mime` đã lưu, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline; filename="giay-to.jpg"` (không dùng tên thật). Không có URL công khai, không có link chia sẻ. |
| Phân quyền xem | Chủ hồ sơ (chỉ khi `Nhap`/`TuChoi`), `Officer`, `Admin`. Mỗi lần nhân viên xem ghi `LichSuXacMinh` (`XemGiayTo`). Cảnh báo khi một nhân viên xem quá nhiều hồ sơ. |
| CSRF | Token gửi bằng header `Authorization` (không phải cookie) nên endpoint upload không dính CSRF kiểu cookie. Riêng `/auth/refresh` dùng cookie: `SameSite=Strict`, `HttpOnly`, `Secure`, path `/auth`, kiểm tra `Origin`. |
| Quét mã độc | Bật Microsoft Defender quét thời gian thực trên thư mục lưu; kết quả re-encode loại bỏ nội dung ngoài ảnh. |
| Dọn dẹp | Job xóa ảnh mồ côi, ảnh của hồ sơ `Nhap` quá 7 ngày, ảnh quá hạn lưu. |
| Quota | Giới hạn số lần tải/giờ theo tài khoản và tổng dung lượng/khách. |

### 8.7 Bảo vệ dữ liệu cá nhân (quy định Việt Nam hiện hành)

> Cần chủ dự án tự kiểm chứng pháp lý; dưới đây là những điểm tôi tra được và hệ quả thiết kế.

**Văn bản:**
- Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15, có hiệu lực từ 01/01/2026 (Điều 38). Nguồn: [Thư viện Pháp luật - toàn văn](https://thuvienphapluat.vn/van-ban/Bo-may-hanh-chinh/Luat-Bao-ve-du-lieu-ca-nhan-2025-so-91-2025-QH15-625628.aspx), [Bộ Công an - Luật có hiệu lực](https://mps.gov.vn/chinh-sach-phap-luat/bai-viet/luat-bao-ve-du-lieu-ca-nhan-chinh-thuc-co-hieu-luc-thi-hanh-tu-ngay-01-01-2026-1767186124).
- Nghị định 356/2025/NĐ-CP ngày 31/12/2025 hướng dẫn Luật, thay thế Nghị định 13/2023/NĐ-CP từ 01/01/2026. Nguồn: [Thư viện Pháp luật - Nghị định 356/2025/NĐ-CP](https://thuvienphapluat.vn/van-ban/Quyen-dan-su/Nghi-dinh-356-2025-ND-CP-huong-dan-Luat-Bao-ve-du-lieu-ca-nhan-687428.aspx), [EY - bản tin pháp lý](https://www.ey.com/vi_vn/technical/tax/tax-and-law-updates/nghi-dinh-so-356-2025-nd-cp-quy-dinh-chi-tiet-mot-so-dieu-va-bien-phap-thi-hanh-luat-bao-ve-du-lieu-ca-nhan).

**Phân loại dữ liệu của hệ thống** (theo Điều 3, 4 Nghị định 356/2025/NĐ-CP như các nguồn trích; **Cần kiểm chứng** với toàn văn): số định danh cá nhân, số điện thoại, hình ảnh cá nhân là **dữ liệu cơ bản**; **hình ảnh thẻ căn cước/CCCD/CMND là dữ liệu cá nhân nhạy cảm**; dữ liệu sinh trắc học là nhạy cảm (ảnh chân dung chỉ thuộc nhóm này khi dùng làm dữ liệu sinh trắc học, theo suy luận của nguồn, chưa chắc). Nguồn: [Danh mục dữ liệu cá nhân nhạy cảm theo NĐ 356/2025](https://thuvienphapluat.vn/phap-luat-doanh-nghiep/bai-viet/danh-muc-du-lieu-ca-nhan-nhay-cam-tu-ngay-01-01-2026-theo-nghi-dinh-356-2025-nd-cp-17817.html?rel=pldn_chitietvb). Khi xử lý dữ liệu nhạy cảm phải thiết lập phân quyền giới hạn truy cập, quy trình xử lý và biện pháp bảo mật (cùng nguồn). Hệ quả: nếu bật mô-đun giấy tờ thì ảnh CCCD là phần cần bảo vệ mạnh nhất; mặc định (không lưu ảnh) thì phần cần bảo vệ nhất là bộ trường định danh và chuỗi QR thô (`QrRaw`), vốn chứa đủ số định danh, họ tên, ngày sinh, địa chỉ.

**Yêu cầu và cách đáp ứng:**

| Yêu cầu (theo nguồn đã đọc) | Thiết kế |
|---|---|
| Sự đồng ý phải tự nguyện, biết rõ loại dữ liệu, mục đích, bên kiểm soát và quyền của mình; thể hiện theo từng mục đích; không ràng buộc đồng ý mục đích khác; có thể kiểm chứng; được rút lại (Điều 9, 10, 19 theo bản tin tổng hợp). | Màn hình đồng ý tách từng mục đích với ô chọn riêng: (1) xác minh danh tính, gồm giải mã QR trên ảnh chụp và xác minh SĐT qua Zalo/gọi điện (bắt buộc để thuê); (2) lưu dữ liệu định danh lấy từ QR, gồm chuỗi QR thô (ảnh giấy tờ chỉ khi bật mô-đun giấy tờ); (3) khai báo cư trú với cơ quan công an (bắt buộc theo luật, căn cứ pháp lý khác với đồng ý; **Cần kiểm chứng**); (4) thông báo dịch vụ (tùy chọn, không bắt buộc). Lưu `DongYXuLyDuLieu` có phiên bản chính sách, thời điểm, IP, băm nội dung hiển thị. |
| Thông báo cho chủ thể trước khi xử lý dữ liệu nhạy cảm về tính chất nhạy cảm. | Trang "Chính sách xử lý dữ liệu" và hộp thông báo ngắn ngay trước bước tải ảnh. |
| Quyền truy cập, chỉnh sửa, xóa, rút đồng ý, hạn chế xử lý. Thời hạn thực hiện yêu cầu xóa/hạn chế khoảng 30 ngày (một bảng tổng hợp ghi 20 ngày theo NĐ 13 và 30 ngày theo NĐ 356; **Cần kiểm chứng**). | `POST /user/api/tenant/data-requests` tạo việc cho Admin; `sp_KhachThue_AnDanh` xóa/ẩn danh khi hết nghĩa vụ lưu. Nhắc hạn xử lý 30 ngày. **Riêng dữ liệu CCCD:** khách tự xóa tức thì trong tài khoản, không qua hàng chờ này (D21, mục 5.10); nhân viên không xóa hộ. Các yêu cầu khác (truy cập, chỉnh sửa, rút đồng ý) vẫn đi qua hàng chờ. |
| Đánh giá tác động xử lý dữ liệu cá nhân: nộp hồ sơ cho cơ quan chuyên trách trong 60 ngày kể từ ngày bắt đầu xử lý. Doanh nghiệp nhỏ và khởi nghiệp được chọn làm hoặc không trong 5 năm, hộ kinh doanh và doanh nghiệp siêu nhỏ được miễn (theo bản tin EY). | **Cần kiểm chứng** bên vận hành thuộc diện nào (Q1). Nếu không được miễn, lập hồ sơ đánh giá tác động trước khi mở đăng ký công khai. Tài liệu này có thể làm đầu vào cho hồ sơ đó. |
| Thông báo sự cố lộ lọt dữ liệu. Nguồn tôi đọc chỉ nêu mốc 72 giờ cho lĩnh vực tài chính/ngân hàng; Luật này nói chung có nghĩa vụ thông báo. | **Cần kiểm chứng** mốc áp dụng chung. Chuẩn bị sẵn quy trình xử lý sự cố: cách phát hiện (nhật ký xem ảnh), người liên hệ, mẫu thông báo. |
| Chuyển dữ liệu ra nước ngoài, xử lý bởi bên thứ ba. | Cloudflare kết thúc TLS nên xử lý lưu lượng chứa dữ liệu cá nhân (kể cả ảnh CCCD) ở máy chủ biên ngoài lãnh thổ. **Cần kiểm chứng** có coi là chuyển dữ liệu ra nước ngoài/bên xử lý hay không, và hồ sơ cần làm (nếu có). Giảm thiểu: không cache nội dung, không bật ghi log body, không dùng Workers/Logpush kèm payload. Lựa chọn thay thế (đặt máy chủ công khai trực tiếp) có rủi ro bảo mật khác; quyết định ở Q1. |

**Thời hạn lưu (đề xuất, chủ dự án quyết định, Q5):**

| Dữ liệu | Thời hạn đề xuất | Lý do |
|---|---|---|
| Hồ sơ `Nhap` chưa nộp | Xóa sau 7 ngày | Giảm dữ liệu thừa. |
| (Chỉ khi bật mô-đun giấy tờ) Ảnh CCCD/chân dung sau khi `DaXacMinh` mức 2 | Xóa sau 30 ngày kể từ lúc xác minh thẻ gốc (khuyến nghị) hoặc giữ đến khi kết thúc hợp đồng | Nhân viên đã thấy thẻ gốc; không cần giữ ảnh. Tuân thủ nguyên tắc tối thiểu hóa. |
| (Chỉ khi bật mô-đun giấy tờ) Ảnh của hồ sơ `TuChoi` | Xóa sau 30 ngày | |
| Thông tin định danh (không ảnh) | Suốt thời gian thuê + thời hạn lưu chứng từ kế toán/hợp đồng theo luật | **Cần kiểm chứng** thời hạn lưu chứng từ; sau đó Admin ẩn danh (`sp_KhachThue_AnDanh`, không đụng `LichSuQuetCCCD`) hoặc khách tự xóa sớm hơn sau khi trả phòng (D21). Họ tên/SĐT/địa chỉ trên chứng từ nằm ở lịch sử hợp đồng và không bị xóa theo (D23). |
| Dữ liệu khai báo cư trú | Theo thời hạn cần đối chiếu với công an (đề xuất 2 năm sau khi kết thúc) | **Cần kiểm chứng**. |
| Refresh token hết hạn, `PhienQuetCCCD` | Xóa sau 24 giờ | |
| `NhatKyDangKy` (băm SĐT, IP) | Xóa sau 7 ngày | |
| Ảnh chụp dùng để quét QR khi đăng ký | **Không lưu** (đã chốt): chỉ trong RAM lúc giải mã. QR Server giữ kết quả giải mã trong cache RAM, thu nhỏ còn 20 mục/1 MB/60 giây (mục 8.12) | Giảm thiểu dữ liệu nhạy cảm. |
| Chuỗi QR thô (`LichSuQuetCCCD`) | Giữ **đến khi khách tự xóa** (D21); không có thời hạn tự động; bảng chỉ-thêm; không bị `sp_KhachThue_AnDanh` hay job dọn nào đụng tới | Chứa đủ số CCCD, họ tên, ngày sinh, địa chỉ nên là dữ liệu cá nhân cần bảo vệ như các trường đã tách (mục 6.7). Rủi ro R4 ngay dưới bảng. |
| Nhật ký truy cập giấy tờ | 2 năm | Phục vụ điều tra sự cố. |
| Bản xuất khai báo | Không lưu trên máy chủ | |

**Rủi ro R4 (đã ghi nhận): chuỗi QR thô được giữ lâu dài, quyền xóa do khách tự thực hiện (D20, D21).**

- **Đã có đường xử lý quyền xóa:** khách tự xóa tức thì trong tài khoản (mục 5.10), không chờ nhân viên và không phụ thuộc hạn 30 ngày; dữ liệu CCCD ở `KhachThue`, `LichSuQuetCCCD` và (nếu bật) ảnh giấy tờ được xóa cùng lúc.
- **Cần xác minh (pháp lý):** (1) nghĩa vụ lưu giữ hồ sơ tạm trú/lưu trú và chứng từ kế toán có buộc phải giữ số CCCD, hoặc cấm xóa trong một thời hạn sau khi trả phòng hay không (hiện thiết kế cho xóa ngay sau khi trả phòng, chưa có thời gian chờ); (2) quyền xóa chỉ được thực hiện sau khi trả phòng, có phù hợp với quyền của chủ thể dữ liệu không; (3) việc giữ chuỗi thô cho đến khi khách tự xóa có đáp ứng nguyên tắc giới hạn thời hạn lưu theo mục đích không; (4) họ tên/SĐT/địa chỉ giữ trong lịch sử hợp đồng (D23) có được coi là nằm trong phạm vi nghĩa vụ lưu chứng từ hay không. Đối chiếu với toàn văn Luật 91/2025/QH15, Nghị định 356/2025/NĐ-CP và các quy định về lưu trú, hoặc tư vấn pháp lý (Q22).
- **Giới hạn còn lại:** khách không bao giờ quay lại xóa thì dữ liệu vẫn nằm đó; bản sao lưu trước thời điểm xóa vẫn chứa dữ liệu đến hết vòng đời bản sao lưu (nên đặt vòng đời ngắn và nêu trong chính sách xử lý dữ liệu); tệp khai báo đã xuất/nộp cho cơ quan nằm ngoài hệ thống; nhật ký cũ chỉ còn CCCD đã che.
- **Giảm thiểu:** `DENY` và trigger chặn sửa/xóa ngoài ngoại lệ (6.7); BitLocker/TDE và sao lưu mã hóa; Officer chỉ thấy bản che, Admin xem có nhật ký `XemQrRaw`; không log chuỗi thô; nêu rõ ở ô đồng ý mục đích `XacMinhDanhTinh` rằng chuỗi QR đã quét được lưu cho đến khi khách tự xóa.

**Che CCCD:** hiển thị `********` + 4 số cuối ở danh sách, trong tài khoản khách và trong log. Nhân viên chỉ thấy đầy đủ khi bấm "hiện" (ghi nhật ký `XemCCCDDayDu`) hoặc trong file xuất khai báo (ghi `XuatKhaiBao`). Không đưa CCCD vào URL, query string (log của Cloudflare/Ocelot sẽ ghi lại), hoặc trong thông báo lỗi. Tra cứu theo CCCD dùng `POST` hoặc `GET` với `Cache-Control: no-store`; ưu tiên `POST /…/lookup` với body JSON để CCCD không nằm trong URL (điều chỉnh bảng 7.3 khi triển khai). **Chuỗi QR thô (`QrRaw`)** cũng là dữ liệu cá nhân: không bao giờ trả cho khách hay trình duyệt đăng ký; Officer chỉ thấy bản che (CCCD che như trên, họ tên rút gọn, địa chỉ cắt còn tỉnh/thành); Admin xem đầy đủ sau khi bấm "hiện" (nhật ký `XemQrRaw`); không đưa vào log, URL, thông báo lỗi hay file xuất khai báo.

**Nhật ký ứng dụng:** không ghi CCCD, **chuỗi QR thô**, SĐT thô của lượt thất bại, mật khẩu (kể cả mật khẩu tạm), token, nội dung ảnh; ghi mã khách (`MaKhach`) thay vì CCCD. Thay toàn bộ `ex.Message` trả ra client bằng middleware lỗi toàn cục (ADM1-11, USR-07).

### 8.8 Chống liệt kê tài khoản và dò thông tin

| Điểm có thể lộ | Biện pháp |
|---|---|
| Đăng nhập | Thông báo chung "Tên đăng nhập hoặc mật khẩu không đúng"; phép băm giả khi không có tài khoản; thời gian phản hồi gần nhau. Chỉ nói "tài khoản bị khóa/tạm dừng" sau khi mật khẩu đúng. |
| Đăng ký | Luôn trả `202` cùng nội dung, bất kể SĐT hoặc CCCD đã tồn tại; cùng một đường xử lý SP nên thời gian phản hồi gần nhau. |
| Quên mật khẩu | Không có endpoint công khai nên không có gì để dò (mục 5.9). |
| CCCD đã tồn tại | Không báo cho người đăng ký: bản nháp không chiếm số CCCD, trùng chỉ lộ cho nhân viên khi nộp hồ sơ (mục 5.4). |
| Kiểm tra CCCD trước khi gửi | Không có endpoint "CCCD này đã đăng ký chưa" công khai. `scan-cccd` chỉ trả dữ liệu đọc từ chính ảnh vừa gửi, không tra cứu hồ sơ nào. |
| IDOR | Mọi endpoint khách lấy `MaKhach` từ token + DB; mọi `{id}` của nhân viên được kiểm tra vai trò; `MaGiayTo` luôn đi kèm `MaKhach` trong điều kiện WHERE. Trả `404` khi không thuộc quyền (tránh `403` lộ sự tồn tại, USR-11). |
| Mã tuần tự | `MaKhach` tăng dần; không đưa ra URL công khai cho khách; ảnh dùng GUID. |
| Tìm kiếm của nhân viên | Cần ít nhất 3 ký tự hoặc CCCD chính xác; giới hạn tần suất; ghi nhật ký. |

**Rủi ro dư của thiết kế (chấp nhận có điều kiện, Q7):**

| Mã | Rủi ro | Mức | Giảm thiểu |
|---|---|---|---|
| R1 | **Dò SĐT đã có tài khoản.** Kẻ tấn công đăng ký SĐT X với mật khẩu P rồi thử đăng nhập X/P: thành công nghĩa là X chưa tồn tại, thất bại nghĩa là X đã có tài khoản (tiết lộ rằng chủ SĐT X từng đăng ký ở cơ sở). | Thấp-trung bình (chỉ lộ "có/không", không lộ dữ liệu) | Turnstile ở cả đăng ký và đăng nhập, 3 lượt/SĐT/24 giờ, 5 đăng ký/IP/giờ, mỗi lần đăng ký cần một ảnh QR hợp lệ và `scanToken` dùng một lần (kẻ dò phải có ảnh CCCD hợp lệ, chi phí cao hơn nhiều so với dò thuần SĐT). |
| R2 | **Chiếm trước SĐT** của người khác: kẻ đó đăng ký bằng SĐT của nạn nhân; khi nạn nhân đăng ký thì bị trả 202 trung tính nhưng không đăng nhập được. | Thấp-trung bình (gây phiền, không lộ dữ liệu) | Bản nháp chưa nộp bị xóa sau 7 ngày và giải phóng SĐT; kẻ chiếm cần một ảnh CCCD hợp lệ; nạn nhân ra quầy, nhân viên dùng "Giải phóng SĐT" (`sp_KhachThue_GiaiPhongSDT`) sau khi đối chiếu thẻ gốc; hồ sơ chiếm SĐT mà đã nộp sẽ bị nhân viên phát hiện khi xác minh SĐT (người dùng Zalo của SĐT đó không khớp). |
| R3 | Dò "CCCD X đã đăng ký chưa" | **Loại bỏ** | Phản hồi đồng nhất, trùng CCCD chỉ lộ cho nhân viên. |

### 8.9 Mật khẩu, phiên và token

- Chính sách mật khẩu theo hướng dẫn NIST SP 800-63B (ưu tiên độ dài, không bắt quy tắc thành phần, kiểm tra danh sách mật khẩu phổ biến/đã lộ): tối thiểu **10 ký tự** cho khách, **12** cho nhân viên/Admin; tối đa ít nhất 64 ký tự; từ chối mật khẩu nằm trong danh sách 10.000 mật khẩu phổ biến, trùng email/SĐT/họ tên/CCCD; không bắt đổi định kỳ. Nguồn: [NIST SP 800-63B](https://pages.nist.gov/800-63-3/sp800-63b.html) (bản 63-4 mới hơn: **Cần kiểm chứng** khác biệt).
- Lưu ý BCrypt chỉ dùng tối đa 72 byte đầu; với mật khẩu dài cân nhắc `EnhancedHashPassword` của BCrypt.Net-Next (**Cần kiểm chứng** tính năng và hệ số công việc hiện dùng). Đặt hệ số công việc ≥ 12.
- Xóa hẳn nhánh so sánh plaintext trong đăng nhập (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:66-81`) ngay khi áp dụng thiết kế mới (không có dữ liệu cũ, ADM1-12). Không bao giờ tạo mật khẩu = CCCD hay mật khẩu mặc định cho khách. Mật khẩu tạm của nhân viên bắt buộc đổi lần đầu (`BatBuocDoiMatKhau`).
- Phiên: access token JWT **15 phút** thay vì 24 giờ (`:105`); refresh token 7 ngày, xoay vòng, lưu băm, đặt trong cookie `HttpOnly; Secure; SameSite=Strict; Path=/auth`; đổi mật khẩu/khóa/đổi vai trò → `TokenVersion++` và thu hồi refresh token; kiểm tra `TokenVersion` trong `OnTokenValidated` hoặc ở service ngữ cảnh.
- Frontend giữ access token **trong bộ nhớ**, không ở `localStorage` (hiện ở `Frontend-React/src/api/apiClient.ts:157`, `Frontend-React/src/contexts/AuthContext.tsx:100-101`): một lỗ hổng XSS sẽ lấy được token và qua đó tải được ảnh CCCD. Thêm Content-Security-Policy chặt, tối thiểu `default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'` (**Cần kiểm chứng** danh sách nguồn Turnstile), cùng `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`.
- Không có khôi phục tự phục vụ: nhân viên đặt lại mật khẩu tại quầy sau khi đối chiếu thẻ gốc (mật khẩu tạm ngẫu nhiên hiển thị một lần, hạn 72 giờ, buộc đổi ở lần đầu, mục 5.9); không dùng câu hỏi bảo mật, không link, không OTP.
- Nhân viên: khuyến nghị thêm TOTP 2FA ở pha sau nếu không bật Cloudflare Access.

### 8.10 Bỏ `register` cũ, thay bằng luồng mới

1. Xóa action `Register` và `RegisterRequest` (`KTX-Admin/KTX-Admin/Controllers/AuthController.cs:114-139, 509-517`); xóa hằng `REGISTER` (`Frontend-React/src/utils/constants.ts:10`).
2. Gateway: bỏ route catch-all `/auth/{everything}` và catch-all `/admin/{everything}` (nếu không bỏ thì đường `/admin/api/auth/register` vẫn lộ trong lúc chưa xóa). Dùng whitelist ở 7.4.
3. Tạo nhân viên/Admin chỉ qua `POST /admin/api/users` (`[Authorize(Roles="Admin")]`, whitelist `Officer`/`Admin`, mật khẩu tạm, buộc đổi).
4. Tạo khách chỉ qua `sp_KhachThue_DangKy` (khách tự quét và đăng ký, D19); không có SP tạo khách cho nhân viên. `LichSuQuetCCCD` chỉ có INSERT; ngoại lệ duy nhất là `sp_KhachThue_XoaCCCD` đặt `QrRaw = NULL` (D20, D21).
5. `CK_TaiKhoan_VaiTro` chỉ còn `Admin`, `Officer`, `Tenant`; ràng buộc `VaiTro = 'Tenant'` ⇔ `MaKhach IS NOT NULL` (6.3) khiến không thể tạo tài khoản khách rỗng hay tài khoản nhân viên gắn khách.
6. Đổi mật khẩu của các tài khoản seed `admin`, `officer` (`Database/SeedData/14_SeedData_Admin.sql`, `15_SeedData_Officer.sql`), xoay JWT secret trước khi mở Internet.

### 8.11 Bảng mối đe dọa chính

| Mối đe dọa | Biện pháp chính |
|---|---|
| Bot đăng ký hàng loạt, làm đầy DB | Turnstile (xác minh server, mỗi hành động một token), giới hạn theo IP và SĐT, `scanToken` dùng một lần (mỗi đăng ký cần một ảnh QR hợp lệ), hồ sơ `Nhap` tự xóa sau 7 ngày, chỉ vào hàng chờ khi đã nộp hồ sơ. Không có OTP nên đây là toàn bộ lớp chống bot. |
| Chiếm trước SĐT của người khác; dò SĐT đã đăng ký (R1, R2) | Mục 8.8: dọn bản nháp, giới hạn theo SĐT/IP, nhân viên giải phóng SĐT. |
| Chiếm tài khoản qua kênh khôi phục (social engineering) | Không có kênh khôi phục từ xa; nhân viên chỉ đặt lại tại quầy sau khi đối chiếu thẻ gốc, có nhật ký và cảnh báo bất thường. |
| SĐT không phải của khách (khai bừa) | Nhân viên xác minh SĐT qua Zalo/gọi điện/mã đối chiếu trước `DaXacMinh` (mục 5.7). |
| Mạo danh bằng CCCD của người khác | QR không phải bằng chứng; đối chiếu thẻ gốc khi nhận phòng (mức 2) là điều kiện cứng trước `DangO`; cảnh báo trùng ảnh/email; gọi lại SĐT khi nghi ngờ. |
| Dò ai đang ở cơ sở bằng cách thử CCCD | Phản hồi đồng nhất; không có endpoint kiểm tra tồn tại; lookup chỉ cho nhân viên và được ghi nhật ký. |
| Lộ dữ liệu CCCD (trường định danh, `LichSuQuetCCCD`; ảnh nếu bật mô-đun giấy tờ; lỗ hổng, nhân viên xấu, sao lưu) | Mã hóa, ngoài webroot, phân quyền, nhật ký mỗi lần xem và cảnh báo hàng loạt, xóa sớm theo chính sách lưu, sao lưu có mã hóa. |
| Chiếm tài khoản nhân viên | Mật khẩu 12+ ký tự, khóa sau 3 lần sai, Cloudflare Access + MFA (khuyến nghị), token ngắn hạn, thu hồi token. |
| XSS đánh cắp token | Access token ở bộ nhớ, CSP, refresh token trong cookie `HttpOnly`. |
| Tải tệp độc hại, bom giải nén ảnh | Mục 8.6. |
| Giả `CF-Connecting-IP` để né giới hạn | Chỉ tin khi kết nối từ loopback và origin chỉ nghe loopback; không mở cổng 8000-8002 ra ngoài. |
| Rò rỉ token tunnel/tài khoản Cloudflare | 2FA Cloudflare, quyền tối thiểu, token ở kho bí mật, xoay khi nghi ngờ. |
| Lộ nội dung qua cache trung gian | `Cache-Control: no-store`, Cache Rule bypass các đường dẫn API. |
| Lỗi nghiệp vụ lộ SQL/ngăn xếp | Middleware lỗi toàn cục, không trả `ex.Message`. |
| QR giả/tự tạo gửi lên như ảnh thẻ | Không chống được bằng kỹ thuật (QR không có chữ ký, mục 3.5); nhân viên rà soát cờ cảnh báo và đối chiếu thẻ gốc ở mức 2 (bắt buộc trước `DangO`); kiểm tra cấu trúc số CCCD chặn giả mạo cẩu thả. |
| Sửa trường "chỉ đọc" bằng can thiệp request | `scanToken` mã hóa + xác thực, hết hạn 20 phút, dùng một lần; server lấy định danh từ token, DTO đăng ký không có trường định danh; không có nhập tay ở bất kỳ vai trò nào. |
| Ảnh nặng/ảnh rác làm nghẽn QR Server (DoS CPU) | Turnstile, giới hạn 6 MB và 2 yêu cầu đồng thời, rate limit toàn cục, hàng đợi ngắn của QR Server (6) và timeout, sau đó trả 503 gọn. |
| Gọi thẳng QR Server hoặc lộ khóa API | Nghe `127.0.0.1`, tường lửa chặn 3717, `API_KEYS` bắt buộc, khóa trong biến môi trường; chỉ KTX-NguoiDung giữ khóa, KTX-Admin không gọi QR Server (D19, mục 8.12). |
| Dữ liệu CCCD nằm trong cache RAM của QR Server | Thu nhỏ cache còn 20 mục/1 MB/60 giây hoặc vá bỏ cache (mục 8.12, Q20). |
| Lộ `LichSuQuetCCCD` (chuỗi thô, tích lũy cho đến khi khách tự xóa, gồm cả người đã rời) | Không trả cho khách/trình duyệt, không log, Officer chỉ thấy bản che, Admin xem có nhật ký; bảng chỉ-thêm (DENY + trigger); TDE/BitLocker và sao lưu mã hóa; khách có thể tự xóa (R4, mục 8.7). |
| Kẻ chiếm phiên khách xóa dữ liệu hoặc xóa nhầm | Chỉ chính chủ (JWT, `MaKhach` không nhận từ client); nhập lại mật khẩu; xác nhận không hoàn tác; 3 lần/giờ; chặn khi còn ràng buộc thuê; nhật ký `XoaCCCD`. Mất dữ liệu do xóa nhầm là chấp nhận được vì đó là quyền của khách. |

### 8.12 QR Server: vận hành và bảo mật

Tham chiếu tới project QR Server dùng dạng `QR_Server_API/đường/dẫn:dòng` (project ngoài dự án này; chỉ đọc mã nguồn và tài liệu, chưa chạy). Phát hiện khi đọc và cách xử lý:

| # | Phát hiện | Hệ quả | Cấu hình/biện pháp |
|---|---|---|---|
| 1 | Mặc định **nghe mọi giao diện**: `HOST` mặc định `0.0.0.0` (`QR_Server_API/src/config.js:30`), `.env.example` đặt `HOST=0.0.0.0`; `docker-compose.yml` publish cổng `"${PORT:-3717}:${PORT:-3717}"` và đặt `HOST: 0.0.0.0`. | Nếu chạy nguyên mặc định, mọi máy trong mạng (và Internet nếu có port-forward) gọi được. | `HOST=127.0.0.1`; với Docker dùng `ports: "127.0.0.1:3717:3717"`; tường lửa Windows chặn inbound 3717; không có route trong tunnel. |
| 2 | Mặc định **không xác thực**: `API_KEYS` trống thì `/v1/*` mở hoàn toàn (`QR_Server_API/src/services/auth.js:46`). `.env` tự sinh từ `.env.example` nếu thiếu (`QR_Server_API/src/server.js:35-43`) nên lần chạy đầu luôn ở chế độ mở. | Ai gọi được cổng là quét thử được dữ liệu. | **Bắt buộc** `API_KEYS=<32 byte ngẫu nhiên, hex>`; KTX-NguoiDung đọc `QrServer__ApiKey` từ biến môi trường (không ở `appsettings.json`) và **không bật tính năng quét nếu khóa trống** (fail-closed). Kiểm tra khi triển khai: gọi không khóa phải trả 401. |
| 3 | Một số route **luôn mở dù có khóa**: `/`, `/guide`, `/docs`, `/metrics`, `/healthz`, `/readyz` và giao diện web (`QR_Server_API/API.md` mục 2; `QR_Server_API/src/app.js` hàm `shouldSkipRateLimit`). | `/metrics` lộ chỉ số vận hành; giao diện web `/` cho phép quét thử bằng trình duyệt. | Chỉ an toàn vì chỉ nghe loopback. Không bao giờ publish; có thể xóa thư mục `public/` nếu không dùng giao diện. |
| 4 | **Rate limit dùng chung một xô cho mỗi khóa**: `getRateLimitKey` trả `apikey:<hash>` khi có khóa (`QR_Server_API/src/services/auth.js:88`), mặc định 120 yêu cầu/60 giây (`QR_Server_API/src/config.js:41-42`). | Toàn hệ thống của ta chỉ được ~120 lượt quét/phút; một đợt bot lọt Turnstile làm khách thật nhận 429. | Limiter toàn cục 60/phút ở KTX-NguoiDung (thấp hơn 120) cộng giới hạn theo IP (mục 8.4). Không nên nâng `RATE_LIMIT_MAX` vì 1 lõi chỉ xử lý khoảng 12-25 ảnh chụp thật/giây (`API.md` mục 10).  |
| 5 | **Log:** trong `src/` chỉ có log request mặc định của Fastify (`QR_Server_API/src/app.js:91`: phương thức, URL, mã trạng thái, thời gian), `request.log.error({ err })` cho lỗi 5xx (`:385`) và log vòng đời trong `src/server.js`; **không thấy** lệnh ghi nội dung chuỗi giải mã hay ảnh (đã tìm `log`/`console` trong `src/`). | Nội dung CCCD không vào log của QR Server theo mặc định. | Đặt `LOG_LEVEL=info` hoặc cao hơn ở production; **Cần kiểm chứng** hành vi log mức `debug/trace` của Fastify và phụ thuộc trước khi bật. Log của KTX-NguoiDung cũng không được chứa ảnh hay chuỗi QR. |
| 6 | **Cache giải mã trong RAM**: LRU theo SHA-256 của ảnh + tùy chọn, lưu **kết quả giải mã gồm cả chuỗi `text`** (tức toàn bộ dữ liệu CCCD): tối đa 5.000 mục, 32 MB, TTL 30 phút (`QR_Server_API/src/config.js:77-79`, `QR_Server_API/src/services/qr-pool.js:25-36` và `:189-195`). **Không có công tắc tắt.** LRU khởi tạo không có `ttlAutopurge`, nên mục hết hạn có thể nằm trong RAM cho đến khi bị truy cập hoặc bị đẩy ra (**Cần kiểm chứng** theo tài liệu `lru-cache` ^11). | Dữ liệu chỉ ở RAM của tiến trình trên cùng máy với KTX-NguoiDung và SQL Server; chỉ lộ nếu máy bị chiếm hoặc có dump bộ nhớ. Rủi ro tăng thêm thấp nhưng không bằng không; lợi ích cache với ta gần như không có vì mỗi lần chụp là một ảnh khác. | `DECODE_CACHE_MAX_ITEMS=20`, `DECODE_CACHE_MAX_MB=1`, `DECODE_CACHE_TTL_MS=60000` (giới hạn dữ liệu tồn đọng ở 20 lần quét gần nhất). Muốn chắc chắn hơn: fork và bỏ `decodeCache.set` (một dòng tại `qr-pool.js:195`) hoặc thêm `ttlAutopurge: true`; quyết định của chủ dự án (Q20). |
| 7 | Chế độ **`url`** của `/v1/qr/decode` có chống SSRF (chỉ IP unicast công khai, chỉ cổng 80/443, `ALLOW_PRIVATE_URLS=false`: `QR_Server_API/src/services/ssrf-fetch.js:65-83` và `:179`). | Ta không cần chế độ này. | Client của ta chỉ gửi thân nhị phân `image/*`; không bao giờ truyền `url`/`base64`. Giữ `ALLOW_PRIVATE_URLS=false`. |
| 8 | Mặc định rộng (10 MB/ảnh, hàng đợi theo số lõi, ngưỡng RAM 1536 MB). | Máy 1 lõi dễ nghẽn: `API.md` mục 10 cảnh báo không ép `WORKER_MAX_QUEUE` lên 24 trên 1 lõi vì ảnh khó khoảng 1 giây/ảnh gây `504` và tốn 120-240 MB RAM. | Cấu hình dưới đây (theo `API.md` mục 10, thêm các dòng riêng của ta). |
| 9 | Project bên thứ ba: nhiều phụ thuộc native/WASM (`sharp`, `zxing-wasm`, `@undecaf/zbar-wasm`, `qr-scanner-wechat`...); thư mục tôi đọc **không có tệp LICENSE** và `package.json` không có trường license. | Rủi ro chuỗi cung ứng và quyền sử dụng chưa rõ. | Xác nhận giấy phép với tác giả (**Cần kiểm chứng**, Q20); ghim commit, cài bằng `npm ci` theo `package-lock.json`, chạy `npm audit` định kỳ; chỉ chạy `node src/server.js` (Node >= 20.9 theo `package.json`) bằng tài khoản dịch vụ ít quyền, tự khởi động lại khi lỗi (service Windows). |

**`.env` khuyến nghị cho QR Server (máy 1 lõi, 1 GB RAM):**
```env
HOST=127.0.0.1
PORT=3717
NODE_ENV=production
LOG_LEVEL=info
# 32 byte ngẫu nhiên mỗi khóa, phân cách bằng dấu phẩy; một khóa duy nhất vì chỉ KTX-NguoiDung gọi QR Server; xoay khi nghi lộ
API_KEYS=<khóa-cho-NguoiDung>
WORKER_THREADS=1
WORKER_MIN_THREADS=1
WORKER_MAX_QUEUE=6
WORKER_TASK_TIMEOUT_MS=10000
MAX_BATCH_DECODE=8
MAX_RSS_MB=768
MAX_HEAP_USED_MB=384
MAX_FILE_SIZE_MB=6
RATE_LIMIT_MAX=120
RATE_LIMIT_WINDOW_MS=60000
ALLOW_PRIVATE_URLS=false
DECODE_CACHE_MAX_ITEMS=20
DECODE_CACHE_MAX_MB=1
DECODE_CACHE_TTL_MS=60000
```
Hàng đợi 6 là dư vì KTX-NguoiDung chỉ cho tối đa 2 yêu cầu quét đồng thời (mục 3.4). Giá trị `.env.example` của QR Server cho `MAX_EVENT_LOOP_UTILIZATION` (0,92) khác mặc định trong mã (0,96, `src/config.js:57`); không cần đổi nhưng nên biết khi `/readyz` chuyển 503.

**Phía KTX-NguoiDung:**
- Cấu hình: `QrServer__BaseUrl=http://127.0.0.1:3717`, `QrServer__ApiKey=<khóa>`, `QrServer__TimeoutSeconds=12`, `QrServer__MaxRetries=2`. Đăng ký typed client qua `IHttpClientFactory` với `HttpClient.Timeout`; không đặt khóa trong `appsettings.json`. Chỉ KTX-NguoiDung gọi QR Server (D19); KTX-Admin không có cấu hình `QrServer__*`.
- Health check: một `BackgroundService` gọi `GET {BaseUrl}/readyz` mỗi 15 giây. 200 là sẵn sàng; 503 hoặc lỗi kết nối đặt `quetKhaDung=false` trong `/user/api/public/config`. `/readyz` do `@fastify/under-pressure` cung cấp và chuyển 503 khi hàng đợi/RAM/event loop chạm ngưỡng (`QR_Server_API/src/app.js:103-117`). Khi khởi động còn gọi `GET /v1/stats` có khóa để xác nhận khóa đúng (401 thì ghi log lỗi cấu hình và tắt quét).
- Xử lý lỗi và thử lại: theo bảng mục 3.4 (422 bảo khách chụp lại; 429/503 chờ `Retry-After`, tối đa 2 lần; 504 và mọi sự cố khác báo "tạm thời không quét được, thử lại sau hoặc đến quầy").
- Ảnh trong `byte[]` suốt vòng đời yêu cầu, không ghi đĩa/log; chuỗi QR thô chỉ đi vào `scanToken` và bảng `LichSuQuetCCCD`, không trả cho trình duyệt.

---

## 9. Màn hình FE

Frontend hiện có `Frontend-React/src/pages/{admin,officer,student,auth}` và route theo vai trò trong `Frontend-React/src/App.tsx:70-150`. Thay đổi đề xuất (không code):

**Công khai (mobile-first, khách dùng điện thoại là chính)**
1. **Trang đăng ký (wizard)**, route `/dang-ky`:
   - Bước 1 "Trước khi quét": thông báo dữ liệu (CCCD là dữ liệu cá nhân; ảnh chỉ dùng để đọc mã QR, được xử lý trong bộ nhớ và **không lưu**; hệ thống lưu chuỗi QR đã đọc và các trường tách từ đó); ô đồng ý xác minh danh tính (bắt buộc). Hướng dẫn chụp: chụp **mặt có mã QR** (hình vuông nhỏ): CCCD gắn chip có QR ở **mặt trước**, thẻ căn cước mẫu từ 01/7/2024 có QR ở **mặt sau** (**Cần kiểm chứng**, mục 3.2); không thấy ở mặt này thì thử mặt kia. Thẻ lấp đầy khung, đủ sáng, tránh lóa, giữ máy vuông góc, không để ngón tay che mã. Hình minh họa.
   - Bước 2 "Chụp hoặc tải ảnh": hai nút ngang hàng: "Chụp bằng camera" (camera sau, `capture="environment"` hoặc `getUserMedia` với khung hướng dẫn) và "Tải ảnh lên" (từ thư viện). Xem trước, tự thu nhỏ/nén, giải Turnstile (`scan_cccd`), gửi, trạng thái "Đang đọc mã QR...". **Không có nút "nhập tay".** Lỗi hiển thị theo bảng ở mục 3.4; sau 3 lần thất bại hiện thêm liên hệ quầy để được hướng dẫn thao tác. Nếu `quetKhaDung = false` hiện thông báo "Tạm thời không quét được, vui lòng thử lại sau" ngay từ đầu.
   - Bước 3 "Xác nhận thông tin": các trường lấy từ QR (số CCCD, họ tên, ngày sinh, giới tính, địa chỉ, ngày cấp) hiển thị **chỉ đọc**, không có ô nhập; cảnh báo nhẹ nếu có; nút "Quét lại". Khách nhập thêm: SĐT (kiểm tra đầu số, hiện dạng chuẩn hóa; ghi chú "đây là tên đăng nhập và là số nhân viên dùng để liên hệ/kiểm tra qua Zalo"), email (tùy chọn, ghi chú không dùng để khôi phục mật khẩu), loại khách (sinh viên: thêm MSSV, trường, lớp, khoa), nơi học/làm việc.
   - Bước 4 "Đồng ý": theo từng mục đích (ô chọn riêng, liên kết tới chính sách): xác minh danh tính (bắt buộc), khai báo cư trú (theo quy định, nêu căn cứ), thông báo dịch vụ (tùy chọn).
   - Bước 5 "Mật khẩu": đặt mật khẩu (thanh đo độ mạnh, theo chính sách mục 8.9), Turnstile (`register_submit`), Đăng ký.
   - Hoàn tất: thông báo trung tính ("Đã tiếp nhận. Hãy đăng nhập bằng SĐT và mật khẩu vừa đặt") và nút đăng nhập; nhắc "quên mật khẩu thì liên hệ quầy".
2. **Đăng nhập** (`/login` hiện có): ô "Số điện thoại hoặc tên đăng nhập" (khách dùng SĐT, nhân viên dùng tên đăng nhập chữ-số), Turnstile (hiện khi nghi ngờ/sau 3 lần sai), dòng **"Quên mật khẩu? Liên hệ quầy"** (không phải liên kết tự phục vụ) kèm SĐT/Zalo của quầy, liên kết "Đăng ký khách thuê"; bỏ gợi ý tên đăng nhập là MSSV.
3. **Đặt mật khẩu mới bắt buộc** (khi `mustChangePassword`, sau mật khẩu tạm do nhân viên cấp): chỉ cho đổi mật khẩu hoặc đăng xuất.
4. **Chính sách xử lý dữ liệu và điều khoản** (có phiên bản).

**Khách thuê (vai trò `Tenant`)**
6. **Trạng thái hồ sơ** (trang chính khi chưa `DangO`): thanh tiến độ theo `TrangThaiHoSo`, hiển thị lý do từ chối, việc cần làm tiếp theo, nút liên hệ quầy. Nếu bật mã đối chiếu: hiện **mã 6 số** kèm hướng dẫn "gửi mã này cho quầy bằng Zalo của số điện thoại đã đăng ký" (mục 5.7). Khi `DaXacMinh`: nút "gửi nguyện vọng thuê" (do bên xếp phòng thiết kế nội dung).
7. **Hồ sơ cá nhân** (thay `student/Profile.tsx`): thông tin lấy từ QR (chỉ đọc), CCCD che, email và nơi học/làm việc (sửa được), thông tin sinh viên tùy chọn. SĐT và định danh **không sửa được** trên web: đổi SĐT làm tại quầy; ở `Nhap`/`TuChoi` có nút "Quét lại CCCD" để **khách tự** thay định danh (cùng cơ chế quét, không nhập tay). Sau `DaXacMinh` muốn đổi định danh thì khách tự quét lại, hồ sơ về `ChoXacMinh` chờ nhân viên duyệt (nhân viên không quét hộ).
8. **Giấy tờ** (**chỉ khi bật mô-đun giấy tờ, tắt mặc định**): tải/chụp ảnh giấy tờ (hướng dẫn chụp, xem trước, nén tự động, báo tiến trình); xóa/thay thế khi cho phép. Khi tắt, mục này không hiện.
9. **Quyền dữ liệu của tôi**: xem đồng ý đã cấp, rút đồng ý, yêu cầu xóa/xuất dữ liệu; lịch sử yêu cầu.
10. **Cổng khách thuê hiện có** (phòng, hợp đồng, hóa đơn...) chỉ hiện khi `DangO`/`DaTraPhong` theo bảng 5.6; đổi vai trò `Student` → `Tenant` ở `Frontend-React/src/App.tsx:108` và `ProtectedRoute`.

**Nhân viên (Admin, Officer)**
11. **Hàng chờ xác minh**: bảng lọc theo trạng thái, thời gian chờ, cờ cảnh báo; CCCD che; sắp xếp theo hồ sơ cũ nhất.
12. **Chi tiết hồ sơ xác minh**: bên trái dữ liệu quét (kèm cờ `CanhBaoSoCCCD`, mã cảnh báo, hồ sơ trùng CCCD và trùng SĐT), CCCD che, nút "hiện" (ghi nhật ký), xem **danh sách lịch sử quét** `LichSuQuetCCCD` (Officer: bản che; Admin: bấm "hiện", ghi nhật ký; chỉ đọc), badge **"Khách quay lại"** khi `LanYeuCauThue > 0` kèm số lần thuê trước và nợ còn lại (mục 5.11). **Panel "Xác minh SĐT"** (mục 5.7): SĐT đầy đủ, nút Sao chép, Gọi, **Mở Zalo** (`https://zalo.me/<SĐT>`), ô "Mã khách gửi" (nếu bật), chọn cách xác minh, nút "Xác nhận SĐT". Danh sách kiểm tra (tên, ngày sinh, giới tính khớp số CCCD, mã tỉnh, ngày cấp, SĐT đã xác minh, không còn trùng chưa giải quyết); nút Xác minh (bị khóa đến khi SĐT đã xác minh và hết trùng) / Từ chối (bắt buộc lý do, chọn cho phép nộp lại); lịch sử hồ sơ. Nếu bật mô-đun giấy tờ thì có thêm bộ xem ảnh. Hồ sơ có badge "Trùng CCCD" mở màn hình so sánh hai hồ sơ và các nút Gộp / Từ chối mới / Từ chối cũ (Admin).
13. **Không có màn hình tạo khách hay quét CCCD cho nhân viên** (D19, đã chốt). Khách chưa có thiết bị tự đăng ký trên thiết bị do quầy cho mượn, mở cùng trang công khai (tùy chọn: chế độ "máy quầy" chỉ là một đường dẫn tới trang đăng ký, không có thao tác nhân viên nào bên trong). Khi nhận phòng, nhân viên xem thẻ gốc và bấm "Đã đối chiếu thẻ gốc" (mức 2); có thể gọi thử SĐT (ghi `TaiQuay`).
14. **Tra cứu khách theo CCCD/SĐT/họ tên**: kết quả che CCCD; mở chi tiết.
15. **Xác minh thẻ gốc khi nhận phòng**: màn hình tối giản chọn hồ sơ `DaXacMinh` có hợp đồng sắp hiệu lực, tích xác nhận thẻ gốc.
16. **Khai báo lưu trú/tạm trú**: danh sách cần khai theo hạn (cảnh báo đỏ khi quá hạn 23:00/08:00 hoặc sắp hết hạn tạm trú), xuất XLSX/CSV, đánh dấu đã khai + mã tiếp nhận, in phiếu thông tin cho khách.
17. **Nhật ký truy cập giấy tờ** (Admin): ai xem hồ sơ nào, lúc nào, cảnh báo xem hàng loạt.
18. **Quản lý tài khoản nhân viên** (Admin): tạo Officer/Admin, đặt lại mật khẩu (mật khẩu tạm một lần), khóa; thay trang `Users.tsx` hiện có.
19. **Cấu hình chính sách** (Admin): thời hạn lưu ảnh, phiên bản chính sách, thông tin cơ sở lưu trú dùng cho khai báo.
20. **Trang quản lý "Sinh viên" cũ** (`Frontend-React/src/pages/admin/Students.tsx`, có MSSV ở dòng 97, 153, 222) được thay bằng "Khách thuê".
21. **Form tòa nhà** (trang quản lý tòa nhà hiện có): thêm ô tùy chọn "Link nhóm Zalo của tòa" (kiểm tra bắt đầu bằng `https://zalo.me/`).
22. **Thao tác tại quầy trong hồ sơ khách**: "Đặt lại mật khẩu" (bắt buộc tích "đã đối chiếu thẻ gốc", hiện mật khẩu tạm một lần), "Đổi SĐT", "Giải phóng SĐT". Không có "Cấp tài khoản", "Quét lại CCCD" và "Xóa CCCD hộ khách" (D19, D21).
23. **Việc cần làm sau khi xếp phòng**: danh sách khách `DangO` chưa được đánh dấu vào nhóm Zalo tòa nhà, nút Mở Zalo (`https://zalo.me/<SĐT>`), nút Sao chép link nhóm của tòa, nút "Đã thêm" (mục 10.5). Nhân viên tự xử lý việc thêm và việc báo/xin ý kiến khách ngoài hệ thống.
24. **Quyền riêng tư và xóa dữ liệu (khách)**: trang trong tài khoản liệt kê dữ liệu CCCD đang lưu (che) và những gì sẽ bị xóa; nút "Xóa vĩnh viễn" **bị khóa kèm lý do** khi đang ở, đang chờ duyệt xếp phòng, còn hợp đồng hiệu lực hoặc (khuyến nghị) còn hóa đơn chưa thanh toán; khi mở khóa: tích xác nhận "không hoàn tác được và tài khoản sẽ bị xóa", nhập lại mật khẩu, xác nhận. Sau khi xóa: đăng xuất và về trang chủ. Trang công khai `/huong-dan-xoa-du-lieu` (tĩnh): điều kiện, hậu quả (tài khoản bị xóa, muốn thuê lại phải đăng ký mới bằng quét QR), các bước, cách liên hệ khi quên mật khẩu (đặt lại tại quầy rồi tự xóa).
25. **Khách cũ quay lại**: sau đăng nhập, khách `DaTraPhong` thấy "Chào mừng quay lại" với lịch sử thuê, nợ còn lại, nút "Gửi yêu cầu thuê" (hoặc "Cập nhật CCCD" nếu thẻ hết hạn, Q24); sau khi gửi thấy trạng thái chờ xác minh như lần đầu.

---

## 10. Giao diện bàn giao sang "xếp phòng"

Phần của tài liệu này kết thúc khi hồ sơ khách ở `DaXacMinh` (mức xác minh 1, đã xác minh SĐT) hoặc `DaXacMinh` mức 2 (đã đối chiếu thẻ gốc). Từ đây bên xếp phòng lo quyết định phòng, giá, dịch vụ, hợp đồng, hóa đơn.

### 10.1 Dữ liệu bàn giao (view đọc)

```sql
CREATE VIEW v_KhachChoXepPhong AS
SELECT k.MaKhach, k.HoTen, k.NgaySinh, k.GioiTinh, k.SDT, k.Email,
       k.LoaiKhach, k.MucXacMinh, k.NgayXacMinh,
       k.DiaChiThuongTru,                         -- cho tờ khai
       RIGHT(k.SoCCCD, 4) AS CCCDCuoi4,           -- số đầy đủ chỉ lấy qua SP có kiểm quyền
       t.MSSV, t.Truong, t.Lop, t.Khoa,
       k.SDTDaXacMinh, tk.MaTaiKhoan, tk.TenDangNhap AS SDTDangNhap
FROM KhachThue k
LEFT JOIN ThongTinSinhVien t ON t.MaKhach = k.MaKhach
LEFT JOIN TaiKhoan tk ON tk.MaKhach = k.MaKhach AND tk.IsDeleted = 0
WHERE k.TrangThaiHoSo = 'DaXacMinh' AND k.IsDeleted = 0 AND k.DaAnDanh = 0;
```
Số CCCD đầy đủ chỉ có qua SP `sp_KhachThue_LayDinhDanhDayDu(@MaKhach, @NguoiXem)` để ghi nhật ký (dùng khi lập hợp đồng/khai báo).

### 10.2 Hợp đồng giữa hai bên

| Bên | Việc | Cách gọi |
|---|---|---|
| Xếp phòng | Chỉ được tạo hợp đồng cho `KhachThue` có `TrangThaiHoSo = 'DaXacMinh'` (hoặc `DangO` khi gia hạn/chuyển phòng). | Kiểm tra qua `v_KhachChoXepPhong`/FK, **không** tự cập nhật `TrangThaiHoSo`. |
| Xếp phòng | Khi hợp đồng có hiệu lực **và** nhân viên đã bấm xác minh thẻ gốc (mức 2): chuyển hồ sơ sang `DangO`. | `sp_KhachThue_ChuyenDangO(@MaKhach, @MaHopDong, @NguoiThucHien)`. SP từ chối nếu `MucXacMinh < 2` hoặc trạng thái không phải `DaXacMinh`; tạo `KhaiBaoCuTru` qua hàm dưới. |
| Xếp phòng | Khi kết thúc/hủy hợp đồng và trả phòng: chuyển `DangO` → `DaTraPhong`. | `sp_KhachThue_ChuyenTraPhong(@MaKhach, @MaHopDong, @NguoiThucHien)`; nếu khách còn hợp đồng khác đang hiệu lực thì giữ `DangO`. |
| Xếp phòng | Tạo bản ghi khai báo cư trú. | `sp_KhaiBaoCuTru_TaoTuHopDong(@MaKhach, @MaHopDong, @NgayBatDau, @NgayKetThuc, @DiaChiLuuTru)`: nếu thời gian ≥ 30 ngày tạo `DangKyTamTru`, ngược lại `ThongBaoLuuTru` (nhân viên có thể đổi sang `KhongCan` kèm lý do); tính `HanKhai`. **Cần kiểm chứng** quy tắc 30 ngày (mục 4.2). Gia hạn hợp đồng cập nhật `NgayKetThuc` và tạo nhắc gia hạn tạm trú. |
| Xếp phòng | Snapshot dữ liệu khách vào hợp đồng/lịch sử hợp đồng lúc lập hoặc kích hoạt: **họ tên, SĐT, địa chỉ thường trú** (D23, mục 10.6); hóa đơn, biên lai hiển thị từ snapshot, không join `KhachThue`. **Số CCCD không nằm trong snapshot** (bị xóa theo D21 khi khách tự xóa). Nếu cần in số CCCD trên bản hợp đồng giấy/PDF thì đọc từ hồ sơ tại thời điểm in; bản đã in nằm ngoài hệ thống. | Đọc qua SP có ghi nhật ký. |
| Danh tính | Chặn các thao tác trái trạng thái (ví dụ ký hợp đồng cho hồ sơ `Khoa`, `Nhap`, `ChoXacMinh`, `TuChoi`). | Ràng buộc trong các SP `sp_HopDong_*` mới. |

### 10.3 Dữ liệu nguyện vọng của khách (do bên xếp phòng sở hữu)

Khách `DaXacMinh` gửi nguyện vọng (loại phòng, thời gian dự kiến, dịch vụ muốn dùng, ghi chú). Bảng và màn hình này do bên xếp phòng thiết kế. Phía danh tính chỉ đảm bảo: (a) khóa ngoại `MaKhach` tới `KhachThue`; (b) endpoint gắn vai trò `Tenant`, trạng thái hồ sơ `DaXacMinh`; (c) bảng cũ `DonDangKy` (`Database/01_Tables.sql:300-315`, `MaSinhVien NOT NULL`) chuyển sang `MaKhach` hoặc được thay thế.

### 10.4 Bất biến phải giữ (cả hai bên)

1. `DangO` ⇒ `MucXacMinh = 2` (ràng buộc `CK_KhachThue_DangO`).
2. Một `KhachThue` tối đa một `TaiKhoan` đang hoạt động (unique `UX_TaiKhoan_MaKhach`).
3. Không có hợp đồng `Có hiệu lực` cho khách khác `DaXacMinh`/`DangO`.
4. Đổi định danh (CCCD, họ tên, ngày sinh) sau khi hợp đồng đã ký chỉ bằng **khách tự quét lại** (`sp_KhachThue_QuetLaiDinhDanh`, nhân viên duyệt diff, có nhật ký, không nhập tay); hợp đồng đã ký giữ snapshot.
5. Mọi bảng cũ tham chiếu `MaSinhVien` (hợp đồng, hóa đơn, biên lai, kỷ luật, điểm rèn luyện, yêu cầu chuyển phòng) đổi sang `MaKhach` do bên tác động mã nguồn xử lý. Chưa có dữ liệu cũ nên chỉ là đổi lược đồ, không có `MaSinhVienCu` và không có bước migrate dữ liệu.
6. `DaXacMinh`/`DangO` ⇒ `SDTDaXacMinh = 1` (`CK_KhachThue_DaXM_SDT`); bên xếp phòng không tự đặt cờ này.
7. `DaThemNhomZalo = 1` chỉ đặt qua `sp_KhachThue_DanhDauThemNhomZalo` (khi `DangO`); khi khách đổi tòa hoặc trả phòng thì gọi `sp_KhachThue_DatLaiNhomZalo`.

### 10.5 Bàn giao nhóm Zalo tòa nhà

Nhân viên tự xử lý việc thêm khách vào nhóm và việc báo/xin ý kiến khách ngoài hệ thống (D15). Việc này chỉ làm được sau khi biết khách ở tòa nào nên thuộc luồng xếp phòng. Phần danh tính cung cấp dữ liệu và SP; phần "tòa hiện tại của khách" do bên xếp phòng cung cấp từ hợp đồng/phòng:

```sql
-- Khách đang ở nhưng chưa được đánh dấu vào nhóm Zalo của tòa hiện tại (hoặc đã chuyển tòa).
-- MaToaNhaHienTai lấy từ hợp đồng đang hiệu lực -> phòng -> tòa (bên xếp phòng viết phần JOIN này).
CREATE VIEW v_KhachChoThemNhomZalo AS
SELECT k.MaKhach, k.HoTen, k.SDT, tn.MaToaNha, tn.TenToaNha, tn.LinkNhomZalo
FROM KhachThue k
JOIN /* hợp đồng đang hiệu lực -> phòng */ ... AS ht ON ht.MaKhach = k.MaKhach
JOIN ToaNha tn ON tn.MaToaNha = ht.MaToaNha
WHERE k.TrangThaiHoSo = 'DangO' AND k.IsDeleted = 0 AND k.DaAnDanh = 0
  AND (k.DaThemNhomZalo = 0 OR k.MaToaNhaNhomZalo <> tn.MaToaNha);
```

| Bên | Việc | Cách gọi |
|---|---|---|
| Xếp phòng | Hiển thị màn hình "việc cần làm" (mục 9, item 23) từ `v_KhachChoThemNhomZalo`: nút Mở Zalo (`https://zalo.me/<SĐT>`), nút Sao chép link nhóm (`ToaNha.LinkNhomZalo`), nút "Đã thêm". | `sp_KhachThue_DanhDauThemNhomZalo(@MaKhach, @MaToaNha, @NguoiThucHien)` |
| Xếp phòng | Khi chuyển phòng sang tòa khác hoặc trả phòng. | `sp_KhachThue_DatLaiNhomZalo(@MaKhach, @NguoiThucHien, @LyDo)` |
| Xếp phòng / quản lý tòa | Nhập link nhóm của tòa ở form tòa nhà. | `sp_ToaNha_CapNhatLinkZalo(@MaToaNha, @LinkNhomZalo, @NguoiThucHien)` |
| Danh tính | Bảo đảm cột/cờ/SP ở trên và chỉ mục (mục 6.1, 6.7). Không kiểm tra đồng ý. | |

### 10.6 Snapshot chứng từ và điều kiện xóa CCCD

**Yêu cầu với bên xếp phòng (D23, đã chốt).** Khi khách xóa CCCD, họ tên/SĐT/địa chỉ trên hợp đồng, hóa đơn, biên lai cũ **không** bị xóa theo; chúng nằm trong **lịch sử hợp đồng**:

| Trường snapshot (lập lúc lập hoặc kích hoạt hợp đồng, bất biến sau đó) | Lấy từ |
|---|---|
| `HoTenKhach` | `KhachThue.HoTen` |
| `SDTKhach` | `KhachThue.SDT` |
| `DiaChiKhach` (địa chỉ thường trú, nguyên văn) | `KhachThue.DiaChiThuongTru` |
| **Không** vào snapshot | `SoCCCD`, `SoCMNDCu`, `NgaySinh`, `GioiTinh`, `NgayCapCCCD`, `QrRaw` (bị xóa theo D21) |

- Hóa đơn và biên lai hiển thị họ tên/SĐT/địa chỉ **từ snapshot của hợp đồng (hoặc của chính hóa đơn)**, **không join sang `KhachThue`**. Vì sau khi khách xóa, `KhachThue.HoTen = N'(đã xóa)'` và `SDT = NULL`; truy vấn nào còn join sang `KhachThue` để lấy tên sẽ hiện sai. Tên cột trên là đề xuất; bên xếp phòng chốt tên thật.
- Hợp đồng/hóa đơn tham chiếu `MaKhach` (không đổi, hồ sơ không bị xóa vật lý), nên liên kết không gãy; nhưng không còn cách nối với tài khoản mới nếu khách đăng ký lại (mục 5.10).
- Snapshot là dữ liệu cá nhân (tên, SĐT, địa chỉ) được giữ theo nghĩa vụ lưu chứng từ; thời hạn lưu và phạm vi **cần xác minh** (R4, Q22).

**Hàm điều kiện do bên xếp phòng cung cấp:** `fn_KhachDangRangBuocThue(@MaKhach)` trả mã lý do đầu tiên gặp: `HOP_DONG_HIEU_LUC` (còn hợp đồng hiệu lực hoặc khách `DangO`), `YEU_CAU_THUE_DANG_CHO` (nguyện vọng thuê, đề nghị hợp đồng hoặc duyệt xếp phòng đang chờ), `HOA_DON_CHUA_THANH_TOAN` (khuyến nghị chặn, cấu hình `XoaCCCD:ChanKhiConNo`, chưa chốt, Q23), hoặc rỗng. Hệ thống danh tính gọi hàm này trong `sp_KhachThue_XoaCCCD` và trong API `eligibility`. Bên xếp phòng cũng cung cấp cho hàng chờ nhân viên: số lần thuê trước, ngày trả phòng gần nhất, nợ còn lại (mục 5.11).

---

## 11. Đề xuất điều chỉnh giả định chung

| # | Giả định ban đầu | Đề xuất | Lý do |
|---|---|---|---|
| A1 | Trạng thái: `ChoXacMinh`, `DaXacMinh`, `DangO`, `DaTraPhong`, `TuChoi`, `Khoa` | **Thêm `Nhap`** (bản nháp trước khi nộp). | Cho phép tạo tài khoản trước, nộp hồ sơ sau, và tự dọn hồ sơ chưa nộp (giải phóng SĐT bị chiếm). |
| A2 | `DaXacMinh` là một mức | Thêm cột `MucXacMinh` (0, 1, 2); `DangO` đòi hỏi mức 2. | Xác minh online yếu trước mạo danh (không còn ảnh để so); thẻ gốc tại quầy là chốt chặn thực tế. |
| A3 | `TuChoi` kết thúc | Cho nộp lại tối đa 3 lần (`ChoPhepNopLai`, `SoLanNopLai`). | Ảnh mờ, nhập sai là lỗi thường gặp. |
| A4 | Vai trò `Tenant` | Đồng ý; bỏ hẳn `Student` và `User`; ràng buộc `Tenant` ⇔ `MaKhach NOT NULL`. | Loại bỏ nhánh vai trò mơ hồ (`CK_TaiKhoan_VaiTro` hiện cho phép `User`). |
| A5 | Định danh duy nhất `SoCCCD CHAR(12)` | `SoCCCD` cho phép NULL **chỉ** khi `DaAnDanh = 1`; unique không lọc `IsDeleted`. Nếu nhận khách nước ngoài: chuyển sang `LoaiGiayTo` + `SoGiayTo`. | Xóa theo yêu cầu chủ thể dữ liệu mà không phá khóa ngoại; Q10. |
| A6 | Tên đăng nhập | Khách dùng **SĐT di động** (10 số, `0xxxxxxxxx`); nhân viên/Admin giữ tên đăng nhập chữ-số bắt đầu bằng chữ cái; không dùng CCCD/MSSV. SĐT unique giữa các tài khoản đang hoạt động (index có lọc `IsDeleted = 0`). Email tùy chọn, không xác thực, không dùng đăng nhập hay khôi phục. | Chủ dự án quyết định; CCCD không phải bí mật; hai không gian tên tách nhau nên SĐT khách không đụng tên nhân viên. |
| A7 | (không có) | Thêm trường `LoaiKhach` (`SinhVien`, `NguoiLaoDong`, `Khac`). | Có thể dùng để phân biệt bảng giá/dịch vụ (bên xếp phòng quyết). |
| A8 | JWT 24 giờ, lưu `localStorage` | Access token 15 phút + refresh token xoay vòng; token giữ trong bộ nhớ. | Ảnh CCCD làm hậu quả của XSS nghiêm trọng hơn. |
| A9 | Auth/đăng ký nằm ở KTX-Admin | Giữ đăng nhập ở KTX-Admin; chuyển đăng ký công khai và upload của khách sang KTX-NguoiDung. | Giảm bề mặt ẩn danh ở service phát hành token. |
| A10 | Mã trạng thái tiếng Việt có dấu như hiện tại | Mã ASCII không dấu, nhãn do FE ánh xạ. | Tránh lỗi mã hóa/collation. |
| A12 | Có OTP (email/SMS) | **Không OTP.** Chống bot bằng Turnstile + rate limit; SĐT do nhân viên xác minh thủ công và là điều kiện `DaXacMinh`. | Chủ dự án quyết định; chi phí và thủ tục (mục 5.7). |
| A13 | Khách có thể nhập thông tin | **Không nhập tay định danh ở bất kỳ vai trò nào**: đăng ký bắt buộc quét camera hoặc tải ảnh có QR; server giải mã; trường chỉ đọc. | Chủ dự án quyết định (D17). |
| A14 | Khôi phục mật khẩu qua email/OTP | Nhân viên đặt lại tại quầy sau khi đối chiếu thẻ gốc; mật khẩu tạm một lần. | Chủ dự án quyết định (D16). |
| A15 | Lưu ảnh CCCD (hoặc không) | **Không lưu ảnh**; lưu chuỗi QR thô vào danh sách chỉ-thêm `LichSuQuetCCCD` (giữ đến khi khách tự xóa, D20/D21) cùng các trường tách ở `KhachThue`; mô-đun ảnh giấy tờ tắt mặc định. | Chủ dự án quyết định (D12); Q16. |
| A17 | Nhân viên có thể tạo/quét hộ khách tại quầy | **Không**: chỉ khách tự quét và đăng ký; nhân viên chỉ xác minh, duyệt, đối chiếu thẻ gốc. | Chủ dự án quyết định (D19). |
| A18 | Chuỗi QR thô có thời hạn lưu | **Không thời hạn tự động**; bảng chỉ-thêm `LichSuQuetCCCD`; chỉ khách tự xóa mới đặt NULL (D20, D21); rủi ro pháp lý R4 cần xác minh. | Chủ dự án quyết định; Q22. |
| A19 | Yêu cầu xóa dữ liệu qua hàng chờ nhân viên (30 ngày) | Khách **tự xóa tức thì** dữ liệu CCCD, đồng nghĩa xóa tài khoản, chỉ sau khi trả phòng (D21). | Chủ dự án quyết định. |
| A20 | Khách cũ đăng ký lại và nhân viên gộp hồ sơ trùng | Khách `DaTraPhong` **dùng lại tài khoản** và gửi yêu cầu thuê (D22); gộp hồ sơ chỉ còn cho trùng CCCD thật sự. | Chủ dự án quyết định. |
| A21 | Hóa đơn/hợp đồng đọc tên khách bằng join `KhachThue` | **Snapshot** họ tên/SĐT/địa chỉ trong lịch sử hợp đồng, không join (D23, mục 10.6). | Chủ dự án quyết định. |
| A16 | Có dữ liệu sinh viên cũ cần chuyển | **Không có dữ liệu cũ**, chỉ khách mới; bỏ `MigrateSinhVien`, `MaSinhVienCu`, đăng nhập MSSV. | Chủ dự án quyết định. |
| A11 | Admin có thể xem mọi thứ | Tách quyền: xem ảnh giấy tờ cần ghi nhật ký mỗi lần; xóa/ẩn danh/khóa chỉ `Admin`; `Officer` không xuất bản đầy đủ nếu cấu hình thắt chặt. | Nguyên tắc ít quyền nhất với dữ liệu nhạy cảm. |

---

## 12. Câu hỏi cần chủ dự án quyết định

Xếp theo mức ảnh hưởng đến thiết kế.

1. **Q1. Tư cách pháp lý của bên vận hành** (trường/doanh nghiệp/hộ kinh doanh/cá nhân cho thuê) và cơ sở có thuộc "ký túc xá/cơ sở lưu trú" phải thông báo lưu trú hay không? Quyết định: nghĩa vụ khai báo, miễn trừ đánh giá tác động dữ liệu, mức cần tư vấn luật về việc Cloudflare xử lý ảnh CCCD (chuyển dữ liệu ra nước ngoài).
2. **Q2. Chính sách ảnh và chuỗi QR thô**: đã chốt không lưu ảnh QR/CCCD; chuỗi QR thô lưu thành danh sách chỉ-thêm `LichSuQuetCCCD`, không có thời hạn tự động, chỉ khách tự xóa mới đặt NULL (D20, D21). Câu hỏi còn lại: quyền xem lịch sử của Officer (mặc định: chỉ bản che) và rủi ro pháp lý R4 (Q22). Thời hạn lưu của các trường định danh khác trong `KhachThue` vẫn theo Q5.
3. **Q3. Mức xác minh bắt buộc**: đồng ý rằng khách phải đến quầy xuất trình thẻ gốc trước khi nhận phòng (mức 2)? Vì không còn lưu ảnh, đây là bằng chứng danh tính duy nhất. Nếu có trường hợp nhận phòng từ xa thì cần quy trình thay thế (ví dụ video call), đánh giá rủi ro mạo danh cao hơn.
4. **Q4. Mức xác minh SĐT tối thiểu** (không dùng OTP): chỉ tra cứu Zalo (đã chấp nhận), hay bật thêm **mã đối chiếu 6 số** khách gửi qua Zalo (không tốn tiền, chứng minh khách nắm số), hay bắt buộc gọi điện? Đề xuất: tra Zalo + mã đối chiếu, gọi điện khi tra không ra. Cũng cần bấm thử một SĐT thật để chốt dạng link `0xxxxxxxxx` hay `84xxxxxxxxx`.
5. **Q5. Thời hạn lưu** các nhóm dữ liệu (bảng ở 8.7), kể cả thời hạn lưu chứng từ kế toán, dữ liệu khai báo cư trú.
6. **Q6. Mô hình xác thực nhân viên**: bật Cloudflare Access (gói miễn phí đủ số nhân viên? có IdP/MFA?) hay chỉ mật khẩu + khóa tài khoản? Có thêm TOTP không?
7. **Q7. Rủi ro dư của đăng ký không OTP** (mục 8.8): chấp nhận R1 (có thể dò SĐT đã đăng ký, bị giới hạn bằng Turnstile, rate limit và việc mỗi lần đăng ký cần một ảnh QR hợp lệ) và R2 (ai đó đăng ký trước bằng SĐT của người khác, nhân viên giải phóng tại quầy)? Có muốn thêm thông báo email tùy chọn (cần SMTP) hay không gửi gì tự động?
8. **Q8. Xử lý trùng CCCD**: chấp nhận "chỉ nhân viên thấy trùng, người đăng ký không biết" và quy trình nhân viên gọi cả hai SĐT? Hay muốn khách thấy "CCCD đã đăng ký, hãy ra quầy" (tiện hơn nhưng lộ ai từng đăng ký)?
9. **Q9. Khách dưới 18 tuổi**: có nhận không? Nếu có, quy trình ý kiến cha mẹ/người giám hộ (chỉ tại quầy)? Mặc định thiết kế: chặn đăng ký online dưới 18.
10. **Q10. Khách nước ngoài/hộ chiếu**: có nhận không? Nếu có cần `LoaiGiayTo` + `SoGiayTo` thay cho `SoCCCD` cố định, và quy trình khai báo lưu trú người nước ngoài khác, và SĐT nước ngoài (hiện chỉ nhận SĐT di động Việt Nam 10 số).
11. **Q11. Hạ tầng triển khai**: React tĩnh phục vụ từ đâu (Gateway, nginx/Caddy trên máy, Cloudflare Pages)? Kho ảnh nằm thư mục chung hay `VARBINARY(MAX)` trong DB? Dùng một hay hai hostname (khách/nhân viên)? Máy chủ chạy 24/7 và có sao lưu mã hóa chưa? Máy 1 lõi có đủ chạy cùng lúc Gateway, hai service, QR Server và SQL Server không?
12. **Q12. Hành vi khi Turnstile/Cloudflare lỗi**: đăng nhập nhân viên fail-open có kiểm soát hay fail-closed tuyệt đối? Có cần phương án vào khẩn cấp (cổng nội bộ trong mạng LAN)?
13. **Q13. Phạm vi `KhaiBaoCuTru`**: hệ thống chỉ lưu và xuất danh sách cho nhân viên nộp thủ công (đề xuất), hay chủ dự án muốn thêm bước nhắc cho khách tự khai tạm trú bằng VNeID (kênh nhắc: trang trạng thái hoặc nhân viên nhắn Zalo, vì không có email/SMS tự động)? Có cần mẫu "xác nhận chỗ ở" in sẵn, và công an địa phương có chấp nhận không?
14. **Q14. (đã đóng)** Dữ liệu sinh viên cũ: không có dữ liệu cũ, chỉ phục vụ khách mới (đã chốt).
15. **Q15. Cổng thanh toán, chữ ký điện tử cho hợp đồng**: ngoài phạm vi tài liệu này nhưng ảnh hưởng đến yêu cầu xác minh danh tính (hợp đồng điện tử cần mức xác thực nào?).
16. **Q16. Mô-đun ảnh giấy tờ**: xác nhận hiểu hệ quả của việc không lưu ảnh nào (mức 1 chỉ còn là rà soát dữ liệu quét + xác minh SĐT, mục 3.6) và để mô-đun ảnh tắt mặc định? Hay muốn bật lại để nhân viên có ảnh đối chiếu (và khi đó áp thời hạn lưu/mã hóa ở 8.6, 8.7)?
17. **Q17. Một lần quét thật để chốt parser**: gửi chuỗi thô từ một thẻ thật (tự che họ tên, số, địa chỉ nhưng **giữ nguyên dạng ngày**): ngày dạng `ddMMyyyy` hay có dấu; mẫu là CCCD gắn chip hay thẻ căn cước 2024; thẻ căn cước mới có số trường khác 7 không (khi đó phải bổ sung parser vì không có nhập tay thay thế).
18. **Q18. Quên mật khẩu chỉ tại quầy**: khách ở xa không đến quầy được thì xử lý thế nào (bắt buộc đến quầy, cho video call có đối chiếu thẻ, hay không hỗ trợ)? Mật khẩu tạm hạn 72 giờ có phù hợp?
19. **Q19. Kiểm tra chéo lệch giữa số CCCD và dữ liệu QR** (giới tính, năm sinh): mặc định chỉ cảnh báo (`Flag`) vì không có nhập tay thay thế cho thẻ ngoại lệ; hay từ chối (`Reject`, chặn hẳn các thẻ đó)?
20. **Q20. QR Server**: project bên thứ ba không có tệp LICENSE trong thư mục đã đọc, xác nhận quyền sử dụng với tác giả; ai vận hành và cập nhật; chấp nhận cache RAM thu nhỏ (20 mục/1 MB/60 giây) hay fork để bỏ cache giải mã (mục 8.12)?
22. **Q22. Pháp lý của xóa CCCD và lưu chuỗi QR thô (R4, cần xác minh)**: nghĩa vụ lưu hồ sơ tạm trú/lưu trú và chứng từ kế toán có buộc giữ số CCCD hay cấm xóa trong một thời hạn sau khi trả phòng không; việc chỉ cho xóa sau khi trả phòng và giữ chuỗi thô đến khi khách tự xóa có phù hợp quyền của chủ thể dữ liệu theo Luật 91/2025/QH15 và Nghị định 356/2025/NĐ-CP không; có cần xóa cả các dòng nhật ký cũ chứa CCCD đã che và bản sao lưu cũ. Tài liệu giữ nguyên quyết định cho đến khi chủ dự án đổi.
23. **Q23. Chặn xóa khi còn hóa đơn chưa thanh toán** (khuyến nghị **chặn**, chưa chốt): nếu không chặn, khách nợ có thể xóa tài khoản và đăng ký lại như người mới, làm mất khả năng truy thu qua tài khoản (bản ghi hợp đồng và snapshot vẫn còn để đòi nợ ngoài hệ thống). Mặc định thiết kế: `XoaCCCD:ChanKhiConNo = true`. Đã chốt: chỉ cho xóa sau khi trả phòng; họ tên/SĐT/địa chỉ trên chứng từ cũ không bị xóa (D23).
24. **Q24. Khách cũ quay lại có phải quét lại QR không?** Quyết định D22: dùng lại tài khoản, không đăng ký lại, mặc định không quét lại. **Khuyến nghị (chưa chốt):** bắt quét lại khi `NgayHetHanCCCD` đã qua hoặc nhân viên từ chối kèm "cần quét lại" (thẻ đổi, thông tin thường trú đổi); đối chiếu thẻ gốc (mức 2) làm lại ở mỗi lần nhận phòng; giữ xác minh SĐT nếu SĐT không đổi và còn trong 12 tháng.
21. **Q21. Dưới 18 tuổi** (liên quan Q9): hiện parser từ chối và không có nhập tay thay thế; vì nhân viên cũng không quét hộ (D19), người dưới 18 không thể đăng ký bằng thẻ của mình nếu bị chặn. Có cần ngoại lệ (ví dụ cho phép quét và gắn cờ "dưới 18, cần giấy tờ giám hộ" để nhân viên xử lý ở mức 2) không?

**Đã đóng theo quyết định của chủ dự án:** nhân viên nhập tay tại quầy khi QR hỏng (không có nhập tay); nhân viên quét hoặc tạo hồ sơ hộ khách (không có, chỉ khách tự quét, D19); quyền xóa theo yêu cầu (khách tự xóa tức thì, D21) và hệ quả với tài khoản (xóa tài khoản); chỉ xóa sau khi trả phòng; khách cũ thuê lại bằng tài khoản sẵn có (D22); họ tên/SĐT/địa chỉ trên chứng từ cũ giữ trong lịch sử hợp đồng (D23); dữ liệu sinh viên cũ (Q14); quy trình xin đồng ý và thêm nhóm Zalo (nhân viên tự xử lý); lưu ảnh QR (không lưu).
