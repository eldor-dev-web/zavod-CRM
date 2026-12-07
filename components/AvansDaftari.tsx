'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { avansJami, avansQatoriHolati, ismKaliti, pulFormat, type AvansQatorHolati, type Ishchi } from '@/lib/hisob';
import { toshkentSana } from '@/lib/sana';
import { Oyna, Tugma, Ogohlantirish, Korsatkich, Ikonka, tasdiqla, xabarBer, cn } from '@/components/ui';
import ZiddiyatOgohlantirish from '@/components/ZiddiyatOgohlantirish';
import { useXotiraYangilanishi } from '@/hooks/useXotiraYangilanishi';

// AVANS DAFTARI (faqat admin) — sodda versiya.
// Bitta Notes: ism yozilgan qatordagi summa shu ishchining avansi (oylik ham, bot ham shundan hisoblaydi).
// "+ Xodim" -> oyna: Ism (yozganda ro'yxat chiqadi), Summa, Izoh (ixtiyoriy) -> Saqlash -> Notes'ga qator tushadi.
// Notes faqat o'qish uchun: qo'lda yozilmaydi, shuning uchun qator formati doim bir xil va hisob adashmaydi.
// Xato qatorni o'chirish: qator ustiga bir marta bosiladi -> yonida × chiqadi -> tasdiqlanadi.
// To'g'ri summa keyin "+ Xodim" orqali qaytadan qo'shiladi.
// Hech kimga hisoblanmagan qator ostidagi yozuv
const sababMatni = (h: AvansQatorHolati) =>
  h.sabab === 'takror_ism'
    ? `Bu ismda ${h.soni ?? 2} ta xodim bor — hech kimga hisoblanmadi`
    : h.sabab === 'bir_nechta'
      ? 'Qatorda bir nechta xodim — hech kimga hisoblanmadi'
      : 'Egasi topilmadi — hech kimga hisoblanmadi';

