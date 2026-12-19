// ============================================================
// RUXSAT BERILGAN QURILMALAR — PIN'ni bilgan begona odam tasdiqlanmagan qurilmadan kira olmaydi.
// Har bir brauzer birinchi kirishda tasodifiy maxfiy belgi oladi (QURILMA_COOKIE: httpOnly, "Chiqish"da o'chmaydi).
// Bazada faqat uning SHA-256 xeshi turadi. Ruxsat QURILMA + ROL uchun beriladi.
// To'g'ri PIN tasdiqlanmagan qurilmadan terilsa — "kutilmoqda" so'rovi va adminning Telegramiga xabar
// (Ruxsat / Rad tugmalari). Admin Sozlamalar → Qurilmalar bo'limida ham hal qiladi.
// Kalit faqat serverda: /api/xotira uni qurilmalarga bermaydi va yozdirmaydi.
// ============================================================
import { createHash, randomBytes } from 'crypto';
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import type { Rol } from '@/lib/sessiya';
import { toshkentVaqtMatni } from '@/lib/sana';

export const QURILMA_KALITI = 'zavod_qurilmalar';
export const QURILMA_COOKIE = 'zavod_qurilma';
export const QURILMA_COOKIE_SOZLAMASI = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 400 * 24 * 60 * 60 // brauzerlar ruxsat bergan eng uzoq muddat; har kirishda yangilanadi
};
// Admin shu vaqt ichida ruxsat bersa, kutayotgan sahifa o'zi ochiladi; keyin — PIN qayta teriladi
export const KUTISH_MS = 10 * 60 * 1000;
// Bir vaqtda kutilayotgan so'rovlar chegarasi (to'g'ri PIN bilan adminni xabarga ko'mib tashlab bo'lmasin)
const KUTILAYOTGAN_CHEGARA = 20;

export type QurilmaHolati = 'kutilmoqda' | 'ruxsat' | 'rad';
export type Qurilma = {
  id: string; // ochiq raqam: Telegram tugmasi va Sozlamalar uchun
  xesh: string; // qurilma belgisining SHA-256 xeshi
  rol: Rol;
  holat: QurilmaHolati;
  turi: string; // "Android · Chrome"
  nom: string; // admin bergan nom ("Ali telefoni")
  soralgan: string; // ISO
  hal?: string; // ruxsat yoki rad etilgan vaqt (ISO)
  oxirgiKirish?: string; // ISO
  pinVaqti?: number; // to'g'ri PIN terilgan payt (ms) — kutayotgan sahifa uchun
  pinVersiya?: number; // o'sha paytdagi rol PIN versiyasi (PIN almashtirilsa, kutayotgan sahifa o'zi ochilmaydi)
};

const ROLLAR: Rol[] = ['admin', 'master', 'kontrolchi', 'mexanik'];
const HOLATLAR: QurilmaHolati[] = ['kutilmoqda', 'ruxsat', 'rad'];
export const ROL_NOMLARI: Record<Rol, string> = { admin: 'Admin', master: 'Master', kontrolchi: 'Kontrolchi', mexanik: 'Mexanik' };

// --- Belgi ---
export const yangiBelgi = () => randomBytes(32).toString('base64url');
export const belgiTogrimi = (b: unknown): b is string => typeof b === 'string' && /^[A-Za-z0-9_-]{43}$/.test(b);
export const belgiXeshi = (belgi: string) => createHash('sha256').update(belgi).digest('hex');
const yangiId = () => randomBytes(9).toString('base64url');

// Brauzer ma'lumotidan qisqa nom: "Android · Chrome"
export function qurilmaTuri(ua: string | null): string {
  const s = ua || '';
  const tizim = /iPhone/i.test(s)
    ? 'iPhone'
    : /iPad/i.test(s)
      ? 'iPad'
      : /Android/i.test(s)
        ? 'Android'
        : /Windows/i.test(s)
          ? 'Windows'
          : /Macintosh|Mac OS X/i.test(s)
            ? 'Mac'
            : /Linux/i.test(s)
              ? 'Linux'
              : "Noma'lum";
  const brauzer = /YaBrowser/i.test(s)
    ? 'Yandex'
    : /Edg\//i.test(s)
      ? 'Edge'
      : /OPR\/|Opera/i.test(s)
        ? 'Opera'
        : /SamsungBrowser/i.test(s)
          ? 'Samsung'
          : /Firefox|FxiOS/i.test(s)
            ? 'Firefox'
            : /Chrome|CriOS/i.test(s)
              ? 'Chrome'
              : /Safari/i.test(s)
                ? 'Safari'
                : 'Brauzer';
  return `${tizim} · ${brauzer}`;
}

