'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { aniqSon, ishchiOyligi, faolIshchilar, KALIT, lavozimiTopilmaganlar, oySozlamasi, STANDART_BRAK_STAVKALARI, STANDART_LAVOZIMLAR, STANDART_OPERATOR_QOSHIMCHA } from '@/lib/hisob';
import { oqish, oyIshchilari } from '@/lib/mahalliyXotira';
import { oldingiOy, sanagaKunQoshish, toshkentOy, toshkentSana } from '@/lib/sana';
import { OY_YOPILISH_KUNI } from '@/lib/oyQulfi';
import { smenaQisqa } from '@/lib/smena';
import { SahifaSarlavhasi, OyTanlash, Ikonka, cn, oyMatni, type IkonkaNomi } from '@/components/ui';
import { braklarniOlish } from '@/lib/braklarMahalliy';
import { davomatKeshKaliti, davomatOyi, davomatOyiniYangilash } from '@/lib/sinxron';
import { useXotiraYangilanishi } from '@/hooks/useXotiraYangilanishi';

// Grafik ostidagi oy harflari (telefonda joy tor)
const OY_HARFI = ['Y', 'F', 'M', 'A', 'M', 'I', 'I', 'A', 'S', 'O', 'N', 'D'];

// Aniq son (yaxlitlanmaydi): 1245,75 -> "1 245,75"
const kgFormat = (n: number) => aniqSon(Number(n) || 0);

// Ma'lumot yuklanguncha raqam o'rnida (bir lahza "0" ko'rinib qolmasin)
const Skelet = ({ className }: { className?: string }) => (
  <span className={cn('inline-block h-[0.85em] w-16 rounded bg-sirt-2 animate-pulse align-[-0.1em]', className)} aria-hidden="true" />
);

// --- DIQQAT: admin hal qilishi kerak bo'lgan narsalar (faqat muammo bo'lsa chiqadi) ---
type DiqqatBandi = { kalit: string; sarlavha: string; izoh: string; href: string; ikonka: IkonkaNomi; xato?: boolean };
type SmenaJami = { sana: string; smena: string; kg: number; rulon: number };

const SMENA_UZOQ_MS = 13 * 60 * 60 * 1000; // smena bundan uzoq almashtirilmasa — eslatma
const oyNomiKichik = (oy: string) => oyMatni(oy).split(' ')[0].toLowerCase(); // "dekabr"
const jsonOl = (url: string) => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const kunFarqi = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000); // "2026-12-07" - "2026-12-05" = 2

