// Server: bir oyning oylik hisobi uchun barcha ma'lumotlarni bazadan yig'ish.
// Telegram bot (ishchining o'z oyligi) ham, boshliqqa boradigan oylik qaydnoma ham SHU yerdan oladi —
// shuning uchun ikkalasida raqamlar so'mma-so'm bir xil chiqadi.
import prisma from '@/lib/prisma';
import { oyDavomati } from '@/lib/davomatServer';
import { oyBraklari } from '@/lib/braklarServer';
import {
  faolIshchilar,
  jsonOchish,
  KALIT,
  matnOchish,
  oySozlamasi,
  son,
  STANDART_BRAK_STAVKALARI,
  STANDART_LAVOZIMLAR,
  STANDART_OPERATOR_QOSHIMCHA,
  type Ishchi,
  yangiOyNusxasi,
  type OylikManbalari,
  type SozlamaTarixi
} from '@/lib/hisob';

// Bazadan o'qish. Brauzer ma'lumotlarni matn ko'rinishida saqlaydi, shuning uchun jsonOchish bilan ochamiz.
export async function xotiradanOlish<T>(kalit: string, standart: T): Promise<T> {
  try {
    const qator = await prisma.tizimXotira.findUnique({ where: { kalit } });
    return jsonOchish<T>(qator?.qiymat, standart);
  } catch (err) {
    console.error(`Bazadan o'qib bo'lmadi (${kalit}):`, err);
    return standart;
  }
}

// QAT'IY O'QISH — oylik hisobi uchun (bot va oylik PDF). Baza javob bermasa XATO beriladi: taxminiy yoki standart
// qiymat bilan hisoblanmaydi. Bot ishchiga "keyinroq urinib ko'ring" deydi, PDF esa keyingi urinishda qayta tayyorlanadi.
// Yozuv bazada umuman yo'q bo'lsa (masalan, sozlama hali kiritilmagan) — standart, sahifalar ham shunday hisoblaydi.
async function qatiyOlish<T>(kalit: string, standart: T): Promise<T> {
  const qator = await prisma.tizimXotira.findUnique({ where: { kalit } });
  return jsonOchish<T>(qator?.qiymat, standart);
}

// Shu oyning ishchilari (Ishchilar sahifasidagi tartibda). Baza javob bermasa — xato.
export async function oyIshchilari(oy: string): Promise<Ishchi[]> {
  return faolIshchilar(await qatiyOlish<unknown>(KALIT.ishchilar(oy), []));
}

// Yangi oyga ishchilarni ko'chirish — oyiga BIR MARTA, faqat 1-sanada (/api/hisobot/kunlik, 08:00).
// Bu oy hali ko'chirilmagan (belgi yo'q) va ro'yxat bo'sh bo'lsa — oxirgi to'liq oydagi HAMMA xodim barcha ma'lumoti
// va o'sha ID bilan ko'chiriladi. Ro'yxat allaqachon to'la bo'lsa (qurilma ertaroq ko'chirgan yoki admin tuzgan) —
// faqat belgi qo'yiladi. Belgi bor oyda ro'yxatga boshqa hech qachon tegilmaydi.
const kochirishBelgisi = (oy: string) => `zavod_kochirildi_ishchilar_${oy}`;

