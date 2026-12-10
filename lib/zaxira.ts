// ============================================================
// AVTOMATIK ZAXIRA — har kuni 11:00 da (Toshkent) butun baza bitta siqilgan faylga yoziladi
// va Cloudflare R2 omboriga qo'yiladi. Fayl KECHAGI sana bilan nomlanadi:
//   kunlik/2026-12-05.json.gz — "5-dekabr to'liq": kunduzgi + tungi smena (tungi smena 07:30 da tugaydi,
//                               11:00 gacha master oxirgi rulon/kg'ni kiritib bo'ladi — hisobotdagi 3 soat qoidasi).
//                               Omborning o'zi 30 kundan keyin o'chiradi.
//   oylik/2026-12.json.gz     — "dekabr to'liq": oyning oxirgi kuni zaxirasi (3 yil saqlanadi, qulflangan).
// Fayl ichida — o'sha paytdagi BUTUN baza (hamma kunlar, kechikib yozilgan tuzatishlar, ishchilar, sozlamalar):
// tiklash uchun bitta fayl yetarli.
// Fayl yozilgach qayta o'qiladi va bazadagi sonlar bilan solishtiriladi — mos kelsagina "olindi".
// Hech kim tugma bosmaydi. Olinmasa: darhol yana bir urinish, 12:00 dan keyin yana bir marta; baribir bo'lmasa —
// adminning shaxsiy Telegramiga bitta xabar (keyingi muvaffaqiyatgacha qayta yozilmaydi). Rulon kanaliga hech narsa ketmaydi.
// Kalitlar (lib/r2.ts) sozlanmagan bo'lsa: Vercel'da — jim o'tkazib yuboriladi; kompyuterda (npm run dev) —
// sinov rejimi: fayl .next/zaxira-sinov/ papkasiga yoziladi (holati alohida, haqiqiy zaxiraga aralashmaydi).
// Tiklash: scripts/zaxira-tiklash.mjs (faqat dasturchi, faqat bo'sh bazaga).
// ============================================================
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { r2Bormi, r2Olish, r2Sozlamasi, r2Yuklash } from '@/lib/r2';
import { BAND_MUDDATI_MS, botTokeni } from '@/lib/hisobot';
import { boshliqniOqish, boshliqUlanganmi, oyToliqNomi } from '@/lib/oylikQaydnoma';
import { oldingiOy, sanagaKunQoshish, toshkentVaqtMatni } from '@/lib/sana';
import { URINISH_PREFIKSI } from '@/lib/kirishCheklovi';

// Faqat server uchun (/api/xotira bu kalitlarni qurilmalarga bermaydi va yozdirmaydi; zaxira fayliga ham kirmaydi)
export const ZAXIRA_PREFIKSI = 'zavod_zaxira_';
export const ZAXIRA_HOLAT_KALITI = 'zavod_zaxira_holat';
// Kompyuterdagi sinov holati alohida: haqiqiy zaxira holatiga aralashmaydi
export const SINOV_HOLAT_KALITI = 'zavod_zaxira_sinov';
const holatKaliti = (sinov: boolean) => (sinov ? SINOV_HOLAT_KALITI : ZAXIRA_HOLAT_KALITI);
export const ZAXIRA_DASTURI = 'zavod-crm';
export const ZAXIRA_VERSIYASI = 1;
const SINOV_PAPKASI = path.join(process.cwd(), '.next', 'zaxira-sinov');
// Kunduzgi qayta urinish shu soatdan oldin qilinmaydi (Toshkent). Budilnik Pro'da har 15 daqiqada ishlasa ham —
// asosiy zaxira o'z vaqtida (11:00) olinadi, qayta urinish esa kuniga faqat bir marta.
const KUNDUZGI_SOAT = 12;

export type ZaxiraSonlari = { smena: number; moshina: number; rulon: number; tizimXotira: number };
export type ZaxiraHolati = {
  holat: 'olinmoqda' | 'olindi' | 'xato';
  sana: string; // oxirgi urinish qaysi kun uchun (kechagi sana — fayl nomi)
  vaqt: string;
  oxirgi?: { sana: string; vaqt: string; hajm: number; sonlar: ZaxiraSonlari }; // oxirgi muvaffaqiyatli zaxira
  birinchiOy?: string; // zaxira boshlangan oy (undan oldingi oylar uchun oylik nusxa yozilmaydi)
  oylikOy?: string; // oylik nusxa yozilgan oxirgi oy (faqat ma'lumot uchun; har safar omborning o'zida tekshiriladi)
  xato?: string;
  xabarYuborildi?: boolean; // shu xato haqida admin ogohlantirilgan (muvaffaqiyatdan keyin qaytadan false)
  kunduzgiUrinildi?: boolean; // shu kun uchun 12:00 dagi qayta urinish bo'lib o'tgan
};

