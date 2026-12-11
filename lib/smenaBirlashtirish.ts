// ============================================================
// SMENANI BIRLASHTIRISH (server ham, brauzer ham ishlatadi)
// Bir smenada bir nechta qurilma (master va kontrolchi) bir vaqtda yozadi. Har saqlashda qurilma
// "oxirgi marta bazadan ko'rgan holatim" (asos)ni ham yuboradi. Server qurilma nimani o'zgartirganini
// aniqlaydi (mijoz ≠ asos) va faqat o'shani yozadi — boshqa qurilmaning yangi yozuvlari ustidan yozilmaydi.
//  - Moshina ma'lumoti (raqam, talimoti, brend, IP, lot, operator) — har bir maydon alohida.
//  - Rulonlar (kg, nuqsonlar) — har bir moshina bo'yicha bitta butun ro'yxat.
//  - Master va kontrolchi ismlari — alohida.
//  - "Zakaz tugagan" belgisi — alohida; moshinalar tartibi — qurilma tartibni o'zgartirgan bo'lsagina qurilmaniki.
// Ikki qurilma AYNAN bitta joyni o'zgartirsa — oxirgi saqlagan qurilmaniki qoladi.
// ============================================================

import { NUQSON_TURLARI } from '@/lib/arxiv';
import type { Rol } from '@/lib/sessiya';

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
  zakazTugadi: boolean; // smena ichida zakaz almashgan: eski zakaz kartasi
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
    zakazTugadi: m?.zakazTugadi === true,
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
  return (
    MOSHINA_MAYDONLARI.every((k) => a[k] === b[k]) && a.zakazTugadi === b.zakazTugadi && rulonlarTeng(a.rulonlar, b.rulonlar)
  );
}

// Qurilma o'zgartirgan bo'lsa (mijoz ≠ asos) — qurilmaniki, aks holda — bazadagi
const tanla = <T,>(mijoz: T, asos: T, server: T): T => (mijoz !== asos ? mijoz : server);

// Qurilma moshinalar tartibini o'zgartirganmi: ikkalasida ham bor moshinalarning ketma-ketligi asosdagidan farq qiladimi
function tartibOzgardimi(mijoz: SmenaHolati, asos: SmenaHolati): boolean {
  const asosda = new Set(asos.moshinalar.map((m) => m.id));
  const mijozda = new Set(mijoz.moshinalar.map((m) => m.id));
  const m = mijoz.moshinalar.map((x) => x.id).filter((id) => asosda.has(id));
  const a = asos.moshinalar.map((x) => x.id).filter((id) => mijozda.has(id));
  return m.join('|') !== a.join('|');
}

// server — bazadagi hozirgi holat; mijoz — qurilma yuborgan holat; asos — qurilma oxirgi ko'rgan holat
// (bilinmasa — BOSH_SMENA).
// Tartib: qurilma tartibni o'zgartirgan bo'lsa (masalan, zakaz almashib eski karta pastga tushgan) — qurilmadagi tartib,
// keyin faqat bazada borlari. O'zgartirmagan bo'lsa — bazadagi tartib, qurilma yangi qo'shganlari esa qurilmadagi
// joyiga (oldidagi moshinadan keyin) qo'yiladi. Shunda eski tartibdagi qurilma saqlasa ham tartib orqaga qaytmaydi.
export function smenaniBirlashtirish(server: SmenaHolati, mijoz: SmenaHolati, asos: SmenaHolati): SmenaHolati {
  const bazada = new Map(server.moshinalar.map((m) => [m.id, m]));
  const asosda = new Map(asos.moshinalar.map((m) => [m.id, m]));
  let natija: SmenaMoshina[] = [];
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
    birlashgan.zakazTugadi = tanla(m.zakazTugadi, a.zakazTugadi, s.zakazTugadi);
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

  if (!tartibOzgardimi(mijoz, asos)) {
    const natijada = new Map(natija.map((m) => [m.id, m]));
    const tartib = server.moshinalar.map((m) => m.id).filter((id) => natijada.has(id));
    let oldingi: string | null = null;
    for (const m of mijoz.moshinalar) {
      if (!natijada.has(m.id)) continue;
      if (!bazada.has(m.id) && !tartib.includes(m.id)) tartib.splice(oldingi ? tartib.indexOf(oldingi) + 1 : 0, 0, m.id);
      oldingi = m.id;
    }
    natija = tartib.map((id) => natijada.get(id)!);
  }

  return {
    kontrolchi: tanla(mijoz.kontrolchi, asos.kontrolchi, server.kontrolchi),
    master: tanla(mijoz.master, asos.master, server.master),
    moshinalar: natija
  };
}

// ROL BO'YICHA CHEKLOV (server, saqlashdan oldin) — Rulonlar sahifasidagi qoida bilan bir xil:
//  - master: smena ismlari, moshina kartalari (qo'shish, o'chirish, tartib, raqam, artikul, ip, lot, brend, operator, zakaz);
//  - kontrolchi: faqat rulonlar (kg, brak metrlari);
//  - admin: hammasi.
// Ruxsatsiz o'zgarish saqlanmaydi — o'sha joyda bazadagi holat qoladi (masalan, kontrolchi operatorni almashtirib,
// brak jarimasini boshqa xodimga o'tkaza olmaydi). Mexanik smenaga umuman yozmaydi (/api/smena).
export function rolBoyichaCheklash(server: SmenaHolati, natija: SmenaHolati, rol: Rol): SmenaHolati {
  const masterHuquqi = rol === 'admin' || rol === 'master';
  const kontrolchiHuquqi = rol === 'admin' || rol === 'kontrolchi';
  if (masterHuquqi && kontrolchiHuquqi) return natija;
  if (!masterHuquqi) {
    // Kartalar, ularning tartibi va smena ismlari — bazadagidek; kontrolchi bo'lsa — faqat rulonlari yangilanadi
    const natijada = new Map(natija.moshinalar.map((m) => [m.id, m]));
    return {
      kontrolchi: server.kontrolchi,
      master: server.master,
      moshinalar: server.moshinalar.map((s) => (kontrolchiHuquqi ? { ...s, rulonlar: natijada.get(s.id)?.rulonlar ?? s.rulonlar } : s))
    };
  }
  // Master: hammasi, rulonlardan tashqari — rulonlar bazadagidek (yangi kartada — bo'sh)
  const serverda = new Map(server.moshinalar.map((m) => [m.id, m]));
  return { ...natija, moshinalar: natija.moshinalar.map((m) => ({ ...m, rulonlar: serverda.get(m.id)?.rulonlar ?? [] })) };
}

// Yangi moshina uchun doimiy ID (barcha qurilmalarda bir xil bo'lib qoladi)
export function yangiMoshinaId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