export async function oyIshchilariniTaminlash(oy: string): Promise<{ holat: 'oldin_kochirilgan' | 'bor' | 'kochirildi' | 'manba_yoq'; soni?: number; manba?: string }> {
  const belgi = kochirishBelgisi(oy);
  if (await prisma.tizimXotira.findUnique({ where: { kalit: belgi }, select: { kalit: true } })) return { holat: 'oldin_kochirilgan' };
  const belgiQoy = async (q: Record<string, unknown>) => {
    // Brauzer qanday saqlasa, shunday (matn ko'rinishida)
    await prisma.tizimXotira.create({ data: { kalit: belgi, qiymat: JSON.stringify({ ...q, vaqt: new Date().toISOString() }) } }).catch(() => {});
  };

  const kalit = KALIT.ishchilar(oy);
  const mavjud = await prisma.tizimXotira.findUnique({ where: { kalit } });
  if (mavjud && faolIshchilar(jsonOchish<unknown>(mavjud.qiymat, [])).length > 0) {
    await belgiQoy({ holat: 'bor' });
    return { holat: 'bor' };
  }

  const oldingilar = await prisma.tizimXotira.findMany({
    where: { kalit: { startsWith: 'zavod_ishchilar_', lt: kalit } },
    orderBy: { kalit: 'desc' },
    take: 12
  });
  for (const r of oldingilar) {
    const xodimlar = faolIshchilar(jsonOchish<unknown>(r.qiymat, []));
    if (xodimlar.length === 0) continue;
    // O'tgan oydagi lavozim o'zgarishlari olinmaydi (yangi oy hozirgi lavozimdan boshlanadi)
    const qiymat = JSON.stringify(xodimlar.map(yangiOyNusxasi));
    try {
      if (mavjud) {
        // Bo'sh ro'yxat bor edi: shu orada boshqa qurilma yozib ulgurgan bo'lsa — tegmaymiz
        const n = await prisma.tizimXotira.updateMany({ where: { kalit, updatedAt: mavjud.updatedAt }, data: { qiymat, updatedAt: new Date() } });
        if (n.count === 0) return { holat: 'bor' };
      } else {
        await prisma.tizimXotira.create({ data: { kalit, qiymat } });
      }
    } catch {
      return { holat: 'bor' }; // boshqa qurilma hozirgina yaratdi
    }
    await belgiQoy({ manba: r.kalit.slice(-7), soni: xodimlar.length });
    return { holat: 'kochirildi', soni: xodimlar.length, manba: r.kalit.slice(-7) };
  }
  return { holat: 'manba_yoq' };
}

// Oylik hisobi uchun hamma ma'lumot. Birortasi o'qilmasa — XATO (hammasi o'qilmaguncha hisoblanmaydi).
export async function oylikManbalari(oy: string): Promise<OylikManbalari> {
  const [davomat, lavozimlar, qoshimcha, brakJadvali, brakStavkalari, eslatmalar, premiyalar, tarix, ishchilar] = await Promise.all([
    oyDavomati(oy), // davomat har oy alohida (lib/davomatServer.ts)
    qatiyOlish(KALIT.lavozimlar, STANDART_LAVOZIMLAR),
    qatiyOlish<unknown>(KALIT.operatorQoshimcha, STANDART_OPERATOR_QOSHIMCHA),
    // Braklar smenalardan hisoblanadi (Braklar sahifasi bilan bir xil)
    oyBraklari(oy).then((b) => b.jadval),
    qatiyOlish(KALIT.brakStavkalari, STANDART_BRAK_STAVKALARI),
    // Avans daftari bazada oddiy matn (JSON emas) — matnOchish bilan o'qiladi
    prisma.tizimXotira.findUnique({ where: { kalit: KALIT.eslatmalar(oy) } }).then((q) => matnOchish(q?.qiymat)),
    // Premiya daftari — xuddi shunday oddiy matn
    prisma.tizimXotira.findUnique({ where: { kalit: KALIT.premiyalar(oy) } }).then((q) => matnOchish(q?.qiymat)),
    qatiyOlish<SozlamaTarixi>(KALIT.sozlamaTarixi, {}),
    oyIshchilari(oy)
  ]);
  // Shu oyda amal qilgan sozlamalar (o'tgan oylar eski stavka bilan)
  const oySozlama = oySozlamasi(
    oy,
    {
      lavozimlar: Array.isArray(lavozimlar) ? lavozimlar : STANDART_LAVOZIMLAR,
      operatorQoshimcha: qoshimcha === null || qoshimcha === '' ? STANDART_OPERATOR_QOSHIMCHA : son(qoshimcha),
      brakStavkalari: { ...STANDART_BRAK_STAVKALARI, ...brakStavkalari }
    },
    tarix
  );
  return {
    davomat,
    ...oySozlama,
    brakJadvali,
    eslatmalar: String(eslatmalar ?? ''),
    premiyalar: String(premiyalar ?? ''),
    ismlar: ishchilar.map((i) => String(i.ism ?? '').trim()).filter(Boolean)
  };
}
