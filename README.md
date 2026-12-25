# UTA test markazi

Telegram bot va uning ichidagi test ilovasi. Fanlar: matematika, fizika, kimyo, biologiya, tarix, huquq, ona tili, rus tili, ingliz tili.

## Nimalar bor

| Kim uchun | Imkoniyat |
|---|---|
| O'quvchi | Nik va parol bilan ro'yxatdan o'tish, bepul va pullik testlar, har savoldan keyin yoki oxirida tahlil, umumiy va fanlar bo'yicha reyting, shaxsiy o'sish grafigi, video darslik va kitoblar |
| O'qituvchi | Test tuzish: qo'lda, tayyor matndan yoki o'z AI kaliti bilan (mavzu, rasm, PDF, Word, kutubxonadagi kitob). Savolga rasm va formula qo'yish, vaqt, izoh, natijalar tahlili |
| Bosh admin | Obuna berish, uzaytirish, bekor qilish; promokodlar (oylik, bir martalik, o'qituvchi uchun); majburiy kanallar; o'qituvchi ruxsatlari; testlarni tasdiqlash; hammaga xabar; zaxira nusxa |

## Serverga o'rnatish

**1. Bot.** Telegramda [@BotFather](https://t.me/BotFather) → `/newbot`. Bergan tokenni saqlab qo'ying, hech kimga yubormang.

**2. Baza.** [supabase.com](https://supabase.com) da bepul loyiha oching (region: Frankfurt). **Connect** → **Session pooler** manzilini nusxalab, `[YOUR-PASSWORD]` o'rniga baza parolini yozing. Aynan *Session pooler* kerak: *Direct connection* Render'da ishlamaydi.

**3. Server.** [Render](https://dashboard.render.com) → **New** → **Blueprint** → shu repo. U uchta qiymat so'raydi:

| Nomi | Qiymati |
|---|---|
| `BOT_TOKEN` | BotFather bergan token |
| `DATABASE_URL` | Supabase manzili |
| `ADMIN_PASSWORD` | Bosh admin paroli |

**4. Birinchi kirish.** Botda `/start` → ilovani oching → «Nikim bor, kirish» → admin niki va paroli. Bosh admin akkaunti faqat `ADMIN_TELEGRAM` dagi Telegramdan ochiladi. Shundan keyin u parolsiz kiradi.

**5. Majburiy kanal.** Botni kanalga admin qiling. Bot sizga «Majburiy qilish» tugmasini yuboradi.

## Doim ishlab turishi

- **Bepul reja.** Render bepul serverni 15 daqiqa jim tursa uxlatadi. `KEEP_AWAKE=true` buning oldini oladi. Oyiga 750 soat beriladi va u hamma bepul xizmatlaringizga umumiy, shuning uchun eski xizmatlarni to'xtatib qo'ying: aks holda soat tugab, hammasi oy oxirigacha o'chadi.
- **Pullik reja** (Starter) uxlamaydi va bunday cheklovi yo'q. O'quvchilar ko'payganda shunga o'ting.

## Ma'lumotlar

- Hammasi PostgreSQL'da: server qayta ishga tushsa ham o'chmaydi. Bazasiz serverda ilova ataylab ishga tushmaydi.
- Kitoblar Telegram xotirasida turadi, baza to'lib qolmaydi. Bot tokeni o'sha botniki bo'lib qolsa, kitoblar ham qoladi. Botni butunlay almashtirsangiz, kitoblarni qayta yuklash kerak.
- Har kuni bosh adminning Telegramiga zaxira nusxa boradi. Tiklash: `npm run restore -- uta-zaxira-....json.gz`

## Kompyuterda ishga tushirish

```
npm install
copy .env.example .env     # ADMIN_PASSWORD ni to'ldiring
npm start                  # http://localhost:3000
npm test                   # hamma sinovlar
node test/lib/tg-preview.js   # Telegram rejimini brauzerda ko'rish
```

## Kod tuzilishi

- `server/` — Express server. `bot.js` bot, `auth.js` kirish va obuna, `ai.js` AI bilan test tuzish, `jobs.js` eslatma va zaxira, `routes/` so'rovlar
- `public/` — ilova. `js/views/` ekranlar, `css/base.css` va `css/screens.css` dizayn, `img/e/` belgilar (Fluent Emoji, MIT)
- `test/` — sinovlar, `scripts/restore.js` — zaxiradan tiklash
