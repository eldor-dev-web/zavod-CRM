'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Tugma, Ikonka, xabarBer, tasdiqla } from '@/components/ui';

type Holat = { telefon: string; ulangan: boolean; botNomi: string };

// "90 123 45 67"
const telefonKorinishi = (r: string) => [r.slice(0, 2), r.slice(2, 5), r.slice(5, 7), r.slice(7, 9)].filter(Boolean).join(' ');

function TelegramBelgisi({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M15 10l-4 4l6 6l4-16l-18 7l4 2l2 6l3-4" />
    </svg>
  );
}

// Ulanmagan holatdagi raqamlangan qadam
function Qadam({ raqam, nomi, izoh, children }: { raqam: number; nomi: string; izoh?: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-3 px-3 md:px-4 py-2">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sirt-2 text-xs font-semibold text-matn-2">{raqam}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] text-matn">{nomi}</p>
        {izoh && <p className="text-xs text-matn-3">{izoh}</p>}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

// Sozlamalar → "Telegram" (faqat admin). Oylik qaydnoma har oy 6-sanada adminning Telegramiga avtomatik ketadi.
// Ulangan: bitta qator + "⋯" (raqamni o'zgartirish, uzish). Ulanmagan: 2 qadam (telefon → Telegramda ochish).
// Ma'lumot faqat serverda (/api/oylik).
export default function BoshliqTelegram() {
  const [holat, setHolat] = useState<Holat | null>(null);
  const [telefon, setTelefon] = useState('');
  const [tahrir, setTahrir] = useState(false);
  const [xato, setXato] = useState('');
  const [band, setBand] = useState(false);
  const [menyuOchiq, setMenyuOchiq] = useState(false);
  const menyuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let bekor = false;
    // Birinchi yuklash xatosi ko'rsatiladi; orqa fondagi yangilash xatosi jim (keyingisi baribir takrorlanadi)
    const yuklash = async (birinchi: boolean) => {
      try {
        const res = await fetch('/api/oylik', { cache: 'no-store' });
        if (bekor) return;
        if (!res.ok) {
          if (birinchi) setXato('Ma\'lumotni yuklab bo\'lmadi');
          return;
        }
        const d: Holat = await res.json();
        if (bekor) return;
        setHolat(d);
        setXato('');
        if (birinchi) setTelefon(d.telefon);
      } catch {
        if (birinchi && !bekor) setXato('Serverga ulanib bo\'lmadi');
      }
    };
    yuklash(true);
    // Telegramdan qaytilganda holat o'zi yangilanadi (telefonda — sahifa ko'rinadi, kompyuterda — oyna fokus oladi)
    const qaytdi = () => {
      if (document.visibilityState === 'visible') yuklash(false);
    };
    document.addEventListener('visibilitychange', qaytdi);
    window.addEventListener('focus', qaytdi);
    return () => {
      bekor = true;
      document.removeEventListener('visibilitychange', qaytdi);
      window.removeEventListener('focus', qaytdi);
    };
  }, []);

  useEffect(() => {
    if (!menyuOchiq) return;
    const tashqari = (e: MouseEvent) => {
      if (menyuRef.current && !menyuRef.current.contains(e.target as Node)) setMenyuOchiq(false);
    };
    document.addEventListener('mousedown', tashqari);
    return () => document.removeEventListener('mousedown', tashqari);
  }, [menyuOchiq]);

  const yuborish = async (body: object): Promise<Holat | null> => {
    setXato('');
    setBand(true);
    try {
      const res = await fetch('/api/oylik', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setXato(d.xato || 'Saqlab bo\'lmadi');
        return null;
      }
      setHolat(d);
      setTelefon(d.telefon);
      return d;
    } catch {
      setXato('Serverga ulanib bo\'lmadi');
      return null;
    } finally {
      setBand(false);
    }
  };

  const saqlash = async () => {
    if (!holat) return;
    if (telefon && telefon.length !== 9) return setXato('Telefon raqam 9 ta raqam bo\'lishi kerak: 90 123 45 67');
    if (holat.ulangan && telefon !== holat.telefon) {
      const ha = await tasdiqla({
        sarlavha: 'Raqam o\'zgartirilsinmi?',
        matn: 'Hozirgi Telegram ulanishi bekor bo\'ladi. Yangi raqam egasi qaytadan ulanadi.',
        tasdiqMatni: 'Ha, o\'zgartirish'
      });
      if (!ha) return;
    }
    if (await yuborish({ amal: 'telefon', telefon })) {
      setTahrir(false);
      xabarBer('Saqlandi');
    }
  };

  const uzish = async () => {
    setMenyuOchiq(false);
    const ha = await tasdiqla({
      sarlavha: 'Telegram uzilsinmi?',
      matn: 'Oylik qaydnoma boshqa yuborilmaydi. Keyin qaytadan ulash mumkin.',
      tasdiqMatni: 'Uzish',
      xavfli: true
    });
    if (ha && (await yuborish({ amal: 'uzish' }))) xabarBer('Telegram uzildi');
  };

  const bekorQilish = () => {
    setTahrir(false);
    setTelefon(holat?.telefon ?? '');
    setXato('');
  };

  const ozgardi = !!holat && telefon !== holat.telefon;
  const havola = holat?.botNomi ? `https://t.me/${holat.botNomi}?start=admin` : '';
  const ulanganKorinish = !!holat?.ulangan && !tahrir;

  return (
    <section className="mb-6">
      <h2 className="mb-2 px-1 text-sm font-semibold text-matn-2">Telegram</h2>
      <div className="rounded-karta border border-chiziq bg-sirt divide-y divide-chiziq">
        {!holat ? (
          <div className="flex min-h-16 items-center gap-3 px-3 md:px-4 py-2" aria-hidden="true">
            <span className="h-9 w-9 shrink-0 rounded-full bg-sirt-2 animate-pulse" />
            <span className="h-4 w-40 rounded bg-sirt-2 animate-pulse" />
          </div>
        ) : ulanganKorinish ? (
          <div className="flex min-h-16 items-center gap-3 px-3 md:px-4 py-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-asosiy-och text-asosiy">
              <TelegramBelgisi className="w-[18px] h-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] text-matn">Oylik qaydnoma</p>
              <p className="truncate text-xs text-matn-3 tabular-nums">Admin · +998 {telefonKorinishi(holat.telefon)}</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-yaxshi-och px-2.5 py-1 text-xs font-semibold text-yaxshi">
              <Ikonka nom="tasdiq" className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ulangan</span>
            </span>
            <div className="relative shrink-0" ref={menyuRef}>
              <button
                type="button"
                onClick={() => setMenyuOchiq(!menyuOchiq)}
                aria-label="Telegram amallari"
                aria-expanded={menyuOchiq}
                className="w-9 h-9 rounded-boshqaruv text-matn-3 hover:bg-sirt-2 hover:text-matn flex items-center justify-center"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="12" r="1.8" />
                  <circle cx="12" cy="12" r="1.8" />
                  <circle cx="19" cy="12" r="1.8" />
                </svg>
              </button>
              {menyuOchiq && (
                <div className="absolute right-0 top-full mt-1 z-40 min-w-[200px] bg-sirt border border-chiziq rounded-boshqaruv shadow-xl py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMenyuOchiq(false);
                      setTahrir(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-matn hover:bg-sirt-2"
                  >
                    <Ikonka nom="tahrir" className="w-4 h-4 text-matn-3" />
                    Raqamni o&apos;zgartirish
                  </button>
                  <button type="button" onClick={uzish} className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-xato hover:bg-xato-och">
                    <Ikonka nom="yopish" className="w-4 h-4" />
                    Uzish
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <Qadam raqam={1} nomi="Admin telefoni">
              {tahrir && (
                <Tugma kichik tur="shaffof" onClick={bekorQilish}>
                  Bekor qilish
                </Tugma>
              )}
              {ozgardi && (
                <Tugma kichik tur="asosiy" onClick={saqlash} yuklanmoqda={band}>
                  Saqlash
                </Tugma>
              )}
              <label className="flex h-10 w-44 shrink-0 items-center gap-1.5 rounded-boshqaruv border border-chiziq-2 bg-sirt px-2.5 focus-within:border-asosiy focus-within:ring-2 focus-within:ring-asosiy/20">
                <span className="shrink-0 text-sm text-matn-3">+998</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="off"
                  value={telefonKorinishi(telefon)}
                  placeholder="90 123 45 67"
                  aria-label="Admin telefoni"
                  onChange={(e) => {
                    const r = e.target.value.replace(/\D/g, '');
                    setTelefon(r.length > 9 ? r.slice(-9) : r);
                    setXato('');
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && ozgardi && saqlash()}
                  className="w-full min-w-0 bg-transparent text-base md:text-sm font-semibold text-matn tabular-nums outline-none placeholder:font-normal placeholder:text-matn-3"
                />
              </label>
            </Qadam>
            {!holat.ulangan && holat.telefon && !ozgardi && havola && (
              <Qadam raqam={2} nomi="Telegramga ulash" izoh="Ochilgach: Start, keyin Raqamni yuborish">
                <a
                  href={havola}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 md:h-8 items-center justify-center gap-2 rounded-boshqaruv border border-chiziq-2 bg-sirt px-3 text-sm font-semibold text-matn hover:bg-sirt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-asosiy/40"
                >
                  <TelegramBelgisi className="w-4 h-4" />
                  Telegramda ochish
                </a>
              </Qadam>
            )}
          </>
        )}
      </div>
      {xato && <p className="mt-1.5 px-1 text-xs font-semibold text-xato">{xato}</p>}
    </section>
  );
}
