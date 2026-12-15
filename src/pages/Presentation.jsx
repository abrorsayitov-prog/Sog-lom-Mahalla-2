import React, { useState, useEffect, useCallback } from 'react';
import { jsPDF } from 'jspdf';
import {
  HeartPulse, ShieldCheck, Stethoscope, Pill, Globe, Languages,
  Smartphone, ChevronRight, ChevronLeft, Target, Layers, Users,
  Star, ArrowRight, Play, Pause, Maximize, Minimize, Home, FileDown, Loader2
} from 'lucide-react';

const slides = [
  {
    id: 'title',
    icon: HeartPulse,
    accent: 'cyan',
    title: "Sog'lom Mahalla 2",
    subtitle: 'Mahalla shifokori va bemorlarni bir tizimda bog\'laydigan raqamli salomatlik platformasi — investorlar uchun investitsiya taklifi',
    tag: 'Investitsiya taklifi',
    bullets: [
      'Savdo: O\'zbekistonda 37 million aholi, faqat 1,5% rivojlangan raqamli tibbiyot',
      'Ishlaydigan mahsulot: uch panelli platforma allaqachun tayyor va namoyish qilingan',
      'Kengayish modeli: bir mahalla bilan boshlab, butun respublikaga targ\'ib qilish',
      'Bizga qo\'shiling: dastlabki bosqichga investitsiya — tez o\'sish imkoniyati'
    ]
  },
  {
    id: 'muammo',
    icon: Target,
    accent: 'orange',
    title: 'Katta muammo — katta bozor',
    subtitle: 'Mahalla shifokorlari bemorlar kuzatuvini hozirgacha qog\'ozda yuritadi',
    bullets: [
      'Dori qabul qilinishi qog\'ozda nazorat qilinadi — ma\'lumot yo\'qoladi',
      'Bemor dori vaqtini eslab qolishi qiyin, parxez jadvali yo\'q',
      'Vrachlar ro\'yxati markazlashgan emas — tirik aloqa yo\'q',
      'Natija: davolanish samaradorligi past, takroriy qabul qimmatga tushadi'
    ]
  },
  {
    id: 'yechim',
    icon: Layers,
    accent: 'blue',
    title: 'Yechimimiz: uch panelli platforma',
    subtitle: 'Har bir foydalanuvchi roli uchun alohida kirish va alohida imkoniyatlar',
    bullets: [
      'Admin — vrachlarni ro\'yxatga oladi, tizimni boshqaradi',
      'Doktor — bemorni qabul qiladi, dori va parxez tayinlaydi',
      'Bemor — o\'z dorilarini ko\'radi, shifokorga baho beradi',
      'O\'zbek, rus va ingliz tillarida — butun mamlakat bo\'ylab ishlashga tayyor'
    ]
  },
  {
    id: 'mahsulot',
    icon: Smartphone,
    accent: 'green',
    title: 'Mahsulot allaqachun ishlaydi',
    subtitle: 'Faqat g\'oya emas — to\'liq ishlaydigan namoyish qilingan mahsulot',
    bullets: [
      'Admin paneli: vrachlar ro\'yxati, tizim boshqaruvi, faollik ko\'rsatkichlari',
      'Doktor paneli: bemor qabuli, avtomatik ID va parol yaratish, dori nazorati',
      'Bemor paneli: dori rejimi, parxez, shifokorga onlayn baho berish',
      'PWA texnologiyasi: ilovani telefonga o\'rnatish mumkin — alohida dastur shart emas'
    ]
  },
  {
    id: 'bozor',
    icon: Users,
    accent: 'cyan',
    title: 'Bozor hajmi va imkoniyat',
    subtitle: 'O\'zbekistonda raqamli salomatlik bozori hozir boshlanmoqda',
    bullets: [
      'TAM: 37 million aholi, 10 000+ mahalla va oilaviy poliklinika',
      'SAM: shahar va tuman markazlari — 8 million foydalanuvchi segmenti',
      'SOM: birinchi yilda 100 mahalla, 2 000+ shifokor va 50 000 bemor maqsadi',
      'Davlat dasturlari: "Raqamli O\'zbekiston" strategiyasi bilan to\'g\'ri keladi'
    ]
  },
  {
    id: 'biznesmodel',
    icon: Star,
    accent: 'orange',
    title: 'Biznes model',
    subtitle: 'Barqaror daromad oqimlari — obuna va hamkorlik',
    bullets: [
      'B2G: mahalla va poliklinikalar uchun oylik obuna (har shifokor uchun)',
      'B2C: bemorlar uchun qo\'shimcha premium xizmatlar (eslatma, oilaviy kabinet)',
      'B2B: dori va vitamin sotuvchilari bilan hamkorlik — reklama va ma\'lumot tahlili',
      'Model: arzon kirish — ko\'p foydalanuvchi — barqaror daromad'
    ]
  },
  {
    id: 'raqobat',
    icon: ShieldCheck,
    accent: 'blue',
    title: 'Raqobatdagi ustunligimiz',
    subtitle: 'Nega aynan bizning yechim g\'olib bo\'ladi',
    bullets: [
      'Mahalliy fokus: mahalla shifokori va bemor o\'rtasidagi bog\'lovchi bo\'g\'in',
      'Uch tilda ishlash — boshqa raqobatchilar faqat rus tilida',
      'Texnik jihatdan tez va arzon: zamonaviy veb-texnologiyalar, kam xarajat',
      'Kirish to\'sig\'i past: har qanday qurilmadan ishlaydi, o\'rnatish shart emas'
    ]
  },
  {
    id: 'taklif',
    icon: Star,
    accent: 'orange',
    title: 'Investitsiya taklifi',
    subtitle: 'Keyingi bosqichga chiqish uchun sherik izlaymiz',
    bullets: [
      'Mablag\' maqsadi: bulutli baza, SMS eslatmalar, mobil ilova va marketing',
      'Maqsad: 12 oyda 100 mahalla, 2 000 shifokor va 50 000 faol bemor',
      'Keyingi qadamlar: shifokor bilan onlayn muloqot, tahliliy hisobotlar',
      'Taklif: bugun demo bilan tanishing — keyingi savol sizniki'
    ]
  }
];

