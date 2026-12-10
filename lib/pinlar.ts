import prisma from '@/lib/prisma';
import type { Rol } from '@/lib/sessiya';

// PIN-kodlar bazada shu kalit ostida saqlanadi. Bu kalit hech qachon brauzerga yuborilmaydi.
// Qiymat: { admin, master, kontrolchi, mexanik, versiya: { admin: 2, ... } }.
// versiya — shu rol PIN'i necha marta almashtirilgani. U sessiya tokeniga yoziladi: PIN almashtirilsa,
// o'sha roldagi eski kirishlar bekor bo'ladi (lib/sessiya.ts — sorovRoli).
export const PIN_KALITI = 'zavod_parollar';

export type PinKodlar = Record<Rol, string>;
export type PinVersiyalari = Record<Rol, number>;

const ROLLAR: Rol[] = ['admin', 'master', 'kontrolchi', 'mexanik'];
const STANDART_PINLAR: PinKodlar = { admin: '111111', master: '222222', kontrolchi: '333333', mexanik: '444444' };

export const pinTogriMi = (pin: unknown): pin is string => typeof pin === 'string' && /^\d{6}$/.test(pin);

// Bazadagi qiymat matn (eski usul) yoki obyekt bo'lishi mumkin
function obyektgaAylantirish(qiymat: unknown): Record<string, unknown> | null {
  if (typeof qiymat === 'string') {
    try {
      return JSON.parse(qiymat);
    } catch {
      return null;
    }
  }
  return qiymat && typeof qiymat === 'object' ? (qiymat as Record<string, unknown>) : null;
}

// PIN'lar va versiyalar. Baza javob bermasa — XATO: standart PIN'larga qaytilmaydi
// (aks holda baza bir lahza javob bermaganda 111111 bilan admin bo'lib kirish mumkin edi).
// Yozuv bazada umuman yo'q bo'lsa (birinchi o'rnatish) — standart PIN'lar.
export async function pinMalumoti(): Promise<{ pinlar: PinKodlar; versiya: PinVersiyalari }> {
  const qator = await prisma.tizimXotira.findUnique({ where: { kalit: PIN_KALITI } });
  const saqlangan = obyektgaAylantirish(qator?.qiymat) ?? {};
  const v = obyektgaAylantirish(saqlangan.versiya) ?? {};
  const pinlar = {} as PinKodlar;
  const versiya = {} as PinVersiyalari;
  ROLLAR.forEach((r) => {
    const pin = saqlangan[r];
    pinlar[r] = pinTogriMi(pin) ? pin : STANDART_PINLAR[r];
    versiya[r] = Number.isInteger(v[r]) ? Number(v[r]) : 0;
  });
  return { pinlar, versiya };
}

export async function pinlarniOlish(): Promise<PinKodlar> {
  return (await pinMalumoti()).pinlar;
}

// Rollarning joriy versiyasi har API so'rovida tekshiriladi — shuning uchun 15 soniya eslab qolinadi.
// PIN almashtirilgach, eski kirish ko'pi bilan shuncha vaqt (va qurilma keyingi so'rovigacha) ishlaydi.
const VERSIYA_KESHI_MS = 15 * 1000;
let versiyaKeshi: { vaqt: number; versiya: PinVersiyalari } | null = null;

export async function pinVersiyalari(): Promise<PinVersiyalari | null> {
  if (versiyaKeshi && Date.now() - versiyaKeshi.vaqt < VERSIYA_KESHI_MS) return versiyaKeshi.versiya;
  try {
    const { versiya } = await pinMalumoti();
    versiyaKeshi = { vaqt: Date.now(), versiya };
    return versiya;
  } catch {
    // Baza bir lahza javob bermasa — hech kim kirishdan chiqarib yuborilmaydi (so'rovning o'zi baribir bazaga bog'liq)
    return versiyaKeshi?.versiya ?? null;
  }
}

// Saqlash: PIN'i o'zgargan rolning versiyasi bittaga oshadi — o'sha roldagi eski kirishlar bekor bo'ladi.
// Yangi versiyalar qaytariladi (PIN'ni almashtirgan admin kirishini yangilash uchun).
export async function pinlarniSaqlash(pinlar: PinKodlar): Promise<PinVersiyalari> {
  const eski = await pinMalumoti();
  const versiya = { ...eski.versiya };
  ROLLAR.forEach((r) => {
    if (eski.pinlar[r] !== pinlar[r]) versiya[r] += 1;
  });
  const qiymat = { ...pinlar, versiya };
  await prisma.tizimXotira.upsert({
    where: { kalit: PIN_KALITI },
    update: { qiymat },
    create: { kalit: PIN_KALITI, qiymat }
  });
  versiyaKeshi = { vaqt: Date.now(), versiya };
  return versiya;
}
