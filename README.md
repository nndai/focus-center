# Focus Center (AetherOS)

Không gian làm việc cá nhân thuần Bento (không Header, không Sidebar, không Footer): quản lý nhiệm vụ theo ngày/tuần, lịch hover xem nhiệm vụ tuần này, ghi chú mỗi ngày lưu DB, nhạc nhúng YouTube, Pomodoro chỉnh giờ trực tiếp, game nông trại mini tự hành (`Đại-01`) và trợ lý AI cá nhân truy cập trực tiếp DB.

## Chạy cục bộ (Development)

```bash
cp .env.example .env
npm install
npm run dev
```

Mở `http://localhost:3000`.
- Mặc định là **Chế độ Khách (Guest)** dùng dữ liệu mẫu (`localStorage`).
- Mở **Settings** (`Ctrl + ,` hoặc icon góc trên) và nhập `OWNER_PASSWORD` trong `.env` để mở khóa **Chế độ Chủ sở hữu (Owner)**.

## Triển khai chuẩn Docker

```bash
cp .env.example .env
docker compose up -d --build
```

## Triển khai trên điện thoại (Termux + PM2, không Docker)

1. Push code lên nhánh `main` — GitHub Actions (`.github/workflows/ci-cd.yml`) sẽ tự chạy `verify` → `test` → `build` và tạo artifact `focus-center-standalone.tar.gz`.
2. Trên điện thoại (Termux), tải file `focus-center-standalone.tar.gz` về thư mục dự án (nơi chứa `.env` và thư mục `data/`), sau đó chạy:

```bash
chmod +x scripts/deploy-termux.sh
./scripts/deploy-termux.sh focus-center-standalone.tar.gz
```

## Tài liệu thiết kế

Xem đầy đủ phân tích chức năng, nghiệp vụ và database tại `.brainstorm/system-analysis.md`.
