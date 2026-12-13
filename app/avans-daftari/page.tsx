'use client';
import React, { useEffect, useState } from 'react';
import AvansDaftari from '@/components/AvansDaftari';
import { faolIshchilar, type Ishchi } from '@/lib/hisob';
import { oyIshchilari } from '@/lib/mahalliyXotira';
import { toshkentOy, toshkentSana } from '@/lib/sana';
import { oyYopilganmi } from '@/lib/oyQulfi';
import { SahifaSarlavhasi, OyTanlash, cn } from '@/components/ui';
import { useXotiraYangilanishi } from '@/hooks/useXotiraYangilanishi';

// Avans va premiya — faqat admin (proxy.ts va /api/xotira ham tekshiradi).
// Ikki tab: Avans (oylikdan ayiriladi) va Premiya (oylikka qo'shiladi) — ko'rinishi va qoidalari bir xil.
const TABLAR = [
  { tur: 'avans', nomi: 'Avans' },
  { tur: 'premiya', nomi: 'Premiya' }
] as const;

export default function AvansDaftariSahifasi() {
  const [oy, setOy] = useState('');
  const [tur, setTur] = useState<'avans' | 'premiya'>('avans');
  const [ishchilar, setIshchilar] = useState<Ishchi[]>([]);
  const [bugun, setBugun] = useState('');

  // Oy faqat brauzerda olinadi (cacheComponents)
  useEffect(() => {
    setOy(toshkentOy());
    setBugun(toshkentSana());
  }, []);

  useEffect(() => {
    if (!oy) return;
    setIshchilar(faolIshchilar(oyIshchilari(oy)));
  }, [oy]);

  useXotiraYangilanishi(
    (k) => k === `zavod_ishchilar_${oy}`,
    () => oy && setIshchilar(faolIshchilar(oyIshchilari(oy)))
  );

  if (!oy) return null;

  return (
    <div className="max-w-3xl mx-auto">
      <SahifaSarlavhasi sarlavha="Avans va premiya" amallar={<OyTanlash oy={oy} ozgartirish={setOy} />} />

      <div role="tablist" aria-label="Avans va premiya" className="mb-4 grid grid-cols-2 gap-1 rounded-boshqaruv border border-chiziq bg-sirt p-1 md:inline-grid">
        {TABLAR.map((t) => (
          <button
            key={t.tur}
            type="button"
            role="tab"
            aria-selected={tur === t.tur}
            onClick={() => setTur(t.tur)}
            className={cn(
              'h-9 px-6 rounded-[6px] text-sm font-semibold transition-colors',
              tur === t.tur ? 'bg-asosiy text-white' : 'text-matn-2 hover:bg-sirt-2'
            )}
          >
            {t.nomi}
          </button>
        ))}
      </div>

      <AvansDaftari key={`${tur}_${oy}`} tur={tur} tanlanganOy={oy} ishchilar={ishchilar} yopiq={!!bugun && oyYopilganmi(oy, bugun)} />
    </div>
  );
}