// --- Ro'yxat (bazada: { qurilmalar: [...] }) ---
function qurilmaniOchish(x: unknown): Qurilma | null {
  const q = x as Partial<Qurilma> | null;
  if (!q || typeof q !== 'object') return null;
  if (typeof q.id !== 'string' || typeof q.xesh !== 'string' || !ROLLAR.includes(q.rol as Rol) || !HOLATLAR.includes(q.holat as QurilmaHolati)) return null;
  return {
    id: q.id,
    xesh: q.xesh,
    rol: q.rol as Rol,
    holat: q.holat as QurilmaHolati,
    turi: typeof q.turi === 'string' ? q.turi : '',
    nom: typeof q.nom === 'string' ? q.nom : '',
    soralgan: typeof q.soralgan === 'string' ? q.soralgan : '',
    ...(typeof q.hal === 'string' ? { hal: q.hal } : {}),
    ...(typeof q.oxirgiKirish === 'string' ? { oxirgiKirish: q.oxirgiKirish } : {}),
    ...(typeof q.pinVaqti === 'number' ? { pinVaqti: q.pinVaqti } : {}),
    ...(typeof q.pinVersiya === 'number' ? { pinVersiya: q.pinVersiya } : {})
  };
}

async function oqish(): Promise<{ royxat: Qurilma[]; updatedAt: Date | null }> {
  const qator = await prisma.tizimXotira.findUnique({ where: { kalit: QURILMA_KALITI } });
  const v = qator?.qiymat as { qurilmalar?: unknown } | null | undefined;
  const xom = v && typeof v === 'object' && Array.isArray(v.qurilmalar) ? v.qurilmalar : [];
  return { royxat: xom.map(qurilmaniOchish).filter((q): q is Qurilma => q !== null), updatedAt: qator?.updatedAt ?? null };
}

export async function qurilmalarniOqish(): Promise<Qurilma[]> {
  return (await oqish()).royxat;
}

// Ruxsat tekshiruvi har API so'rovida — shuning uchun 15 soniya eslab qolinadi (PIN versiyasi kabi)
const KESH_MS = 15 * 1000;
let kesh: { vaqt: number; royxat: Qurilma[] } | null = null;

// O'qib, o'zgartirib, yozish. Shu orada boshqa so'rov yozgan bo'lsa — qaytadan (yozuv versiyasi bo'yicha).
// fn ro'yxatni o'zgartiradi va natijani qaytaradi; yoz: false — hech narsa yozilmaydi.
async function ozgartirish<T>(fn: (royxat: Qurilma[]) => { yoz: boolean; natija: T }): Promise<T> {
  for (let i = 0; i < 5; i++) {
    const { royxat, updatedAt } = await oqish();
    const { yoz, natija } = fn(royxat);
    if (!yoz) return natija;
    const qiymat = { qurilmalar: royxat } as unknown as Prisma.InputJsonValue;
    try {
      if (updatedAt) {
        const r = await prisma.tizimXotira.updateMany({ where: { kalit: QURILMA_KALITI, updatedAt }, data: { qiymat, updatedAt: new Date() } });
        if (r.count === 0) continue;
      } else {
        await prisma.tizimXotira.create({ data: { kalit: QURILMA_KALITI, qiymat } });
      }
      kesh = null;
      return natija;
    } catch {
      continue; // boshqa so'rov yozuvni hozirgina yaratdi
    }
  }
  throw new Error("Qurilmalar ro'yxatini saqlab bo'lmadi");
}

// Sessiyadagi qurilma shu rol uchun hali ruxsatdami (lib/sessiya.ts sorovRoli — har API so'rovida).
// Baza bir lahza javob bermasa — oxirgi ma'lum ro'yxat; u ham bo'lmasa hech kim chiqarib yuborilmaydi.
export async function qurilmaRuxsatdami(id: string, rol: Rol): Promise<boolean> {
  let royxat = kesh && Date.now() - kesh.vaqt < KESH_MS ? kesh.royxat : null;
  if (!royxat) {
    try {
      royxat = await qurilmalarniOqish();
      kesh = { vaqt: Date.now(), royxat };
    } catch {
      royxat = kesh?.royxat ?? null;
      if (!royxat) return true;
    }
  }
  return royxat.some((q) => q.id === id && q.rol === rol && q.holat === 'ruxsat');
}

// --- Kirish (to'g'ri PIN terilgandan keyin) ---
export type KirishQarori = { tur: 'kirish'; id: string } | { tur: 'kutish'; yangi: Qurilma | null } | { tur: 'rad' };

