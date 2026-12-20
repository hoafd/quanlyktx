# Giữ kiến trúc 3 service (Gateway + Admin + NguoiDung)

Hệ thống chỉ có một người vận hành, có trùng lặp mã giữa KTX-Admin và KTX-NguoiDung, và gộp thành một API duy nhất sẽ đơn giản hơn. Dù vậy, chủ dự án (2026-12-21) quyết định giữ nguyên 3 service: Ocelot Gateway (8000), KTX-Admin (8001), KTX-NguoiDung (8002). Lý do là để hạn chế số việc phải làm lại khi đổi mô hình người thuê, chỉ sửa lỗi bên trong kiến trúc hiện có.

## Considered Options

- **Gộp thành 1 API .NET, bỏ Ocelot:** dễ chạy và bảo trì hơn, nhưng phải viết lại định tuyến, phân quyền và frontend. Bị loại vì khối lượng việc lớn.

## Consequences

- Gateway là cửa vào duy nhất từ bên ngoài. Admin và NguoiDung chỉ nghe `127.0.0.1`.
- Gateway phải tự validate JWT và khai báo route tường minh, không dùng catch-all (xem GW-03 trong `docs/audit/04-nguoidung-gateway.md`).
- Khóa JWT, cấu hình lỗi và quy ước response phải đồng bộ giữa 2 backend. Phần mã dùng chung (truy cập dữ liệu, xử lý lỗi) nên tách thành thư viện chung thay vì sao chép.
