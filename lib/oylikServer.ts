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
  oySozlamasi,
  son,
  STANDART_BRAK_STAVKALARI,
  STANDART_LAVOZIMLAR,
  STANDART_OPERATOR_QOSHIMCHA,
  type Ishchi,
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

// Shu oyning ishchilari (Ishchilar sahifasidagi tartibda)
export async function oyIshchilari(oy: string): Promise<Ishchi[]> {
  return faolIshchilar(await xotiradanOlish<unknown>(KALIT.ishchilar(oy), []));
}

// Yangi oyga ishchilarni ko'chirish (server kafolati, har kuni 08:00 — /api/hisobot/kunlik).
// Bu oy ro'yxati bazada yo'q yoki bo'sh bo'lsa — oxirgi to'liq oydagi HAMMA xodim barcha ma'lumoti va o'sha ID bilan ko'chiriladi.
// Telefon/kompyuter ham xuddi shunday qiladi (lib/mahalliyXotira.ts); qaysi biri birinchi bo'lsa — o'sha ko'chiradi.
export async function oyIshchilariniTaminlash(oy: string): Promise<{ holat: 'bor' | 'kochirildi' | 'manba_yoq'; soni?: number; manba?: string }> {
  const kalit = KALIT.ishchilar(oy);
  const mavjud = await prisma.tizimXotira.findUnique({ where: { kalit } });
  if (mavjud && faolIshchilar(jsonOchish<unknown>(mavjud.qiymat, [])).length > 0) return { holat: 'bor' };

  const oldingilar = await prisma.tizimXotira.findMany({
    where: { kalit: { startsWith: 'zavod_ishchilar_', lt: kalit } },
    orderBy: { kalit: 'desc' },
    take: 12
  });
  for (const r of oldingilar) {
    const xodimlar = faolIshchilar(jsonOchish<unknown>(r.qiymat, []));
    if (xodimlar.length === 0) continue;
    // Brauzer qanday saqlasa, shunday (matn ko'rinishida) — qurilmalar o'zgarishsiz qabul qiladi
    const qiymat = JSON.stringify(xodimlar.map((x) => ({ ...x, ism: String(x.ism).trim() })));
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
    return { holat: 'kochirildi', soni: xodimlar.length, manba: r.kalit.slice(-7) };
  }
  return { holat: 'manba_yoq' };
}

export async function oylikManbalari(oy: string): Promise<OylikManbalari> {
  const [davomat, lavozimlar, qoshimcha, brakJadvali, brakStavkalari, eslatmalar, tarix, ishchilar] = await Promise.all([
    oyDavomati(oy).catch(() => ({})), // davomat har oy alohida (lib/davomatServer.ts)
    xotiradanOlish(KALIT.lavozimlar, STANDART_LAVOZIMLAR),
    xotiradanOlish<unknown>(KALIT.operatorQoshimcha, STANDART_OPERATOR_QOSHIMCHA),
    // Braklar smenalardan hisoblanadi (Braklar sahifasi bilan bir xil)
    oyBraklari(oy).then((b) => b.jadval).catch(() => ({})),
    xotiradanOlish(KALIT.brakStavkalari, STANDART_BRAK_STAVKALARI),
    xotiradanOlish<unknown>(KALIT.eslatmalar(oy), ''),
    xotiradanOlish<SozlamaTarixi>(KALIT.sozlamaTarixi, {}),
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
    ismlar: ishchilar.map((i) => String(i.ism ?? '').trim()).filter(Boolean)
  };
}