// Shu qurilma shu rol uchun ruxsatdami. Hech bir admin qurilmasi tasdiqlanmagan bo'lsa (birinchi ishga tushirish) —
// admin PIN'i bilan kirgan qurilma o'zi tasdiqlanadi. Tasdiqlanmagan qurilma — "kutilmoqda" so'rovi
// (yangi so'rov bo'lsa `yangi` qaytadi — adminga xabar faqat shunda yuboriladi).
export async function kirishQarori(belgi: string, rol: Rol, turi: string, pinVersiya: number): Promise<KirishQarori> {
  const xesh = belgiXeshi(belgi);
  return ozgartirish<KirishQarori>((royxat) => {
    const hozir = new Date().toISOString();
    const q = royxat.find((x) => x.xesh === xesh && x.rol === rol);
    if (q?.holat === 'rad') return { yoz: false, natija: { tur: 'rad' } };
    if (q?.holat === 'ruxsat') {
      q.oxirgiKirish = hozir;
      q.turi = turi;
      delete q.pinVaqti;
      delete q.pinVersiya;
      return { yoz: true, natija: { tur: 'kirish', id: q.id } };
    }
    if (q) {
      q.pinVaqti = Date.now();
      q.pinVersiya = pinVersiya;
      return { yoz: true, natija: { tur: 'kutish', yangi: null } };
    }
    if (rol === 'admin' && !royxat.some((x) => x.rol === 'admin' && x.holat === 'ruxsat')) {
      const birinchi: Qurilma = { id: yangiId(), xesh, rol, holat: 'ruxsat', turi, nom: '', soralgan: hozir, hal: hozir, oxirgiKirish: hozir };
      royxat.push(birinchi);
      return { yoz: true, natija: { tur: 'kirish', id: birinchi.id } };
    }
    if (royxat.filter((x) => x.holat === 'kutilmoqda').length >= KUTILAYOTGAN_CHEGARA) return { yoz: false, natija: { tur: 'kutish', yangi: null } };
    const yangi: Qurilma = { id: yangiId(), xesh, rol, holat: 'kutilmoqda', turi, nom: '', soralgan: hozir, pinVaqti: Date.now(), pinVersiya };
    royxat.push(yangi);
    return { yoz: true, natija: { tur: 'kutish', yangi } };
  });
}

// Kutayotgan sahifa (har 3 soniya): ruxsat berilganmi. Ruxsat 10 daqiqa ichida berilgan va PIN o'shandan beri
// almashtirilmagan bo'lsa — kirish (bir marta). Keyinroq — PIN qayta teriladi.
export type KutishHolati = { holat: 'kirish'; id: string; rol: Rol } | { holat: 'kutilmoqda' | 'rad' | 'qaytaKiring' | 'yoq' };

export async function kutishHolati(belgi: string, versiyalar: Record<Rol, number>): Promise<KutishHolati> {
  const xesh = belgiXeshi(belgi);
  const oxirgisi = (royxat: Qurilma[]) =>
    royxat.filter((x) => x.xesh === xesh && x.pinVaqti !== undefined).sort((a, b) => (b.pinVaqti ?? 0) - (a.pinVaqti ?? 0))[0];
  const q = oxirgisi(await qurilmalarniOqish());
  if (!q) return { holat: 'yoq' };
  if (q.holat !== 'ruxsat') return { holat: q.holat === 'rad' ? 'rad' : 'kutilmoqda' };
  if (Date.now() - (q.pinVaqti ?? 0) > KUTISH_MS || q.pinVersiya !== versiyalar[q.rol]) return { holat: 'qaytaKiring' };
  return ozgartirish<KutishHolati>((royxat) => {
    const x = royxat.find((r) => r.id === q.id);
    if (!x || x.holat !== 'ruxsat' || x.pinVaqti === undefined) return { yoz: false, natija: { holat: 'qaytaKiring' } };
    x.oxirgiKirish = new Date().toISOString();
    delete x.pinVaqti;
    delete x.pinVersiya;
    return { yoz: true, natija: { holat: 'kirish', id: x.id, rol: x.rol } };
  });
}

// --- Admin amallari (Telegram tugmasi va Sozlamalar) ---
export type AmalNatijasi = 'bajarildi' | 'allaqachon' | 'yoq' | 'oxirgiAdmin';

// Ruxsat berish yoki rad etish. faqatKutilayotgan — Telegram tugmasi: allaqachon hal qilingan so'rov o'zgarmaydi.
// Sozlamalarda rad etilgan qurilmaga ham ruxsat berish mumkin.
export async function holatniOzgartirish(id: string, holat: 'ruxsat' | 'rad', faqatKutilayotgan: boolean): Promise<AmalNatijasi> {
  return ozgartirish<AmalNatijasi>((royxat) => {
    const q = royxat.find((x) => x.id === id);
    if (!q) return { yoz: false, natija: 'yoq' };
    const mumkin = q.holat === 'kutilmoqda' || (!faqatKutilayotgan && holat === 'ruxsat' && q.holat === 'rad');
    if (!mumkin) return { yoz: false, natija: 'allaqachon' };
    q.holat = holat;
    q.hal = new Date().toISOString(); // pinVaqti qoladi: kutayotgan sahifa natijani (ruxsat yoki rad) ko'rsin
    return { yoz: true, natija: 'bajarildi' };
  });
}

