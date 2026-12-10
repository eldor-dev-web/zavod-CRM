import prisma from '@/lib/prisma';

// PIN'ni taxmin qilib topishga urinishni to'xtatish: bitta IP manzildan 5 daqiqada 10 ta noto'g'ri urinish.
// Hisob bazada turadi (har IP — alohida yozuv): Vercel'ning hamma server nusxalari bitta hisobni ko'radi
// va server qayta ishga tushganda hisob nolga tushmaydi. Bu yozuvlar qurilmalarga berilmaydi va zaxiraga kirmaydi.
export const URINISH_PREFIKSI = 'zavod_kirish_urinish_';
const URINISH_LIMITI = 10;
const OYNA_MS = 5 * 60 * 1000;

type Urinish = { soni: number; boshlangan: number };

function urinishOchish(qiymat: unknown): Urinish | null {
  const q = qiymat as Partial<Urinish> | null;
  return q && typeof q === 'object' && typeof q.soni === 'number' && typeof q.boshlangan === 'number' ? { soni: q.soni, boshlangan: q.boshlangan } : null;
}

// Urinishni hisobga olish — PIN tekshirilishidan OLDIN, shunda bir vaqtda yuborilgan ko'p so'rov ham cheklovdan
// o'tib ketmaydi (yozuv versiyasi bo'yicha: ikki so'rov bir vaqtda yozsa, biri qayta o'qib qayta yozadi).
// true — PIN'ni tekshirsa bo'ladi; false — limit tugagan, kutish kerak.
export async function urinishniYozish(ip: string): Promise<boolean> {
  const kalit = URINISH_PREFIKSI + ip;
  for (let urinish = 0; urinish < 5; urinish++) {
    const hozir = Date.now();
    const qator = await prisma.tizimXotira.findUnique({ where: { kalit } });
    const eski = urinishOchish(qator?.qiymat);
    const oynaIchida = !!eski && hozir - eski.boshlangan < OYNA_MS;
    if (oynaIchida && eski.soni >= URINISH_LIMITI) return false;
    const yangi: Urinish = oynaIchida ? { soni: eski.soni + 1, boshlangan: eski.boshlangan } : { soni: 1, boshlangan: hozir };
    try {
      if (qator) {
        const r = await prisma.tizimXotira.updateMany({ where: { kalit, updatedAt: qator.updatedAt }, data: { qiymat: yangi, updatedAt: new Date() } });
        if (r.count === 0) continue; // shu orada boshqa so'rov yozdi — qayta o'qiymiz
      } else {
        await prisma.tizimXotira.create({ data: { kalit, qiymat: yangi } });
      }
      return true;
    } catch {
      continue; // boshqa so'rov yozuvni hozirgina yaratdi
    }
  }
  return false; // bir vaqtda juda ko'p urinish
}

// To'g'ri PIN bilan kirildi — shu IP hisobi tozalanadi
export async function urinishlarniTozalash(ip: string) {
  await prisma.tizimXotira.deleteMany({ where: { kalit: URINISH_PREFIKSI + ip } });
}

// Muddati o'tgan hisoblar o'chiriladi (bazada to'planib qolmasin)
export async function eskiUrinishlarniOchirish() {
  await prisma.tizimXotira.deleteMany({ where: { kalit: { startsWith: URINISH_PREFIKSI }, updatedAt: { lt: new Date(Date.now() - OYNA_MS) } } });
}
