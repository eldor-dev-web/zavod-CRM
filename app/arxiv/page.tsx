'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { aniqSon } from '@/lib/hisob';
import { arxivCsv, mahalliySmenaniOgirish, NUQSON_TURLARI, smenaJamisi, type ArxivSmena } from '@/lib/arxiv';
import { sanagaKunQoshish, toshkentSana } from '@/lib/sana';
import { tungimi } from '@/lib/smena';
import { moshinaRaqami } from '@/lib/moshina';
import { SahifaSarlavhasi, SanaTanlash, Ogohlantirish, Korsatkich, BoshHolat, Tugma, Ikonka, cn } from '@/components/ui';
import SanaQidiruvi from '@/components/SanaQidiruvi';

const kgFormat = (n: number) => aniqSon(n); // aniq son, yaxlitlanmaydi

// Telefonda nuqson ustunlari qisqa nom bilan (Rulonlardagi tik jadval bilan bir xil)
const QISQA: Record<string, string> = { Patlak: 'Pat.', 'Lyc xato': 'Lyc', 'Igna siniq': 'Igna', 'Yog izi': "Yog'", Kumas: 'Kum.' };
const TOLIQ: Record<string, string> = { 'Yog izi': "Yog' izi" };

// Baza ulanmaganda: shu brauzerda saqlangan smenalardan qidirish
function mahalliyArxiv(sana: string, smena: string): ArxivSmena[] {
  const xarita = new Map<string, ArxivSmena>();
  const qosh = (s: ArxivSmena | null) => {
    if (s && s.sana) xarita.set(`${s.sana}_${s.smena}`, s);
  };

  try {
    const eskiArxiv = JSON.parse(localStorage.getItem('zavod_smena_arxivlari') || '[]');
    if (Array.isArray(eskiArxiv)) eskiArxiv.forEach((s: any) => qosh(mahalliySmenaniOgirish({ ...s, moshinalar: s.moshinaTafsilotlari })));
  } catch {}

  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !/^zavod_smena_\d{4}-\d{2}-\d{2}_/.test(k)) continue;
    try {
      qosh(mahalliySmenaniOgirish(JSON.parse(localStorage.getItem(k) || 'null')));
    } catch {}
  }

  return Array.from(xarita.values())
    .filter((s) => s.sana === sana && (!smena || s.smena.includes(smena)))
    .sort((a, b) => Number(tungimi(a.smena)) - Number(tungimi(b.smena)));
}

type SmenaTanlovi = '' | 'DEN' | 'NOCH';

// Tanlov sahifa manzilida turadi: /arxiv?sana=2026-11-20&smena=NOCH (yangilansa ham qoladi).
// Sana yo'q yoki noto'g'ri bo'lsa — bugun; kelajak sanasi ham bugunga tushiriladi.
function manzildanOqish(bugun: string): { sana: string; smena: SmenaTanlovi } {
  const p = new URLSearchParams(window.location.search);
  const s = p.get('sana') || '';
  const sm = p.get('smena');
  return {
    sana: /^\d{4}-\d{2}-\d{2}$/.test(s) && s <= bugun ? s : bugun,
    smena: sm === 'DEN' || sm === 'NOCH' ? sm : ''
  };
}

// Noyob moshinalar: bir moshina bir necha zakazda ishlagan bo'lsa ham bitta (raqamsiz karta — alohida sanaladi)
const moshinaKalitlari = (s: ArxivSmena) =>
  s.moshinalar.map((m, i) => {
    const n = moshinaRaqami(m.raqam);
    return n ? `n${n}` : `${s.smena}#${i}`;
  });

