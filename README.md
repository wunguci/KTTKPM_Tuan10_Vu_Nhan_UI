# KTTKPM Tuần 10 - UI

Sinh viên: Trần Long Vũ  
MSSV: 22717471

## Mô tả

Frontend React cho ứng dụng đặt món ăn, gồm các chức năng:

- Đăng ký, đăng nhập.
- Xem danh sách món ăn.
- Thêm món vào giỏ hàng.
- Đặt hàng và thanh toán.
- Xem thông báo.
- Quản lý người dùng cho tài khoản admin.

## Resilience

UI đã tích hợp `httpClient` dùng chung cho các API:

- Retry: tự động gọi lại khi gặp lỗi network, `429` hoặc `5xx`.
- Rate Limiter: giới hạn request theo từng API host.
- Circuit Breaker: tạm dừng gọi API khi server lỗi lặp lại.
- Kiểm tra `userId` hợp lệ trước khi gọi checkout và notification.

## Cách chạy

```bash
npm install
npm run dev
```

## Kiểm tra build

```bash
npm run build
```

## Công nghệ

- React
- TypeScript
- Vite
- Axios
- React Router
