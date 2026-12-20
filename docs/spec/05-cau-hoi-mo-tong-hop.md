# Câu hỏi mở tổng hợp (spec 01–04)

Gộp từ mục câu hỏi của `01-nghiep-vu-hien-tai.md` (8.2), `02-dinh-danh-dang-ky-khach.md` (12), `03-xep-phong-gia-dich-vu-hoa-don.md` (12), `04-tac-dong-va-lo-trinh.md` (9.2). Đã bỏ các câu chủ dự án đã trả lời (D1–D15 ở spec 04). Câu trùng được gộp; cột "Nguồn" ghi số câu gốc, ví dụ `03-Q20` là câu Q20 của spec 03.

Mỗi câu có **mặc định đề xuất**. Câu nào chủ dự án không có ý kiến thì lấy mặc định. Ký hiệu ⚠️ đánh dấu chỗ các spec đang đề xuất khác nhau, cần chốt một phương án.

Trạng thái: chờ chủ dự án trả lời các câu còn lại (2026-12-21).

## Đã chốt trong đợt hỏi này (2026-12-21)

| # | Quyết định | Hệ quả |
|---|---|---|
| A3 | Tháng chuyển phòng: cả tháng tính tiền thuê theo giá hợp đồng cũ, giá mới từ tháng sau | Tiền thuê và điện nước cùng một quy tắc "một kỳ một phòng" |
| B1 | **Không thu cọc** | Bỏ toàn bộ phần cọc ở spec 03 (thu cọc, giữ chỗ chờ đóng cọc, khấu trừ, hoàn cọc, mất cọc); kích hoạt hợp đồng không còn chờ đóng cọc. Hóa đơn tháng cuối không còn khoản bảo đảm (xem B2) |
| B3 | Trễ hạn: chỉ đánh dấu quá hạn và nhắc, không phạt | Bỏ phí trễ hạn; nhân viên tự quyết hậu quả |
| F4 | Không nhận khách dưới 18 tuổi | Chặn ngay khi quét QR, báo rõ lý do; không có ngoại lệ |

## A. Hợp đồng và tiền thuê

| # | Câu hỏi | Mặc định đề xuất | Nguồn |
|---|---|---|---|
| A1 | Đơn vị thuê: theo giường, nguyên phòng, gia đình? Một hợp đồng cho một người hay nhiều người? | Theo giường, mỗi người một hợp đồng; thuê nguyên phòng để sau | 01-Q1, 01-Q18, 03-Q1 |
| A2 | Nguồn giá thuê | Nhân viên chốt giá trong hợp đồng khi duyệt, gợi ý từ bảng giá theo loại phòng | 01-Q1 |
| A3 | ⚠️ Tiền thuê trong tháng chuyển phòng: (A) cả tháng giá hợp đồng cũ, giá mới từ tháng sau; (B) chia theo ngày | (A), khớp quy tắc điện nước đã chốt. Spec 01 gợi ý "giá mới từ ngày chuyển" (tức B) | 03-Q20, 01-Q12 |
| A4 | Vào/ra giữa tháng tính tiền thế nào | Theo ngày thực ở, tính cả ngày vào và ngày ra, chia theo số ngày thực của tháng | 01-Q11, 03-Q7 |
| A5 | Hợp đồng bắt đầu từ ngày duyệt hay ngày nhận phòng; thời hạn mặc định; gia hạn; báo trước khi trả phòng | Từ ngày nhận phòng; 6 tháng; gia hạn thủ công; báo trước 30 ngày | 01-Q10, 03-Q7 |
| A6 | Có cho thuê ngắn hạn theo ngày/tuần không | Có giá theo ngày; thu theo quý để sau | 03-Q8 |
| A7 | ⚠️ Xác nhận hợp đồng: ai xác nhận, xác nhận online bằng gì | Khách đăng nhập bấm chấp thuận điều khoản (lưu bản điều khoản, thời điểm, IP); nhân viên kích hoạt sau khi thu cọc và đối chiếu thẻ gốc. Spec 03 đề xuất OTP email, **trái quyết định không OTP**, sẽ sửa | 01-Q5, 03-Q10 |
| A8 | Thời hạn giữ chỗ: chờ quản trị viên duyệt 48 giờ, khách xác nhận 72 giờ, đóng cọc 72 giờ | Như trên, gia hạn được một lần | 03-Q13 |
| A9 | Ngưỡng duyệt: nhân viên tự giảm tối đa bao nhiêu; hợp đồng dài bao lâu thì cần quản trị viên | Giảm tối đa 10%; hợp đồng trên 12 tháng cần quản trị viên | 03-Q12 |

