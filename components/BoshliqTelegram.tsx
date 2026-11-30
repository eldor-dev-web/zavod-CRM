'use client';
import React, { useEffect, useState } from 'react';
import { Tugma, Ikonka, xabarBer } from '@/components/ui';

type Holat = { telefon: string; ulangan: boolean; botNomi: string };

// "90 123 45 67"
const telefonKorinishi = (r: string) => [r.slice(0, 2), r.slice(2, 5), r.slice(5, 7), r.slice(7, 9)].filter(Boolean).join(' ');

// Sozlamalar: "Telegram · oylik qaydnoma" bo'limi (faqat admin).
// Boshliq telefoni, botga ulanganmi, ulanish havolasi va sinov PDF. Ma'lumot faqat serverda (/api/oylik).
export default function BoshliqTelegram() {
  const [holat, setHolat] = useState<Holat | null>(null);
  const [telefon, setTelefon] = useState('');
  const [xato, setXato] = useState('');
  const [saqlanmoqda, setSaqlanmoqda] = useState(false);
  const [yuborilmoqda, setYuborilmoqda] = useState(false);

  useEffect(() => {
    let bekor = false;
    const yuklash = async (telefonniHam: boolean) => {
      try {
        const res = await fetch('/api/oylik', { cache: 'no-store' });
        if (bekor) return;
        if (!res.ok) return setXato('Ma\'lumotni yuklab bo\'lmadi');
        const d: Holat = await res.json();
        if (bekor) return;
        setHolat(d);
        if (telefonniHam) setTelefon(d.telefon);
      } catch {
        if (!bekor) setXato('Serverga ulanib bo\'lmadi');
      }
    };
    yuklash(true);
    // Boshliq botga ulangach, sahifaga qaytilganda holat yangilanadi (yozilayotgan telefon o'zgarmaydi)
    const qaytdi = () => {
      if (document.visibilityState === 'visible') yuklash(false);
    };
    document.addEventListener('visibilitychange', qaytdi);
    return () => {
      bekor = true;
      document.removeEventListener('visibilitychange', qaytdi);
    };
  }, []);

  const ozgardi = !!holat && telefon !== holat.telefon;
  const havola = holat?.botNomi ? `https://t.me/${holat.botNomi}?start=boshliq` : '';

  const saqlash = async () => {
    setXato('');
    if (telefon && telefon.length !== 9) return setXato('Telefon raqam 9 ta raqam bo\'lishi kerak: 90 123 45 67');
    setSaqlanmoqda(true);
    try {
      const res = await fetch('/api/oylik', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amal: 'telefon', telefon })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setXato(d.xato || 'Saqlab bo\'lmadi');
      setHolat(d);
      setTelefon(d.telefon);
      xabarBer('Saqlandi');
    } catch {
      setXato('Serverga ulanib bo\'lmadi');
    } finally {
      setSaqlanmoqda(false);
    }
  };

  const nusxaOlish = async () => {
    try {
      await navigator.clipboard.writeText(havola);
      xabarBer('Havola nusxalandi');
    } catch {
      setXato('Nusxalab bo\'lmadi — havolani qo\'lda belgilab oling');
    }
  };

  const sinovYuborish = async () => {
    setXato('');
    setYuborilmoqda(true);
    try {
      const res = await fetch('/api/oylik', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amal: 'sinov' })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setXato(d.xato || 'Yuborib bo\'lmadi');
      xabarBer('Sinov PDF boshliqqa yuborildi');
    } catch {
      setXato('Serverga ulanib bo\'lmadi');
    } finally {
      setYuborilmoqda(false);
    }
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 px-1 text-sm font-semibold text-matn-2">Telegram · oylik qaydnoma</h2>
      <div className="overflow-hidden rounded-karta border border-chiziq bg-sirt divide-y divide-chiziq">
        <div className="flex min-h-14 flex-wrap items-center gap-3 px-3 md:px-4 py-2">
          <span className="flex-1 text-[15px] text-matn">Boshliq telefoni</span>
          <div className="flex items-center gap-2">
            {ozgardi && (
              <Tugma kichik tur="asosiy" onClick={saqlash} yuklanmoqda={saqlanmoqda}>
                Saqlash
              </Tugma>
            )}
            <label className="flex h-10 w-44 shrink-0 items-center gap-1.5 rounded-boshqaruv border border-chiziq-2 bg-sirt px-2.5 focus-within:border-asosiy focus-within:ring-2 focus-within:ring-asosiy/20">
              <span className="shrink-0 text-sm text-matn-3">+998</span>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="off"
                disabled={!holat}
                value={telefonKorinishi(telefon)}
                placeholder="90 123 45 67"
                aria-label="Boshliq telefoni"
                onChange={(e) => {
                  const r = e.target.value.replace(/\D/g, '');
                  setTelefon(r.length > 9 ? r.slice(-9) : r);
                  setXato('');
                }}
                onKeyDown={(e) => e.key === 'Enter' && ozgardi && saqlash()}
                className="w-full min-w-0 bg-transparent text-base md:text-sm font-semibold text-matn tabular-nums outline-none placeholder:font-normal placeholder:text-matn-3"
              />
            </label>
          </div>
        </div>

        {holat?.telefon && (
          <div className="flex min-h-14 items-center gap-3 px-3 md:px-4 py-2">
            <span className="flex-1 text-[15px] text-matn">Botga ulanish</span>
            {holat.ulangan ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-yaxshi-och px-2.5 py-1 text-xs font-semibold text-yaxshi">
                <Ikonka nom="tasdiq" className="w-3.5 h-3.5" /> Ulangan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-diqqat-och px-2.5 py-1 text-xs font-semibold text-diqqat">
                Ulanmagan
              </span>
            )}
          </div>
        )}

        {holat?.telefon && !holat.ulangan && havola && (
          <div className="flex min-h-14 items-center gap-3 px-3 md:px-4 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] text-matn">Ulanish havolasi</p>
              <p className="truncate text-xs text-matn-3 select-all">{havola}</p>
            </div>
            <Tugma kichik onClick={nusxaOlish}>
              Nusxa olish
            </Tugma>
          </div>
        )}

        {holat?.ulangan && (
          <div className="flex min-h-14 items-center gap-3 px-3 md:px-4 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] text-matn">Sinov PDF</p>
              <p className="text-xs text-matn-3">Joriy oy, &quot;SINOV&quot; belgisi bilan</p>
            </div>
            <Tugma kichik ikonka="hujjat" onClick={sinovYuborish} yuklanmoqda={yuborilmoqda}>
              Yuborish
            </Tugma>
          </div>
        )}
      </div>
      {xato ? (
        <p className="mt-1.5 px-1 text-xs font-semibold text-xato">{xato}</p>
      ) : (
        <p className="mt-1.5 px-1 text-xs text-matn-3">
          {holat?.telefon && !holat.ulangan ? 'Havolani boshliqqa yuboring: u ochib, raqamini yuborsa ulanadi' : "Har oy 6-sanada 08:00 da o'tgan oy qaydnomasi boshliqqa ketadi"}
        </p>
      )}
    </section>
  );
}
