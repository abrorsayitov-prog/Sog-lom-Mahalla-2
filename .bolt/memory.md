# Project memory

## Product intent & audience

- Vite + React tibbiyot/sog'liqni saqlash platformasi; uch panel arxitekturasi: Admin, Doktor, Bemor.
- Investorlar uchun yo'naltirilgan: sayt birinchi ko'rinishda 8 slaydli pitch deck (investitsiya taqdimoti) ko'rsatadi.
- Foydalanuvchi so'rovlari o'zbek tilida; javoblar va UI matnlari o'zbek tilida.
- Pitch deck tuzilishi: 1) Muqova, 2) Muammo, 3) Yechim (uch panelli platforma), 4) Mahsulot (ishlayotgan namoyish), 5) Bozor hajmi (TAM/SAM/SOM, "Raqamli O'zbekiston"), 6) Biznes model (B2G obuna, B2C premium, B2B hamkorlik), 7) Raqobatdagi ustunlik (mahalliy fokus, uch tilda), 8) Investitsiya taklifi (mablag' maqsadi, 12 oylik maqsadlar).

## Brand personality & voice

- Rasmiy, tushunarli o'zbek tilidagi muloqot; professionallik va tizimlilik ta'kidlangan.
- Investorlar uchun kontent ishbilarmonlik, raqamlarga asoslangan va ishonch uyg'otadigan ohangda.

## Visual design & UX direction

- To'q (dark) fon; har bir slayd/mavzu o'z rang aktsenti bilan ajratiladi.
- Slayd navigatsiyasi: "Keyingi"/"Orqaga" tugmalari, klaviatura strelkalari, pastdagi nuqtalar (dots).
- Qo'shimcha imkoniyatlar: to'liq ekran rejimi, avtomatik namoyish (har ~9 soniyada slayd almashadi).
- Yuqori panelda (to'liq ekran tugmasi yonida) yashil "PDF yuklab olish" tugmasi; jarayonda yuklanish indikatori ko'rsatiladi.
- Oxirgi slaydda "Ilovani ochish" CTA — admin panelga yo'naltiradi.
- Slaydlar kirish sahifasi sifatida sayt ochilganda birinchi ko'rinadi.

## Decisions, constraints & rationale

- Slaydlar alohida fayl(lar) sifatida ilova ichida qo'shilgan — ko'rish va boshqarish qulayligi uchun; hozircha statik kontent.
- PDF eksport qo'shildi: barcha 8 slayd avtomatik aylanib chiqilib, har biri PNG sifatida 16:9 landscape PDF sahifasiga joylanadi; fayl "Sog'lom-Mahalla-2-investitsiya-taqdimoti.pdf" nomi bilan yuklab olinadi. Eksport boshlanganda avtomatik namoyish to'xtatiladi.
- Pitch deck mazmuni avvalgi umumiy taqdimotdan investor formatiga moslab qayta yozildi, navigatsiya imkoniyatlari saqlab qolindi.
- Kirish sahifasidagi mavjud bo'lmagan `Auth` komponentiga bog'liq xato tuzatilgan: admin va doktor panellari o'z login oynalarini to'g'ri ochadi. Mavjud bo'lmagan importlar build muvaffaqiyatsizligiga olib keladi — importlarni tekshirish zarur.
- Rollarga asoslangan login oqimi mavjud; autentifikatsiya talablari va maxfiy ma'lumotlarni xavfsiz saqlash talabi qo'llaniladi (parol/tokenlar xotirada saqlanmaydi).

## Open questions & assumptions

- Slaydlardagi raqamlar (37 mln aholi, 100 mahalla maqsadi, TAM/SAM/SOM ko'rsatkichlari) taxminiy namona — real ma'lumotlar foydalanuvchidan kutilmoqda.
- Bemor panelining aniq imkoniyatlari to'liq aniqlanmagan.
- Loyiha nomi ("Sog'lom Mahalla" fayl nomida ishlatilgan) va brending hujjatlarda aniq tasdiqlanmagan.
- Slaydlar statik yoki dinamik generatsiya qilinishi kerakligi aniqlanmagan (hozircha statik).
- PDF eksport PNG asosidagi raster sahifalar sifatida tushadi; vektor/matn qidiriladigan PDF kerakligi aniqlanmagan.