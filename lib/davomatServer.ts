// ============================================================
// DAVOMAT (server): har oy alohida yozuvda — "zavod_davomat_2026-11".
// Avval hamma oylar bitta "zavod_xodim_davomati" yozuvida edi: u yillar o'tib kattalashib, har safar butunlay
// yuklanardi. Endi har oy alohida, sahifalar faqat tanlangan oyni oladi.
// Eski yozuv bir marta avtomatik oylarga bo'linadi va o'chirilmaydi (zaxira sifatida turadi).
// Har bir katak alohida birlashtiriladi: ikki kishi bir vaqtda belgilasa, ikkalasining belgisi saqlanadi.
// ============================================================
import prisma from '@/lib/prisma';
import { davomatKatakOyi } from '@/lib/oyQulfi';

export type DavomatKatagi = { status: string; moshina: number | '' };

export const ESKI_DAVOMAT_KALITI = 'zavod_xodim_davomati';
export const DAVOMAT_OY_PREFIKSI = 'zavod_davomat_';
export const davomatOyKaliti = (oy: string) => `${DAVOMAT_OY_PREFIKSI}${oy}`;
const KOCHIRILDI_KALITI = 'zavod_davomat_kochirildi';

// Eski yozuvlar matn (JSON string) ko'rinishida ham saqlangan bo'lishi mumkin
function obyekt(q: unknown): Record<string, unknown> {
  if (typeof q === 'string') {
    try {
      q = JSON.parse(q);
    } catch {
      return {};
    }
  }
  return q && typeof q === 'object' && !Array.isArray(q) ? (q as Record<string, unknown>) : {};
}

// Kataklarni oyning yozuviga qo'shish (bitta atomik so'rov). ustun: 'yangi' — kelgan kataklar ustun,
// 'mavjud' — bazadagisi ustun (eski yozuvni ko'chirishda yangi belgilar ustidan yozilmasligi uchun)
async function oygaQoshish(oy: string, kataklar: Record<string, unknown>, ustun: 'yangi' | 'mavjud') {
  const kalit = davomatOyKaliti(oy);
  const qiymat = JSON.stringify(kataklar);
  if (ustun === 'yangi') {
    await prisma.$executeRaw`
      INSERT INTO "TizimXotira" ("kalit", "qiymat", "updatedAt")
      VALUES (${kalit}, ${qiymat}::jsonb, NOW())
      ON CONFLICT ("kalit") DO UPDATE SET
        "qiymat" = (CASE WHEN jsonb_typeof("TizimXotira"."qiymat") = 'object' THEN "TizimXotira"."qiymat" ELSE '{}'::jsonb END)
                   || ${qiymat}::jsonb,
        "updatedAt" = NOW()
    `;
  } else {
    await prisma.$executeRaw`
      INSERT INTO "TizimXotira" ("kalit", "qiymat", "updatedAt")
      VALUES (${kalit}, ${qiymat}::jsonb, NOW())
      ON CONFLICT ("kalit") DO UPDATE SET
        "qiymat" = ${qiymat}::jsonb
                   || (CASE WHEN jsonb_typeof("TizimXotira"."qiymat") = 'object' THEN "TizimXotira"."qiymat" ELSE '{}'::jsonb END),
        "updatedAt" = NOW()
    `;
  }
}

// Bir martalik: eski umumiy yozuvni oylarga bo'lish (eski yozuv o'chirilmaydi). Takror ishga tushsa ham zarar yo'q.
let kochirildi = false;
export async function eskiDavomatniKochirish(): Promise<void> {
  if (kochirildi) return;
  if (await prisma.tizimXotira.findUnique({ where: { kalit: KOCHIRILDI_KALITI } })) {
    kochirildi = true;
    return;
  }
  const eski = await prisma.tizimXotira.findUnique({ where: { kalit: ESKI_DAVOMAT_KALITI } });
  const oylar: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(obyekt(eski?.qiymat))) {
    const oy = davomatKatakOyi(k);
    if (oy) (oylar[oy] ||= {})[k] = v;
  }
  for (const [oy, kataklar] of Object.entries(oylar)) await oygaQoshish(oy, kataklar, 'mavjud');
  await prisma.tizimXotira.upsert({
    where: { kalit: KOCHIRILDI_KALITI },
    create: { kalit: KOCHIRILDI_KALITI, qiymat: { vaqt: new Date().toISOString(), oylar: Object.keys(oylar).sort() } },
    update: {}
  });
  kochirildi = true;
}

// Bitta oyning davomati
export async function oyDavomati(oy: string): Promise<Record<string, unknown>> {
  await eskiDavomatniKochirish();
  const qator = await prisma.tizimXotira.findUnique({ where: { kalit: davomatOyKaliti(oy) } });
  return obyekt(qator?.qiymat);
}

// Bir nechta oyning davomati birga (eski versiyadagi sahifalar uchun)
export async function oylarDavomati(oylar: string[]): Promise<Record<string, unknown>> {
  await eskiDavomatniKochirish();
  const qatorlar = await prisma.tizimXotira.findMany({ where: { kalit: { in: oylar.map(davomatOyKaliti) } } });
  return Object.assign({}, ...qatorlar.map((q) => obyekt(q.qiymat)));
}

// O'zgargan kataklarni saqlash: har biri o'z oyining yozuviga
export async function davomatgaQoshish(kataklar: Record<string, DavomatKatagi>): Promise<void> {
  await eskiDavomatniKochirish();
  const oylar: Record<string, Record<string, DavomatKatagi>> = {};
  for (const [k, v] of Object.entries(kataklar)) {
    const oy = davomatKatakOyi(k);
    if (oy) (oylar[oy] ||= {})[k] = v;
  }
  for (const [oy, q] of Object.entries(oylar)) await oygaQoshish(oy, q, 'yangi');
}