// Ochiq oylar: joriy oy, 1–5 kunlari esa o'tgan oy ham (hali qulflanmagan, tuzatish mumkin)
async function diqqatBandlari(): Promise<DiqqatBandi[]> {
  const bugun = toshkentSana();
  const joriyOy = bugun.slice(0, 7);
  const kun = Number(bugun.slice(8, 10));
  const kecha = sanagaKunQoshish(bugun, -1);
  const ochiqOylar = kun < OY_YOPILISH_KUNI ? [oldingiOy(joriyOy), joriyOy] : [joriyOy];

  const [stat, joriy, oylik, zaxira, oylar] = await Promise.all([
    jsonOl(`/api/statistika?dan=${ochiqOylar[0]}-01&gacha=${bugun}`),
    jsonOl('/api/smena/joriy'),
    jsonOl('/api/oylik'),
    jsonOl('/api/zaxira'),
    Promise.all(
      ochiqOylar.map(async (oy) => {
        const [davomat, braklar] = await Promise.all([davomatOyiniYangilash(oy), braklarniOlish(oy)]);
        return { oy, davomat: davomat ?? davomatOyi(oy), topilmadi: braklar.topilmadi.length };
      })
    )
  ]);
  const smenalar: SmenaJami[] | null = Array.isArray(stat?.smenalar) ? stat.smenalar : null;
  const bandlar: DiqqatBandi[] = [];

  // 1. Oy yopilishi (1–5 kunlari)
  if (kun < OY_YOPILISH_KUNI) {
    const qoldi = OY_YOPILISH_KUNI - kun;
    bandlar.push({
      kalit: 'yopilish',
      ikonka: 'kalendar',
      href: '/ishchilar',
      sarlavha: `${oyMatni(ochiqOylar[0]).split(' ')[0]} ${OY_YOPILISH_KUNI}-${oyNomiKichik(joriyOy)}da yopiladi`,
      izoh: `${qoldi === 1 ? 'Bugun oxirgi kun' : `${qoldi} kun qoldi`} · davomat, brak va avansni tekshiring`
    });
  }

  oylar.forEach(({ oy, davomat, topilmadi }) => {
    const oyIzohi = oy !== joriyOy ? ` (${oyNomiKichik(oy)})` : '';
    // 2. Operatorsiz brak — hech kimning oyligiga hisoblanmaydi
    if (topilmadi > 0) {
      bandlar.push({ kalit: `brak_${oy}`, ikonka: 'ogohlantirish', href: '/braklar', xato: true, sarlavha: `${topilmadi} ta brak operatorsiz${oyIzohi}`, izoh: "Hech kimning oyligiga hisoblanmadi" });
    }
    // 2a. Lavozimi sozlamalarda yo'q xodimlar — o'sha kunlari 0 so'mdan hisoblanadi (shu oyda amal qilgan sozlama bo'yicha)
    const oyLavozimlari = oySozlamasi(
      oy,
      { lavozimlar: oqish(KALIT.lavozimlar, STANDART_LAVOZIMLAR), operatorQoshimcha: STANDART_OPERATOR_QOSHIMCHA, brakStavkalari: STANDART_BRAK_STAVKALARI },
      oqish(KALIT.sozlamaTarixi, {})
    ).lavozimlar;
    const lavozimsizlar = lavozimiTopilmaganlar(oyIshchilari(oy), oyLavozimlari);
    if (lavozimsizlar.length > 0) {
      const ismlar = lavozimsizlar.slice(0, 3).map((x) => String(x.ism ?? '').trim()).join(', ');
      bandlar.push({
        kalit: `lavozim_${oy}`,
        ikonka: 'ogohlantirish',
        href: '/ishchilar',
        xato: true,
        sarlavha: `${lavozimsizlar.length} ta xodimning lavozimi sozlamalarda yo'q${oyIzohi}`,
        izoh: `${ismlar}${lavozimsizlar.length > 3 ? ` va yana ${lavozimsizlar.length - 3} ta` : ''} — oyligi 0 hisoblanmoqda`
      });
    }
    // 3. Smena ishlagan (rulon bor), lekin davomat belgilanmagan kunlar (kechagacha)
    if (smenalar) {
      const ishKunlari = new Set(smenalar.filter((s) => s.rulon > 0 && s.sana.startsWith(oy) && s.sana <= kecha).map((s) => Number(s.sana.slice(8, 10))));
      const belgilangan = new Set(
        Object.keys(davomat || {})
          .filter((k) => davomat[k] && k.includes(`_${oy}_`))
          .map((k) => Number(k.slice(k.lastIndexOf('_') + 1)))
      );
      const yoq = Array.from(ishKunlari).filter((d) => !belgilangan.has(d)).sort((a, b) => a - b);
      if (yoq.length > 0) {
        bandlar.push({
          kalit: `davomat_${oy}`,
          ikonka: 'ishchilar',
          href: '/ishchilar',
          sarlavha: 'Davomat belgilanmagan',
          izoh: `${yoq.slice(0, 4).join(', ')}-${oyNomiKichik(oy)}${yoq.length > 4 ? ` va yana ${yoq.length - 4} kun` : ''}`
        });
      }
    }
  });

  // 4. Smena uzoq almashtirilmagan (rulonlar eski smenaga yozilib ketmoqda)
  if (joriy?.joriy?.sana && joriy.updatedAt && smenalar) {
    const otdi = Date.now() - new Date(joriy.updatedAt).getTime();
    const j = joriy.joriy as { sana: string; smena: string };
    const ishlayapti = smenalar.some((s) => s.sana === j.sana && smenaQisqa(s.smena) === smenaQisqa(j.smena) && s.rulon > 0);
    if (otdi > SMENA_UZOQ_MS && ishlayapti) {
      bandlar.push({
        kalit: 'smena',
        ikonka: 'soat',
        href: '/rulonlar',
        sarlavha: `Smena ${Math.floor(otdi / 3600000)} soatdan beri almashtirilmagan`,
        izoh: `${smenaQisqa(j.smena)} · ${j.sana.slice(8, 10)}.${j.sana.slice(5, 7)} · master almashtirishi kerak`
      });
    }
  }

  // 5. Oylik PDF uchun admin Telegramga ulanmagan
  if (oylik && oylik.ulangan === false) {
    bandlar.push({ kalit: 'telegram', ikonka: 'malumot', href: '/sozlamalar', sarlavha: 'Oylik PDF hech kimga bormaydi', izoh: 'Admin Telegramga ulanmagan' });
  }

  // 6. Avtomatik zaxira (har kuni 11:00 da kechagi kun): sozlanmagan yoki ketma-ket 2 kun olinmagan.
  // Odatda oxirgi zaxira — kechagi kun (11:00 gacha — undan oldingi kun). Bugungi 1 kunlik kechikish — adminga Telegram yetadi.
  if (zaxira && typeof zaxira.sozlangan === 'boolean') {
    const oxirgi: string | undefined = zaxira.oxirgi?.sana;
    const olinmagan = oxirgi ? kunFarqi(bugun, oxirgi) - 1 : 0; // nechta kun zaxirasi ketma-ket olinmadi
    if (!zaxira.sozlangan) {
      bandlar.push({ kalit: 'zaxira', ikonka: 'malumot', href: '/sozlamalar', sarlavha: 'Zaxira sozlanmagan', izoh: "Ma'lumotlar zaxiraga olinmayapti" });
    } else if (oxirgi && olinmagan >= 2) {
      bandlar.push({
        kalit: 'zaxira',
        ikonka: 'ogohlantirish',
        href: '/sozlamalar',
        xato: true,
        sarlavha: `Zaxira ${olinmagan} kundan beri olinmadi`,
        izoh: `Oxirgisi: ${Number(oxirgi.slice(8, 10))}-${oyNomiKichik(oxirgi.slice(0, 7))} (to'liq)`
      });
    } else if (!oxirgi && zaxira.xato) {
      bandlar.push({ kalit: 'zaxira', ikonka: 'ogohlantirish', href: '/sozlamalar', xato: true, sarlavha: 'Zaxira olinmadi', izoh: 'Tizim ertaga yana urinadi' });
    }
  }

  return bandlar.sort((a, b) => Number(!!b.xato) - Number(!!a.xato));
}

