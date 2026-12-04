'use client';
import React, { useEffect, useState } from 'react';
import { Ikonka, oyMatni } from '@/components/ui';
import { toshkentSana } from '@/lib/sana';

type Holat = { sozlangan: boolean; sinov: boolean; oxirgi: { sana: string; vaqt: string } | null; xato: boolean };

const JADVAL = 'Har kuni 11:00 da kechagi kun zaxiraga olinadi';
const kunFarqi = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

// "5-dekabr" (boshqa yil bo'lsa — "31-dekabr 2026")
function kunMatni(sana: string) {
  const [oyNomi, yil] = oyMatni(sana.slice(0, 7)).split(' ');
  const kun = `${Number(sana.slice(8, 10))}-${oyNomi.toLowerCase()}`;
  return yil === toshkentSana().slice(0, 4) ? kun : `${kun} ${yil}`;
}

// Sozlamalar → "Zaxira" (faqat admin). Faqat holatni ko'rsatadi — tugma yo'q: zaxira har kuni 11:00 da o'zi olinadi.
// Fayl kechagi sana bilan nomlanadi: "5-dekabr (to'liq)" — o'sha kunning kunduzgi va tungi smenasi to'liq ichida.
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

  // Odatda oxirgi zaxira — kechagi kun. Ketma-ket 2 kun va undan ko'p olinmagan bo'lsa — qizil (Asosiy paneldagi "Diqqat" bilan bir xil)
  const olinmagan = holat?.oxirgi ? kunFarqi(toshkentSana(), holat.oxirgi.sana) - 1 : 0;
  const eskirgan = olinmagan >= 2;
  const birinchisiOlinmadi = !!holat?.sozlangan && !holat.oxirgi && holat.xato;
  const yaxshi = !!holat?.sozlangan && !!holat.oxirgi && !eskirgan;
  const sinov = holat?.sinov ? ' · sinov rejimi' : '';

  const sarlavha = holat?.sozlangan && holat.oxirgi ? `Oxirgi zaxira: ${kunMatni(holat.oxirgi.sana)} (to'liq)` : 'Avtomatik zaxira';
  const izoh = !holat
    ? ''
    : !holat.sozlangan
      ? 'Sozlanmagan'
      : eskirgan
        ? `${olinmagan} kundan beri olinmadi · tizim har kuni o'zi urinadi`
        : birinchisiOlinmadi
          ? 'Olinmadi · tizim ertaga yana urinadi'
          : JADVAL + sinov;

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
                eskirgan || birinchisiOlinmadi ? 'bg-xato-och text-xato' : holat.sozlangan ? 'bg-asosiy-och text-asosiy' : 'bg-sirt-2 text-matn-3'
              }`}
            >
              <Ikonka nom="arxiv" className="w-[18px] h-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] text-matn">{sarlavha}</p>
              <p className={`truncate text-xs ${eskirgan || birinchisiOlinmadi ? 'text-xato' : 'text-matn-3'}`}>{izoh}</p>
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
