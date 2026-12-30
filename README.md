# Nitro Racing

## اجرا روی کامپیوتر
داخل پوشهٔ `racer`:

    python -m http.server 8000

سپس `http://localhost:8000` را باز کنید. باز کردن مستقیم `index.html` کار نمی‌کند.
برای دریافت Three.js اینترنت لازم است.

## اجرا روی گوشی اندروید
کنترل کج‌کردن (Tilt) فقط در HTTPS یا localhost کار می‌کند. بهترین راه:

1. در گوشی USB debugging را روشن کنید و آن را با کابل وصل کنید.
2. در Chrome کامپیوتر `chrome://inspect/#devices` را باز کنید.
3. در Port forwarding پورت `8000` را به `localhost:8000` وصل کنید.
4. در Chrome گوشی `http://localhost:8000` را باز کنید.

## کیبورد
گاز: ↑/W · ترمز: ↓/S · فرمان: ←→ یا A/D · نیترو: Space · توقف: Esc

## اضافه کردن مدل‌ها
فایل‌ها را با نام‌های داخل `js/config.js` در پوشهٔ `models/` بگذارید.

- هر چرخ یک node جدا باشد و نامش شامل `wheel` باشد. چرخ‌های جلو: `front` یا `FL` / `FR`.
  کالیپر ترمز نباید داخل node چرخ باشد، وگرنه همراه آن می‌چرخد.
- نام متریال رنگ بدنه شامل `paint` یا `body` و چراغ عقب شامل `tail` باشد.
- اگر ماشین برعکس حرکت کرد: `rotationY: Math.PI`.
- برای موبایل: هر مدل زیر حدود ۱۰۰ هزار مثلث، تکسچر 1K، تعداد متریال کم.
  `lodFile` (نسخهٔ سبک) برای ۶۰ فریم خیلی کمک می‌کند.

## محیط‌ها (js/zones.js)
جاده هر ۲۴۰۰ متر تکرار می‌شود: جنگل و دریاچه، شهر آن‌طرف دریاچه، تونل بتنی، پل کابلی روی دریاچه، بیابان با کاکتوس و مسا.
آب‌وهوا چرخه‌ی جدا دارد (هر ۱۵۰۰ متر): روز، غروب، شب، باران، مه، برف.

## محدودیت‌ها
- ماشین‌های فعلی جایگزین خنثی هستند (فقط اندازه‌ها فرق دارد)، نه شبیه ماشین واقعی.
- Ambient occlusion از نوع ساده است (سایهٔ تماس و تیره کردن گوشه‌ها)، نه SSAO.
- مه حجمی تقریبی است (مه ارتفاعی)، نه ray-marching.
- انعکاس سطح آب دریاچه تقریبی است.
- در Low انعکاس، bloom، سایه و motion blur خاموش‌اند.

## Credits
[Mercedes Benz G-class W263](https://sketchfab.com/search?q=Mercedes+Benz+G-class+W263&type=models) by Lexyc16, CC BY 4.0. Rescaled and repainted in game.
- [2022 BMW M5 CS](https://sketchfab.com/3d-models/2022-bmw-m5-cs-dc34c3fd9056460da48317ce0ff6b998) by Ddiaz Design, CC BY-NC-SA 4.0 (non-commercial)
- [PORSHE GT3 RS](https://sketchfab.com/3d-models/porshe-gt3-rs-699799e735854ef582ae2aeea90b05d2) by blenderbett, CC BY 4.0
- [Mercedes Benz Cls 63](https://sketchfab.com/3d-models/mercedes-benz-cls-63-22c7bc280dcd4552bbd5e6868a94d21f) by romanian_guy_0069, CC BY 4.0
