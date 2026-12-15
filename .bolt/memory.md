# Project memory

## Product intent & audience

- Vite + React loyihasi; tibbiyot/sog'liqni saqlash platformasi ekanligi aniqlandi.
- Uch panel arxitekturasi: Admin, Doktor (Doctor), Bemor (Patient) panellari.
- Foydalanuvchi so'rovi o'zbek tilida keladi; javoblar va UI matnlari o'zbek tilida beriladi.
- Loyiha bo'yicha taqdimot slaydlari talab qilingan va ilova ichida alohida sahifa sifatida qo'shildi (8 slayd).

## Brand personality & voice

- Rasmiy, lekin tushunarli o'zbek tilidagi muloqot; taqdimot matnlari loyiha kontekstiga mos.
- Professionallik va tizimlilik ta'kidlangan (panelga ajratilgan rollar).

## Visual design & UX direction

- To'q (dark) fonda asoslangan dizayn; har bir bo'lim/mavzu o'z rang aktsenti bilan ajratiladi.
- Slayd sahifasi: nav tugmalari ("Keyingi"/"Orqaga"), klaviatura strelkalari bilan navigatsiya, pastda nuqtalar (dots) orqali slayd tanlash.
- Oxirgi slaydda "Ilovani ochish" CTA tugmasi — admin panelga yo'naltiradi.
- Slaydlar kirish (bosh) sahifasiga ulangan; sayt ochilganda birinchi slayd ko'rinadi.

## Decisions, constraints & rationale

- Slaydlar alohida fayl/fayllar sifatida ilova ichida qo'shildi — ko'rish va boshqarish qulayligi uchun.
- Kirish sahifasida mavjud bo'lmagan `Auth`/login komponentiga bog'langan xato aniqlandi va tuzatildi: admin va doktor panellari o'z login oynalarini to'g'ri ochadi.
- Build jarayonida mavjud bo'lmagan importlar (`Auth`) build muvaffaqiyatsizligiga olib keladi — importlarni tekshirish zarur.
- Rollarga asoslangan login oqimi mavjud; autentifikatsiya talablari va maxfiy ma'lumotlarni xavfsiz saqlash talabi qo'llaniladi (parol/tokenlar xotirada saqlanmaydi).

## Open questions & assumptions

- Bemor (Patient) panelining aniq imkoniyatlari to'liq aniqlanmagan — keyingi so'rovlarda aniqlashtirish kerak.
- Loyiha nomi va brending hujjatlarda aniq ko'rsatilmagan.
- Slaydlar statik yoki ma'lumotlardan dinamik generatsiya qilinishi kerakligi aniqlanmagan (hozircha statik kontent).