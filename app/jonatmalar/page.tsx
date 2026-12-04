'use client';
import { SahifaSarlavhasi, BoshHolat } from '@/components/ui';

// JO'NATMALAR — hozircha bo'sh bo'lim (faqat admin). Ichi keyin, talabga qarab to'ldiriladi.
export default function JonatmalarSahifasi() {
  return (
    <div className="mx-auto max-w-3xl">
      <SahifaSarlavhasi sarlavha="Jo'natmalar" />
      <div className="bg-sirt border border-dashed border-chiziq-2 rounded-karta">
        <BoshHolat ikonka="hujjat" sarlavha="Jo'natmalar" izoh="Bu bo'lim tayyorlanmoqda" />
      </div>
    </div>
  );
}
