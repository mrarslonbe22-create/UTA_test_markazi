# UTA test markazi

Telegram bot va uning ichidagi test ilovasi. Fanlar: matematika, fizika, kimyo, biologiya, tarix, huquq, ona tili, rus tili, ingliz tili.

## Nimalar bor

| Kim uchun | Imkoniyat |
|---|---|
| O'quvchi | Nik va parol bilan ro'yxatdan o'tish, bepul va pullik testlar, har savoldan keyin yoki oxirida tahlil, umumiy va fanlar bo'yicha reyting, shaxsiy o'sish grafigi, video darslik va kitoblar |
| O'qituvchi | Test tuzish: qo'lda, tayyor matndan yoki o'z AI kaliti bilan (mavzu, rasm, PDF, Word, kutubxonadagi kitob). Savolga rasm va formula qo'yish, vaqt, izoh, natijalar tahlili |
| Bosh admin | Obuna berish, uzaytirish, bekor qilish; promokodlar (oylik, bir martalik, o'qituvchi uchun); majburiy kanallar; o'qituvchi ruxsatlari; testlarni tasdiqlash; hammaga xabar; zaxira nusxa |

## Ishga tushirish: 3 ta qiymat

Hammasi bepul. Server Render'da `uta-markazi` nomi bilan turadi, unga uchta maxfiy qiymat kerak. Ularni faqat Render'ga yozing: kodga, chatga yoki GitHub'ga emas.

**1. `BOT_TOKEN`.** Telegramda [@BotFather](https://t.me/BotFather) → `/newbot` → bot nomi (masalan *UTA test markazi*) → bot manzili (`_bot` bilan tugaydi). U bergan uzun tokenni nusxalang.

**2. `DATABASE_URL`.** [supabase.com](https://supabase.com) → **Continue with GitHub** → yangi loyiha:
- *Database password*: faqat harf va raqamlardan iborat parol qo'ying va saqlab oling
- *Region*: **Central EU (Frankfurt)**

Loyiha tayyor bo'lgach yuqoridagi **Connect** → **Direct** → **Session pooler** manzilini nusxalang. Ichidagi parol o'rniga tegmang: baza parolini alohida `DATABASE_PASSWORD` qatoriga yozasiz. *Direct connection* emas: u Render'ning bepul serverida ishlamaydi.

**3. `ADMIN_PASSWORD`.** Bosh admin paroli, kamida 6 ta belgi. Esdan chiqsa, shu qiymatni o'zgartirib saqlang, admin paroli yangilanadi.

Render → `uta-markazi` → **Environment** → uchalasini qo'shing → **Save, rebuild, and deploy**. Biror narsa xato bo'lsa, server manzilini brauzerda oching: nima yetishmayotgani o'zbekcha yozib turadi.

**Birinchi kirish.** Botda `/start` → «Ilovani ochish» → **Kirish** → admin niki va paroli. Bosh admin akkaunti faqat `ADMIN_TELEGRAM` dagi Telegramdan ochiladi, keyingi safar parolsiz kiradi.

**Majburiy kanal.** Botni kanalga admin qiling, u sizga «Majburiy qilish» tugmasini yuboradi.

## Bepul reja haqida

- Render bepul serverni 15 daqiqa jim tursa uxlatadi. `KEEP_AWAKE=true` kunduzi buning oldini oladi. Tungi 2 dan 5 gacha server dam oladi: shu paytda kirgan odam bir daqiqacha kutadi.
- Oyiga 750 soat hamma bepul xizmatlaringizga umumiy. Bu ilova 650 soatcha oladi, shuning uchun eski, keraksiz xizmatlarni to'xtatib qo'ying (**Settings → Suspend**). Soat tugasa, hammasi oy oxirigacha o'chadi.
- Supabase bepul rejasi 500 MB baza beradi va bir hafta umuman ishlatilmasa to'xtaydi. Ilova ishlab tursa bunday bo'lmaydi.
- Serverni boshqa joyda noldan ochish uchun repo ichida `render.yaml` bor: Render → **New** → **Blueprint**.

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