export type ZaxiraNatijasi =
  | { holat: 'olindi'; sana: string; hajm: number; sonlar: ZaxiraSonlari; oylik: string | null; sinov: boolean }
  | { holat: 'oldin_olingan' | 'band' | 'sozlanmagan' | 'erta' | 'oldin_urinilgan'; sana: string }
  | { holat: 'xato'; sana: string; sabab: string };

// Zaxira qaysi kun uchun: kechagi sana (bugun 6-dekabr bo'lsa — "2026-12-05")
export const zaxiraKuni = (bugun: string) => sanagaKunQoshish(bugun, -1);
const oyningOxirgiKunimi = (sana: string) => sanagaKunQoshish(sana, 1).slice(0, 7) !== sana.slice(0, 7);

// --- OMBOR: haqiqiy (R2) yoki sinov papkasi ---
type Ombor = {
  sinov: boolean;
  yuklash(kalit: string, tana: Uint8Array): Promise<void>;
  olish(kalit: string): Promise<Uint8Array>;
  bormi(kalit: string): Promise<boolean>;
};

const sinovYoli = (kalit: string) => path.join(SINOV_PAPKASI, ...kalit.split('/'));

export function zaxiraOmbori(): Ombor | null {
  const s = r2Sozlamasi();
  if (s) {
    return {
      sinov: false,
      yuklash: (k, t) => r2Yuklash(s, k, t),
      olish: (k) => r2Olish(s, k),
      bormi: (k) => r2Bormi(s, k)
    };
  }
  if (process.env.NODE_ENV === 'production') return null;
  return {
    sinov: true,
    yuklash: async (k, t) => {
      await mkdir(path.dirname(sinovYoli(k)), { recursive: true });
      await writeFile(sinovYoli(k), t);
    },
    olish: async (k) => new Uint8Array(await readFile(sinovYoli(k))),
    bormi: (k) => stat(sinovYoli(k)).then(() => true, () => false)
  };
}