// Bitta moshina: Rulonlardagi tik jadval ko'rinishi (faqat o'qish uchun)
function ArxivMoshina({ m }: { m: ArxivSmena['moshinalar'][number] }) {
  const mKg = m.rulonlar.reduce((a, r) => a + (r.kg ?? 0), 0);
  return (
    <div className="overflow-hidden rounded-boshqaruv border border-chiziq bg-sirt print:break-inside-avoid">
      <div className="flex items-baseline gap-2 px-3 pt-2.5">
        <span className="shrink-0 text-xl font-bold uppercase text-matn">{m.raqam || '—'}</span>
        <span className="flex-1 min-w-0 truncate text-sm text-matn-2">{m.talimoti || ''}</span>
        <span className="shrink-0 text-sm font-bold text-yaxshi tabular-nums">{kgFormat(mKg)} kg</span>
      </div>

      <div className="grid grid-cols-[1.5fr_1fr_1fr_1fr] gap-1.5 px-3 pt-2 pb-3">
        <div className="min-w-0 rounded-boshqaruv bg-asosiy-och px-2 py-1">
          <p className="text-[11px] text-asosiy">Operator</p>
          <p className="truncate text-sm font-semibold text-asosiy">{m.operator || '—'}</p>
        </div>
        {(
          [
            ['Brend', m.brend],
            ['IP', m.ip],
            ['Lot', m.lot]
          ] as const
        ).map(([nomi, qiymat]) => (
          <div key={nomi} className="min-w-0 rounded-boshqaruv bg-sirt-2 px-2 py-1">
            <p className="text-[11px] text-matn-3">{nomi}</p>
            <p className="truncate text-sm text-matn">{qiymat || '—'}</p>
          </div>
        ))}
      </div>

      {m.rulonlar.length > 0 ? (
        <table className="w-full table-fixed border-collapse text-center">
          <colgroup>
            <col className="w-7 md:w-12" />
            <col className="w-[58px] md:w-28" />
            {NUQSON_TURLARI.map((n) => (
              <col key={n} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-sirt-2 border-y border-chiziq text-[11px] md:text-xs font-semibold text-matn-2">
              <th className="py-2 font-semibold">№</th>
              <th className="py-2 font-semibold text-yaxshi border-l border-chiziq">KG</th>
              {NUQSON_TURLARI.map((n) => (
                <th key={n} className="py-2 font-semibold truncate px-0.5 border-l border-chiziq">
                  <span className="md:hidden">{QISQA[n] || n}</span>
                  <span className="hidden md:inline">{TOLIQ[n] || n}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.rulonlar.map((r) => (
              <tr key={r.tartib} className="h-10 border-b border-chiziq last:border-b-0">
                <td className="text-xs text-matn-3 tabular-nums">{r.tartib}</td>
                <td className="border-l border-chiziq text-base font-bold text-yaxshi tabular-nums">{r.kg !== null ? kgFormat(r.kg) : '—'}</td>
                {NUQSON_TURLARI.map((n) => {
                  const q = n === 'Igna siniq' || n === 'Lyc xato' ? (r.nuqsonlar[n] || '').replace(/,/g, '.') : r.nuqsonlar[n];
                  return (
                    <td key={n} className={cn('border-l border-chiziq text-base truncate px-0.5', q ? 'bg-xato-och font-bold text-xato' : 'text-matn-3')}>
                      {q || '·'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="border-t border-chiziq px-3 py-2.5 text-sm text-matn-3">Rulon kiritilmagan</p>
      )}
    </div>
  );
}

export default function ArxivSahifasi() {
  // Bugungi sana va manzil faqat brauzerda o'qiladi (sahifa yig'ilayotganda vaqtni o'qish taqiqlangan — cacheComponents)
  const [tanlov, setTanlov] = useState<{ bugun: string; sana: string; smena: SmenaTanlovi }>({ bugun: '', sana: '', smena: '' });
  const { bugun, sana, smena } = tanlov;
  useEffect(() => {
    const b = toshkentSana();
    setTanlov({ bugun: b, ...manzildanOqish(b) });
    // Brauzerning "orqaga / oldinga" tugmalari — manzildagi kunga qaytamiz
    const qaytish = () => {
      const b2 = toshkentSana();
      setTanlov({ bugun: b2, ...manzildanOqish(b2) });
    };
    window.addEventListener('popstate', qaytish);
    return () => window.removeEventListener('popstate', qaytish);
  }, []);

  // Kun yoki smena tanlandi: ekranga va sahifa manziliga ("orqaga" tugmasi oldingi ko'rilgan kunga qaytaradi)
  const tanlash = (yangiSana: string, yangiSmena: SmenaTanlovi) => {
    const s = bugun && yangiSana > bugun ? bugun : yangiSana; // kelajakdagi kun yo'q
    if (!s || (s === sana && yangiSmena === smena)) return;
    setTanlov({ bugun, sana: s, smena: yangiSmena });
    const p = new URLSearchParams({ sana: s });
    if (yangiSmena) p.set('smena', yangiSmena);
    window.history.pushState(null, '', `${window.location.pathname}?${p}`);
  };

  const [smenalar, setSmenalar] = useState<ArxivSmena[]>([]);
  const [yuklanmoqda, setYuklanmoqda] = useState(false);
  const [manba, setManba] = useState<'baza' | 'mahalliy'>('baza');

  const yuklash = useCallback(async (kun: string, sm: string) => {
    if (!kun) return;
    setYuklanmoqda(true);
    try {
      const params = new URLSearchParams({ dan: kun, gacha: kun, smena: sm });
      const res = await fetch(`/api/arxiv?${params}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const royxat: ArxivSmena[] = data.smenalar || [];
      setSmenalar(royxat.sort((a, b) => Number(tungimi(a.smena)) - Number(tungimi(b.smena))));
      setManba('baza');
    } catch {
      setSmenalar(mahalliyArxiv(kun, sm));
      setManba('mahalliy');
    } finally {
      setYuklanmoqda(false);
    }
  }, []);

  // Sana yoki smena o'zgarishi bilan darhol qidiradi
  useEffect(() => {
    yuklash(sana, smena);
  }, [sana, smena, yuklash]);

  const jami = useMemo(
    () =>
      smenalar.reduce(
        (acc, s) => {
          const j = smenaJamisi(s);
          return { kg: acc.kg + j.kg, rulon: acc.rulon + j.rulon };
        },
        { kg: 0, rulon: 0 }
      ),
    [smenalar]
  );
  // Kun bo'yicha noyob moshinalar: bir moshina ikki zakazda yoki ikkala smenada ishlagan bo'lsa ham bitta
  const noyobMoshinalar = useMemo(() => new Set(smenalar.flatMap(moshinaKalitlari)).size, [smenalar]);

  const excelgaYuklash = () => {
    const blob = new Blob([arxivCsv(smenalar)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arxiv_${sana}${smena ? `_${smena}` : ''}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // DEN / NOCH: bosilsa faqat shu smena, yana bosilsa — ikkalasi (hech biri tanlanmagan bo'lsa ikkala smena ko'rinadi)
  const SMENA_TANLOVI: { qiymat: 'DEN' | 'NOCH'; ikonka: 'quyosh' | 'oy' }[] = [
    { qiymat: 'DEN', ikonka: 'quyosh' },
    { qiymat: 'NOCH', ikonka: 'oy' }
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <SahifaSarlavhasi
        sarlavha="Smenalar arxivi"
        amallar={
          <div className="flex items-center gap-2 print:hidden">
            <Tugma kichik ikonka="yuklab" onClick={excelgaYuklash} disabled={smenalar.length === 0}>
              Excel
            </Tugma>
            <Tugma kichik ikonka="chop" onClick={() => window.print()} disabled={smenalar.length === 0} aria-label="Chop etish" title="Chop etish">
              <span className="hidden md:inline">Chop etish</span>
            </Tugma>
          </div>
        }
      />

      {/* TANLASH: SANA + SMENA */}
      <div className="mb-4 flex flex-col gap-2.5 md:flex-row md:items-center print:hidden">
        {/* Sana (‹ kun ›) va yonida lupa — sana bo'yicha qidirish */}
        <div className="flex items-stretch gap-2 md:w-[26rem]">
          <SanaTanlash
            sana={sana}
            ozgartirish={(s) => tanlash(s, smena)}
            oldingi={() => sana && tanlash(sanagaKunQoshish(sana, -1), smena)}
            keyingi={() => sana && sana < bugun && tanlash(sanagaKunQoshish(sana, 1), smena)}
            eng={bugun}
            className="flex-1 min-w-0"
          />
          {bugun && <SanaQidiruvi bugun={bugun} tanlash={(s) => tanlash(s, smena)} />}
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-boshqaruv bg-sirt-2 p-1 md:w-56">
          {SMENA_TANLOVI.map((t) => {
            const tanlangan = smena === t.qiymat;
            return (
              <button
                key={t.qiymat}
                type="button"
                onClick={() => tanlash(sana, tanlangan ? '' : t.qiymat)}
                aria-pressed={tanlangan}
                title={tanlangan ? 'Yana bosilsa — ikkala smena' : `Faqat ${t.qiymat}`}
                className={cn(
                  'h-9 md:h-8 inline-flex items-center justify-center gap-1.5 rounded-[6px] text-sm transition-colors',
                  tanlangan ? 'bg-sirt border border-chiziq font-semibold text-matn shadow-sm' : 'text-matn-2 hover:text-matn'
                )}
              >
                <Ikonka nom={t.ikonka} className="w-4 h-4" />
                {t.qiymat}
              </button>
            );
          })}
        </div>
      </div>

      {manba === 'mahalliy' && (
        <Ogohlantirish tur="diqqat" ikonka="ogohlantirish" className="mb-4 print:hidden">
          Baza ulanmagan. Faqat shu kompyuterda saqlangan smenalar ko&apos;rsatilmoqda — to&apos;liq arxiv baza ulanganda chiqadi.
        </Ogohlantirish>
      )}

      {/* JAMI */}
      <div className="mb-4 grid grid-cols-3 gap-2 md:gap-3">
        <Korsatkich ixcham nomi="Jami kg" qiymat={kgFormat(jami.kg)} />
        <Korsatkich ixcham nomi="Rulonlar" qiymat={jami.rulon} />
        <Korsatkich ixcham nomi="Moshinalar" qiymat={noyobMoshinalar} />
      </div>

      {/* NATIJA */}
      {yuklanmoqda ? (
        <div className="rounded-karta border border-chiziq bg-sirt p-10 text-center text-sm text-matn-3">Yuklanmoqda...</div>
      ) : smenalar.length === 0 ? (
        <div className="rounded-karta border border-chiziq bg-sirt">
          <BoshHolat
            ikonka="arxiv"
            sarlavha={smena ? `Bu kunda ${smena} smenasi yo'q` : "Bu kunda smena yo'q"}
            izoh="Dam olish kuni yoki ma'lumot kiritilmagan"
          />
        </div>
      ) : (
        <div className="space-y-4">
          {smenalar.map((s) => {
            const j = smenaJamisi(s);
            const tungi = tungimi(s.smena);
            return (
              <section key={`${s.sana}_${s.smena}`} className="overflow-hidden rounded-karta border border-chiziq bg-sirt">
                <div className="border-b border-chiziq px-3 md:px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                        tungi ? 'bg-noch text-white' : 'bg-den-och text-diqqat'
                      )}
                    >
                      <Ikonka nom={tungi ? 'oy' : 'quyosh'} className="w-3.5 h-3.5" />
                      {tungi ? 'NOCH' : 'DEN'}
                    </span>
                    <span className="text-sm text-matn-2 tabular-nums">
                      {new Set(moshinaKalitlari(s)).size} moshina · {j.rulon} rulon · <b className="font-semibold text-yaxshi">{kgFormat(j.kg)} kg</b>
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs md:text-sm text-matn-2">
                    Master: <span className="text-matn">{s.master || '—'}</span> · Kontrolchi: <span className="text-matn">{s.kontrolchi || '—'}</span>
                  </p>
                </div>

                <div className="space-y-3 p-2.5 md:p-4 md:grid md:grid-cols-2 md:gap-4 md:space-y-0">
                  {s.moshinalar.length === 0 && <p className="text-sm text-matn-3">Bu smenada moshina ma&apos;lumoti yo&apos;q</p>}
                  {s.moshinalar.map((m, mi) => (
                    <ArxivMoshina key={mi} m={m} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
