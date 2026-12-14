'use client';
import React, { useState, useEffect, useRef } from 'react';
import { aniqSon, faolIshchilar, kunLavozimi, lavozimOperatormi, metrTozalash } from '@/lib/hisob';
import { oyIshchilari } from '@/lib/mahalliyXotira';
import { toshkentSana } from '@/lib/sana';
import { MOSHINA_KALIT, MOSHINA_PREFIKSI, moshinaRaqami, moshinalarSoni } from '@/lib/moshina';
import { Ikonka, tasdiqla } from '@/components/ui';
import { brendKaliti, brendlarniOqish, brendNomi, brendOchirish, brendQoshish } from '@/lib/brendlar';

// Rulon chiqqan vaqt: qurilma qaysi vaqt zonasida bo'lishidan qat'i nazar Toshkent soati
const toshkentSoati = () =>
  new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

// Operator tanlash maydoni (qidiruv + ro'yxat). Kompyuter jadvalida ham, telefon kartasida ham ishlatiladi.
function OperatorMaydoni({ qiymat, ozgartirish, tanlash, royxat, ochiq, yuklash, className }: {
  qiymat: string;
  ozgartirish: (v: string) => void;
  tanlash: (op: any) => void;
  royxat: any[];
  ochiq: boolean;
  yuklash: () => void;
  className: string;
}) {
  const [korinadi, setKorinadi] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tashqari = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setKorinadi(false);
    };
    document.addEventListener('mousedown', tashqari);
    return () => document.removeEventListener('mousedown', tashqari);
  }, []);
  const mos = royxat.filter((op) => (op.ism || '').toLowerCase().includes(qiymat.toLowerCase()));
  return (
    <div className="relative w-full" ref={ref}>
      <input
        type="text"
        disabled={!ochiq}
        value={qiymat}
        autoComplete="off"
        onChange={(e) => {
          ozgartirish(e.target.value);
          setKorinadi(true);
        }}
        onFocus={() => {
          if (!ochiq) return;
          yuklash();
          setKorinadi(true);
        }}
        placeholder="Operator"
        className={className}
      />
      {korinadi && ochiq && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-sirt border border-chiziq rounded-boshqaruv shadow-xl max-h-56 overflow-y-auto text-left min-w-[180px] py-1">
          {mos.length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-matn-3">Operator topilmadi</p>
          ) : (
            mos.map((op) => (
              <button
                key={op.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  tanlash(op);
                  setKorinadi(false);
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-medium text-matn hover:bg-sirt-2"
              >
                <Ikonka nom="ishchilar" className="w-4 h-4 text-matn-3" />
                {op.ism}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// Brend tanlash: faqat ro'yxatdagi brend (lib/brendlar.ts). Ro'yxatda yo'q bo'lsa — "+ Yangi brend" bilan qo'shiladi va tanlanadi.
// Yonidagi × — brendni ro'yxatdan o'chirish; shu kartada tanlangan bo'lsa, shu kartadan ham olib tashlanadi
// (boshqa kartalar va eski smenalardagi yozuv o'zgarmaydi).
// Erkin matn saqlanmaydi: ro'yxatdan tanlamay chiqilsa — avvalgi brend qaytadi; maydon bo'shatilsa — brend olib tashlanadi.
function BrendMaydoni({ qiymat, tanlash, ochiq, className }: { qiymat: string; tanlash: (b: string) => void; ochiq: boolean; className: string }) {
  // Yozilayotgan matn (null — hech narsa yozilmagan, maydonda kartadagi brend turadi)
  const [yozuv, setYozuv] = useState<string | null>(null);
  const matn = yozuv ?? qiymat;
  const [korinadi, setKorinadi] = useState(false);
  const [royxat, setRoyxat] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  const yopish = () => {
    setKorinadi(false);
    if (yozuv !== null && !yozuv.trim() && qiymat) tanlash('');
    setYozuv(null);
  };
  useEffect(() => {
    if (!korinadi) return;
    const tashqari = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) yopish();
    };
    document.addEventListener('mousedown', tashqari);
    return () => document.removeEventListener('mousedown', tashqari);
  });

  const q = brendKaliti(matn);
  const filtr = yozuv === null ? '' : q; // endigina ochilganda — hammasi
  const mos = royxat.filter((b) => brendKaliti(b).includes(filtr)).sort((a, b) => a.localeCompare(b));
  const bor = royxat.find((b) => brendKaliti(b) === q);
  const tanla = (b: string) => {
    tanlash(b);
    setYozuv(null);
    setKorinadi(false);
    // Tanlangach maydondan chiqiladi: uzun nom boshidan ko'rinadi (telefonda "Defa…")
    const input = ref.current?.querySelector('input');
    input?.blur();
    if (input) input.scrollLeft = 0;
  };
  const yangiQoshish = () => {
    const nom = brendQoshish(matn);
    setRoyxat(brendlarniOqish());
    if (nom) tanla(nom);
  };
  const ochirish = async (b: string) => {
    const ha = await tasdiqla({ sarlavha: `«${b}» brendini ro'yxatdan o'chirasizmi?`, tasdiqMatni: "O'chirish", xavfli: true });
    if (!ha) return;
    brendOchirish(b);
    setRoyxat(brendlarniOqish());
    // Shu kartada tanlangan brend bo'lsa — shu kartadan ham olib tashlanadi (boshqa kartalar va eski smenalar o'zgarmaydi)
    if (brendKaliti(b) === brendKaliti(qiymat)) tanlash('');
  };

  return (
    <div className="relative w-full" ref={ref}>
      <input
        type="text"
        disabled={!ochiq}
        value={matn}
        autoComplete="off"
        onChange={(e) => {
          setYozuv(e.target.value);
          setKorinadi(true);
        }}
        onFocus={(e) => {
          if (!ochiq) return;
          setYozuv(null);
          setRoyxat(brendlarniOqish());
          setKorinadi(true);
          e.target.select();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') return yopish();
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (!q) yopish();
          else if (bor) tanla(bor);
          else if (filtr && mos.length > 0) tanla(mos[0]);
          else yangiQoshish();
        }}
        placeholder="Tanlang"
        aria-label="Brend"
        className={className}
      />
      {korinadi && ochiq && (
        <div className="absolute z-50 top-full left-0 mt-1 w-56 bg-sirt border border-chiziq rounded-boshqaruv shadow-xl max-h-64 overflow-y-auto text-left py-1">
          {mos.length === 0 && !q && <p className="px-3 py-2.5 text-sm text-matn-3">Hali brend yo‘q — nomini yozing</p>}
          {mos.map((b) => {
            const tanlangan = brendKaliti(b) === brendKaliti(qiymat);
            return (
              <div key={b} className={`flex items-center ${tanlangan ? 'bg-asosiy-och' : 'hover:bg-sirt-2'}`}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => tanla(b)}
                  className={`flex-1 min-w-0 flex items-center gap-2 px-3 py-2.5 text-sm font-medium ${tanlangan ? 'text-asosiy' : 'text-matn'}`}
                >
                  {tanlangan ? <Ikonka nom="tasdiq" className="w-4 h-4 shrink-0" /> : <span className="w-4 shrink-0" />}
                  <span className="truncate">{b}</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => ochirish(b)}
                  aria-label={`${b} — ro'yxatdan o'chirish`}
                  title="Ro'yxatdan o'chirish"
                  className="mr-1 w-8 h-8 shrink-0 flex items-center justify-center rounded-boshqaruv text-matn-3 hover:text-xato hover:bg-xato-och"
                >
                  <Ikonka nom="yopish" className="w-4 h-4" />
                </button>
              </div>
            );
          })}
          {q && !bor && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={yangiQoshish}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-asosiy hover:bg-asosiy-och border-t border-chiziq"
            >
              <Ikonka nom="qoshish" className="w-4 h-4 shrink-0" />
              <span className="truncate">Yangi brend: «{brendNomi(matn)}»</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function ApparatCard({
  id, onDataChange, initialData, readOnly, joriySana, rol, isLoaded = true, raqamTakror = false, onOchirish,
  zakazTugadi = false, // smena ichida zakaz almashgan: bu eski zakaz kartasi
  onRaqamKiritildi, // raqam yozib bo'lingach (maydondan chiqqanda) — sahifa takrorni tekshiradi; false = raqam qaytarilsin
  onZakazQaytarish // eski zakazni yana faol qilish
}: any) {
  const [rulonlar, setRulonlar] = useState(
    initialData?.rulonlar?.length > 0 
      ? initialData.rulonlar 
      : [{ id: 1, kg: '', nuqsonlar: {} as any, vaqt: '' }]
  );
  
  const [info, setInfo] = useState({
    raqam: initialData?.raqam || '',
    talimoti: initialData?.talimoti || '',
    ip: initialData?.ip || '', 
    lot: initialData?.lot || '',
    brend: initialData?.brend || '',
    operator: initialData?.operator || '',
    operatorId: initialData?.operatorId || null
  });

  const masterHuquqi = rol === 'admin' || rol === 'master';

  // Moshina raqami: "MK-" oldindan turadi, faqat raqam yoziladi (1 dan moshinalar sonigacha)
  const [moshinaSoni, setMoshinaSoni] = useState(35);
  useEffect(() => {
    setMoshinaSoni(moshinalarSoni(localStorage.getItem(MOSHINA_KALIT.soni)));
  }, []);
  const raqamSoni = moshinaRaqami(info.raqam);
  const raqamXato = !!info.raqam && (!raqamSoni || raqamSoni > moshinaSoni);
  const kontrolchiHuquqi = rol === 'admin' || rol === 'kontrolchi';

  const [operatorlarList, setOperatorlarList] = useState<any[]>([]);
  const [qidiruv, setQidiruv] = useState(info.operator || '');
  const [menyuOchiq, setMenyuOchiq] = useState(false);
  const menyuRef = useRef<HTMLDivElement>(null);
  const raqamBoshi = useRef(''); // maydonga kirgandagi raqam (o'zgargandagina tekshiriladi)
  const raqamRef = useRef<HTMLInputElement>(null);

  // Bazadan yoki localStorage'dan ma'lumot kelganda kartani yangilash
  useEffect(() => {
    if (initialData && Object.keys(initialData).length > 0) {
      setInfo({
        raqam: initialData.raqam || '',
        talimoti: initialData.talimoti || '',
        ip: initialData.ip || '', 
        lot: initialData.lot || '',
        brend: initialData.brend || '',
        operator: initialData.operator || '',
        operatorId: initialData.operatorId || null
      });
      setQidiruv(initialData.operator || '');

      if (initialData.rulonlar && initialData.rulonlar.length > 0) {
        const oxirgi = initialData.rulonlar[initialData.rulonlar.length - 1];
        const yangiRulonlar = oxirgi && String(oxirgi.kg).trim() !== ''
          ? [...initialData.rulonlar, { id: initialData.rulonlar.length + 1, kg: '', nuqsonlar: {}, vaqt: '' }]
          : initialData.rulonlar;
        setRulonlar(yangiRulonlar);
      } else {
        setRulonlar([{ id: 1, kg: '', nuqsonlar: {}, vaqt: '' }]);
      }
    }
    // Faqat bazadan (yoki shu qurilma xotirasidan) yangi ma'lumot kelganda: boshqa moshina yoki "_yangilanish" belgisi
    // o'zgarganda. Har yozilgan harfda emas, aks holda foydalanuvchi yozayotgan narsa ustidan yozilib ketadi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData?.id, initialData?._yangilanish]);

  // Ma'lumot o'zgarganda tepaga (useRulonlar ga) uzatish
  useEffect(() => {
    if (onDataChange) {
      onDataChange({ id, ...info, rulonlar });
    }
    // Faqat karta ichidagi ma'lumot o'zgarganda tepaga uzatiladi (id va onDataChange har chizishda yangi bo'ladi)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, rulonlar]);

  const operatorlarniYuklash = () => {
    try {
      const sana = joriySana || toshkentSana();
      const joriyYilOy = sana.slice(0, 7);
      const kun = Number(sana.slice(8, 10));
      // Yangi oy boshlanganda ham ro'yxat bo'sh qolmaydi (oldingi oydan ko'chiriladi).
      // Shu kuni operator bo'lganlar (oy o'rtasida lavozimi o'zgargan bo'lsa — o'sha kundagi lavozimi bo'yicha)
      setOperatorlarList(faolIshchilar(oyIshchilari(joriyYilOy)).filter((x) => lavozimOperatormi(kunLavozimi(x, kun))));
    } catch (e) {
      console.error("Operatorlarni yuklashda xatolik:", e);
    }
  };

  useEffect(() => {
    operatorlarniYuklash();
    // Sana (oy) o'zgarganda operatorlar ro'yxati qayta o'qiladi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joriySana]);

  useEffect(() => {
    if (!menyuOchiq) return;
    const tashqari = (e: MouseEvent) => {
      if (menyuRef.current && !menyuRef.current.contains(e.target as Node)) setMenyuOchiq(false);
    };
    document.addEventListener('mousedown', tashqari);
    return () => document.removeEventListener('mousedown', tashqari);
  }, [menyuOchiq]);

  const nuqsonTurlari = ["Patlak", "Lyc xato", "Igna siniq", "Yog izi", "Kumas"];
  // Pulga ta'sir qiladigan ikki brak — metrda: faqat raqam va nuqta, yonida "m". Qolgan nuqsonlar — erkin matn.
  const METR_NUQSONLAR = ['Igna siniq', 'Lyc xato'];

  const handleKgChange = (index: number, qiymat: string) => {
    if (readOnly || !kontrolchiHuquqi) return; 
    const tozalanganQiymat = qiymat.replace(',', '.');

    // Nusxa ustida ishlaymiz (asl ma'lumotni to'g'ridan-to'g'ri o'zgartirmaymiz)
    const yangiRulonlar = rulonlar.map((r: any) => ({ ...r }));
    const joriy = yangiRulonlar[index];
    joriy.kg = tozalanganQiymat;
    if (qiymat.trim() !== '') {
      if (!joriy.vaqt) joriy.vaqt = toshkentSoati();
    } else {
      joriy.vaqt = '';
    }

    if (index === yangiRulonlar.length - 1 && qiymat.trim() !== '') {
      yangiRulonlar.push({ id: yangiRulonlar.length + 1, kg: '', nuqsonlar: {}, vaqt: '' });
    }
    setRulonlar(yangiRulonlar);
  };

  const handleKgBlur = (index: number) => {
    if (readOnly || !kontrolchiHuquqi) return; 
    let yangiRulonlar = [...rulonlar];
    if (String(yangiRulonlar[index].kg ?? '').trim() === '' && index !== yangiRulonlar.length - 1) {
      yangiRulonlar.splice(index, 1);
      yangiRulonlar = yangiRulonlar.map((r, idx) => ({ ...r, id: idx + 1 }));
      setRulonlar(yangiRulonlar);
    }
  };

  const handleNuqsonChange = (index: number, nuqsonNomi: string, qiymat: string) => {
    if (readOnly || !kontrolchiHuquqi) return; 
    const yangiRulonlar = rulonlar.map((r: any, i: number) =>
      i === index ? { ...r, nuqsonlar: { ...(r.nuqsonlar || {}), [nuqsonNomi]: qiymat } } : r
    );
    setRulonlar(yangiRulonlar);
  };

  const haqiqiyRulonlar = rulonlar.filter((r: any) => String(r.kg || '').trim() !== '');
  const jamiKg = haqiqiyRulonlar.reduce((sum: number, r: any) => sum + (parseFloat(r.kg) || 0), 0);

  const infoOchiq = !readOnly && masterHuquqi;
  const kgOchiq = !readOnly && kontrolchiHuquqi;
  const raqamQizil = raqamXato || raqamTakror;
  const operatorniOzgartirish = (v: string) => {
    setQidiruv(v);
    setInfo({ ...info, operator: v, operatorId: null });
  };
  const operatorniTanlash = (op: any) => {
    setQidiruv(op.ism);
    setInfo({ ...info, operator: op.ism, operatorId: op.id });
  };
  const kgFormat = (n: number) => aniqSon(n); // aniq son, yaxlitlanmaydi

  // Moshina raqami maydoni (MK- oldindan turadi, faqat raqam yoziladi)
  const raqamMaydoni = (katta: boolean) => (
    <label className="flex items-baseline cursor-text">
      <span className={`font-bold text-matn-3 ${katta ? 'text-lg' : 'text-base'}`}>{MOSHINA_PREFIKSI}</span>
      <input
        ref={raqamRef}
        type="text"
        inputMode="numeric"
        disabled={!infoOchiq}
        value={raqamSoni ? String(raqamSoni) : ''}
        onChange={(e) => {
          const raqam = e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 3);
          setInfo({ ...info, raqam: raqam ? `${MOSHINA_PREFIKSI}${raqam}` : '' });
        }}
        onFocus={() => {
          raqamBoshi.current = info.raqam;
        }}
        onBlur={async () => {
          const boshi = raqamBoshi.current;
          const yangi = info.raqam;
          if (!yangi || yangi === boshi || !onRaqamKiritildi) return;
          // Smenada shu raqamli faol karta bor bo'lsa sahifa so'raydi: zakaz almashdimi yoki raqam xatomi.
          // "Raqamni o'zgartirish" — raqam oldingi holatiga qaytadi (yangi kartada bo'sh) va kursor shu maydonga qaytadi.
          const qoldirish = await onRaqamKiritildi(yangi);
          if (qoldirish !== false) return;
          setInfo((oldingi) => (oldingi.raqam === yangi ? { ...oldingi, raqam: boshi } : oldingi));
          setTimeout(() => raqamRef.current?.focus(), 60);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        placeholder="?"
        aria-label="Moshina raqami"
        className={`w-12 bg-transparent p-0 outline-none font-bold placeholder:text-matn-3 disabled:text-matn ${katta ? 'text-2xl' : 'text-xl'} ${raqamQizil ? 'text-xato' : 'text-matn'}`}
      />
    </label>
  );
  const raqamIzohi = raqamXato ? `1–${moshinaSoni} oralig'ida` : raqamTakror ? 'Takrorlandi' : '';

  // ⋯ menyusi (zakazni qaytarish, o'chirish)
  const qaytarishBor = zakazTugadi && !!onZakazQaytarish;
  const menyu = infoOchiq && (onOchirish || qaytarishBor) && (
    <div className="relative" ref={menyuRef}>
      <button
        type="button"
        onClick={() => setMenyuOchiq(!menyuOchiq)}
        aria-label="Moshina amallari"
        className="w-9 h-9 rounded-boshqaruv text-matn-3 hover:bg-sirt-2 hover:text-matn flex items-center justify-center"
      >
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {menyuOchiq && (
        <div className="absolute right-0 top-full mt-1 z-40 min-w-[180px] bg-sirt border border-chiziq rounded-boshqaruv shadow-xl py-1">
          {qaytarishBor && (
            <button
              type="button"
              onClick={() => {
                setMenyuOchiq(false);
                onZakazQaytarish();
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-matn hover:bg-sirt-2"
            >
              <Ikonka nom="yangilash" className="w-4 h-4 text-matn-3" />
              Zakazni qaytarish
            </button>
          )}
          {onOchirish && (
            <button
              type="button"
              onClick={() => {
                setMenyuOchiq(false);
                onOchirish();
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-xato hover:bg-xato-och"
            >
              <Ikonka nom="ochirish" className="w-4 h-4" />
              Moshinani o&apos;chirish
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (!isLoaded) {
    return (
      <div className="w-full flex items-center justify-center gap-2 p-10 text-sm font-semibold text-matn-3">
        <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden="true" />
        Bazadan yuklanmoqda...
      </div>
    );
  }

  // Nuqson ustunlari: telefonda qisqa nom (ekranga sig'ishi uchun), kompyuterda to'liq
  const QISQA: Record<string, string> = { Patlak: 'Pat.', 'Lyc xato': 'Lyc', 'Igna siniq': 'Igna', 'Yog izi': "Yog'", Kumas: 'Kum.' };
  const TOLIQ: Record<string, string> = { 'Yog izi': "Yog' izi" };

  const sarlavhaMaydon =
    'w-full h-10 px-2 rounded-boshqaruv bg-transparent text-base md:text-sm font-semibold text-matn outline-none placeholder:text-matn-3 placeholder:font-normal focus:bg-sirt focus:ring-2 focus:ring-asosiy/20 disabled:text-matn';

  return (
    <div className="w-full">
      {zakazTugadi && (
        <div className="flex items-center gap-1.5 px-3 md:px-4 pt-2.5 text-[11px] font-bold uppercase tracking-wide text-matn-3">
          <Ikonka nom="tasdiq" className="w-3.5 h-3.5" />
          Zakaz tugadi
        </div>
      )}
      {/* SARLAVHA: MK raqami + Talimoti (keng joyda) + jami */}
      <div className={`flex items-center gap-2 px-3 md:px-4 pt-3 ${raqamQizil ? 'bg-xato-och' : ''}`}>
        <div className="shrink-0">
          {raqamMaydoni(true)}
          {raqamIzohi && <p className="text-[11px] font-semibold text-xato leading-tight">{raqamIzohi}</p>}
        </div>
        <label className="flex-1 min-w-0 flex items-center">
          <span className="sr-only">Talimoti</span>
          <input
            type="text"
            disabled={!infoOchiq}
            value={info.talimoti}
            onChange={(e) => setInfo({ ...info, talimoti: e.target.value })}
            placeholder="Talimoti"
            className={`${sarlavhaMaydon} min-w-0`}
          />
        </label>
        <span className="shrink-0 text-sm font-bold text-yaxshi tabular-nums">{kgFormat(jamiKg)} kg</span>
        {menyu}
      </div>

      {/* Operator (keng) + Brend (ro'yxatdan) + IP + Lot */}
      <div className="grid grid-cols-[1.5fr_1fr_1fr_1fr] gap-1.5 px-3 md:px-4 pt-2 pb-3">
        <label className="block min-w-0 rounded-boshqaruv bg-asosiy-och px-2 pt-1">
          <span className="block text-[11px] font-semibold text-asosiy">Operator</span>
          <OperatorMaydoni
            qiymat={qidiruv}
            ozgartirish={operatorniOzgartirish}
            tanlash={operatorniTanlash}
            royxat={operatorlarList}
            ochiq={infoOchiq}
            yuklash={operatorlarniYuklash}
            className="w-full h-8 bg-transparent text-base md:text-sm font-semibold text-asosiy outline-none placeholder:text-indigo-300 dark:placeholder:text-indigo-400/60 placeholder:font-normal disabled:text-asosiy truncate"
          />
        </label>
        <label className="block min-w-0 rounded-boshqaruv bg-sirt-2 px-2 pt-1">
          <span className="block text-[11px] font-semibold text-matn-3">Brend</span>
          <BrendMaydoni
            qiymat={info.brend}
            tanlash={(b) => setInfo((oldingi) => ({ ...oldingi, brend: b }))}
            ochiq={infoOchiq}
            className="w-full h-8 bg-transparent text-base md:text-sm font-semibold text-matn outline-none placeholder:text-matn-3 placeholder:font-normal disabled:text-matn truncate"
          />
        </label>
        {(
          [
            ['ip', 'IP'],
            ['lot', 'Lot']
          ] as const
        ).map(([k, nom]) => (
          <label key={k} className="block min-w-0 rounded-boshqaruv bg-sirt-2 px-2 pt-1">
            <span className="block text-[11px] font-semibold text-matn-3">{nom}</span>
            <input
              type="text"
              disabled={!infoOchiq}
              value={(info as any)[k]}
              onChange={(e) => setInfo({ ...info, [k]: e.target.value })}
              className="w-full h-8 bg-transparent text-base md:text-sm font-semibold text-matn outline-none disabled:text-matn"
            />
          </label>
        ))}
      </div>

      {/* TIK JADVAL: har rulon bitta qator. Telefonda ham ekranga to'liq sig'adi (surilmaydi). */}
      <table className="w-full table-fixed border-collapse text-center">
        <colgroup>
          <col className="w-7 md:w-12" />
          <col className="w-[58px] md:w-28" />
          {nuqsonTurlari.map((n) => (
            <col key={n} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-sirt-2 border-y border-chiziq text-[11px] md:text-xs font-semibold text-matn-2">
            <th className="py-2 font-semibold">№</th>
            <th className="py-2 font-semibold text-yaxshi border-l border-chiziq">KG</th>
            {nuqsonTurlari.map((n) => (
              <th key={n} className="py-2 font-semibold truncate px-0.5">
                <span className="md:hidden">{QISQA[n] || n}</span>
                <span className="hidden md:inline">{TOLIQ[n] || n}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rulonlar.map((r: any, idx: number) => {
            const yangi = idx === rulonlar.length - 1 && String(r.kg ?? '').trim() === '';
            return (
              <tr key={`r-${idx}`} className={`border-b border-chiziq ${yangi ? 'bg-yaxshi-och' : ''}`}>
                <td className="text-xs md:text-sm font-medium text-matn-3 tabular-nums">{r.id || idx + 1}</td>
                <td className="p-0 border-l border-chiziq">
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!kgOchiq}
                    value={r.kg}
                    onChange={(e) => handleKgChange(idx, e.target.value.replace(/[^\d.,]/g, ''))}
                    onBlur={() => handleKgBlur(idx)}
                    placeholder={yangi ? '+ kg' : ''}
                    aria-label={`${idx + 1}-rulon kg`}
                    className="w-full h-11 px-0.5 text-center text-base font-bold tabular-nums text-yaxshi bg-transparent outline-none placeholder:font-semibold placeholder:text-yaxshi/70 focus:bg-emerald-100 dark:focus:bg-emerald-950 disabled:text-yaxshi"
                  />
                </td>
                {nuqsonTurlari.map((n) => {
                  const metr = METR_NUQSONLAR.includes(n);
                  const asl = String(r.nuqsonlar?.[n] ?? '');
                  const q = metr ? asl.replace(/,/g, '.') : asl; // eski "0,5" yozuvlar ham nuqta bilan ko'rinadi
                  const bor = q.trim() !== '';
                  // "m" raqamdan keyin: raqam yozilganda chiqadi, o'chirilganda yo'qoladi (bazaga faqat son yoziladi)
                  const metrBelgisi = metr && /\d/.test(q) && /^[\d.]*$/.test(q);
                  return (
                    <td key={n} className={`p-0 border-l border-chiziq ${bor ? 'bg-xato-och' : ''}`}>
                      {yangi ? null : (
                        <div className="relative">
                          <input
                            type="text"
                            inputMode={metr ? 'decimal' : 'text'}
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            disabled={!kgOchiq}
                            value={q}
                            onChange={(e) => handleNuqsonChange(idx, n, metr ? metrTozalash(e.target.value) : e.target.value)}
                            placeholder="·"
                            aria-label={`${idx + 1}-rulon ${n}${metr ? ', metr' : ''}`}
                            className={`w-full h-11 ${metrBelgisi ? 'pl-0.5 pr-3' : 'px-0.5'} text-center text-base bg-transparent outline-none placeholder:text-matn-3 focus:bg-diqqat-och ${
                              bor ? 'font-bold text-xato disabled:text-xato' : 'text-matn disabled:text-matn'
                            }`}
                          />
                          {metrBelgisi && (
                            <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center pl-0.5 text-base font-bold">
                              <span className="invisible whitespace-pre">{q}</span>
                              <span className="w-3 pl-0.5 text-left text-xs font-semibold text-xato">m</span>
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* JAMI */}
      <div className="flex items-center justify-between gap-3 px-3 md:px-4 py-2.5 bg-sirt-2/60 rounded-b-karta">
        <span className="text-xs font-semibold text-matn-3">{haqiqiyRulonlar.length} rulon</span>
        <span className="text-sm font-semibold text-matn-2">
          Jami: <span className="text-base font-bold text-yaxshi tabular-nums">{kgFormat(jamiKg)}</span> kg
        </span>
      </div>
    </div>
  );
}
