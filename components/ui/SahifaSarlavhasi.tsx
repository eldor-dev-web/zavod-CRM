import React from 'react';
import { cn } from './cn';

/**
 * Sahifa boshi. Bo'lim nomi ekranda ko'rinmaydi (u chap menyuda allaqachon
 * belgilangan) — faqat ekran o'quvchilar va qog'ozga chop etish uchun qoladi.
 * Ekranda faqat amallar qatori (oy tanlash, Excel, chop etish...) chiqadi.
 *
 * Telefon: qator har doim bor va ☰ tugmasi bilan bir chiziqda turadi —
 * tugmalar o'ngda, chapda ☰ uchun joy. Kontent ☰ ostida qolib ketmaydi.
 * Kompyuter: amal bo'lmasa qator umuman chiqmaydi — kontent tepadan boshlanadi.
 */
export default function SahifaSarlavhasi({ sarlavha, amallar }: { sarlavha: React.ReactNode; amallar?: React.ReactNode }) {
  return (
    <>
      <h1 className="sr-only print:not-sr-only print:mb-4 print:text-xl print:font-bold print:text-matn">{sarlavha}</h1>
      <div className={cn('flex min-h-10 items-center justify-end pl-12 mb-4 md:pl-0 md:mb-5 print:min-h-0', !amallar && 'md:hidden print:hidden')}>
        {amallar && <div className="flex flex-wrap items-center justify-end gap-2">{amallar}</div>}
      </div>
    </>
  );
}
