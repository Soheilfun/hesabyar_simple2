# حساب‌یار ساده — نسخهٔ شخصی

نسخهٔ سبک، ساده و سریع «حساب‌یار» مخصوص مصارف شخصی:

- **ثبت هزینه‌ها و درآمدها**: دسته‌بندی‌های شخصی، نمودار روزانه و ماهانه، ترکیب هزینه‌ها و خروجی CSV.
- **مدیریت محصولات**: قیمت فروش و خرید، موجودی، هشدار کم‌موجودی، فروش سریع، تغییر درصدی قیمت، مخفی‌سازی در فروشگاه، و **صفحهٔ اکسل داخل سایت** (با حرکت `Enter` / `Space` / `Tab` و ورود/خروجی مستقیم فایل `.xlsx`).
- **فروشگاه آنلاین عمومی (`/shop.html`)**: ویترین عمومی بدون نیاز به رمز + سبد خرید + کنترل موجودی سمت سرور + صفحهٔ مدیریت سفارش‌ها با تکمیل و لغو (همراه با برگشت موجودی).
- **کار آفلاین + همگام‌سازی خودکار روی Cloudflare D1** + پشتیبان‌گیری و بازیابی JSON + نصب به‌شکل PWA.

## راه‌اندازی روی Cloudflare Workers

### ۱) ساخت دیتابیس D1
```bash
npx wrangler d1 create hesabyar_simple
```
مقدار `database_id` را در [wrangler.toml](wrangler.toml) قرار دهید و سپس جدول‌ها را بسازید:
```bash
npx wrangler d1 execute hesabyar_simple --remote --file=./schema.sql
```

### ۲) تنظیم Variables and Secrets در پنل Cloudflare
در **Workers & Pages → `hesabyar-simple` → Settings → Variables and Secrets**:
- `APP_PASSWORD` (Secret): رمز ورود شما
- `AUTH_SECRET` (Secret): رشتهٔ تصادفی بلند (حداقل ۳۲ کاراکتر)

### ۳) دیپلوی
```bash
npx wrangler deploy
```