const accentStyles = {
  cyan: { text: 'text-cyan-300', border: 'border-cyan-500/30', bg: 'bg-cyan-500/10', glow: 'rgba(6,182,212,0.18)' },
  blue: { text: 'text-blue-300', border: 'border-blue-500/30', bg: 'bg-blue-500/10', glow: 'rgba(59,130,246,0.18)' },
  purple: { text: 'text-violet-300', border: 'border-violet-500/30', bg: 'bg-violet-500/10', glow: 'rgba(139,92,246,0.18)' },
  orange: { text: 'text-orange-300', border: 'border-orange-500/30', bg: 'bg-orange-500/10', glow: 'rgba(249,115,22,0.18)' },
  green: { text: 'text-emerald-300', border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', glow: 'rgba(16,185,129,0.18)' }
};

const AUTO_MS = 9000;

export default function Presentation() {
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const slide = slides[index];
  const a = accentStyles[slide.accent];
  const Icon = slide.icon;

  const next = useCallback(() => {
    setIndex((i) => (i + 1) % slides.length);
  }, []);
  const prev = useCallback(() => {
    setIndex((i) => (i - 1 + slides.length) % slides.length);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); setAuto(false); next(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); setAuto(false); prev(); }
      if (e.key === 'Escape' && document.fullscreenElement) document.exitFullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev]);

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(next, AUTO_MS);
    return () => clearInterval(t);
  }, [auto, next]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  const exportPdf = async () => {
    setExporting(true);
    setAuto(false);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'px', format: [1280, 720] });

      for (let i = 0; i < slides.length; i++) {
        setIndex(i);
        // Slayd almashinishi va animatsiya tugashini kutamiz
        await new Promise((r) => setTimeout(r, 300));
        const el = document.getElementById('slide-card');
        if (!el) continue;
        const canvas = await html2canvas(el, {
          scale: 2,
          backgroundColor: '#020617',
          logging: false,
          useCORS: true
        });
        const img = canvas.toDataURL('image/jpeg', 0.92);
        if (i > 0) doc.addPage([1280, 720], 'landscape');
        doc.addImage(img, 'JPEG', 0, 0, 1280, 720);
      }

      doc.save("Sog'lom-Mahalla-2-investitsiya-taqdimoti.pdf");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans relative overflow-hidden flex flex-col">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-blue-900/30 via-slate-950 to-slate-950"></div>
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full blur-[130px] transition-colors duration-700"
        style={{ background: `radial-gradient(circle, ${a.glow}, transparent 70%)` }}
      ></div>

      <header className="relative z-10 flex justify-between items-center px-4 sm:px-6 py-4 bg-slate-900/60 backdrop-blur-md border-b border-white/10">
        <button
          onClick={() => setIndex(0)}
          className="flex items-center gap-2 text-cyan-400 font-bold tracking-wider hover:text-cyan-300 transition-colors"
        >
          <HeartPulse className="w-5 h-5" /> Sog'lom Mahalla 2
        </button>
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden sm:flex items-center gap-2 text-sm text-slate-400">
            <Languages className="w-4 h-4 text-cyan-400" />
            Investitsiya taqdimoti
          </span>
          <button
            onClick={() => setAuto((v) => !v)}
            title={auto ? 'Avtomatik namoyishni to\'xtatish' : 'Avtomatik namoyishni boshlash'}
            className={`p-2.5 rounded-xl border transition-all ${auto ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300' : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-700'}`}
          >
            {auto ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            onClick={exportPdf}
            disabled={exporting}
            title="Taqdimotni PDF sifatida yuklab olish"
            className="flex items-center gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-sm font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-all disabled:opacity-50 disabled:cursor-wait"
          >
            {exporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="hidden sm:inline">PDF tayyorlanmoqda...</span>
              </>
            ) : (
              <>
                <FileDown className="w-4 h-4" />
                <span className="hidden sm:inline">PDF yuklab olish</span>
              </>
            )}
          </button>
          <button
            onClick={toggleFullscreen}
            title="To'liq ekran"
            className="p-2.5 rounded-xl bg-slate-800/80 border border-white/10 text-slate-300 hover:bg-slate-700 transition-all"
          >
            {fullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
          <a
            href="/admin"
            className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-slate-800/80 border border-white/10 text-slate-300 hover:bg-slate-700 transition-all"
          >
            <Home className="w-4 h-4" /> Admin panel
          </a>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 py-6">
        <div key={slide.id} className="w-full max-w-4xl animate-[fadeIn_0.4s_ease-out]">
          <div id="slide-card" className={`bg-slate-900/60 backdrop-blur-xl border ${a.border} rounded-3xl shadow-2xl p-6 sm:p-12`}>
            <div className="flex items-center gap-4 mb-8">
              <div className={`w-16 h-16 shrink-0 ${a.bg} ${a.text} rounded-2xl flex items-center justify-center border ${a.border}`}>
                <Icon className="w-8 h-8" />
              </div>
              <div>
                <p className={`text-xs font-bold uppercase tracking-widest ${a.text}`}>{slide.tag}</p>
                <h2 className="text-2xl sm:text-4xl font-black leading-tight">{slide.title}</h2>
              </div>
            </div>

            <p className="text-base sm:text-lg text-slate-300 mb-8 border-l-4 pl-4 border-slate-600/50 leading-relaxed">{slide.subtitle}</p>

            <ul className="space-y-3 sm:space-y-4">
              {slide.bullets.map((b, i) => (
                <li
                  key={i}
                  className="flex items-start gap-3 bg-slate-950/40 rounded-2xl p-3.5 sm:p-4 border border-white/5 hover:border-white/15 transition-colors"
                  style={{ animation: `fadeIn 0.5s ease-out ${i * 0.12}s backwards` }}
                >
                  <span className={`mt-0.5 w-7 h-7 shrink-0 rounded-lg ${a.bg} ${a.text} flex items-center justify-center text-sm font-bold`}>{i + 1}</span>
                  <span className="text-sm sm:text-base text-slate-200 leading-relaxed">{b}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </main>

      <footer className="relative z-10 px-4 sm:px-6 py-4 sm:py-5 bg-slate-900/60 backdrop-blur-md border-t border-white/10">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <button
            onClick={prev}
            className="flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl font-bold text-sm bg-slate-800 border border-white/10 hover:bg-slate-700 transition-all"
          >
            <ChevronLeft className="w-5 h-5" /> <span className="hidden sm:inline">Orqaga</span>
          </button>

          <div className="flex items-center gap-2">
            {slides.map((s, i) => (
              <button
                key={s.id}
                onClick={() => { setAuto(false); setIndex(i); }}
                aria-label={`${i + 1}-slayd`}
                className={`h-2.5 rounded-full transition-all ${i === index ? 'w-8 bg-cyan-400' : 'w-2.5 bg-slate-600 hover:bg-slate-500'}`}
              />
            ))}
            <span className="ml-3 text-sm text-slate-400 font-mono">{index + 1} / {slides.length}</span>
          </div>

          {index < slides.length - 1 ? (
            <button
              onClick={() => { setAuto(false); next(); }}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-cyan-500 to-blue-600 hover:shadow-lg hover:shadow-cyan-500/30 transition-all"
            >
              <span className="hidden sm:inline">Keyingi</span> <ChevronRight className="w-5 h-5" />
            </button>
          ) : (
            <a
              href="/admin"
              className="flex items-center gap-2 px-3 sm:px-4 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-orange-500 to-amber-600 hover:shadow-lg hover:shadow-orange-500/30 transition-all"
            >
              <span className="hidden sm:inline">Ilovani ochish</span> <ArrowRight className="w-5 h-5" />
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}
