'use client';
import React, { useRef, useState } from 'react';
import { Ikonka, Maydon, Oyna, Tugma, sanaMatni } from '@/components/ui';
import { sanagaKunQoshish } from '@/lib/sana';

const kunlarSoni = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const sanaKodi = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// Yozilgan matndan sanani tanish (bugun: "YYYY-MM-DD"):
//   "20" — shu oyning 20-kuni; "20.11" yoki "2011" — shu yil; "20.11.26" / "20.11.2026" / "20112026" — to'liq.
// Ajratgich nuqta, vergul, chiziqcha, "/" yoki bo'sh joy bo'lishi mumkin.
// Yil yozilmagan va sana hali kelmagan bo'lsa — o'tgan yil (oy ham yozilmagan bo'lsa — o'tgan oy).
export function sananiTanish(matn: string, bugun: string): { sana?: string; xato?: string } {
  const qismlar = matn.split(/[^\d]+/).filter(Boolean);
  if (qismlar.length === 0) return { xato: 'Sanani yozing, masalan: 20.11' };
  const [by, bm] = bugun.split('-').map(Number);
  let d: number;
  let m: number | null = null;
  let y: number | null = null;
  if (qismlar.length >= 2) {
    [d, m] = [Number(qismlar[0]), Number(qismlar[1])];
    if (qismlar[2]) y = qismlar[2].length <= 2 ? 2000 + Number(qismlar[2]) : Number(qismlar[2]);
  } else {
    const r = qismlar[0];
    if (r.length <= 2) d = Number(r);
    else if (r.length === 4) [d, m] = [Number(r.slice(0, 2)), Number(r.slice(2))];
    else if (r.length === 6) [d, m, y] = [Number(r.slice(0, 2)), Number(r.slice(2, 4)), 2000 + Number(r.slice(4))];
    else if (r.length === 8) [d, m, y] = [Number(r.slice(0, 2)), Number(r.slice(2, 4)), Number(r.slice(4))];
    else return { xato: "Sana noto'g'ri. Masalan: 20.11.2026" };
  }

  const yilYozilgan = y !== null;
  const oyYozilgan = m !== null;
  let yil = y ?? by;
  let oy = m ?? bm;
  if (oy < 1 || oy > 12 || yil < 2000 || yil > 2100) return { xato: "Sana noto'g'ri. Masalan: 20.11.2026" };
  if (d < 1 || d > 31) return { xato: "Kun noto'g'ri" };

  let sana = d <= kunlarSoni(yil, oy) ? sanaKodi(yil, oy, d) : '';
  if (!oyYozilgan && !yilYozilgan && (!sana || sana > bugun)) {
    // Faqat kun yozilgan va u shu oyda hali kelmagan (yoki shu oyda bunday kun yo'q) — o'tgan oy
    oy = oy === 1 ? 12 : oy - 1;
    if (oy === 12) yil -= 1;
    sana = d <= kunlarSoni(yil, oy) ? sanaKodi(yil, oy, d) : '';
  } else if (sana && sana > bugun && !yilYozilgan) {
    // Kun va oy yozilgan, yil yo'q, sana hali kelmagan — o'tgan yil
    yil -= 1;
    sana = d <= kunlarSoni(yil, oy) ? sanaKodi(yil, oy, d) : '';
  }
  if (!sana) return { xato: 'Bunday sana yo\'q' };
  if (sana > bugun) return { xato: 'Bu sana hali kelmagan' };
  return { sana };
}

// Arxiv: sana bo'yicha qidirish — lupa tugmasi va oyna (telefonda pastdan chiqadi, kompyuterda o'rtada)
export default function SanaQidiruvi({ bugun, tanlash }: { bugun: string; tanlash: (sana: string) => void }) {
  const [ochiq, setOchiq] = useState(false);
  const [matn, setMatn] = useState('');
  const [xato, setXato] = useState('');
  const kalendar = useRef<HTMLInputElement>(null);

  const yopish = () => {
    setOchiq(false);
    setMatn('');
    setXato('');
  };
  const korsatish = (sana: string) => {
    tanlash(sana > bugun ? bugun : sana);
    yopish();
  };
  const qidirish = () => {
    const r = sananiTanish(matn, bugun);
    if (r.sana) korsatish(r.sana);
    else setXato(r.xato || '');
  };
  const kalendarniOchish = () => {
    const el = kalendar.current;
    if (!el) return;
    try {
      if (el.showPicker) el.showPicker();
      else el.click();
    } catch {
      el.click();
    }
  };
  const tanilgan = matn.trim() ? sananiTanish(matn, bugun) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOchiq(true)}
        aria-label="Sana bo'yicha qidirish"
        title="Sana bo'yicha qidirish"
        className="w-11 md:w-10 h-11 md:h-10 shrink-0 rounded-boshqaruv border border-chiziq-2 bg-sirt text-matn-2 hover:bg-sirt-2 hover:text-matn active:scale-[0.97] transition-colors flex items-center justify-center"
      >
        <Ikonka nom="qidirish" className="w-[18px] h-[18px]" />
      </button>

      <Oyna
        ochiq={ochiq}
        yopish={yopish}
        sarlavha="Sana bo'yicha qidirish"
        amallar={
          <>
            <Tugma onClick={yopish}>Bekor</Tugma>
            <Tugma tur="asosiy" ikonka="qidirish" onClick={qidirish}>
              Ko&apos;rsatish
            </Tugma>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            qidirish();
          }}
        >
          <Maydon
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            placeholder="20.11.2026"
            aria-label="Sana"
            value={matn}
            onChange={(e) => {
              setMatn(e.target.value.slice(0, 12));
              setXato('');
            }}
            xato={xato}
            izoh="Kun va oyni yozish kifoya: 20.11"
          />
        </form>
        {tanilgan?.sana && !xato && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-matn-2">
            <Ikonka nom="kalendar" className="w-4 h-4 text-matn-3" />
            <span className="font-semibold text-matn">{sanaMatni(tanilgan.sana)}</span>
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Tugma kichik onClick={() => korsatish(bugun)}>
            Bugun
          </Tugma>
          <Tugma kichik onClick={() => korsatish(sanagaKunQoshish(bugun, -1))}>
            Kecha
          </Tugma>
          <Tugma kichik ikonka="kalendar" onClick={kalendarniOchish}>
            Kalendardan
          </Tugma>
          <input
            ref={kalendar}
            type="date"
            max={bugun}
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            onChange={(e) => e.target.value && korsatish(e.target.value)}
          />
        </div>
      </Oyna>
    </>
  );
}
