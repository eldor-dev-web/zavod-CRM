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
