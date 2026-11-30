'use client';
import React, { useState } from 'react';
import { Ikonka, cn } from '@/components/ui';
import { REJIMLAR, rejimniOqish, rejimniSaqlash, type Rejim } from '@/lib/rejim';

// Ko'rinish: ☀ Yorug' / 🌙 Qorong'u — faqat ikonkalar (nomi ustiga borilganda chiqadi).
// Yon menyu ochiq bo'lganda profil ustida turadi; yig'ilgan menyuda ko'rsatilmaydi.
// Yon menyu faqat brauzerda chiziladi, shuning uchun tanlov darhol shu qurilma xotirasidan o'qiladi.
export default function RejimTanlash() {
  const [rejim, setRejim] = useState<Rejim>(() => rejimniOqish());

  return (
    <div className="grid grid-cols-2 gap-1 rounded-boshqaruv bg-white/5 p-1" role="radiogroup" aria-label="Ko'rinish">
      {REJIMLAR.map((r) => {
        const tanlangan = r.qiymat === rejim;
        return (
          <button
            key={r.qiymat}
            type="button"
            role="radio"
            aria-checked={tanlangan}
            aria-label={r.nomi}
            title={r.nomi}
            onClick={() => {
              setRejim(r.qiymat);
              rejimniSaqlash(r.qiymat);
            }}
            className={cn(
              'h-8 rounded-[6px] flex items-center justify-center transition-colors',
              tanlangan ? 'bg-white/15 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'
            )}
          >
            <Ikonka nom={r.ikonka} className="w-[18px] h-[18px]" />
          </button>
        );
      })}
    </div>
  );
}
