// Server: oyning braklarini bazadagi smenalardan hisoblash (Braklar sahifasi, Asosiy panel va Telegram bot shundan oladi)
import prisma from '@/lib/prisma';
import { faolIshchilar, jsonOchish, KALIT, oyMeyyori, son, type BrakMeyyori, type Ishchi, type SozlamaTarixi } from '@/lib/hisob';
import { smenalardanBraklar, type BraklarNatijasi } from '@/lib/braklar';

async function xotira<T>(kalit: string, standart: T): Promise<T> {
  const qator = await prisma.tizimXotira.findUnique({ where: { kalit } });
  return jsonOchish<T>(qator?.qiymat, standart);
}

// Oy ro'yxati bo'lmasa — eng yaqin oldingi oy ro'yxati (xodim ID lari o'zgarmaydi)
async function oyIshchilari(oy: string): Promise<Ishchi[]> {
  const kalit = KALIT.ishchilar(oy);
  const qator = await prisma.tizimXotira.findUnique({ where: { kalit } });
  if (qator) return faolIshchilar(jsonOchish<unknown>(qator.qiymat, []));
  const oldingilar = await prisma.tizimXotira.findMany({
    where: { kalit: { startsWith: 'zavod_ishchilar_', lt: kalit } },
    orderBy: { kalit: 'desc' },
    take: 12
  });
  for (const r of oldingilar) {
    const xodimlar = faolIshchilar(jsonOchish<unknown>(r.qiymat, []));
    if (xodimlar.length > 0) return xodimlar;
  }
  return [];
}

// Shu oyda amal qilgan brak kechirim me'yori (Sozlamalar tarixi bilan). Braklar sahifasi va kanaldagi rulon PDF uchun bitta joy.
export async function oyBrakMeyyori(oy: string): Promise<BrakMeyyori> {
  const [joriy, tarix] = await Promise.all([
    xotira<Partial<BrakMeyyori>>(KALIT.brakMeyyori, {}),
    xotira<SozlamaTarixi>(KALIT.sozlamaTarixi, {})
  ]);
  return oyMeyyori(oy, { igna: son(joriy?.igna), lux: son(joriy?.lux) }, tarix);
}

// Braklar FAQAT smenalardan (rulonlardagi Igna va Lyc kataklari) hisoblanadi. Eski qo'lda yoziladigan brak jadvali
// (zavod_brak_jadval_<oy>) endi o'qilmaydi: unga ekranda yozib bo'lmasdi, lekin yashirin jarima yoki bonus yozish mumkin edi.
export async function oyBraklari(oy: string): Promise<BraklarNatijasi> {
  const smenalar = await prisma.smena.findMany({
    where: { sana: { gte: `${oy}-01`, lte: `${oy}-31` } }, // oraliq ko'rinishida — sana indeksidan foydalanadi
    include: { moshinalar: { include: { rulonlar: true } } }
  });

  // Bu oyda bazada smena yo'q — brak ham yo'q
  if (smenalar.length === 0) return { jadval: {}, topilmadi: [], manba: 'smenalar' };

  const [ishchilar, meyyor] = await Promise.all([oyIshchilari(oy), oyBrakMeyyori(oy)]);

  const natija = smenalardanBraklar(
    smenalar.map((s) => ({
      sana: s.sana,
      smena: s.smenaTuri,
      moshinalar: s.moshinalar.map((m) => ({
        raqam: m.raqam,
        operator: m.operator,
        operatorId: m.operatorId,
        rulonlar: m.rulonlar.map((r) => ({ nuqsonlar: { 'Igna siniq': r.ignaSiniq, 'Lyc xato': r.lycXato } }))
      }))
    })),
    ishchilar,
    meyyor
  );

  return { jadval: natija.jadval, topilmadi: natija.topilmadi, manba: 'smenalar' };
}