// Oy ko'rsatkichi kartasi: bosilsa o'z sahifasiga o'tadi
function Plitka({
  href,
  nomi,
  qiymat,
  birlik,
  izoh,
  qiymatKlass
}: {
  href: string;
  nomi: string;
  qiymat: React.ReactNode;
  birlik?: string;
  izoh?: string;
  qiymatKlass?: string;
}) {
  return (
    <Link href={href} className="group bg-sirt border border-chiziq rounded-karta p-3 md:p-4 min-w-0 hover:border-chiziq-2 transition-colors">
      <div className="flex items-center justify-between gap-1">
        <p className="text-xs md:text-sm font-semibold text-matn-2 truncate">{nomi}</p>
        <Ikonka nom="ongga" className="w-3.5 h-3.5 shrink-0 text-matn-3 group-hover:text-asosiy transition-colors" />
      </div>
      <p className={cn('mt-1 text-xl md:text-2xl font-bold tabular-nums leading-tight whitespace-nowrap truncate', qiymatKlass || 'text-matn')}>
        {qiymat}
        {birlik && <span className="ml-1 text-xs md:text-sm font-semibold text-matn-3">{birlik}</span>}
      </p>
      {izoh && <p className="mt-0.5 text-xs text-matn-3 truncate">{izoh}</p>}
    </Link>
  );
}