## B. Cọc, thanh toán, nợ

| # | Câu hỏi | Mặc định đề xuất | Nguồn |
|---|---|---|---|
| B1 | ⚠️ Cọc bao nhiêu tháng; khi nào mất cọc; hoàn trong bao lâu; có bù tháng cuối không | Spec 01: 1 tháng; spec 03: 2 tháng. Mất cọc nếu trả phòng không báo trước (bật/tắt được); không bù tháng cuối; hoàn trong 7 ngày làm việc sau quyết toán | 01-Q3, 03-Q9 |
| B2 | Trả trước hay trả sau | Trả sau toàn bộ (hóa đơn tháng phát hành sau khi chốt chỉ số) | 03-Q2 |
| B3 | ⚠️ Quá hạn: ân hạn, phí trễ hạn, hậu quả | Spec 01: phí cố định, nhắc T+1/T+7/T+15; spec 03: 0,05%/ngày, trần 10%, ân hạn 3 ngày. Không tự động chặn hay chấm dứt hợp đồng | 01-Q8, 03-Q6 |
| B4 | Hình thức thanh toán | Tiền mặt và chuyển khoản, nhân viên ghi biên lai kèm mã tham chiếu; cổng thanh toán online để sau | 01-Q19, 03-Q14 |
| B5 | Hóa đơn: in/PDF, số liên tục, ngày khóa sổ, hóa đơn VAT | PDF nội bộ đánh số liên tục; khóa sổ ngày cố định hằng tháng; không xuất hóa đơn VAT (chỉ biên lai nội bộ) | 01-Q7, 03-Q15 |
| B6 | Còn hóa đơn chưa thanh toán thì có chặn Xóa CCCD không | Chặn | 02-Q23, 04-Q14 |

## C. Điện nước và dịch vụ

| # | Câu hỏi | Mặc định đề xuất | Nguồn |
|---|---|---|---|
| C1 | Phòng chưa gán biểu giá | Lấy biểu giá của tòa nhà, không có thì lấy biểu giá mặc định | 04-Q11 |
| C2 | Tháng chuyển phòng: người ở phòng mới gánh toàn bộ điện nước phòng mới tháng đó | Chấp nhận, ghi rõ trên màn hình chuyển phòng | 03-Q23 |
| C3 | Biểu giá điện dùng số nào; có cộng VAT không; có được thu cao hơn giá nhà nước không | Chủ dự án tự nhập biểu giá; không cộng VAT; pháp lý bán lại điện cần tự xác minh | 03-Q4 |
| C4 | Nước tính thế nào | Biểu giá theo phòng như điện, chia theo người nhân ngày | 03-Q5 |
| C5 | Ưu đãi riêng cho một khách (ví dụ miễn điện tháng đầu) | Không ghi đè biểu giá; dùng dòng giảm trừ trên hợp đồng do quản trị viên duyệt | 03-Q21 |
| C6 | Gán nhầm biểu giá cho kỳ đang chạy | Mở lại kỳ và lập phiếu điều chỉnh; không gán lùi ngày | 03-Q22 |
| C7 | Điện nước tiêu thụ khi phòng trống | Chủ chịu | 03-Q18 |
| C8 | Có cần thêm chế độ "miễn X số mỗi người" bên cạnh "theo phòng" | Không, chỉ theo phòng như đã chốt | 03-Q3 |
| C9 | Dịch vụ: tính theo tháng hay theo lượt; đăng ký theo khách | Đăng ký theo khách, có ngày hiệu lực, tính theo tháng (chia ngày khi bắt đầu/kết thúc giữa tháng) | 01-Q17, 03-Q16 |

## D. Xếp phòng và nội quy

| # | Câu hỏi | Mặc định đề xuất | Nguồn |
|---|---|---|---|
| D1 | Phòng nam/nữ/tự do | Có thuộc tính giới tính ở phòng, kiểm tra khi xếp | 01-Q4, 03-Q19 |
| D2 | Chuyển phòng: điều kiện, phí, ai duyệt | Không nợ quá hạn; nhân viên duyệt; không thu phí | 01-Q12 |
| D3 | Vi phạm và mức phạt; điểm rèn luyện | Bảng loại vi phạm kèm mức phạt mặc định, nhân viên sửa được; bỏ hẳn điểm rèn luyện | 01-Q9, 04-Q1 |

