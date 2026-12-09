'use client';
import React, { useState, useEffect } from 'react';
import BraklarJadvali from '@/components/BraklarJadvali';
import { aniqSon, brakHisobi, faolIshchilar, oyKunlariSoni, oydaOperatorBolganmi, oySozlamasi, KALIT, STANDART_BRAK_STAVKALARI, STANDART_LAVOZIMLAR, type Ishchi } from '@/lib/hisob';
import { oqish } from '@/lib/mahalliyXotira';
import { oyIshchilari } from '@/lib/mahalliyXotira';
import { toshkentOy } from '@/lib/sana';
import { braklarniOlish } from '@/lib/braklarMahalliy';
import type { BraklarNatijasi, TopilmaganOperator } from '@/lib/braklar';
import { SahifaSarlavhasi, OyTanlash, Korsatkich, BoshHolat, Tugma, Ikonka, Ogohlantirish } from '@/components/ui';
import { useXotiraYangilanishi } from '@/hooks/useXotiraYangilanishi';

export default function BraklarSahifasi() {
  const [tanlanganOy, setTanlanganOy] = useState('');

  const [brakStavkalari, setBrakStavkalari] = useState(STANDART_BRAK_STAVKALARI);

  const [ishchilarBazasi, setIshchilarBazasi] = useState<Ishchi[]>([]);
  const [brakMaqomlari, setBrakMaqomlari] = useState<Record<string, any>>({});
  const [operatorIsmlari, setOperatorIsmlari] = useState<Record<string, string>>({});
  const [topilmadi, setTopilmadi] = useState<TopilmaganOperator[]>([]);
  const [manba, setManba] = useState<BraklarNatijasi['manba']>('smenalar');

  const [tanlanganOperatorId, setTanlanganOperatorId] = useState<any | null>(null);
  const [yangilanmoqda, setYangilanmoqda] = useState(false);

  // Braklar smenalardan hisoblanadi (serverda; baza ulanmasa — shu qurilmadagi smenalardan)
  const malumotlarniYuklash = async (oy: string) => {
    const xodimlar = faolIshchilar(oyIshchilari(oy));
    // Oyning birorta kunida operator bo'lganlar (oy o'rtasida boshqa lavozimga o'tgan bo'lsa ham)
    setIshchilarBazasi(xodimlar.filter(oydaOperatorBolganmi));

    const saqlanganIsmlar = localStorage.getItem(`zavod_brak_ismlar_${oy}`);
    if (saqlanganIsmlar) {
      try { setOperatorIsmlari(JSON.parse(saqlanganIsmlar)); } catch { setOperatorIsmlari({}); }
    } else { setOperatorIsmlari({}); }

    const natija = await braklarniOlish(oy);
    setBrakMaqomlari(natija.jadval);
    setTopilmadi(natija.topilmadi);
    setManba(natija.manba);
  };

  useEffect(() => {
    const hozirgiOy = toshkentOy();
    setTanlanganOy(hozirgiOy);

    const saqlanganNarxlar = localStorage.getItem('zavod_brak_stavkalari');
    if (saqlanganNarxlar) {
      try { setBrakStavkalari(JSON.parse(saqlanganNarxlar)); } catch {}
    }

    malumotlarniYuklash(hozirgiOy);
  }, []);

  const oyniOzgartirish = (yangiOy: string) => {
    setTanlanganOy(yangiOy);
    setTanlanganOperatorId(null);
    malumotlarniYuklash(yangiOy);
  };

  const bazaniSinxronlash = async () => {
    setYangilanmoqda(true);
    const saqlanganNarxlar = localStorage.getItem('zavod_brak_stavkalari');
    if (saqlanganNarxlar) {
      try { setBrakStavkalari(JSON.parse(saqlanganNarxlar)); } catch {}
    }
    await malumotlarniYuklash(tanlanganOy);
    setYangilanmoqda(false);
  };

  // Boshqa qurilmada ishchilar, narx yoki me'yor o'zgarsa — qayta hisoblaymiz
  useXotiraYangilanishi(
    (k) =>
      k === KALIT.ishchilar(tanlanganOy) ||
      k === `zavod_brak_ismlar_${tanlanganOy}` ||
      k === KALIT.brakStavkalari ||
      k === KALIT.brakMeyyori ||
      k === KALIT.sozlamaTarixi,
    () => {
      if (!tanlanganOy) return;
      const narxlar = oqish<typeof brakStavkalari | null>(KALIT.brakStavkalari, null);
      if (narxlar) setBrakStavkalari(narxlar);
      malumotlarniYuklash(tanlanganOy);
    }
  );

  const kunlarMassivi = Array.from({ length: tanlanganOy ? oyKunlariSoni(tanlanganOy) : 30 }, (_, i) => i + 1);

  // Umumiy hisob faylidan (Telegram bot ham xuddi shunday hisoblaydi)
  const operatorBrakHisobi = (ishchiId: any) => {
    // Tanlangan oyda amal qilgan narxlar (o'tgan oylar eski narx bilan)
    const oyNarxlari = oySozlamasi(
      tanlanganOy,
      { lavozimlar: STANDART_LAVOZIMLAR, operatorQoshimcha: 0, brakStavkalari },
      oqish(KALIT.sozlamaTarixi, {})
    ).brakStavkalari;
    const b = brakHisobi(ishchiId, tanlanganOy, brakMaqomlari, oyNarxlari);
    return { jamiIgna: b.igna, jamiLux: b.lux, summa: b.jarima };
  };

  const brakBorOperatorlar = ishchilarBazasi.map(ishchi => {
    const hisob = operatorBrakHisobi(ishchi.id);
    const customIsm = operatorIsmlari[ishchi.id] !== undefined ? operatorIsmlari[ishchi.id] : ishchi.ism;
    return { ...ishchi, ...hisob, ism: customIsm };
  }).filter(item => item.jamiIgna > 0 || item.jamiLux > 0);

  const umumiyIgnaMetr = brakBorOperatorlar.reduce((sum, item) => sum + item.jamiIgna, 0);
  const umumiyLuxMetr = brakBorOperatorlar.reduce((sum, item) => sum + item.jamiLux, 0);
  const umumiyJarimaSummasi = brakBorOperatorlar.reduce((sum, item) => sum + item.summa, 0);

  const tanlanganOperatorlarMassivi = brakBorOperatorlar.filter(op => op.id === tanlanganOperatorId);

  return (
    <div>
      <SahifaSarlavhasi
        sarlavha="Braklar"
        amallar={
          <>
            <Tugma
              ikonka="yangilash"
              onClick={bazaniSinxronlash}
              disabled={yangilanmoqda}
              aria-label="Yangilash"
              title="Yangilash"
              className={`px-0! w-11 md:w-10 ${yangilanmoqda ? '[&_svg]:animate-spin' : ''}`}
            />
            <OyTanlash oy={tanlanganOy} ozgartirish={oyniOzgartirish} />
          </>
        }
      />


      {manba === 'mahalliy' && (
        <Ogohlantirish tur="diqqat" ikonka="ogohlantirish" className="mb-4">
          Baza ulanmagan. Braklar shu qurilmadagi smenalardan hisoblandi — to&apos;liq natija baza ulanganda chiqadi.
        </Ogohlantirish>
      )}

      {topilmadi.length > 0 && (
        <Ogohlantirish tur="xato" className="mb-4">
          <p>
            {topilmadi.length} ta moshinada operator ro&apos;yxatdan topilmadi — bu braklar hech kimga hisoblanmadi:
          </p>
          <ul className="mt-1 space-y-0.5 font-normal">
            {topilmadi.slice(0, 6).map((t, i) => (
              <li key={i}>
                {t.raqam} · {t.sana.slice(8, 10)}.{t.sana.slice(5, 7)} {String(t.smena).toUpperCase().includes('NOCH') ? 'NOCH' : 'DEN'} ·{' '}
                {t.operator ? `"${t.operator}"` : 'operator yozilmagan'}
                {t.igna > 0 && ` · igna ${aniqSon(t.igna)} m`}
                {t.lux > 0 && ` · lux ${aniqSon(t.lux)} m`}
              </li>
            ))}
            {topilmadi.length > 6 && <li>va yana {topilmadi.length - 6} ta</li>}
          </ul>
        </Ogohlantirish>
      )}

      <div className="grid grid-cols-[1fr_1fr_1.4fr] gap-2 md:gap-3 mb-4">
        <Korsatkich ixcham nomi="Igna" qiymat={<span className="text-xato">{aniqSon(umumiyIgnaMetr)}</span>} birlik="m" />
        <Korsatkich ixcham nomi="Lux" qiymat={<span className="text-diqqat">{aniqSon(umumiyLuxMetr)}</span>} birlik="m" />
        <Korsatkich ixcham nomi="Jarima" qiymat={aniqSon(umumiyJarimaSummasi)} birlik="so'm" />
      </div>

      <div className="bg-sirt border border-chiziq rounded-karta overflow-hidden">
        {brakBorOperatorlar.length === 0 ? (
          <BoshHolat ikonka="tasdiq" sarlavha="Bu oyda brak yo'q" />
        ) : (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-8 md:w-12" />
              <col />
              <col className="w-[52px] md:w-32" />
              <col className="w-[52px] md:w-32" />
              <col className="w-[88px] md:w-44" />
            </colgroup>
            <thead>
              <tr className="bg-sirt-2 border-b border-chiziq text-xs font-semibold text-matn-2">
                <th className="h-9 text-center font-semibold">№</th>
                <th className="h-9 px-2 md:px-3 text-left font-semibold">Operator</th>
                <th className="h-9 text-center font-semibold">Igna</th>
                <th className="h-9 text-center font-semibold">Lux</th>
                <th className="h-9 pr-3 text-right font-semibold">Summa</th>
              </tr>
            </thead>
            <tbody>
              {brakBorOperatorlar.map((item, idx) => {
                const isTanlangan = tanlanganOperatorId === item.id;

                return (
                  <React.Fragment key={item.id}>
                    <tr
                      onClick={() => setTanlanganOperatorId(isTanlangan ? null : item.id)}
                      className={`h-11 border-b border-chiziq cursor-pointer transition-colors ${isTanlangan ? 'bg-asosiy-och' : 'hover:bg-sirt-2'}`}
                    >
                      <td className="text-center text-xs text-matn-3 tabular-nums">{idx + 1}</td>
                      <td className="px-2 md:px-3">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className={`truncate font-semibold ${isTanlangan ? 'text-asosiy' : 'text-matn'}`}>{item.ism}</span>
                          <Ikonka nom="pastga" className={`w-3.5 h-3.5 shrink-0 transition-transform ${isTanlangan ? 'rotate-180 text-asosiy' : 'text-matn-3'}`} />
                        </div>
                      </td>
                      <td className={`text-center tabular-nums whitespace-nowrap ${item.jamiIgna > 0 ? 'font-semibold text-xato' : 'text-matn-3'}`}>
                        {item.jamiIgna > 0 ? `${aniqSon(item.jamiIgna)} m` : '—'}
                      </td>
                      <td className={`text-center tabular-nums whitespace-nowrap ${item.jamiLux > 0 ? 'font-semibold text-diqqat' : 'text-matn-3'}`}>
                        {item.jamiLux > 0 ? `${aniqSon(item.jamiLux)} m` : '—'}
                      </td>
                      <td className="pr-3 text-right font-semibold text-matn tabular-nums whitespace-nowrap">{aniqSon(item.summa)}</td>
                    </tr>
                    {isTanlangan && (
                      <tr className="border-b border-chiziq">
                        <td colSpan={5} className="bg-sirt-2/60 py-2 pr-2 pl-8 md:pl-12">
                          <BraklarJadvali kunlarMassivi={kunlarMassivi} ishchilarBazasi={tanlanganOperatorlarMassivi} brakMaqomlari={brakMaqomlari} tanlanganOy={tanlanganOy} />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
