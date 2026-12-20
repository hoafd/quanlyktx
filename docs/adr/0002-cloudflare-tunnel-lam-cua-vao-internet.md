# Đưa hệ thống lên Internet qua Cloudflare Tunnel

Chủ dự án (2026-12-21) chọn Cloudflare Tunnel (`cloudflared`) làm đường duy nhất từ Internet vào hệ thống, thay cho việc mở cổng hay thuê VPS có IP công khai. Máy chủ không mở cổng inbound nào. HTTPS do Cloudflare kết thúc, và mọi service chỉ nghe `127.0.0.1`.

## Consequences

- IP thật của client đến qua header `CF-Connecting-IP`. Rate limit, khóa đăng nhập và log phải đọc header này, và chỉ tin header khi request đến từ localhost.
- Frontend phải gọi API bằng đường dẫn tương đối, cùng origin, thay vì `http://localhost:8000` như hiện tại.
- Có sẵn các công cụ của Cloudflare: Turnstile (CAPTCHA cho đăng ký công khai), WAF và Rate Limiting Rules, Cloudflare Access (bảo vệ thêm khu vực nhân viên).
- Phụ thuộc vào tài khoản Cloudflare. Token của tunnel là secret phải được bảo vệ như khóa JWT.