// Baza ulanmaganda: shu kompyuterda saqlangan smenalardan jami kg va rulon soni
function mahalliySmenaJamlari() {
  const xarita = new Map<string, { sana: string; smena: string; moshinalar: any[] }>();
  try {
    const arxiv = JSON.parse(localStorage.getItem('zavod_smena_arxivlari') || '[]');
    if (Array.isArray(arxiv)) {
      arxiv.forEach((s: any) => {
        if (s?.sana && s?.smena) xarita.set(`${s.sana}_${s.smena}`, { sana: s.sana, smena: s.smena, moshinalar: s.moshinaTafsilotlari });
      });
    }
  } catch {}
  for (let i = 0; i < localStorage.length; i++) {
    const kalit = localStorage.key(i);
    if (!kalit || !/^zavod_smena_\d{4}-\d{2}-\d{2}_/.test(kalit)) continue;
    try {
      const d = JSON.parse(localStorage.getItem(kalit) || '{}');
      const smena = d.smena ?? d.smenaTuri;
      if (d.sana && smena) xarita.set(`${d.sana}_${smena}`, { sana: d.sana, smena, moshinalar: d.moshinalar });
    } catch {}
  }
  return Array.from(xarita.values()).map(({ sana, smena, moshinalar }) => {
    let kg = 0;
    let rulon = 0;
    (Array.isArray(moshinalar) ? moshinalar : Object.values(moshinalar || {})).forEach((m: any) =>
      (Array.isArray(m?.rulonlar) ? m.rulonlar : []).forEach((r: any) => {
        const n = parseFloat(String(r?.kg ?? '').replace(',', '.'));
        if (!isNaN(n) && n > 0) {
          kg += n;
          rulon += 1;
        }
      })
    );
    return { sana, smena: String(smena), kg, rulon };
  });
}