export default function AvansDaftari({ tanlanganOy, ishchilar = [], yopiq = false }: { tanlanganOy: string; ishchilar?: Ishchi[]; yopiq?: boolean }) {
  const [matn, setMatn] = useState('');
  const [bugunSana, setBugunSana] = useState('');
  // Bosilgan qator (yonida × ko'rinadi): qaysi oy, matndagi tartib raqami va qatorning o'zi
  const [tanlangan, setTanlangan] = useState<{ kalit: string; i: number; q: string } | null>(null);
  const notesRef = useRef<HTMLDivElement>(null);

  // Oyna
  const [oynaOchiq, setOynaOchiq] = useState(false);
  const [ism, setIsm] = useState('');
  const [royxatOchiq, setRoyxatOchiq] = useState(false);
  const [belgilangan, setBelgilangan] = useState(0);
  const [summa, setSumma] = useState('');
  const [izoh, setIzoh] = useState('');
  const [xato, setXato] = useState('');

  const xotiraKaliti = `zavod_eslatmalar_${tanlanganOy}`;

  // Boshqa qurilmada yozilgan avans kelsa — darhol ko'rsatamiz (birlashtirilgan matn shu qurilmadagi yozuvlarni ham o'z ichiga oladi)
  useXotiraYangilanishi(
    (k) => k === xotiraKaliti,
    () => setMatn(localStorage.getItem(xotiraKaliti) || '')
  );

  useEffect(() => {
    setBugunSana(toshkentSana());
    setMatn(localStorage.getItem(xotiraKaliti) || '');
  }, [xotiraKaliti]);

  const matnniSaqlash = (yangi: string) => {
    setMatn(yangi);
    localStorage.setItem(xotiraKaliti, yangi);
  };

  // Ekrandagi qatorlar (bo'sh qatorlar ko'rsatilmaydi; i — matndagi asl o'rni)
  const qatorlar = useMemo(
    () => matn.split('\n').map((q, i) => ({ q, i })).filter((x) => x.q.trim() !== ''),
    [matn]
  );

  // Belgi faqat shu oyda, oy ochiq va qator o'zgarmagan bo'lsa amal qiladi:
  // oy almashsa, yopilsa yoki boshqa qurilmadan yangilanish kelib qator o'zgarsa — × o'zi yo'qoladi
  const belgi =
    tanlangan && !yopiq && tanlangan.kalit === xotiraKaliti && matn.split('\n')[tanlangan.i] === tanlangan.q ? tanlangan : null;

  // Notes'dan tashqariga bosilsa yoki Esc — × yo'qoladi
  useEffect(() => {
    if (!belgi) return;
    const tashqarida = (e: PointerEvent) => {
      if (!notesRef.current?.contains(e.target as Node)) setTanlangan(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTanlangan(null);
    };
    document.addEventListener('pointerdown', tashqarida);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', tashqarida);
      document.removeEventListener('keydown', esc);
    };
  }, [belgi]);

  const qatorniBosish = (i: number, q: string) => {
    if (yopiq) return;
    setTanlangan(belgi?.i === i ? null : { kalit: xotiraKaliti, i, q });
  };

  // Qatorni o'chirish. Tasdiqdan keyin shu qurilmadagi eng oxirgi matndan olib tashlanadi:
  // shu orada boshqa qurilmadan yangi yozuv kelgan bo'lsa ham boshqa qator o'chib ketmaydi.
  const qatorniOchirish = async (i: number, q: string) => {
    if (yopiq) return;
    const ha = await tasdiqla({ sarlavha: "Qatorni o'chirasizmi?", matn: q.trim(), tasdiqMatni: "O'chirish", xavfli: true });
    setTanlangan(null);
    if (!ha) return;
    const hozirgi = (localStorage.getItem(xotiraKaliti) || '').split('\n');
    const joy = hozirgi[i] === q ? i : hozirgi.indexOf(q);
    if (joy === -1) {
      xabarBer("Bu qator o'zgargan — qaytadan tanlab o'chiring", 'xato');
      return;
    }
    hozirgi.splice(joy, 1);
    matnniSaqlash(hozirgi.join('\n'));
  };

  // Tanlangan oy joriy oy bo'lmasa, sana o'sha oyning 1-kuni qo'yiladi
  const yozuvSanasi = bugunSana.startsWith(tanlanganOy)
    ? `${bugunSana.slice(8, 10)}.${bugunSana.slice(5, 7)}`
    : `01.${tanlanganOy.slice(5, 7)}`;

  // Shu oy ro'yxatidagi barcha ismlar, takrorlari bilan — hisob uchun (bot va PDF bilan bir xil qoida)
  const barchaIsmlar = useMemo(() => ishchilar.map((i) => String(i.ism ?? '').trim()).filter(Boolean), [ishchilar]);
  // Tanlash ro'yxati uchun: har bir ism bir marta
  const ismlar = useMemo(() => {
    const yagona = new Map<string, string>();
    barchaIsmlar.forEach((i) => {
      if (!yagona.has(ismKaliti(i))) yagona.set(ismKaliti(i), i);
    });
    return Array.from(yagona.values()).sort((a, b) => a.localeCompare(b));
  }, [barchaIsmlar]);

  // Har bir harf terilganda mos ishchilar (avval ism bilan boshlanadiganlar)
  const mosIsmlar = useMemo(() => {
    const q = ism.trim().toLowerCase();
    if (!q) return ismlar.slice(0, 8);
    const boshi = ismlar.filter((i) => i.toLowerCase().startsWith(q));
    const ichida = ismlar.filter((i) => !i.toLowerCase().startsWith(q) && i.toLowerCase().includes(q));
    return [...boshi, ...ichida].slice(0, 8);
  }, [ism, ismlar]);

  const oynaniOchish = () => {
    setIsm('');
    setSumma('');
    setIzoh('');
    setXato('');
    setBelgilangan(0);
    setRoyxatOchiq(true);
    setOynaOchiq(true);
  };

  const oynaniYopish = () => setOynaOchiq(false);

  const ismTanlash = (tanlangan: string) => {
    setIsm(tanlangan);
    setRoyxatOchiq(false);
    setXato('');
    setTimeout(() => document.getElementById('avans-summa')?.focus(), 30);
  };

  const ismKlaviatura = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!royxatOchiq || mosIsmlar.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setBelgilangan((b) => Math.min(b + 1, mosIsmlar.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setBelgilangan((b) => Math.max(b - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      ismTanlash(mosIsmlar[belgilangan] || mosIsmlar[0]);
    }
  };

  const saqlash = (e: React.FormEvent) => {
    e.preventDefault();
    const tanlanganIsm = ismlar.find((i) => ismKaliti(i) === ismKaliti(ism));
    if (!tanlanganIsm) return setXato('Ishchini ro‘yxatdan tanlang');
    // Bu ism 2 ta xodimda bo'lsa — avans qaysi biriga ekanini aniqlab bo'lmaydi
    const birXilSoni = barchaIsmlar.filter((i) => ismKaliti(i) === ismKaliti(tanlanganIsm)).length;
    if (birXilSoni > 1) return setXato(`«${tanlanganIsm}» ismli ${birXilSoni} ta xodim bor — Ishchilar sahifasida farqlang`);
    const s = Number(summa.replace(/\D/g, ''));
    if (!s || s < 1000) return setXato('Summani yozing (masalan 200 000)');

    const qator = `[${yozuvSanasi}] ${tanlanganIsm} — ${s.toLocaleString('en-US')}${izoh.trim() ? ` — ${izoh.trim()}` : ''}`;
    matnniSaqlash(matn.trim().length > 0 ? `${matn.trimEnd()}\n${qator}` : qator);
    setOynaOchiq(false);
  };

  const oyJami = avansJami(matn, barchaIsmlar);
  // Har qatorning holati: kimga hisoblandi yoki nega hech kimga hisoblanmadi (yagona qoida — lib/hisob.ts)
  const holatlar = useMemo(() => new Map(qatorlar.map(({ q, i }) => [i, avansQatoriHolati(q, barchaIsmlar)])), [qatorlar, barchaIsmlar]);
  const hisoblanmagan = Array.from(holatlar.values()).filter((h) => h.summa > 0 && h.ega === null).length;
  const maydon =
    'w-full h-11 md:h-10 px-3 rounded-boshqaruv bg-sirt border border-chiziq-2 text-base md:text-sm text-matn placeholder:text-matn-3 outline-none transition-colors focus:border-asosiy focus:ring-2 focus:ring-asosiy/20';
  const yorliq = 'block mb-1.5 text-sm font-semibold text-matn-2';

  return (
    <div className="space-y-4">
      <ZiddiyatOgohlantirish tur="avans" kalit={xotiraKaliti} />

      <Korsatkich ixcham nomi="Oy jami avans" qiymat={pulFormat(oyJami)} birlik="so'm" />

      {hisoblanmagan > 0 && (
        <Ogohlantirish tur="xato">{hisoblanmagan} ta qator hech kimga hisoblanmadi — qizil qatorlarni tekshiring.</Ogohlantirish>
      )}

      <div className="bg-sirt border border-chiziq rounded-karta overflow-hidden">
        {/* TEPA: Notes + "+ Xodim" */}
        <div className="flex items-center gap-2 px-3 md:px-4 py-2.5 border-b border-chiziq">
          <span className="mr-auto text-sm md:text-base font-semibold text-matn">Notes</span>
          {!yopiq && (
            <Tugma kichik tur="asosiy" ikonka="qoshish" onClick={oynaniOchish}>
              Xodim
            </Tugma>
          )}
        </div>

        {/* NOTES: faqat o'qish uchun. Qator ustiga bir marta bosilsa — yonida × (o'chirish) chiqadi */}
        <div className="p-2.5 md:p-3">
          <div ref={notesRef} className="min-h-[150px] rounded-boshqaruv bg-sirt-2 p-3 text-base md:text-sm leading-7 text-matn">
            {qatorlar.length === 0 ? (
              <p className="text-matn-3">Hali yozuv yo‘q. “+ Xodim” tugmasini bosing.</p>
            ) : (
              qatorlar.map(({ q, i }) => {
                const belgilangan = belgi?.i === i;
                const h = holatlar.get(i);
                const qizil = !!h && h.summa > 0 && h.ega === null;
                return (
                  <div
                    key={i}
                    role={yopiq ? undefined : 'button'}
                    tabIndex={yopiq ? undefined : 0}
                    aria-pressed={yopiq ? undefined : belgilangan}
                    onClick={() => qatorniBosish(i, q)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return; // × tugmasining o'z Enter'i ishlasin
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        qatorniBosish(i, q);
                      }
                    }}
                    className={cn(
                      'flex items-start gap-2 -mx-1.5 px-1.5 rounded-boshqaruv transition-colors outline-none',
                      !yopiq && 'cursor-pointer hover:bg-sirt focus-visible:ring-2 focus-visible:ring-asosiy/40',
                      belgilangan && 'bg-asosiy-och hover:bg-asosiy-och'
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={cn('whitespace-pre-wrap break-words', qizil && 'font-semibold text-xato')}>{q}</span>
                      {qizil && h && <span className="block text-xs leading-5 text-xato">{sababMatni(h)}</span>}
                    </span>
                    {belgilangan && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          qatorniOchirish(i, q);
                        }}
                        aria-label="Qatorni o'chirish"
                        title="O'chirish"
                        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-boshqaruv text-xato transition-colors hover:bg-xato-och"
                      >
                        <Ikonka nom="yopish" className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* OYNA: Ism + Summa + Izoh */}
      <Oyna
        ochiq={oynaOchiq}
        yopish={oynaniYopish}
        sarlavha={
          <>
            Avans qo‘shish <span className="ml-1 text-sm font-normal text-matn-3">{yozuvSanasi}</span>
          </>
        }
        amallar={
          <>
            <Tugma onClick={oynaniYopish}>Bekor qilish</Tugma>
            <Tugma type="submit" form="avans-forma" tur="asosiy">
              Saqlash
            </Tugma>
          </>
        }
      >
        <form id="avans-forma" onSubmit={saqlash} className="space-y-4">
          {/* Ism: yozganda pastda ishchilar chiqadi */}
          <div>
            <label htmlFor="avans-ism" className={yorliq}>
              Ism
            </label>
            <input
              id="avans-ism"
              type="text"
              autoFocus
              placeholder="Ishchi ismi"
              value={ism}
              onChange={(e) => {
                setIsm(e.target.value);
                setRoyxatOchiq(true);
                setBelgilangan(0);
                setXato('');
              }}
              onFocus={() => setRoyxatOchiq(true)}
              onKeyDown={ismKlaviatura}
              className={maydon}
              autoComplete="off"
            />
            {royxatOchiq && mosIsmlar.length > 0 && (
              <ul className="mt-1 max-h-56 overflow-auto rounded-boshqaruv border border-chiziq bg-sirt py-1">
                {mosIsmlar.map((i, idx) => (
                  <li key={i}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => ismTanlash(i)}
                      className={cn('w-full text-left px-3 py-2 text-sm font-medium', idx === belgilangan ? 'bg-asosiy-och text-asosiy' : 'text-matn hover:bg-sirt-2')}
                    >
                      {i}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {royxatOchiq && ism.trim() && mosIsmlar.length === 0 && <p className="mt-1 text-xs text-matn-3">Bunday ishchi topilmadi</p>}
          </div>

          <div>
            <label htmlFor="avans-summa" className={yorliq}>
              Summa
            </label>
            <input
              id="avans-summa"
              type="text"
              inputMode="numeric"
              placeholder="200 000"
              value={summa}
              onFocus={() => setRoyxatOchiq(false)}
              onChange={(e) => {
                const r = e.target.value.replace(/\D/g, '').slice(0, 10);
                setSumma(r ? pulFormat(Number(r)) : '');
                setXato('');
              }}
              className={maydon}
            />
          </div>

          <div>
            <label htmlFor="avans-izoh" className={yorliq}>
              Izoh (ixtiyoriy)
            </label>
            <input
              id="avans-izoh"
              type="text"
              placeholder="Nima uchun"
              value={izoh}
              maxLength={120}
              onFocus={() => setRoyxatOchiq(false)}
              onChange={(e) => setIzoh(e.target.value)}
              className={maydon}
            />
          </div>

          {xato && <p className="text-sm font-semibold text-xato">{xato}</p>}
        </form>
      </Oyna>
    </div>
  );
}
