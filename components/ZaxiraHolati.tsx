'use client';
import React, { useEffect, useState } from 'react';
import { Ikonka, oyMatni } from '@/components/ui';
import { toshkentSana, toshkentVaqtMatni, sanagaKunQoshish } from '@/lib/sana';

type Holat = { sozlangan: boolean; sinov: boolean; oxirgi: { sana: string; vaqt: string } | null; xato: boolean };

// "bugun 04:02" / "kecha 04:01" / "5-dekabr 04:00"
function oxirgiMatni(o: { sana: string; vaqt: string }) {
  const bugun = toshkentSana();
  const soat = toshkentVaqtMatni(new Date(o.vaqt)).slice(11, 16);
  if (o.sana === bugun) return `bugun ${soat}`;
  if (o.sana === sanagaKunQoshish(bugun, -1)) return `kecha ${soat}`;
  return `${Number(o.sana.slice(8, 10))}-${oyMatni(o.sana.slice(0, 7)).split(' ')[0].toLowerCase()} ${soat}`;
}

// Sozlamalar → "Zaxira" (faqat admin). Faqat holatni ko'rsatadi — tugma yo'q: zaxira har kecha 04:00 da o'zi olinadi.
export default function ZaxiraHolati() {
  const [holat, setHolat] = useState<Holat | null>(null);

  useEffect(() => {
    let bekor = false;
    const yuklash = async () => {
      try {
        const res = await fetch('/api/zaxira', { cache: 'no-store' });
        if (!res.ok || bekor) return;
        const d: Holat = await res.json();
        if (!bekor) setHolat(d);
      } catch {
        // jim: keyingi safar sahifaga qaytilganda yana urinadi
      }
    };
    yuklash();
    const qaytdi = () => {
      if (document.visibilityState === 'visible') yuklash();
    };
    document.addEventListener('visibilitychange', qaytdi);
    return () => {
      bekor = true;
      document.removeEventListener('visibilitychange', qaytdi);
    };
  }, []);

  const eskirgan = !!holat?.oxirgi && holat.oxirgi.sana < sanagaKunQoshish(toshkentSana(), -1); // 2 kun va undan ko'p
  const yaxshi = !!holat?.sozlangan && !!holat.oxirgi && !eskirgan;
  const izoh = !holat
    ? ''
    : !holat.sozlangan
      ? 'Sozlanmagan'
      : holat.oxirgi
        ? `Oxirgi: ${oxirgiMatni(holat.oxirgi)}${holat.sinov ? ' · sinov rejimi' : ''}`
        : holat.xato
          ? 'Olinmadi · tizim keyingi kechada yana urinadi'
          : 'Har kecha 04:00 da avtomatik olinadi';

  return (
    <section className="mb-6">
      <h2 className="mb-2 px-1 text-sm font-semibold text-matn-2">Zaxira</h2>
      <div className="rounded-karta border border-chiziq bg-sirt">
        {!holat ? (
          <div className="flex min-h-16 items-center gap-3 px-3 md:px-4 py-2" aria-hidden="true">
            <span className="h-9 w-9 shrink-0 rounded-full bg-sirt-2 animate-pulse" />
            <span className="h-4 w-40 rounded bg-sirt-2 animate-pulse" />
          </div>
        ) : (
          <div className="flex min-h-16 items-center gap-3 px-3 md:px-4 py-2">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                yaxshi ? 'bg-asosiy-och text-asosiy' : holat.sozlangan ? 'bg-xato-och text-xato' : 'bg-sirt-2 text-matn-3'
              }`}
            >
              <Ikonka nom="arxiv" className="w-[18px] h-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] text-matn">Avtomatik zaxira</p>
              <p className={`truncate text-xs tabular-nums ${eskirgan || (holat.sozlangan && !holat.oxirgi && holat.xato) ? 'text-xato' : 'text-matn-3'}`}>{izoh}</p>
            </div>
            {yaxshi && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-yaxshi-och px-2.5 py-1 text-xs font-semibold text-yaxshi">
                <Ikonka nom="tasdiq" className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Ishlayapti</span>
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
