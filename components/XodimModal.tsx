'use client';
import React, { useState, useEffect } from 'react';
import { Oyna, Maydon, Tanlash, Tugma } from '@/components/ui';
import { faolIshchilar, ismKaliti, type Ishchi } from '@/lib/hisob';

interface XodimModalProps {
  ochiq: boolean;
  yopish: () => void;
  tanlanganXodim: any | null;
  lavozimlarBazasi: any[];
  saqlash: (xodimData: { id?: number | string; ism: string; lavozimi: string; telefon: string }) => void;
  ochirish?: (id: number | string, ism: string) => void;
  // Shu oy ro'yxati: takror ismni tekshirish uchun
  ishchilar?: Ishchi[];
  // Mavjud xodimning ismini o'zgartirish (faqat admin)
  ismniOzgartiraOladi?: boolean;
}

// Xodim qo'shish / tahrirlash oynasi (telefonda pastdan chiqadi)
export default function XodimModal({ ochiq, yopish, tanlanganXodim, lavozimlarBazasi, saqlash, ochirish, ishchilar = [], ismniOzgartiraOladi = true }: XodimModalProps) {
  const [ism, setIsm] = useState('');
  const [lavozimi, setLavozimi] = useState('');
  const [telefon, setTelefon] = useState('');
  const [xatolik, setXatolik] = useState<{ ism?: string; lavozimi?: string }>({});

  useEffect(() => {
    if (tanlanganXodim) {
      setIsm(tanlanganXodim.ism || '');
      setLavozimi(tanlanganXodim.lavozimi || '');
      setTelefon(tanlanganXodim.telefon || '+998 ');
    } else {
      setIsm('');
      setLavozimi(lavozimlarBazasi[0]?.nomi || '');
      setTelefon('+998 ');
    }
    setXatolik({});
  }, [tanlanganXodim, ochiq, lavozimlarBazasi]);

  // Takror ism: shu oy ro'yxatida boshqa xodimda bor bo'lsa (tahrirlanayotgan xodimning o'zi hisobga olinmaydi).
  // Katta-kichik harf, ortiqcha bo'sh joy va tutuq belgisining turi farq qilmaydi (lib/hisob.ts ismKaliti).
  const royxat = faolIshchilar(ishchilar);
  const takrorQator = ism.trim() ? royxat.findIndex((x) => x.id !== tanlanganXodim?.id && ismKaliti(x.ism) === ismKaliti(ism)) : -1;
  const takrorXabari = takrorQator >= 0 ? `«${ism.trim()}» — bu ism ro'yxatda bor (${takrorQator + 1}-qator)` : '';
  // Masterda mavjud xodimning ismi yopiq (avans qatorlari ism bo'yicha bog'langan, ularni faqat admin ko'radi)
  const ismYopiq = !!tanlanganXodim && !ismniOzgartiraOladi;

  const formaniSaqlash = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ism.trim()) {
      setXatolik({ ism: 'Xodim ismini kiriting' });
      return;
    }
    if (takrorXabari) return;
    if (!lavozimi) {
      setXatolik({ lavozimi: 'Lavozimni tanlang' });
      return;
    }
    saqlash({ id: tanlanganXodim?.id, ism: ism.trim(), lavozimi, telefon: telefon.trim() });
    yopish();
  };

  return (
    <Oyna ochiq={ochiq} yopish={yopish} sarlavha={tanlanganXodim ? 'Xodimni tahrirlash' : 'Yangi xodim'} kenglik="max-w-sm">
      <form onSubmit={formaniSaqlash} className="space-y-4">
        <Maydon
          yorliq="Ism-familiya"
          autoFocus={!ismYopiq}
          readOnly={ismYopiq}
          value={ism}
          onChange={(e) => {
            setIsm(e.target.value);
            if (xatolik.ism) setXatolik({});
          }}
          placeholder="Ismni kiriting"
          xato={xatolik.ism || takrorXabari || undefined}
          izoh={ismYopiq ? "Ismni faqat admin o'zgartiradi" : undefined}
          className={ismYopiq ? 'bg-sirt-2 text-matn-3 cursor-default' : undefined}
        />

        <Tanlash
          yorliq="Lavozim"
          value={lavozimi}
          onChange={(e) => {
            setLavozimi(e.target.value);
            if (xatolik.lavozimi) setXatolik({});
          }}
          xato={xatolik.lavozimi}
        >
          <option value="" disabled>
            Tanlang...
          </option>
          {lavozimlarBazasi.map((l: any) => (
            <option key={l.id} value={l.nomi}>
              {l.nomi} — {Number(l.stavka).toLocaleString('ru-RU')} UZS
            </option>
          ))}
        </Tanlash>

        <Maydon
          yorliq="Telefon raqam"
          izoh="Telegram botdagi raqami bilan bir xil bo'lsin"
          type="tel"
          inputMode="tel"
          value={telefon}
          onChange={(e) => setTelefon(e.target.value)}
          placeholder="+998 90 123 45 67"
        />

        <div className="flex items-center gap-2 pt-1">
          {tanlanganXodim && ochirish && (
            <Tugma
              ikonka="ochirish"
              aria-label="Xodimni o'chirish"
              title="Xodimni o'chirish"
              className="text-xato! hover:bg-xato-och! px-3!"
              onClick={() => {
                ochirish(tanlanganXodim.id, tanlanganXodim.ism);
                yopish();
              }}
            />
          )}
          <Tugma type="submit" tur="asosiy" ikonka="tasdiq" toliq className="flex-1">
            Saqlash
          </Tugma>
        </div>
      </form>
    </Oyna>
  );
}