export default function AsosiyPanelSahifasi() {
  const [tanlanganOy, setTanlanganOy] = useState('');
  const oyRef = useRef(''); // hozir tanlangan oy (eski so'rov javobi yangi oyni bosib ketmasligi uchun)
  const [yuklandi, setYuklandi] = useState(false);
  const [diqqat, setDiqqat] = useState<DiqqatBandi[] | null>(null);

  const [statistika, setStatistika] = useState({
    jamiOylik: 0,
    jamiJarima: 0,
    jamiIgnaMetr: 0,
    jamiLuxMetr: 0,
    faolIshchilarSoni: 0,
    shuOyJamiKg: 0,
    shuOyJamiSoni: 0,
    kechagiSana: '',
    bugungiSana: '',
    kechagiDenKg: 0,
    kechagiDenSoni: 0,
    kechagiNochKg: 0,
    kechagiNochSoni: 0,
    bugungiJamiKg: 0,
    bugungiJamiSoni: 0,
    grafikData: [] as { oyKodi: string; oyNomi: string; jamiKg: number; jamiSoni: number }[],
    grafikMaxKg: 1
  });

  const malumotlarniAnalizQilish = useCallback(async (oy: string) => {
    if (!oy) return;

    // Oylik va jarima umumiy hisob faylidan (Ishchilar sahifasi va bot bilan bir xil)
    // Yangi oy ro'yxati hali bo'lmasa — o'tgan oy xodimlari (Ishchilar sahifasi bilan bir xil)
    const ishchilar = faolIshchilar(oyIshchilari(oy));
    const saqlanganQoshimcha = localStorage.getItem(KALIT.operatorQoshimcha);
    // Tanlangan oyda amal qilgan sozlamalar (o'tgan oylar eski stavka bilan)
    const oySozlama = oySozlamasi(
      oy,
      {
        lavozimlar: oqish(KALIT.lavozimlar, STANDART_LAVOZIMLAR),
        operatorQoshimcha: saqlanganQoshimcha !== null ? Number(saqlanganQoshimcha) : STANDART_OPERATOR_QOSHIMCHA,
        brakStavkalari: { ...STANDART_BRAK_STAVKALARI, ...oqish(KALIT.brakStavkalari, {}) }
      },
      oqish(KALIT.sozlamaTarixi, {})
    );
    // Davomat har oy alohida (bazadan shu oy; internet bo'lmasa — shu qurilmadagi nusxa).
    // Braklar smenalardan hisoblanadi (Braklar sahifasi bilan bir xil).
    const [davomat, braklar] = await Promise.all([davomatOyiniYangilash(oy), braklarniOlish(oy)]);
    const manbalar = {
      davomat: davomat ?? davomatOyi(oy),
      ...oySozlama,
      brakJadvali: braklar.jadval,
      eslatmalar: ''
    };

    let tempOylik = 0;
    let tempJarima = 0;
    let tempIgna = 0;
    let tempLux = 0;

    const noyobIshchilarMap = new Map();
    ishchilar.forEach((i) => noyobIshchilarMap.set(i.id, i));
    const noyobIshchilar = Array.from(noyobIshchilarMap.values());

    noyobIshchilar.forEach((ishchi: any) => {
      const o = ishchiOyligi(ishchi, oy, manbalar);
      tempOylik += o.hisoblangan;
      tempJarima += o.brakJarima;
      tempIgna += o.brakIgna;
      tempLux += o.brakLux;
    });

    const bugunSanaStr = toshkentSana();
    const kechaSanaStr = sanagaKunQoshish(bugunSanaStr, -1);
    const kechaKorsatish = `${kechaSanaStr.slice(8, 10)}.${kechaSanaStr.slice(5, 7)}`;

    let y_kechaDenKg = 0, y_kechaDenSoni = 0;
    let y_kechaNochKg = 0, y_kechaNochSoni = 0;
    let y_bugunJamiKg = 0, y_bugunJamiSoni = 0;

    const yillikOylarKg: Record<string, number> = {};
    const yillikOylarSoni: Record<string, number> = {};

    // Smenalar bo'yicha jami kg va rulon: avval bazadan (barcha kompyuterlardagi ma'lumot),
    // baza ulanmagan bo'lsa shu kompyuterdagi nusxalardan
    const joriyYilBoshi = `${oy.split('-')[0]}-01-01`;
    const dan = kechaSanaStr < joriyYilBoshi ? kechaSanaStr : joriyYilBoshi;
    const gacha = `${oy.split('-')[0]}-12-31` > bugunSanaStr ? `${oy.split('-')[0]}-12-31` : bugunSanaStr;
    let smenaJamlari: { sana: string; smena: string; kg: number; rulon: number }[] | null = null;
    try {
      const res = await fetch(`/api/statistika?dan=${dan}&gacha=${gacha}`, { cache: 'no-store' });
      if (res.ok) smenaJamlari = (await res.json()).smenalar;
    } catch {}
    if (!smenaJamlari) smenaJamlari = mahalliySmenaJamlari();

    smenaJamlari.forEach(({ sana: sSana, smena: sSmena, kg: smenaKg, rulon: smenaRulonSoni }) => {
      if (sSana === kechaSanaStr) {
        if (sSmena.includes('DEN')) {
          y_kechaDenKg += smenaKg;
          y_kechaDenSoni += smenaRulonSoni;
        }
        if (sSmena.includes('NOCH')) {
          y_kechaNochKg += smenaKg;
          y_kechaNochSoni += smenaRulonSoni;
        }
      }
      if (sSana === bugunSanaStr) {
        y_bugunJamiKg += smenaKg;
        y_bugunJamiSoni += smenaRulonSoni;
      }
      if (sSana) {
        const smenaOyi = sSana.slice(0, 7);
        yillikOylarKg[smenaOyi] = (yillikOylarKg[smenaOyi] || 0) + smenaKg;
        yillikOylarSoni[smenaOyi] = (yillikOylarSoni[smenaOyi] || 0) + smenaRulonSoni;
      }
    });

    const oyNomlari = ["Yan", "Fev", "Mar", "Apr", "May", "Iyun", "Iyul", "Avg", "Sen", "Okt", "Noy", "Dek"];
    const grafikDataArr: { oyKodi: string; oyNomi: string; jamiKg: number; jamiSoni: number }[] = [];
    let grafikEngKopKg = 0;
    const joriyYil = oy.split('-')[0];

    for (let i = 1; i <= 12; i++) {
      const oyKodi = `${joriyYil}-${String(i).padStart(2, '0')}`;
      const oylikHajm = yillikOylarKg[oyKodi] || 0;
      const oylikSoni = yillikOylarSoni[oyKodi] || 0;
      if (oylikHajm > grafikEngKopKg) grafikEngKopKg = oylikHajm;
      grafikDataArr.push({
        oyKodi,
        oyNomi: oyNomlari[i - 1],
        jamiKg: oylikHajm,
        jamiSoni: oylikSoni
      });
    }

    // Javob kelguncha boshqa oy tanlangan bo'lsa — eski oy natijasini ko'rsatmaymiz
    if (oy !== oyRef.current) return;
    setStatistika({
      jamiOylik: tempOylik,
      jamiJarima: tempJarima,
      jamiIgnaMetr: tempIgna,
      jamiLuxMetr: tempLux,
      faolIshchilarSoni: noyobIshchilar.length,
      shuOyJamiKg: yillikOylarKg[oy] || 0,
      shuOyJamiSoni: yillikOylarSoni[oy] || 0,
      kechagiSana: kechaKorsatish,
      bugungiSana: `${bugunSanaStr.slice(8, 10)}.${bugunSanaStr.slice(5, 7)}`,
      kechagiDenKg: y_kechaDenKg,
      kechagiDenSoni: y_kechaDenSoni,
      kechagiNochKg: y_kechaNochKg,
      kechagiNochSoni: y_kechaNochSoni,
      bugungiJamiKg: y_bugunJamiKg,
      bugungiJamiSoni: y_bugunJamiSoni,
      grafikData: grafikDataArr,
      grafikMaxKg: grafikEngKopKg || 1
    });
    setYuklandi(true);
  }, []);

  useEffect(() => {
    const hozirgiOy = toshkentOy();
    oyRef.current = hozirgiOy;
    setTanlanganOy(hozirgiOy);
    malumotlarniAnalizQilish(hozirgiOy);
    diqqatBandlari().then(setDiqqat).catch(() => {});
  }, [malumotlarniAnalizQilish]);

  // Jonli: har daqiqada (sahifa ko'rinib turganda) va sahifaga qaytilganda yangilanadi — tanlangan oy saqlanadi
  useEffect(() => {
    const yangilash = () => {
      if (document.visibilityState !== 'visible' || !oyRef.current) return;
      malumotlarniAnalizQilish(oyRef.current);
      diqqatBandlari().then(setDiqqat).catch(() => {});
    };
    const taymer = setInterval(yangilash, 60 * 1000);
    document.addEventListener('visibilitychange', yangilash);
    window.addEventListener('storage', yangilash);
    return () => {
      clearInterval(taymer);
      document.removeEventListener('visibilitychange', yangilash);
      window.removeEventListener('storage', yangilash);
    };
  }, [malumotlarniAnalizQilish]);

  // Boshqa qurilmadan yangi ma'lumot kelsa — ko'rsatkichlarni qayta hisoblaymiz
  useXotiraYangilanishi(
    (k) =>
      k.startsWith('zavod_ishchilar_') ||
      k === davomatKeshKaliti(tanlanganOy) ||
      k === KALIT.lavozimlar ||
      k === KALIT.operatorQoshimcha ||
      k === KALIT.brakStavkalari ||
      k === KALIT.brakMeyyori ||
      k === KALIT.sozlamaTarixi,
    () => tanlanganOy && malumotlarniAnalizQilish(tanlanganOy)
  );

  const oyniOzgartirish = (oy: string) => {
    oyRef.current = oy;
    setTanlanganOy(oy);
    malumotlarniAnalizQilish(oy);
  };

  const tanlanganOyGrafik = statistika.grafikData.find((g) => g.oyKodi === tanlanganOy);
  const tanlanganOyNomi = oyMatni(tanlanganOy).split(' ')[0];

  return (
    <div>
      <SahifaSarlavhasi sarlavha="Asosiy panel" />

      {/* 1. BUGUN + OY KO'RSATKICHLARI */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 md:gap-4 mb-3 md:mb-4">
        {/* Bugungi ishlab chiqarish (oyga bog'liq emas) */}
        <Link href="/rulonlar" className="group bg-sirt border border-chiziq rounded-karta p-4 md:p-5 hover:border-chiziq-2 transition-colors flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-matn-2">Bugun · {statistika.bugungiSana} ishlab chiqarish</p>
            <Ikonka nom="ongga" className="w-4 h-4 text-matn-3 group-hover:text-asosiy transition-colors" />
          </div>
          <p className="mt-1.5 flex items-baseline gap-2 flex-wrap">
            <span className="text-3xl md:text-4xl font-bold text-matn tabular-nums leading-none">{yuklandi ? kgFormat(statistika.bugungiJamiKg) : <Skelet className="w-28" />}</span>
            <span className="text-sm font-semibold text-matn-3">kg</span>
            <span className="text-base text-matn-2 tabular-nums">· {statistika.bugungiJamiSoni} rulon</span>
          </p>
          <div className="mt-auto pt-3">
            <div className="grid grid-cols-2 gap-3 border-t border-chiziq pt-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs text-matn-2">
                  <span className="w-2 h-2 rounded-full bg-den" />
                  Kecha DEN <span className="text-matn-3">{statistika.kechagiSana}</span>
                </p>
                <p className="mt-0.5 text-base font-semibold text-matn tabular-nums whitespace-nowrap">
                  {kgFormat(statistika.kechagiDenKg)} kg <span className="text-xs font-normal text-matn-3">· {statistika.kechagiDenSoni}</span>
                </p>
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs text-matn-2">
                  <span className="w-2 h-2 rounded-full bg-noch" />
                  Kecha NOCH
                </p>
                <p className="mt-0.5 text-base font-semibold text-matn tabular-nums whitespace-nowrap">
                  {kgFormat(statistika.kechagiNochKg)} kg <span className="text-xs font-normal text-matn-3">· {statistika.kechagiNochSoni}</span>
                </p>
              </div>
            </div>
          </div>
        </Link>

        {/* Oy ko'rsatkichlari */}
        <div className="lg:col-span-2 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h2 className="text-base font-semibold text-matn">Oy ko&apos;rsatkichlari</h2>
            <OyTanlash oy={tanlanganOy} ozgartirish={oyniOzgartirish} />
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 md:gap-3">
            <Plitka href="/rulonlar" nomi="Ishlab chiqarish" qiymat={yuklandi ? kgFormat(statistika.shuOyJamiKg) : <Skelet />} birlik="kg" izoh={`${statistika.shuOyJamiSoni} rulon`} />
            <Plitka
              href="/ishchilar"
              nomi="Oylik jamg'armasi"
              qiymat={
                yuklandi ? aniqSon(statistika.jamiOylik) : <Skelet />
              }
              izoh="so'm"
            />
            <Plitka
              href="/braklar"
              nomi="Jarimalar"
              qiymat={yuklandi ? aniqSon(statistika.jamiJarima) : <Skelet />}
              qiymatKlass="text-xato"
              izoh={`Brak: ${kgFormat(statistika.jamiIgnaMetr + statistika.jamiLuxMetr)} m`}
            />
            <Plitka href="/ishchilar" nomi="Ishchilar" qiymat={yuklandi ? statistika.faolIshchilarSoni : <Skelet className="w-10" />} birlik="nafar" izoh="ro'yxatda" />
          </div>
        </div>
      </div>

      {/* 2. GRAFIK + SIFAT + LIDERLAR */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 md:gap-4">
        {/* Yillik grafik: tanlangan oy qiymati tepada doim yozilib turadi */}
        <div className="lg:col-span-2 bg-sirt border border-chiziq rounded-karta p-4 md:p-5 flex flex-col">
          <p className="text-sm text-matn-2">Yillik ishlab chiqarish · {tanlanganOy.split('-')[0]}</p>
          <p className="mt-0.5 text-base md:text-lg font-semibold text-matn tabular-nums">
            {tanlanganOyNomi}: {kgFormat(tanlanganOyGrafik?.jamiKg || 0)} kg · {tanlanganOyGrafik?.jamiSoni || 0} rulon
          </p>
          <div className="mt-4 flex items-end justify-between gap-1 md:gap-3 h-[120px] md:h-[200px] flex-grow">
            {statistika.grafikData.map((oy, index) => {
              const balandlik = oy.jamiKg > 0 ? (oy.jamiKg / statistika.grafikMaxKg) * 100 : 0;
              const tanlangan = oy.oyKodi === tanlanganOy;
              return (
                <button
                  key={oy.oyKodi}
                  type="button"
                  onClick={() => oyniOzgartirish(oy.oyKodi)}
                  title={`${oy.oyNomi}: ${oy.jamiSoni} rulon • ${kgFormat(oy.jamiKg)} kg`}
                  aria-label={`${oy.oyNomi}: ${kgFormat(oy.jamiKg)} kg`}
                  className="group flex flex-col items-center justify-end flex-1 h-full gap-1.5 focus:outline-none"
                >
                  <span
                    style={{ height: `${balandlik}%`, minHeight: oy.jamiKg > 0 ? '6px' : '3px' }}
                    className={cn(
                      'w-full max-w-[16px] md:max-w-[32px] rounded-[4px] transition-colors',
                      tanlangan ? 'bg-asosiy' : oy.jamiKg > 0 ? 'bg-chiziq-2 group-hover:bg-asosiy/50 group-focus-visible:bg-asosiy/50' : 'bg-chiziq'
                    )}
                  />
                  <span className={cn('text-[11px] md:text-xs', tanlangan ? 'font-semibold text-asosiy' : 'text-matn-3')}>
                    <span className="md:hidden">{OY_HARFI[index]}</span>
                    <span className="hidden md:inline">{oy.oyNomi}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 md:gap-4">
          {/* Sifat nazorati */}
          <div className="bg-sirt border border-chiziq rounded-karta px-4 divide-y divide-chiziq">
            <div className="flex items-center justify-between py-3">
              <h3 className="text-sm md:text-base font-semibold text-matn">Sifat nazorati</h3>
              <Link href="/braklar" className="text-sm font-semibold text-asosiy hover:underline">
                Batafsil
              </Link>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-sm text-matn">Igna siniq</span>
              <span className="text-base font-semibold text-xato tabular-nums">{kgFormat(statistika.jamiIgnaMetr)} m</span>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-sm text-matn">Lux xato</span>
              <span className="text-base font-semibold text-diqqat tabular-nums">{kgFormat(statistika.jamiLuxMetr)} m</span>
            </div>
          </div>

          {/* Diqqat: admin hal qilishi kerak bo'lgan narsalar */}
          <div className="bg-sirt border border-chiziq rounded-karta divide-y divide-chiziq">
            <div className="flex items-center justify-between px-4 py-3">
              <h3 className="text-sm md:text-base font-semibold text-matn">Diqqat</h3>
              {!!diqqat?.length && (
                <span className="min-w-6 h-6 px-2 rounded-full bg-diqqat-och text-diqqat text-xs font-semibold flex items-center justify-center tabular-nums">{diqqat.length}</span>
              )}
            </div>
            {diqqat === null ? (
              <div className="flex items-center gap-2.5 px-4 py-3" aria-hidden="true">
                <span className="w-7 h-7 rounded-boshqaruv bg-sirt-2 animate-pulse" />
                <span className="h-3.5 w-40 rounded bg-sirt-2 animate-pulse" />
              </div>
            ) : diqqat.length === 0 ? (
              <div className="flex items-center gap-2.5 px-4 py-3 text-sm text-matn-2">
                <span className="w-7 h-7 shrink-0 rounded-boshqaruv bg-yaxshi-och text-yaxshi flex items-center justify-center">
                  <Ikonka nom="tasdiq" className="w-4 h-4" />
                </span>
                Hammasi joyida
              </div>
            ) : (
              diqqat.map((b) => (
                <Link key={b.kalit} href={b.href} className="flex items-start gap-2.5 px-4 py-3 hover:bg-sirt-2 transition-colors">
                  <span
                    className={cn(
                      'mt-0.5 w-7 h-7 shrink-0 rounded-boshqaruv flex items-center justify-center',
                      b.xato ? 'bg-xato-och text-xato' : 'bg-diqqat-och text-diqqat'
                    )}
                  >
                    <Ikonka nom={b.ikonka} className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-matn">{b.sarlavha}</span>
                    <span className="block text-xs text-matn-3">{b.izoh}</span>
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
