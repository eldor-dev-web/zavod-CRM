'use client';
import React, { useEffect, useState } from 'react';
import { Ikonka, cn } from '@/components/ui';
import { REJIMLAR, rejimniOqish, rejimniQollash, rejimniSaqlash, type Rejim } from '@/lib/rejim';

// Ko'rinish: Yorug' / Qorong'u / Avtomatik. Yon menyuning pastida turadi.
//  - menyu ochiq (telefonda va kompyuterda kengaytirilganda): uchta tugma;
//  - menyu yig'ilgan (kompyuterda): bitta tugma — har bosishda keyingi rejim.
// Yon menyu faqat brauzerda chiziladi, shuning uchun tanlov darhol shu qurilma xotirasidan o'qiladi.
export default function RejimTanlash({
  keng,
  yorliqKorsat,
  yorliqYopish
}: {
  keng: boolean;
  yorliqKorsat?: (e: React.MouseEvent<HTMLElement>, matn: string) => void;
  yorliqYopish?: () => void;
}) {
  const [rejim, setRejim] = useState<Rejim>(() => rejimniOqish());

  // Avtomatik: qurilma sozlamasi o'zgarsa (masalan, telefon kechqurun o'zi qorong'iga o'tsa) — sayt ham o'zgaradi
  useEffect(() => {
    if (rejim !== 'avto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const ozgardi = () => rejimniQollash('avto');
    mq.addEventListener('change', ozgardi);
    return () => mq.removeEventListener('change', ozgardi);
  }, [rejim]);

  const tanlash = (r: Rejim) => {
    setRejim(r);
    rejimniSaqlash(r);
  };

  if (!keng) {
    const i = REJIMLAR.findIndex((r) => r.qiymat === rejim);
    const hozirgi = REJIMLAR[i];
    const keyingi = REJIMLAR[(i + 1) % REJIMLAR.length];
    const matn = `Ko'rinish: ${hozirgi.nomi} (bosilsa — ${keyingi.nomi})`;
    return (
      <button
        type="button"
        onClick={() => {
          tanlash(keyingi.qiymat);
          yorliqYopish?.();
        }}
        aria-label={matn}
        onMouseEnter={(e) => yorliqKorsat?.(e, matn)}
        onMouseLeave={() => yorliqYopish?.()}
        className="w-10 h-10 shrink-0 text-slate-400 hover:bg-white/10 hover:text-white rounded-boshqaruv flex items-center justify-center transition-colors"
      >
        <Ikonka nom={hozirgi.ikonka} className="w-5 h-5" />
      </button>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-1 rounded-boshqaruv bg-white/5 p-1" role="radiogroup" aria-label="Ko'rinish">
      {REJIMLAR.map((r) => {
        const tanlangan = r.qiymat === rejim;
        return (
          <button
            key={r.qiymat}
            type="button"
            role="radio"
            aria-checked={tanlangan}
            onClick={() => tanlash(r.qiymat)}
            title={r.qiymat === 'avto' ? "Avtomatik — telefon yoki kompyuter sozlamasiga qarab" : r.nomi}
            className={cn(
              'h-8 rounded-[6px] flex items-center justify-center gap-1.5 text-xs font-medium transition-colors',
              tanlangan ? 'bg-white/15 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'
            )}
          >
            <Ikonka nom={r.ikonka} className="w-4 h-4" />
            {r.qiymat === 'avto' ? 'Avto' : r.nomi}
          </button>
        );
      })}
    </div>
  );
}