// --- FAYL ---
// Butun baza bir lahzadagi holatda o'qiladi (RepeatableRead: o'qish paytida yozilgan narsa aralashib ketmaydi)
export async function zaxiraFayli(sana: string): Promise<{ tana: Uint8Array; sonlar: ZaxiraSonlari }> {
  const [smena, moshina, rulon, tizimXotira] = await prisma.$transaction(
    [
      prisma.smena.findMany(),
      prisma.moshina.findMany(),
      prisma.rulon.findMany(),
      // Kirish urinishlari hisobi (5 daqiqalik, vaqtinchalik) zaxiraga kirmaydi
      prisma.tizimXotira.findMany({ where: { AND: [{ NOT: { kalit: { startsWith: ZAXIRA_PREFIKSI } } }, { NOT: { kalit: { startsWith: URINISH_PREFIKSI } } }] } })
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
  );
  const sonlar: ZaxiraSonlari = { smena: smena.length, moshina: moshina.length, rulon: rulon.length, tizimXotira: tizimXotira.length };
  const malumot = {
    dastur: ZAXIRA_DASTURI,
    versiya: ZAXIRA_VERSIYASI,
    sana, // qaysi kun to'liq ichida (kechagi sana)
    vaqt: new Date().toISOString(), // qachon olingan
    sonlar,
    jadvallar: { smena, moshina, rulon, tizimXotira }
  };
  return { tana: new Uint8Array(gzipSync(Buffer.from(JSON.stringify(malumot)))), sonlar };
}

// Faylni ochib tekshirish: to'g'ri dastur, to'g'ri versiya, ichidagi qatorlar soni yozilgani bilan bir xil
export function zaxiraniOchish(tana: Uint8Array): { sana: string; sonlar: ZaxiraSonlari; jadvallar: Record<keyof ZaxiraSonlari, unknown[]> } {
  const m = JSON.parse(gunzipSync(tana).toString('utf8'));
  if (m?.dastur !== ZAXIRA_DASTURI || m?.versiya !== ZAXIRA_VERSIYASI) throw new Error('Zaxira fayli tanilmadi');
  const j = m.jadvallar ?? {};
  for (const n of ['smena', 'moshina', 'rulon', 'tizimXotira'] as const) {
    if (!Array.isArray(j[n]) || j[n].length !== m.sonlar?.[n]) throw new Error(`Zaxira fayli to'liq emas (${n})`);
  }
  return { sana: m.sana, sonlar: m.sonlar, jadvallar: j };
}

const xesh = (t: Uint8Array) => createHash('sha256').update(t).digest('hex');

// Yozish + qayta o'qib solishtirish
async function yozibTekshirish(ombor: Ombor, kalit: string, tana: Uint8Array, sonlar: ZaxiraSonlari) {
  await ombor.yuklash(kalit, tana);
  const qaytgan = await ombor.olish(kalit);
  if (qaytgan.length !== tana.length || xesh(qaytgan) !== xesh(tana)) throw new Error(`Ombordagi fayl yuborilgani bilan bir xil emas (${kalit})`);
  const ochilgan = zaxiraniOchish(qaytgan);
  for (const n of Object.keys(sonlar) as (keyof ZaxiraSonlari)[]) {
    if (ochilgan.sonlar[n] !== sonlar[n]) throw new Error(`Sonlar mos kelmadi (${kalit}, ${n})`);
  }
}

// Oylik nusxa qaysi oy uchun yoziladi (yoki null):
//  - oyning oxirgi kuni (31-dekabr) zaxirasi — o'sha oy ("dekabr to'liq");
//  - oxirgi kun zaxirasi olinmay qolgan bo'lsa — keyingi oyning istalgan kuni zaxirasi o'tgan oy uchun yoziladi
//    (unda ham o'tgan oy to'liq bor). Zaxira boshlanishidan oldingi oylar uchun yozilmaydi.
export function oylikNusxaOyi(sana: string, birinchiOy: string): string | null {
  const oy = oyningOxirgiKunimi(sana) ? sana.slice(0, 7) : oldingiOy(sana.slice(0, 7));
  return oy >= birinchiOy ? oy : null;
}

// Bitta to'liq urinish: kunlik fayl; oylik nusxa kerak bo'lsa va omborda hali bo'lmasa — oylik fayl ham
async function bittaUrinish(ombor: Ombor, sana: string, birinchiOy: string) {
  const { tana, sonlar } = await zaxiraFayli(sana);
  await yozibTekshirish(ombor, `kunlik/${sana}.json.gz`, tana, sonlar);
  const oy = oylikNusxaOyi(sana, birinchiOy);
  if (oy) {
    const kalit = `oylik/${oy}.json.gz`;
    // Oylik fayl qulflangan bo'ladi: avval yozilgan bo'lsa, ustidan yozilmaydi
    if (!(await ombor.bormi(kalit))) await yozibTekshirish(ombor, kalit, tana, sonlar);
  }
  return { hajm: tana.length, sonlar, oy };
}

// --- ADMINGA XABAR (faqat shaxsiy chat) ---
const sanaMatni = (sana: string) => `${Number(sana.slice(8, 10))}-${oyToliqNomi(sana.slice(0, 7)).toLowerCase()}`; // "5-dekabr 2026"

async function admingaXabar(matn: string): Promise<boolean> {
  const admin = await boshliqniOqish();
  const token = await botTokeni();
  if (!boshliqUlanganmi(admin) || !token) return false;
  const javob = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: admin.chatId, text: matn }),
    signal: AbortSignal.timeout(10_000)
  });
  return javob.ok;
}

// --- HOLAT ---
function holatniOqish(q: unknown): ZaxiraHolati | null {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
  const v = q as ZaxiraHolati;
  return typeof v.holat === 'string' && typeof v.sana === 'string' ? v : null;
}

export async function zaxiraHolati(sinov = false): Promise<ZaxiraHolati | null> {
  const qator = await prisma.tizimXotira.findUnique({ where: { kalit: holatKaliti(sinov) } });
  return holatniOqish(qator?.qiymat);
}

const qisqa = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);
const jsonQiymat = (h: ZaxiraHolati) => JSON.parse(JSON.stringify(h)) as Prisma.InputJsonObject;

