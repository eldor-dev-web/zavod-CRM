// ============================================================
// SMENANI BIRLASHTIRISH (server ham, brauzer ham ishlatadi)
// Bir smenada bir nechta qurilma (master va kontrolchi) bir vaqtda yozadi. Har saqlashda qurilma
// "oxirgi marta bazadan ko'rgan holatim" (asos)ni ham yuboradi. Server qurilma nimani o'zgartirganini
// aniqlaydi (mijoz ≠ asos) va faqat o'shani yozadi — boshqa qurilmaning yangi yozuvlari ustidan yozilmaydi.
//  - Moshina ma'lumoti (raqam, talimoti, brend, IP, lot, operator) — har bir maydon alohida.
//  - Rulonlar (kg, nuqsonlar) — har bir moshina bo'yicha bitta butun ro'yxat.
//  - Master va kontrolchi ismlari — alohida.
// Ikki qurilma AYNAN bitta joyni o'zgartirsa — oxirgi saqlagan qurilmaniki qoladi.
// ============================================================

import { NUQSON_TURLARI } from '@/lib/arxiv';

export type SmenaRulon = { kg: string; vaqt: string; nuqsonlar: Record<string, string> };
export type SmenaMoshina = {
  id: string;
  raqam: string;
  talimoti: string;
  brend: string;
  ip: string;
  lot: string;
  operator: string;
  operatorId: string;
  rulonlar: SmenaRulon[];
};
export type SmenaHolati = { kontrolchi: string; master: string; moshinalar: SmenaMoshina[] };

export const BOSH_SMENA: SmenaHolati = { kontrolchi: '', master: '', moshinalar: [] };

// Master yozadigan moshina maydonlari — har biri alohida birlashtiriladi
export const MOSHINA_MAYDONLARI = ['raqam', 'talimoti', 'brend', 'ip', 'lot', 'operator', 'operatorId'] as const;

const matn = (v: unknown) => (v === null || v === undefined ? '' : String(v));

function kgTozalash(kg: unknown): string {
  const t = matn(kg).trim().replace(',', '.');
  if (t === '') return '';
  const n = parseFloat(t);
  return Number.isFinite(n) ? String(n) : t;
}

// Bir xil ko'rinishga keltirish (bo'sh rulonlar olib tashlanadi, raqamlar bir xil yoziladi).
// Shu orqali "haqiqatan o'zgardimi" aniqlanadi.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function moshinaniTozalash(m: any): Omit<SmenaMoshina, 'id'> {
  const rulonlar: SmenaRulon[] = (Array.isArray(m?.rulonlar) ? m.rulonlar : [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((r: any) => ({
      kg: kgTozalash(r?.kg),
      vaqt: matn(r?.vaqt),
      nuqsonlar: Object.fromEntries(NUQSON_TURLARI.map((n) => [n, matn(r?.nuqsonlar?.[n]).trim()]))
    }))
    .filter((r: SmenaRulon) => r.kg !== '' || Object.values(r.nuqsonlar).some((v) => v !== ''));
  return {
    raqam: matn(m?.raqam),
    talimoti: matn(m?.talimoti),
    brend: matn(m?.brend),
    ip: matn(m?.ip),
    lot: matn(m?.lot),
    operator: matn(m?.operator),
    operatorId: m?.operatorId ? String(m.operatorId) : '',
    rulonlar
  };
}

// Istalgan ko'rinishdagi smena (brauzerdan kelgan yoki bazadan o'qilgan) -> bir xil ko'rinish.
// ID'siz moshina tashlab yuboriladi (u bilan solishtirib bo'lmaydi).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function smenaHolati(d: any): SmenaHolati {
  const royxat: unknown[] = Array.isArray(d?.moshinalar) ? d.moshinalar : [];
  return {
    kontrolchi: matn(d?.kontrolchi),
    master: matn(d?.master),
    moshinalar: royxat
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((m: any) => m && matn(m.id) !== '')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((m: any) => ({ id: matn(m.id), ...moshinaniTozalash(m) }))
  };
}

export const rulonlarTeng = (a: SmenaRulon[], b: SmenaRulon[]) => JSON.stringify(a) === JSON.stringify(b);

export function moshinaTeng(a: SmenaMoshina, b: SmenaMoshina): boolean {
  return MOSHINA_MAYDONLARI.every((k) => a[k] === b[k]) && rulonlarTeng(a.rulonlar, b.rulonlar);
}

// Qurilma o'zgartirgan bo'lsa (mijoz ≠ asos) — qurilmaniki, aks holda — bazadagi
const tanla = <T,>(mijoz: T, asos: T, server: T): T => (mijoz !== asos ? mijoz : server);

// server — bazadagi hozirgi holat; mijoz — qurilma yuborgan holat; asos — qurilma oxirgi ko'rgan holat
// (bilinmasa — BOSH_SMENA). Natijadagi moshinalar tartibi: qurilmadagi tartib, keyin faqat bazada borlari.
export function smenaniBirlashtirish(server: SmenaHolati, mijoz: SmenaHolati, asos: SmenaHolati): SmenaHolati {
  const bazada = new Map(server.moshinalar.map((m) => [m.id, m]));
  const asosda = new Map(asos.moshinalar.map((m) => [m.id, m]));
  const natija: SmenaMoshina[] = [];
  const mijozda = new Set<string>();

  for (const m of mijoz.moshinalar) {
    if (mijozda.has(m.id)) continue; // bir xil ID ikki marta kelsa — birinchisi
    mijozda.add(m.id);
    const a = asosda.get(m.id);
    const s = bazada.get(m.id);

    if (!s) {
      // Bazada yo'q: qurilma ko'rgan, lekin boshqa qurilma o'chirgan va bu qurilma unga tegmagan — o'chirilgan bo'lib qoladi.
      // Yangi qo'shilgan yoki o'chirilgandan keyin bu qurilmada o'zgartirilgan bo'lsa — saqlanadi (ma'lumot yo'qolmasin).
      if (a && moshinaTeng(m, a)) continue;
      natija.push(m);
      continue;
    }
    if (!a) {
      // Bazada bor, lekin qurilma uni bazadan ko'rmagan (masalan, saqlangan, lekin javob yetib kelmagan) — qurilmaniki
      natija.push(m);
      continue;
    }
    const birlashgan: SmenaMoshina = { ...s };
    for (const k of MOSHINA_MAYDONLARI) birlashgan[k] = tanla(m[k], a[k], s[k]);
    birlashgan.rulonlar = rulonlarTeng(m.rulonlar, a.rulonlar) ? s.rulonlar : m.rulonlar;
    natija.push(birlashgan);
  }

  // Bazada bor, qurilmada yo'q
  for (const s of server.moshinalar) {
    if (mijozda.has(s.id)) continue;
    const a = asosda.get(s.id);
    // Qurilma o'chirgan va shundan beri hech kim o'zgartirmagan — o'chiriladi.
    // Boshqa qurilma qo'shgan yoki o'chirilgan moshinaga boshqa qurilma yozgan bo'lsa — qoladi.
    if (a && moshinaTeng(s, a)) continue;
    natija.push(s);
  }

  return {
    kontrolchi: tanla(mijoz.kontrolchi, asos.kontrolchi, server.kontrolchi),
    master: tanla(mijoz.master, asos.master, server.master),
    moshinalar: natija
  };
}

// Yangi moshina uchun doimiy ID (barcha qurilmalarda bir xil bo'lib qoladi)
export function yangiMoshinaId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
