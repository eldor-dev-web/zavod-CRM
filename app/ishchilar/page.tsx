'use client';
import React, { useState, useEffect } from 'react';
import IshchilarJadvali from '@/components/IshchilarJadvali';
import XodimModal from '@/components/XodimModal';
import { aniqSon, avansdaIsmniAlmashtirish, ishchiOyligi, ismKaliti, oyKunlariSoni, faolIshchilar, KALIT, oySozlamasi, STANDART_BRAK_STAVKALARI, STANDART_LAVOZIMLAR, STANDART_OPERATOR_QOSHIMCHA, takrorIsmlar, type Ishchi, type SozlamaTarixi } from '@/lib/hisob';
import { joriyRol, oqish } from '@/lib/mahalliyXotira';
import { oyIshchilari } from '@/lib/mahalliyXotira';
import { toshkentOy, toshkentSana } from '@/lib/sana';
import { oyYopilganmi } from '@/lib/oyQulfi';
import { davomatKatakYozish, davomatKeshKaliti, davomatOyi, davomatOyiniYangilash } from '@/lib/sinxron';
import { SahifaSarlavhasi, OyTanlash, Korsatkich, Ogohlantirish, tasdiqla, xabarBer } from '@/components/ui';
import ZiddiyatOgohlantirish from '@/components/ZiddiyatOgohlantirish';
import { useXotiraYangilanishi } from '@/hooks/useXotiraYangilanishi';