// tur 'asosiy'   — har kuni 11:00 (vercel.json -> /api/zaxira/olish).
// tur 'kunduzgi' — /api/hisobot/tekshir (12:00; Pro'da har 15 daqiqa): asosiy zaxira olinmay qolgan bo'lsa,
//                  12:00 dan keyin kuniga bir marta yana urinadi; bu ham bo'lmasa — adminga bitta xabar.
// bugun — Toshkent sanasi; zaxira kechagi kun uchun olinadi. Shu kun uchun allaqachon olingan bo'lsa — hech narsa qilmaydi.
// Bir vaqtda ikki chaqiruv kelsa ham — bitta zaxira.
export async function zaxiraOlish(bugun: string, o: { tur: 'asosiy' | 'kunduzgi' }): Promise<ZaxiraNatijasi> {
  const sana = zaxiraKuni(bugun);
  const ombor = zaxiraOmbori();
  if (!ombor) return { holat: 'sozlanmagan', sana };
  const kunduzgi = o.tur === 'kunduzgi';
  if (kunduzgi && Number(toshkentVaqtMatni().slice(11, 13)) < KUNDUZGI_SOAT) return { holat: 'erta', sana };
  const HOLAT = holatKaliti(ombor.sinov);

  try {
    // 1. Band qilish (lib/oylikQaydnoma.ts dagi bilan bir xil usul)
    const mavjud = await prisma.tizimXotira.findUnique({ where: { kalit: HOLAT } });
    const oldingi = holatniOqish(mavjud?.qiymat);
    if (oldingi?.sana === sana && oldingi.holat === 'olindi') return { holat: 'oldin_olingan', sana };
    if (kunduzgi && oldingi?.sana === sana && oldingi.kunduzgiUrinildi) return { holat: 'oldin_urinilgan', sana };
    const band: ZaxiraHolati = {
      ...(oldingi ?? {}),
      holat: 'olinmoqda',
      sana,
      vaqt: new Date().toISOString(),
      kunduzgiUrinildi: oldingi?.sana === sana ? oldingi.kunduzgiUrinildi : undefined // yangi kun — hisob noldan
    };
    if (mavjud) {
      if (oldingi?.holat === 'olinmoqda' && Date.now() - mavjud.updatedAt.getTime() < BAND_MUDDATI_MS) return { holat: 'band', sana };
      const r = await prisma.tizimXotira.updateMany({
        where: { kalit: HOLAT, updatedAt: mavjud.updatedAt },
        data: { qiymat: jsonQiymat(band), updatedAt: new Date() }
      });
      if (r.count === 0) return { holat: 'band', sana };
    } else {
      try {
        await prisma.tizimXotira.create({ data: { kalit: HOLAT, qiymat: jsonQiymat(band) } });
      } catch {
        return { holat: 'band', sana };
      }
    }

    // 2. Zaxira: muvaffaqiyatsiz bo'lsa — darhol yana bir marta
    const birinchiOy = oldingi?.birinchiOy ?? sana.slice(0, 7);
    let xato: unknown = null;
    for (let urinish = 1; urinish <= 2; urinish++) {
      try {
        const n = await bittaUrinish(ombor, sana, birinchiOy);
        const yangi: ZaxiraHolati = {
          holat: 'olindi',
          sana,
          vaqt: new Date().toISOString(),
          oxirgi: { sana, vaqt: new Date().toISOString(), hajm: n.hajm, sonlar: n.sonlar },
          birinchiOy,
          oylikOy: n.oy ?? oldingi?.oylikOy,
          xabarYuborildi: false
        };
        await prisma.tizimXotira.update({ where: { kalit: HOLAT }, data: { qiymat: jsonQiymat(yangi) } });
        return { holat: 'olindi', sana, hajm: n.hajm, sonlar: n.sonlar, oylik: n.oy, sinov: ombor.sinov };
      } catch (e) {
        xato = e;
        console.error(`Zaxira olinmadi (${sana}, ${urinish}-urinish):`, e);
      }
    }

    // 3. Ikkala urinish ham bo'lmadi. 12:00 dagi (kunning oxirgi) urinish bo'lsa — adminga bitta xabar
    let xabarYuborildi = !!oldingi?.xabarYuborildi;
    if (kunduzgi && !xabarYuborildi) {
      xabarYuborildi = await admingaXabar(`⚠️ ${sanaMatni(sana)} zaxirasi olinmadi.\nTizim ertaga yana urinadi.`).catch(() => false);
    }
    const yangi: ZaxiraHolati = {
      ...(oldingi ?? {}),
      holat: 'xato',
      sana,
      vaqt: new Date().toISOString(),
      xato: qisqa(xato),
      xabarYuborildi,
      kunduzgiUrinildi: kunduzgi || !!band.kunduzgiUrinildi
    };
    await prisma.tizimXotira.update({ where: { kalit: HOLAT }, data: { qiymat: jsonQiymat(yangi) } });
    return { holat: 'xato', sana, sabab: qisqa(xato) };
  } catch (e) {
    console.error('Zaxira olinmadi:', e);
    return { holat: 'xato', sana, sabab: qisqa(e) };
  }
}