## E. Nhân viên và phân quyền

| # | Câu hỏi | Mặc định đề xuất | Nguồn |
|---|---|---|---|
| E1 | Officer (nhân viên) làm được gì, việc nào chỉ Admin | Nhân viên: xác minh khách và SĐT, đặt lại mật khẩu tại quầy, duyệt xếp phòng với giá trong khung, ghi chỉ số, thu tiền, lập hóa đơn kỳ. Admin: bảng giá, biểu giá, giảm trên 10%, hủy biên lai, phiếu điều chỉnh, tài khoản nhân viên. Chưa cần vai trò kế toán riêng | 01-Q6, 03-Q11, 04-Q7 |
| E2 | Bảo vệ đăng nhập nhân viên | Hostname riêng cho nhân viên đặt sau Cloudflare Access; khóa tạm 15 phút sau 5 lần sai; TOTP cho Admin nếu làm được | 01-Q13, 02-Q6, 04-Q5 |
| E3 | Cloudflare hoặc Turnstile lỗi thì sao | Đăng ký khách ngừng (không bỏ qua kiểm tra); nhân viên vào qua mạng LAN nội bộ | 02-Q12 |
| E4 | Xóa dữ liệu demo và tài khoản seed trước khi mở Internet, tạo Admin thật bằng quy trình riêng | Có | 01-Q16 |

## F. Định danh và đăng ký khách

| # | Câu hỏi | Mặc định đề xuất | Nguồn |
|---|---|---|---|
| F1 | Bắt buộc xuất trình thẻ gốc tại quầy trước khi nhận phòng | Có; không nhận phòng từ xa | 02-Q3 |
| F2 | Xác minh SĐT: chỉ tra Zalo, hay thêm mã đối chiếu 6 số khách gửi qua Zalo để chứng minh khách giữ số đó | Tra Zalo kèm mã đối chiếu; gọi điện khi tra không ra | 02-Q4 |
| F3 | Trùng số CCCD khi đăng ký | Chỉ nhân viên thấy cảnh báo trùng; người đăng ký chỉ thấy "đang chờ xác minh" | 02-Q8 |
| F4 | Khách dưới 18 tuổi | Hệ thống hiện chặn, và vì không có nhập tay nên người dưới 18 không có đường đăng ký. Đề xuất: cho đăng ký, gắn cờ "dưới 18" để nhân viên đòi giấy tờ giám hộ tại quầy | 02-Q9, 02-Q21 |
| F5 | Khách nước ngoài (hộ chiếu) | Không nhận ở giai đoạn này (chỉ CCCD và SĐT Việt Nam) | 02-Q10 |
| F6 | Quên mật khẩu khi khách ở xa | Bắt buộc đến quầy; mật khẩu tạm hết hạn sau 72 giờ | 02-Q18 |
| F7 | Số CCCD lệch với giới tính/năm sinh trong QR | Chỉ cảnh báo cho nhân viên, không chặn | 02-Q19 |
| F8 | Khách quay lại có phải quét lại QR không | Chỉ khi thẻ đã hết hạn hoặc nhân viên yêu cầu; đối chiếu thẻ gốc lại ở mỗi lần nhận phòng | 02-Q24 |
| F9 | Mô-đun ảnh giấy tờ (spec 02 giữ nhưng tắt mặc định) | Bỏ hẳn, vì đã chốt không lưu ảnh | 02-Q16 |
| F10 | Ai xem được số CCCD đầy đủ | Nhân viên thấy số đã che; Admin xem đủ, có ghi nhật ký truy cập | 01-Q14, 02-Q2 |
| F11 | Bảo vệ chuỗi CCCD gốc trong DB | Mã hóa ổ đĩa (BitLocker) và mã hóa bản sao lưu; mã hóa cột nếu bản SQL Server hỗ trợ | 04-Q6 |
| F12 | Khai báo tạm trú | Hệ thống lưu và xuất danh sách để nhân viên tự nộp; không nhắc khách qua VNeID | 02-Q13 |
| F13 | Có gửi email tự động không (đăng ký, đặt lại mật khẩu) | Không gửi gì tự động; chấp nhận rủi ro dò SĐT đã đăng ký (đã có Turnstile, giới hạn tần suất) | 02-Q7 |

## G. Hạ tầng và kỹ thuật