// O'chirish. Oxirgi tasdiqlangan admin qurilmasi o'chirilmaydi (aks holda keyingi admin PIN'i o'zi tasdiqlanib qolardi).
export async function qurilmaniOchirish(id: string): Promise<AmalNatijasi> {
  return ozgartirish<AmalNatijasi>((royxat) => {
    const i = royxat.findIndex((x) => x.id === id);
    if (i < 0) return { yoz: false, natija: 'yoq' };
    const q = royxat[i];
    if (q.rol === 'admin' && q.holat === 'ruxsat' && royxat.filter((x) => x.rol === 'admin' && x.holat === 'ruxsat').length === 1) {
      return { yoz: false, natija: 'oxirgiAdmin' };
    }
    royxat.splice(i, 1);
    return { yoz: true, natija: 'bajarildi' };
  });
}

export async function nomBerish(id: string, nom: string): Promise<AmalNatijasi> {
  return ozgartirish<AmalNatijasi>((royxat) => {
    const q = royxat.find((x) => x.id === id);
    if (!q) return { yoz: false, natija: 'yoq' };
    q.nom = nom.replace(/\s+/g, ' ').trim().slice(0, 40);
    return { yoz: true, natija: 'bajarildi' };
  });
}

// --- Telegram ---
const OYLAR = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
// "19-dekabr, 18:52" (Toshkent vaqti)
function vaqtMatni(sana: Date = new Date()): string {
  const v = toshkentVaqtMatni(sana); // "2026-12-19 18:52"
  return `${Number(v.slice(8, 10))}-${OYLAR[Number(v.slice(5, 7)) - 1]}, ${v.slice(11, 16)}`;
}
const soatMatni = () => toshkentVaqtMatni().slice(11, 16);

async function telegram(token: string, usul: string, malumot: object) {
  return fetch(`https://api.telegram.org/bot${token}/${usul}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(malumot),
    signal: AbortSignal.timeout(10_000)
  });
}

// Yangi so'rov — adminning shaxsiy Telegramiga (ulangan bo'lsa). Yuborilmasa — so'rov baribir Sozlamalarda turadi.
export async function admingaSorovYuborish(q: Qurilma): Promise<void> {
  const [{ botTokeni }, { boshliqniOqish, boshliqUlanganmi }] = await Promise.all([import('@/lib/hisobot'), import('@/lib/oylikQaydnoma')]);
  const [token, admin] = await Promise.all([botTokeni(), boshliqniOqish()]);
  if (!token || !boshliqUlanganmi(admin)) return;
  const matn = `🔐 Yangi qurilma kirmoqchi\nRol: ${ROL_NOMLARI[q.rol]}\nQurilma: ${q.turi}\nVaqt: ${vaqtMatni(new Date(q.soralgan))}`;
  const javob = await telegram(token, 'sendMessage', {
    chat_id: admin.chatId,
    text: matn,
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✅ Ruxsat berish', callback_data: `q:ok:${q.id}` },
          { text: '❌ Rad etish', callback_data: `q:no:${q.id}` }
        ]
      ]
    }
  });
  if (!javob.ok) console.error("Qurilma so'rovi Telegramga ketmadi:", javob.status, await javob.text().catch(() => ''));
}

// Admin chatidagi tugma bosildi (app/api/telegram/route.ts — admin chati ekani o'sha yerda tekshiriladi)
export async function qurilmaTugmasi(token: string, cb: { id?: string; data?: string; message?: { chat?: { id?: number | string }; message_id?: number; text?: string } }) {
  const m = String(cb?.data ?? '').match(/^q:(ok|no):([A-Za-z0-9_-]{1,32})$/);
  if (!m) return;
  const ruxsat = m[1] === 'ok';
  const natija = await holatniOzgartirish(m[2], ruxsat ? 'ruxsat' : 'rad', true);
  const qoshimcha = natija === 'bajarildi' ? (ruxsat ? `✅ Ruxsat berildi · ${soatMatni()}` : `❌ Rad etildi · ${soatMatni()}`) : "Bu so'rov allaqachon ko'rib chiqilgan";
  await telegram(token, 'answerCallbackQuery', { callback_query_id: cb.id, text: qoshimcha }).catch(() => null);
  const chatId = cb.message?.chat?.id;
  if (chatId !== undefined && cb.message?.message_id) {
    await telegram(token, 'editMessageText', { chat_id: chatId, message_id: cb.message.message_id, text: `${cb.message.text ?? ''}\n\n${qoshimcha}` }).catch(() => null);
  }
}