export default function IshchilarSahifasi() {
  const [tanlanganOy, setTanlanganOy] = useState('');
  const [ishchilar, setIshchilar] = useState<any[]>([]);
  const [lavozimlarBazasi, setLavozimlarBazasi] = useState<any[]>([]);
  const [davomat, setDavomat] = useState<Record<string, any>>({});
  const [operatorQoshimchaPuli, setOperatorQoshimchaPuli] = useState<number>(STANDART_OPERATOR_QOSHIMCHA);
  const [sozlamaTarixi, setSozlamaTarixi] = useState<SozlamaTarixi>({});

  const [modalOchiq, setModalOchiq] = useState(false);
  const [tanlanganXodim, setTanlanganXodim] = useState<any | null>(null);
  const [isModified, setIsModified] = useState(false);
  // Ekrandagi ro'yxat qaysi oyniki: oy almashtirilganda bir oyning ro'yxati boshqa oyning ustiga yozilmasligi uchun
  const [royxatOyi, setRoyxatOyi] = useState('');
  const [bugun, setBugun] = useState('');
  // Kirgan foydalanuvchi roli: mavjud xodimning ismini faqat admin o'zgartiradi
  const [rol, setRol] = useState('');
  // Oy yopilgan (6-sanadan keyin o'tgan oy): davomat va ishchilar ro'yxatini hech kim o'zgartira olmaydi
  const yopiq = !!tanlanganOy && !!bugun && oyYopilganmi(tanlanganOy, bugun);

  useEffect(() => {
    setTanlanganOy(toshkentOy());
    setBugun(toshkentSana());
    setRol(joriyRol());

    setSozlamaTarixi(oqish(KALIT.sozlamaTarixi, {}));
    const saqlanganQoshimcha = localStorage.getItem('zavod_operator_qoshimcha');
    if (saqlanganQoshimcha !== null) setOperatorQoshimchaPuli(Number(saqlanganQoshimcha));

    const saqlanganLavozimlar = localStorage.getItem('zavod_lavozimlar_bazasi');
    if (saqlanganLavozimlar) {
      try { setLavozimlarBazasi(JSON.parse(saqlanganLavozimlar)); } catch {}
    } else {
      setLavozimlarBazasi(STANDART_LAVOZIMLAR);
    }
  }, []);

  // DAVOMAT: faqat tanlangan oy (har oy bazada alohida). Avval shu qurilmadagi nusxa, keyin bazadagi;
  // boshqa qurilmada qo'yilgan belgilar har 15 soniyada olib kelinadi (yuborilmagan kataklar ustidan yozilmaydi).
  useEffect(() => {
    if (!tanlanganOy) return;
    let bekor = false;
    setDavomat(davomatOyi(tanlanganOy));
    const yangilash = async () => {
      if (document.visibilityState !== 'visible') return;
      const d = await davomatOyiniYangilash(tanlanganOy);
      if (d && !bekor) setDavomat((eski) => (JSON.stringify(eski) === JSON.stringify(d) ? eski : d));
    };
    yangilash();
    const t = setInterval(yangilash, 15 * 1000);
    return () => {
      bekor = true;
      clearInterval(t);
    };
  }, [tanlanganOy]);

  useEffect(() => {
    if (!tanlanganOy) return;
    setIsModified(false);
    // Bu oy ro'yxati yo'q yoki bo'sh bo'lsa, oxirgi oydagi hamma xodim (o'sha ID bilan) ko'chiriladi
    setIshchilar(oyIshchilari(tanlanganOy));
    setRoyxatOyi(tanlanganOy);
  }, [tanlanganOy]);

  // Faqat o'z oyiga saqlanadi (oy almashayotgan lahzada eski oy ro'yxati yangi oyga yozilib ketmaydi)
  useEffect(() => {
    if (!tanlanganOy || !isModified || royxatOyi !== tanlanganOy) return;
    localStorage.setItem(KALIT.ishchilar(tanlanganOy), JSON.stringify(ishchilar));
  }, [ishchilar, tanlanganOy, isModified, royxatOyi]);

  // Bazadan oldingi oy ro'yxati kech kelsa (yangi qurilma yoki birinchi yuklanish) va bu oy hali bo'sh bo'lsa —
  // ko'chirish shu payt qayta uriniladi. Shu yerda tahrirlanayotgan ro'yxat ustidan yozilmaydi.
  useXotiraYangilanishi(
    (k) => k.startsWith('zavod_ishchilar_') && k !== KALIT.ishchilar(tanlanganOy),
    () => {
      if (!tanlanganOy || faolIshchilar(ishchilar).length > 0) return; // ro'yxat bor — tegmaymiz
      setIshchilar(oyIshchilari(tanlanganOy));
      setRoyxatOyi(tanlanganOy);
    }
  );

  const xodimniSaqlash = async (xodimData: { id?: Ishchi['id']; ism: string; lavozimi: string; telefon: string }) => {
    if (yopiq) return;
    if (xodimData.id) {
      const eski = ishchilar.find((i) => i.id === xodimData.id);
      // Ism o'zgardi (faqat admin): shu oy Avans daftaridagi shu xodimning qatorlari ham yangi ismga o'tadi
      if (eski && ismKaliti(eski.ism) !== ismKaliti(xodimData.ism)) {
        if (rol !== 'admin') return;
        const eskiIsm = String(eski.ism ?? '').trim();
        const kalit = KALIT.eslatmalar(tanlanganOy);
        const ismlar = faolIshchilar(ishchilar).map((i) => String(i.ism ?? '').trim());
        const r = avansdaIsmniAlmashtirish(localStorage.getItem(kalit) || '', eskiIsm, xodimData.ism, ismlar);
        // Eski ism 2 ta xodimda bo'lsa — qatorlar qaysi biriniki noma'lum, avtomatik o'zgartirilmaydi
        if (r.takror > 0) {
          const ha = await tasdiqla({
            sarlavha: `«${eskiIsm}» nomli ${r.takror} ta avans qatori bor`,
            matn: `Ism o'zgargach, ular qolgan «${eskiIsm}»ga hisoblanadi. Ular boshqa xodimniki bo'lsa, Avans daftarida o'chirib, «+ Xodim» orqali qaytadan qo'shing.`,
            tasdiqMatni: 'Davom etish'
          });
          if (!ha) return;
        }
        if (r.soni > 0) {
          localStorage.setItem(kalit, r.matn);
          xabarBer(`Avans daftaridagi ${r.soni} ta qator ham yangilandi`);
        }
      }
      setIsModified(true);
      setIshchilar((prev) =>
        prev.map((item) => (item.id === xodimData.id ? { ...item, ...xodimData } : item))
      );
    } else {
      setIsModified(true);
      const yangi = {
        id: Date.now(),
        ism: xodimData.ism,
        lavozimi: xodimData.lavozimi,
        telefon: xodimData.telefon
      };
      setIshchilar((prev) => [...prev.filter((i) => i.ism && i.ism.trim() !== ''), yangi]);
    }
  };

  const xodimniOchirish = async (id: Ishchi['id'], ism: string) => {
    if (yopiq) return;
    const ha = await tasdiqla({
      sarlavha: `${ism}ni o'chirasizmi?`,
      matn: "Xodim faqat shu oy ro'yxatidan o'chiriladi.",
      tasdiqMatni: "O'chirish",
      xavfli: true
    });
    if (!ha) return;
    setIsModified(true);
    setIshchilar((prev) => prev.filter((item) => item.id !== id));
  };

  // Davomat: faqat o'zgargan katak bazaga yuboriladi (ikki kishi bir vaqtda belgilasa ham ikkalasi saqlanadi)
  const statusniOzgartirish = (ishchiId: Ishchi['id'], kun: number, maxsusStatus?: string) => {
    if (yopiq) return;
    const kalit = `${ishchiId}_${tanlanganOy}_${kun}`;
    const current = davomat[kalit] || { status: '', moshina: '' };

    const yangiStatus = maxsusStatus !== undefined ? maxsusStatus : current.status === '+' ? '' : '+';

    const katak = { ...current, status: yangiStatus };
    setDavomat((d) => ({ ...d, [kalit]: katak }));
    davomatKatakYozish(kalit, katak);
  };

  const moshinaSoniniOzgartirish = (ishchiId: Ishchi['id'], kun: number, val: string) => {
    if (yopiq) return;
    const kalit = `${ishchiId}_${tanlanganOy}_${kun}`;
    const current = davomat[kalit] || { status: '', moshina: '' };
    const katak = { ...current, moshina: val.trim() === '' ? '' : Number(val.replace(/\D/g, '')) };
    setDavomat((d) => ({ ...d, [kalit]: katak }));
    davomatKatakYozish(kalit, katak);
  };

  const kunlarMassivi = Array.from({ length: tanlanganOy ? oyKunlariSoni(tanlanganOy) : 30 }, (_, i) => i + 1);

  // Bu sahifada hisoblangan oylik ko'rsatiladi (brak va avans ushlanmasi faqat Telegram botda chiqadi)
  // Tanlangan oyda amal qilgan stavkalar (o'tgan oylar eski sozlama bilan hisoblanadi)
  const oySozlama = oySozlamasi(
    tanlanganOy,
    { lavozimlar: lavozimlarBazasi, operatorQoshimcha: operatorQoshimchaPuli, brakStavkalari: STANDART_BRAK_STAVKALARI },
    sozlamaTarixi
  );
  const oylikniHisoblash = (ishchi: Ishchi) =>
    ishchiOyligi(ishchi, tanlanganOy, {
      davomat,
      lavozimlar: oySozlama.lavozimlar,
      operatorQoshimcha: oySozlama.operatorQoshimcha,
      brakJadvali: {},
      brakStavkalari: { ignaSinigi: 0, luxXatosi: 0 },
      eslatmalar: ''
    });

  // Boshqa qurilmadan yangi ma'lumot kelsa — ekranni yangilaymiz (sahifa qayta yuklanmaydi)
  useXotiraYangilanishi(
    (k) =>
      k === KALIT.ishchilar(tanlanganOy) ||
      k === davomatKeshKaliti(tanlanganOy) ||
      k === KALIT.lavozimlar ||
      k === KALIT.operatorQoshimcha ||
      k === KALIT.sozlamaTarixi,
    () => {
      if (!tanlanganOy) return;
      setIsModified(false);
      setIshchilar(oyIshchilari(tanlanganOy));
      setRoyxatOyi(tanlanganOy);
      setDavomat(davomatOyi(tanlanganOy));
      const lavozimlar = oqish<unknown>(KALIT.lavozimlar, null);
      if (Array.isArray(lavozimlar)) setLavozimlarBazasi(lavozimlar);
      const qoshimcha = localStorage.getItem(KALIT.operatorQoshimcha);
      if (qoshimcha !== null) setOperatorQoshimchaPuli(Number(qoshimcha));
      setSozlamaTarixi(oqish(KALIT.sozlamaTarixi, {}));
    }
  );

  const haqiqiyIshchilar = faolIshchilar(ishchilar);
  // Avvaldan qolgan takror ismlar (eski ma'lumot): avansi hech kimga hisoblanmaydi, shuning uchun doim ko'rinib turadi
  const takrorlar = takrorIsmlar(ishchilar);
  const umumiyJamiOylik = haqiqiyIshchilar.reduce((jami, ishchi) => jami + oylikniHisoblash(ishchi).hisoblangan, 0);

  return (
    <div>
      <SahifaSarlavhasi sarlavha="Ishchilar" amallar={<OyTanlash oy={tanlanganOy} ozgartirish={setTanlanganOy} />} />


      <ZiddiyatOgohlantirish tur="xodim" kalit={KALIT.ishchilar(tanlanganOy)} />

      {takrorlar.length > 0 && (
        <div className="mb-4">
          <Ogohlantirish tur="xato">
            Ro&apos;yxatda bir xil ism bor: {takrorlar.map((t) => `«${t.ism}» (${t.soni} ta)`).join(', ')}. Birini o&apos;zgartiring, aks holda avansi hech kimga hisoblanmaydi.
          </Ogohlantirish>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 mb-4">
        <Korsatkich ixcham nomi="Ishchilar" qiymat={haqiqiyIshchilar.length} birlik="nafar" />
        <Korsatkich ixcham nomi="Oylik jamg'armasi" qiymat={aniqSon(umumiyJamiOylik)} birlik="UZS" />
      </div>

      <IshchilarJadvali
        yopiq={yopiq}
        ishchilar={ishchilar}
        davomat={davomat}
        tanlanganOy={tanlanganOy}
        kunlarMassivi={kunlarMassivi}
        xodimniTahrirlash={(xodim: any) => {
          if (yopiq) return;
          setTanlanganXodim(xodim);
          setModalOchiq(true);
        }}
        yangiXodimQoshish={() => {
          if (yopiq) return;
          setTanlanganXodim(null);
          setModalOchiq(true);
        }}
        statusniOzgartirish={statusniOzgartirish}
        moshinaSoniniOzgartirish={moshinaSoniniOzgartirish}
        oylikniHisoblash={oylikniHisoblash}
      />

      <XodimModal
        ochiq={modalOchiq}
        yopish={() => setModalOchiq(false)}
        tanlanganXodim={tanlanganXodim}
        lavozimlarBazasi={lavozimlarBazasi}
        saqlash={xodimniSaqlash}
        ochirish={xodimniOchirish}
        ishchilar={ishchilar}
        ismniOzgartiraOladi={rol === 'admin'}
      />
    </div>
  );
}