| # | Câu hỏi | Mặc định đề xuất | Nguồn |
|---|---|---|---|
| G1 | Dựng lại database sạch hay đổi tên từng bảng | Dựng lại sạch (phương án D) | 04-Q3, 01-Q15 |
| G2 | Công cụ migration | DbUp trong `KTX-Migrator` | 04-Q8 |
| G3 | Chạy dịch vụ thế nào; máy chạy 24/7 không | Dịch vụ Windows cho 3 service .NET, QR Server, proxy và `cloudflared` | 04-Q4, 02-Q11 |
| G4 | Một hay hai hostname; gói Cloudflare; tên miền đã ở Cloudflare chưa | Hai hostname: khách và `staff.` (sau Access) | 04-Q5, 02-Q11 |
| G5 | Mở Internet khi nào | Sau khi xong Giai đoạn 1–2 (đóng lỗ hổng nền); trước khi có đăng ký công khai thì đặt toàn bộ sau Cloudflare Access | 04-Q9 |
| G6 | QR Server: đặt mã ở đâu, ai rà soát, cache trong RAM | Ghim phiên bản trong `tools/qr-server/`; rà soát trước khi bật đăng ký công khai; giảm hoặc tắt cache | 04-Q12, 02-Q20 |
| G7 | Thời điểm đóng băng database | Ngay trước khi bật đăng ký công khai hoặc khi có hồ sơ thật đầu tiên, tùy cái nào đến trước | 04-Q13 |
| G8 | Sao lưu | Đầy đủ hằng ngày, mã hóa, giữ 14 ngày, thử khôi phục hằng tháng | 01-Q20 |
| G9 | Dọn các thư mục công cụ cũ (`.cursor/`, `.kiro/`) và ghi chú cũ khi `git init` | Giữ `.kiro/specs`, `.cursor/plans` như tài liệu lịch sử; viết lại `findings.md`, `progress.md`, `task_plan.md` | 04-Q10 |
| G10 | Tên bảng `DonDangKy` | Đổi theo GLOSSARY khi dựng lại schema (ví dụ yêu cầu thuê) | 04-Q2 |

## H. Pháp lý (chủ dự án tự xác minh, hệ thống không quyết thay)

| # | Nội dung | Nguồn |
|---|---|---|
| H1 | Tư cách pháp lý của bên cho thuê (cá nhân, hộ kinh doanh, doanh nghiệp) và nghĩa vụ thông báo lưu trú | 02-Q1 |
| H2 | Thời hạn phải lưu hồ sơ tạm trú và chứng từ kế toán; có mâu thuẫn với Xóa CCCD không; Luật 91/2025/QH15, Nghị định 356/2025/NĐ-CP (chưa kiểm chứng) | 02-Q5, 02-Q22 |
| H3 | Giá trị pháp lý của hợp đồng xác nhận online | 02-Q15, 03-Q10 |
| H4 | Quyền dùng QR Server (thư mục tải về không có LICENSE) | 02-Q20 |
| H5 | Bán lại điện nước: giá trần, VAT | 03-Q4 |

## I. Cần chủ dự án cung cấp (không phải quyết định)

| # | Nội dung | Nguồn |
|---|---|---|
| I1 | Một chuỗi QR thật đã che họ tên, số, địa chỉ nhưng giữ nguyên dạng ngày, để chốt parser (CCCD gắn chip hay thẻ căn cước 2024) | 02-Q17 |
| I2 | Bấm thử link `zalo.me/0xxxxxxxxx` và `zalo.me/84xxxxxxxxx` với một SĐT thật xem dạng nào mở được | 02-Q4 |
| I3 | Danh mục dịch vụ thật và giá | 03-Q16 |
| I4 | Biểu giá điện, nước muốn dùng (số bậc, giá từng bậc) | 03-Q4 |

## Chỗ lỗi thời trong spec gốc cần sửa sau khi chốt

- `03` Q10 đề xuất OTP email, trái quyết định không OTP.
- `03` Q17 hỏi chuyển đổi dữ liệu cũ, đã hết hiệu lực vì chưa có dữ liệu thật.
- `01` Q13 đề xuất xác minh email/điện thoại và CAPTCHA, đã được thay bằng SĐT + Zalo + Turnstile.
- `04` Q6 còn câu "giữ vĩnh viễn có thể mâu thuẫn quyền xóa", đã được xử lý bằng Xóa CCCD.
- Số hiệu quyết định khác nhau giữa các spec (spec 04 dùng D1–D15, spec 02 dùng D19–D23, spec 03 dùng C1–C4). Nên thống nhất về một danh sách khi sửa.
