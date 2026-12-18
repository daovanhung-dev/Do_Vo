# Một lời xin lỗi

Frontend được xuất thành site tĩnh cho GitHub Pages. Neon Function `dovoapi` xử lý đăng nhập admin, tạo lời mời và ghi sự kiện vào Neon Postgres. GitHub Pages không chạy FastAPI; `app.py` chỉ phục vụ xem trước cục bộ.

## Chuẩn bị Neon API

Project Neon đã có schema `apology_invites` và `apology_events`.

1. Cài Node.js 20 trở lên rồi chạy `npm ci`.
2. Đăng nhập Neon CLI và liên kết project:

   ```bash
   npx neon auth
   npx neon link --project-id billowing-rice-38220973
   ```

3. `.env` đã cho phép origin Pages của tài khoản `daovanhung-dev` và địa chỉ preview local. Nếu dùng custom domain, thêm origin HTTPS của domain vào `APP_ORIGINS`.
4. Deploy API:

   ```bash
   npm run neon:deploy
   npx neon functions get dovoapi -o yaml
   ```

   Lấy `invocation_url` từ kết quả. `ADMIN_PASSWORD` và `APP_SECRET` được nạp từ `.env`; không đưa chúng vào frontend hay GitHub Pages.

## Cấu hình GitHub Pages

1. Tạo GitHub repository cho project và đẩy nhánh `main` lên đó. Không commit `.env`, `.venv` hoặc `node_modules`.
2. Trong **Settings → Secrets and variables → Actions → Variables**, thêm `DO_VO_API_URL` bằng `invocation_url` của Neon Function. Đây là URL API công khai, không phải secret.
3. Trong **Settings → Pages**, đặt **Build and deployment → Source** thành **GitHub Actions**.
4. Push lên `main` hoặc chạy workflow **Deploy GitHub Pages** trong tab Actions.

Workflow tạo `_site/`, chép ảnh và nhạc vào đó, rồi triển khai bằng GitHub Pages Actions. Các đường dẫn dùng tương đối để site hoạt động cả ở `https://<owner>.github.io/<repository>/` lẫn custom domain.

GitHub Pages phục vụ site công khai. Link mời dùng token ngẫu nhiên trong URL fragment (`#t=...`), nên token không được gửi trong yêu cầu tải trang. Site chỉ gửi token tới Neon sau khi người nhận chọn đồng ý ghi nhận; lựa chọn xem riêng tư không gửi hoạt động. API chỉ cho phép origin trong `APP_ORIGINS`; các thao tác admin cần bearer token có thời hạn.

## Xem trước trên máy

Python 3.10 trở lên và Node.js 20 trở lên:

```bash
npm ci
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000 --no-access-log
```

Mở `http://127.0.0.1:8000/admin`. Nếu cần build site tĩnh thủ công, đặt biến `DO_VO_API_URL` thành URL Neon Function rồi chạy `python3 scripts/build_pages.py`.

Trang hiển thị rõ rằng thời điểm mở và các lựa chọn được lưu vào Neon cho admin xem. Việc ghi nhận lượt mở bắt đầu tự động khi mở link; người nhận có thể dừng ghi nhận các lựa chọn tiếp theo bằng nút trên trang. Không thu thập tên, email, vị trí hoặc thông tin thiết bị. Nút xóa trong admin xóa toàn bộ lời mời và nhật ký liên quan.
