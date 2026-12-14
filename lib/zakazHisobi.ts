// ============================================================
// ZAKAZ HISOBI — admin Telegram boti (app/api/telegram/route.ts)
// Rahbar yozadi (qismlar tartibi farq qilmaydi):
//   "Saf, MK-12-14, lot-20"        -> zakaz hisoboti: Saf brendi, MK-12 va MK-14, lot 20
//   "Saf, lot-20, hajm 450 ta"      -> zakaz hajmi (yoki "9000 kg"); "hajm 0" — olib tashlash
//   "📦 Zakazlar" tugmasi             -> hozirgi smenadagi hamma zakazlar bitta ro'yxatda (zakazlarRoyxati)
// Kartada UCHALASI mos kelishi kerak: moshina, lot va brend. Eski yillardagi xuddi shunday zakaz aralashmasligi
// uchun faqat oxirgi uzluksiz davr sanaladi (rulonlar orasida 20 kundan uzoq tanaffus bo'lsa — oldingisi eski zakaz).
// Hamma raqam bazadan (Smena -> Moshina -> Rulon), AI yo'q. Bot kartalarga hech narsa yozmaydi —
// faqat hajmlarni saqlaydi (zavod_zakaz_hajmlari; saytdan yozib bo'lmaydi — /api/xotira ruxsat ro'yxatida yo'q).
// ============================================================
import prisma from '@/lib/prisma';
import { aniqSon, jsonOchish, lotTozalash } from '@/lib/hisob';
import { moshinaNomi, moshinaRaqami } from '@/lib/moshina';
import { birXilSmena, oldingiSmena, smenaTartibi, tungimi, type SmenaNuqtasi } from '@/lib/smena';
import { joriySmena } from '@/lib/joriySmena';
import { sanagaKunQoshish, toshkentSana } from '@/lib/sana';

export const HAJMLAR_KALITI = 'zavod_zakaz_hajmlari';
export const TANAFFUS_KUNI = 20; // shundan uzoq tanaffus — undan oldingi rulonlar eski zakaz
const MAKS_MOSHINA = 50;

export type ZakazHajmi = { miqdor: number; birlik: 'ta' | 'kg'; vaqt: string };

export type ZakazBuyrugi =
  | { tur: 'hisobot'; brend: string; moshinalar: number[]; lot: string }
  | { tur: 'hajm'; brend: string; moshinalar: number[]; lot: string; hajm: ZakazHajmi | null } // null — hajmni olib tashlash
  | { tur: 'birliksiz'; brend: string; lot: string }
  | { tur: 'kopMoshina' };

// Tushunarsiz xabarga javob (pastda PDF tugmalari ham turadi)
export const ZAKAZ_NAMUNA =
  'Zakaz hisobi: <code>Saf, MK-12-14, lot-20</code>\nHajm: <code>Saf, lot-20, hajm 450 ta</code> (yoki <code>9000 kg</code>)';

// Lot: kartadagi kabi faqat raqami olinadi (lib/hisob.ts lotTozalash) va son sifatida solishtiriladi:
// "20" = "020" = "Lot-20" (oldin harf bilan yozilgan kartalar ham topiladi). Raqamsiz eski lot — harflari bilan.
export const lotKaliti = (lot: unknown) => {
  const raqam = lotTozalash(lot);
  return raqam ? raqam.replace(/^0+(?=\d)/, '') : String(lot ?? '').toLowerCase().replace(/[\s-]+/g, '');
};
// Brend: katta-kichik harf va ortiqcha bo'sh joy farq qilmaydi ("SAF " = "Saf")
const brendNomi = (b: unknown) => String(b ?? '').replace(/\s+/g, ' ').trim();
export const brendKaliti = (b: unknown) => brendNomi(b).toLowerCase();
const hajmKaliti = (brend: string, lot: string) => `${brendKaliti(brend)}|${lotKaliti(lot)}`;

const OY_NOMLARI = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const sanaNomi = (sana: string) => `${Number(sana.slice(8, 10))}-${OY_NOMLARI[Number(sana.slice(5, 7)) - 1] || ''}`;
const html = (m: unknown) => String(m ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const kunlarFarqi = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

// --- Xabarni tushunish ---
// "MK..." — moshinalar ("MK-12-14" = 12 va 14), "lot..." — lot, "hajm ..." — hajm, qolgan so'zlar — brend.
export function zakazBuyrugi(matn: string): ZakazBuyrugi | null {
  const sozlar = String(matn ?? '').replace(/[,;]+/g, ' ').split(/\s+/).filter(Boolean);
  const moshinalar: number[] = [];
  const brend: string[] = [];
  const lotlar: string[] = [];
  let hajmMatni: string | null = null;

  for (let i = 0; i < sozlar.length; i++) {
    const s = sozlar[i];
    if (/^mk(-|\d|$)/i.test(s)) {
      // "MK-12-14", "mk12", "MK 12", "MK 12-14"
      let qism = s.replace(/^mk-?/i, '');
      if (!qism && i + 1 < sozlar.length) qism = sozlar[++i];
      if (!/^\d{1,4}(-\d{1,4})*$/.test(qism)) return null;
      qism.split('-').forEach((x) => moshinalar.push(Number(x)));
    } else if (/^lot([-:]|\d|$)/i.test(s)) {
      // "lot-20", "lot20", "lot 20", "Lot-A-30", "lot: 20"
      let qism = s.replace(/^lot[-:]?/i, '');
      if (!qism && i + 1 < sozlar.length) qism = sozlar[++i];
      if (!qism) return null;
      lotlar.push(qism);
    } else if (/^hajm$/i.test(s)) {
      // "hajm 450 ta", "hajm 5 000 kg", "hajm 9000kg", "hajm 0"
      const qism: string[] = [];
      while (i + 1 < sozlar.length && /^[\d.]+(ta|kg)?$/i.test(sozlar[i + 1])) {
        qism.push(sozlar[++i]);
        if (/(ta|kg)$/i.test(qism[qism.length - 1])) break;
      }
      if (i + 1 < sozlar.length && /^(ta|kg)$/i.test(sozlar[i + 1])) qism.push(sozlar[++i]);
      if (qism.length === 0) return null;
      hajmMatni = qism.join(' ');
    } else {
      brend.push(s);
    }
  }

  if (lotlar.length !== 1) return null;
  const lot = lotlar[0];
  const brendMatni = brendNomi(brend.join(' '));
  if (!brendMatni) return null;
  const toza = [...new Set(moshinalar)].filter((x) => x > 0).sort((a, b) => a - b);
  if (toza.length > MAKS_MOSHINA) return { tur: 'kopMoshina' };

  if (hajmMatni !== null) {
    const q = hajmMatni.toLowerCase().match(/^([\d\s.]+?)\s*(ta|kg)?$/);
    if (!q) return null;
    const sonMatni = q[1].replace(/\s/g, '');
    if (!/^\d+(\.\d+)?$/.test(sonMatni)) return null;
    const son = Number(sonMatni);
    if (son === 0) return { tur: 'hajm', brend: brendMatni, moshinalar: toza, lot, hajm: null };
    const birlik = q[2] as 'ta' | 'kg' | undefined;
    if (!birlik) return { tur: 'birliksiz', brend: brendMatni, lot };
    if (birlik === 'ta' && !Number.isInteger(son)) return null; // rulon soni — butun son
    return { tur: 'hajm', brend: brendMatni, moshinalar: toza, lot, hajm: { miqdor: son, birlik, vaqt: new Date().toISOString() } };
  }

  if (toza.length === 0) return null;
  return { tur: 'hisobot', brend: brendMatni, moshinalar: toza, lot };
}

// --- Hajmlar (zavod_zakaz_hajmlari: { "saf|20": { miqdor, birlik, vaqt } }) ---
async function hajmlarniOqish(): Promise<Record<string, ZakazHajmi>> {
  const q = await prisma.tizimXotira.findUnique({ where: { kalit: HAJMLAR_KALITI } });
  const r = jsonOchish<unknown>(q?.qiymat, {});
  return r && typeof r === 'object' && !Array.isArray(r) ? (r as Record<string, ZakazHajmi>) : {};
}

async function hajmniYozish(brend: string, lot: string, hajm: ZakazHajmi | null) {
  const hajmlar = await hajmlarniOqish();
  const k = hajmKaliti(brend, lot);
  if (hajm) hajmlar[k] = hajm;
  else delete hajmlar[k];
  await prisma.tizimXotira.upsert({
    where: { kalit: HAJMLAR_KALITI },
    update: { qiymat: hajmlar },
    create: { kalit: HAJMLAR_KALITI, qiymat: hajmlar }
  });
}

const hajmMatniniYoz = (h: ZakazHajmi) => (h.birlik === 'ta' ? `${aniqSon(h.miqdor)} ta rulon` : `${aniqSon(h.miqdor)} kg`);

// --- Bazadan: yozilgan moshinalardagi shu brend va lotning kartalari (hamma smenalar) va kg'i yozilgan rulonlari ---
type Karta = {
  id: string;
  raqam: string;
  lot: string | null;
  brend: string | null;
  talimoti: string | null;
  ip: string | null;
  zakazTugadi: boolean;
  smena: { sana: string; smenaTuri: string };
};
type Rulon = { moshinaId: string; kg: number | null; vaqt: string | null; tartibRaqam: number };

// Bazadan yengil ro'yxat sharti: brendida birinchi so'zi va lotida shu raqam bor kartalar (faqat shu zakaz kartalari keladi —
// yillar o'tib ham eski zakazlar yuklanmaydi). Lot "ichida bor": "20", "020" topiladi; "120" kabilarni aniq solishtirish tashlaydi.
const kartaSharti = (brend: unknown, lot: unknown) => {
  const lk = lotKaliti(lot);
  return {
    brend: { contains: brendNomi(brend).split(' ')[0], mode: 'insensitive' as const },
    ...(/^\d+$/.test(lk) ? { lot: { contains: lk } } : {})
  };
};

async function zakazKartalari(brend: string, moshinalar: number[], lot: string) {
  // Avval yengil ro'yxat (raqamida shu son bor, brendida birinchi so'zi, lotida shu raqam bor kartalar), keyin aniq solishtirish:
  // moshina — raqami bo'yicha ("MK-12" = "12"), lot va brend — katta-kichik harf va bo'sh joysiz
  const hammasi: Karta[] = await prisma.moshina.findMany({
    where: {
      OR: moshinalar.map((n) => ({ raqam: { contains: String(n) } })),
      ...kartaSharti(brend, lot)
    },
    select: { id: true, raqam: true, lot: true, brend: true, talimoti: true, ip: true, zakazTugadi: true, smena: { select: { sana: true, smenaTuri: true } } }
  });
  const lk = lotKaliti(lot);
  const bk = brendKaliti(brend);
  const kerakli = new Set(moshinalar);
  const kartalar = hammasi.filter((k) => kerakli.has(moshinaRaqami(k.raqam) ?? -1) && lotKaliti(k.lot) === lk && brendKaliti(k.brend) === bk);
  const rulonlar: Rulon[] =
    kartalar.length > 0
      ? await prisma.rulon.findMany({
          where: { moshinaId: { in: kartalar.map((k) => k.id) }, kg: { gt: 0 } },
          select: { moshinaId: true, kg: true, vaqt: true, tartibRaqam: true }
        })
      : [];
  return { kartalar, rulonlar };
}

// Oxirgi uzluksiz davr boshi: sanalar orasida TANAFFUS_KUNI dan uzoq tanaffus bo'lsa — undan keyingi birinchi sana
function davrBoshi(sanalar: string[]): string | null {
  const s = [...new Set(sanalar)].sort();
  if (s.length === 0) return null;
  let bosh = s[0];
  for (let i = 1; i < s.length; i++) if (kunlarFarqi(s[i - 1], s[i]) > TANAFFUS_KUNI) bosh = s[i];
  return bosh;
}

// Zakazning oxirgi uzluksiz davri: qo'lda so'rash va "📦 Zakazlar" tugmasi shu bitta hisobdan foydalanadi (raqamlar bir xil)
function davrHisobi(kartalar: Karta[], hammaRulonlar: Rulon[], joriy: SmenaNuqtasi) {
  const kartaById = new Map(kartalar.map((k) => [k.id, k]));
  const sanasi = (r: Rulon) => kartaById.get(r.moshinaId)!.smena.sana;

  // Hozir ishlanayotgan moshinalar: karta hozirgi smenada va zakaz tugamagan
  const ishlanayotgan = [
    ...new Set(
      kartalar
        .filter((k) => !k.zakazTugadi && birXilSmena({ sana: k.smena.sana, smena: k.smena.smenaTuri }, joriy))
        .map((k) => moshinaRaqami(k.raqam) as number)
    )
  ].sort((a, c) => a - c);

  // Faqat oxirgi uzluksiz davr (eski yillardagi xuddi shunday zakaz aralashmasin).
  // Hozir ishlanayotgan bo'lsa, bugungi kun ham davrga qo'shiladi: uzoq tanaffusdan keyin qayta boshlangan zakaz — yangi zakaz
  const bosh = davrBoshi([...hammaRulonlar.map(sanasi), ...(ishlanayotgan.length > 0 ? [joriy.sana] : [])]);
  const rulonlar = bosh ? hammaRulonlar.filter((r) => sanasi(r) >= bosh) : [];
  const davrKartalari = bosh ? kartalar.filter((k) => k.smena.sana >= bosh) : [];
  return { kartaById, sanasi, ishlanayotgan, bosh, rulonlar, davrKartalari };
}

// --- Bitta buyruqqa javob matni (Telegram HTML) ---
export async function zakazJavobi(b: ZakazBuyrugi): Promise<string> {
  if (b.tur === 'kopMoshina') return `Moshinalar juda ko'p — ${MAKS_MOSHINA} tagacha yozing.`;
  const nom = `${html(b.brend)} · Lot ${html(b.lot)}`;
  if (b.tur === 'birliksiz') return `Birligini yozing: ta yoki kg — masalan: <code>${html(b.brend)}, lot-${html(b.lot)}, hajm 450 ta</code>`;
  if (b.tur === 'hajm') {
    await hajmniYozish(b.brend, b.lot, b.hajm);
    if (!b.hajm) return `${nom}: hajm olib tashlandi`;
    const tasdiq = `✅ ${nom}: hajm ${hajmMatniniYoz(b.hajm)}`;
    return b.moshinalar.length > 0 ? `${tasdiq}\n\n${await zakazHisoboti(b.brend, b.moshinalar, b.lot)}` : tasdiq;
  }
  return zakazHisoboti(b.brend, b.moshinalar, b.lot);
}

async function zakazHisoboti(brend: string, moshinalar: number[], lot: string): Promise<string> {
  const [{ kartalar, rulonlar: hammaRulonlar }, hajmlar, joriy] = await Promise.all([
    zakazKartalari(brend, moshinalar, lot),
    hajmlarniOqish(),
    joriySmena()
  ]);
  const hajm = hajmlar[hajmKaliti(brend, lot)] ?? null;
  const bugun = toshkentSana();
  const moshinaRoyxati = moshinalar.map(moshinaNomi).join(', ');
  const { kartaById, sanasi, ishlanayotgan, bosh, rulonlar, davrKartalari } = davrHisobi(kartalar, hammaRulonlar, joriy);

  const rulonSoni = rulonlar.length;
  if (rulonSoni === 0) {
    const t = [`${html(brendNomi(brend))} · Lot ${html(lot)} · ${moshinaRoyxati} bo'yicha rulon topilmadi.`];
    if (hajm) t.push('', `🎯 Hajm: ${hajmMatniniYoz(hajm)}`, `Qoldi: ${hajm.birlik === 'ta' ? `${aniqSon(hajm.miqdor)} ta` : `${aniqSon(hajm.miqdor)} kg`}`);
    return t.join('\n');
  }

  // Kartalar smena tartibida (eski -> yangi); bir smenada avval tugagan zakaz kartasi
  const smenaKaliti = (k: Karta) => smenaTartibi({ sana: k.smena.sana, smena: k.smena.smenaTuri });
  const tartibli = [...davrKartalari].sort((a, c) => smenaKaliti(a).localeCompare(smenaKaliti(c)) || Number(c.zakazTugadi) - Number(a.zakazTugadi));
  const jamiKg = rulonlar.reduce((j, r) => j + (r.kg as number), 0);
  const ishlanganKunlar = new Set(rulonlar.map(sanasi)).size;

  // Oxirgi rulon: eng oxirgi smenadagi kartaning eng katta tartib raqamli ruloni
  const oxirgiKarta = [...tartibli].reverse().find((k) => rulonlar.some((r) => r.moshinaId === k.id))!;
  const oxirgiRulon = rulonlar.filter((r) => r.moshinaId === oxirgiKarta.id).sort((a, c) => c.tartibRaqam - a.tartibRaqam)[0];
  const kunMatni = (s: string) => (s === bugun ? 'bugun' : s === sanagaKunQoshish(bugun, -1) ? 'kecha' : sanaNomi(s));
  const holat =
    ishlanayotgan.length > 0
      ? `🟢 Ishlanmoqda: ${ishlanayotgan.map(moshinaNomi).join(', ')} — oxirgi rulon ${kunMatni(oxirgiKarta.smena.sana)}${oxirgiRulon?.vaqt ? ` ${html(oxirgiRulon.vaqt)}` : ''}`
      : `⚪ Hozir ishlanmayapti — oxirgi rulon: ${kunMatni(oxirgiKarta.smena.sana)}, ${tungimi(oxirgiKarta.smena.smenaTuri) ? 'tungi' : 'kunduzgi'} (${moshinaNomi(moshinaRaqami(oxirgiKarta.raqam) as number)})`;

  // Brend, lot, IP — davrdagi eng oxirgi kartadagi to'ldirilgan qiymat
  const oxirgiQiymat = (f: 'brend' | 'talimoti' | 'ip' | 'lot') => [...tartibli].reverse().map((k) => String(k[f] ?? '').trim()).find(Boolean) ?? '';
  // Talimoti — faqat hamma kartalarda bir xil bo'lsa (bo'shlari hisobga olinmaydi; katta-kichik harf va bo'sh joy farq qilmaydi)
  const talimotilar = new Set(tartibli.map((k) => String(k.talimoti ?? '').replace(/\s+/g, ' ').trim().toLowerCase()).filter(Boolean));
  const talimoti = talimotilar.size === 1 ? oxirgiQiymat('talimoti') : '';
  const ip = oxirgiQiymat('ip');
  const sarlavha = `📦 ${html(brendNomi(oxirgiQiymat('brend') || brend))} · Lot ${html(oxirgiQiymat('lot') || lot)} · ${moshinaRoyxati}`;
  const tolalar = [talimoti ? `Talimoti: ${html(talimoti)}` : '', ip ? `IP: ${html(ip)}` : ''].filter(Boolean).join(' · ');

  // Har moshina alohida
  const moshinaQatorlari = moshinalar.map((n) => {
    const r = rulonlar.filter((x) => moshinaRaqami(kartaById.get(x.moshinaId)!.raqam) === n);
    if (r.length === 0) return `• ${moshinaNomi(n)}: rulon yo'q`;
    return `• ${moshinaNomi(n)}: ${aniqSon(r.length)} ta · ${aniqSon(r.reduce((j, x) => j + (x.kg as number), 0))} kg`;
  });

  const ortachaRulon = jamiKg / rulonSoni;
  const t = [sarlavha];
  if (tolalar) t.push(`🧵 ${tolalar}`);
  t.push(
    holat,
    '',
    `Jami: ${aniqSon(rulonSoni)} ta rulon · ${aniqSon(jamiKg)} kg`,
    ...moshinaQatorlari,
    `O'rtacha rulon: ${aniqSon(Math.round(ortachaRulon * 10) / 10)} kg`,
    `Boshlangan: ${sanaNomi(bosh!)} · ${ishlanganKunlar} kun ishlangan`
  );

  if (hajm) {
    t.push('');
    const chiqqan = hajm.birlik === 'ta' ? rulonSoni : jamiKg;
    if (chiqqan >= hajm.miqdor - 1e-9) {
      t.push(
        `🎯 Hajm: ${hajmMatniniYoz(hajm)}`,
        `✅ Bajarildi: ${hajm.birlik === 'ta' ? `${aniqSon(rulonSoni)} / ${aniqSon(hajm.miqdor)} ta` : `${aniqSon(jamiKg)} / ${aniqSon(hajm.miqdor)} kg`}`
      );
    } else {
      const foiz = Math.floor((chiqqan / hajm.miqdor) * 100 + 1e-9);
      const chiziq = '▓'.repeat(Math.floor(foiz / 10)) + '░'.repeat(10 - Math.floor(foiz / 10));
      // Qoldi: hajm birligida — aniq; ikkinchi birlikda — o'rtacha rulon og'irligi bo'yicha taxmin (≈)
      const qoldi = hajm.miqdor - chiqqan;
      const qoldiMatni =
        hajm.birlik === 'ta'
          ? `${aniqSon(qoldi)} ta · ≈${aniqSon(Math.round(qoldi * ortachaRulon))} kg`
          : `${aniqSon(qoldi)} kg · ≈${aniqSon(Math.ceil(qoldi / ortachaRulon - 1e-9))} ta`;
      // Necha kun: qolgani ÷ kuniga o'rtacha (hajm birligida, hamma moshinalar birga), yuqoriga yaxlitlanadi
      const kuniga = chiqqan / ishlanganKunlar;
      const kun = Math.max(1, Math.ceil(qoldi / kuniga - 1e-9));
      t.push(
        `🎯 Hajm: ${hajmMatniniYoz(hajm)} — ${foiz}% bajarildi`,
        chiziq,
        `Qoldi: ${qoldiMatni}`,
        `≈ ${kun} kun (taxminan ${sanaNomi(sanagaKunQoshish(bugun, kun))})`
      );
    }
  }
  return t.join('\n');
}

// --- "📦 Zakazlar" tugmasi: hozirgi smenadagi hamma zakazlar (Telegram xabarlari; uzun bo'lsa — bir necha xabar) ---
// Zakaz — brend, lot, IP va talimoti 4 tasi bir xil kartalar (moshina raqami har xil bo'lishi mumkin; biri farq qilsa — alohida qator).
// Kartalar hozirgi smenadan (yangi smenada hali karta bo'lmasa — oldingi smenadan); "zakaz tugadi" va brendi yoki loti bo'sh kartalar kirmaydi.
// Har qator: o'sha moshinalarning shu 4 ma'lumoti bir xil kartalari, oxirgi uzluksiz davr (20 kun qoidasi), kg > 0 rulonlar.
// Hajm brend + lot bo'yicha: bitta brend + lot bir necha qatorga bo'linsa — qatorlar yonma-yon, hajm ostida bir marta, ularning jami bo'yicha.
const XABAR_CHEGARASI = 4000; // Telegram: bitta xabar 4096 belgigacha
const matnKaliti = (q: unknown) => String(q ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const zakazKaliti = (k: { brend: string | null; lot: string | null; ip: string | null; talimoti: string | null }) =>
  [brendKaliti(k.brend), lotKaliti(k.lot), matnKaliti(k.ip), matnKaliti(k.talimoti)].join('|');

// Qisqa hajm qatori: foiz, qoldi, necha kun (to'liq hisobotdagi hisob bilan bir xil)
function hajmQisqa(hajm: ZakazHajmi, rulonSoni: number, jamiKg: number, ishlanganKunlar: number): string {
  const chiqqan = hajm.birlik === 'ta' ? rulonSoni : jamiKg;
  const birlik = hajm.birlik;
  if (chiqqan >= hajm.miqdor - 1e-9) return `${aniqSon(hajm.miqdor)} ${birlik} — ✅ Bajarildi: ${aniqSon(chiqqan)} ${birlik}`;
  const foiz = Math.floor((chiqqan / hajm.miqdor) * 100 + 1e-9);
  const qoldi = hajm.miqdor - chiqqan;
  const t = [`${aniqSon(hajm.miqdor)} ${birlik} — ${foiz}%`, `qoldi ${aniqSon(qoldi)} ${birlik}`];
  if (chiqqan > 0 && ishlanganKunlar > 0) t.push(`≈ ${Math.max(1, Math.ceil(qoldi / (chiqqan / ishlanganKunlar) - 1e-9))} kun`);
  return t.join(' · ');
}

export async function zakazlarRoyxati(): Promise<string[]> {
  const [joriy, hajmlar] = await Promise.all([joriySmena(), hajmlarniOqish()]);

  // Smenaning kartalari (Rulonlar bo'limidagi)
  const smenaKartalari = async (s: SmenaNuqtasi) => {
    const smenalar = await prisma.smena.findMany({
      where: { sana: s.sana },
      select: { smenaTuri: true, moshinalar: { select: { raqam: true, brend: true, lot: true, ip: true, talimoti: true, zakazTugadi: true } } }
    });
    return smenalar.filter((x) => birXilSmena({ sana: s.sana, smena: x.smenaTuri }, s)).flatMap((x) => x.moshinalar);
  };
  let manba: SmenaNuqtasi = joriy;
  let smenada = await smenaKartalari(joriy);
  if (smenada.length === 0) {
    manba = oldingiSmena(joriy.sana, joriy.smena);
    smenada = await smenaKartalari(manba);
  }

  // Zakazlar: 4 ma'lumoti bir xil kartalar bitta qator
  type Guruh = { kalit: string; namuna: (typeof smenada)[number]; moshinalar: number[]; kartalar: Karta[]; rulonlar: Rulon[] };
  const guruhlar = new Map<string, Guruh>();
  for (const k of [...smenada].sort((a, c) => (moshinaRaqami(a.raqam) ?? 0) - (moshinaRaqami(c.raqam) ?? 0))) {
    const n = moshinaRaqami(k.raqam);
    if (k.zakazTugadi || n === null || !brendKaliti(k.brend) || !lotKaliti(k.lot)) continue;
    const kalit = zakazKaliti(k);
    const g = guruhlar.get(kalit) ?? { kalit, namuna: k, moshinalar: [], kartalar: [], rulonlar: [] };
    if (!g.moshinalar.includes(n)) g.moshinalar.push(n);
    guruhlar.set(kalit, g);
  }
  if (guruhlar.size === 0) return ["Hozir ishlanayotgan zakaz yo'q."];

  // Bazadan: shu moshinalarning kartalari (har zakazning brendi va loti bo'yicha yengil ro'yxat), keyin 4 ma'lumot bo'yicha aniq
  const royxat = [...guruhlar.values()];
  const hammasi: Karta[] = await prisma.moshina.findMany({
    where: {
      AND: [
        { OR: [...new Set(royxat.flatMap((g) => g.moshinalar))].map((n) => ({ raqam: { contains: String(n) } })) },
        { OR: royxat.map((g) => kartaSharti(g.namuna.brend, g.namuna.lot)) }
      ]
    },
    select: { id: true, raqam: true, lot: true, brend: true, talimoti: true, ip: true, zakazTugadi: true, smena: { select: { sana: true, smenaTuri: true } } }
  });
  for (const k of hammasi) {
    const g = guruhlar.get(zakazKaliti(k));
    if (g && g.moshinalar.includes(moshinaRaqami(k.raqam) ?? -1)) g.kartalar.push(k);
  }
  const idlar = royxat.flatMap((g) => g.kartalar.map((k) => k.id));
  const rulonlar: Rulon[] =
    idlar.length > 0
      ? await prisma.rulon.findMany({
          where: { moshinaId: { in: idlar }, kg: { gt: 0 } },
          select: { moshinaId: true, kg: true, vaqt: true, tartibRaqam: true }
        })
      : [];
  const kartaGuruhi = new Map(royxat.flatMap((g) => g.kartalar.map((k) => [k.id, g] as const)));
  for (const r of rulonlar) kartaGuruhi.get(r.moshinaId)?.rulonlar.push(r);

  // Har qator hisobi (qo'lda so'rash bilan bir xil davr hisobi)
  const hisoblar = royxat.map((g) => {
    const d = davrHisobi(g.kartalar, g.rulonlar, joriy);
    return {
      g,
      rulonSoni: d.rulonlar.length,
      jamiKg: d.rulonlar.reduce((j, r) => j + (r.kg as number), 0),
      kunlar: new Set(d.rulonlar.map(d.sanasi))
    };
  });

  // Bir xil brend + lot qatorlari yonma-yon (hajm ular uchun bitta); tartib — eng kichik moshina raqami bo'yicha
  const klasterlar = new Map<string, typeof hisoblar>();
  for (const h of hisoblar) {
    const k = hajmKaliti(h.g.namuna.brend ?? '', h.g.namuna.lot ?? '');
    klasterlar.set(k, [...(klasterlar.get(k) ?? []), h]);
  }
  const tartibli = [...klasterlar.entries()].sort((a, c) => a[1][0].g.moshinalar[0] - c[1][0].g.moshinalar[0]);

  let tr = 0;
  const bloklar = tartibli.map(([kalit, qismlar]) => {
    const t: string[] = [];
    for (const h of qismlar) {
      const k = h.g.namuna;
      t.push(`${++tr}) ${html(brendNomi(k.brend))} · Lot ${html(String(k.lot ?? '').trim())} · ${h.g.moshinalar.map(moshinaNomi).join(', ')}`);
      const talimoti = String(k.talimoti ?? '').replace(/\s+/g, ' ').trim();
      const ip = String(k.ip ?? '').replace(/\s+/g, ' ').trim();
      const tolalar = [talimoti ? `Talimoti: ${html(talimoti)}` : '', ip ? `IP: ${html(ip)}` : ''].filter(Boolean).join(' · ');
      if (tolalar) t.push(`   🧵 ${tolalar}`);
      t.push(h.rulonSoni > 0 ? `   ${aniqSon(h.rulonSoni)} ta · ${aniqSon(h.jamiKg)} kg` : "   Hali rulon yo'q");
    }
    const hajm = hajmlar[kalit];
    if (hajm) {
      const soni = qismlar.reduce((j, h) => j + h.rulonSoni, 0);
      const kg = qismlar.reduce((j, h) => j + h.jamiKg, 0);
      const kunlar = new Set(qismlar.flatMap((h) => [...h.kunlar])).size;
      const nom = qismlar.length > 1 ? `${html(brendNomi(qismlar[0].g.namuna.brend))} · Lot ${html(String(qismlar[0].g.namuna.lot ?? '').trim())}: ` : '';
      t.push(`   🎯 ${nom}${hajmQisqa(hajm, soni, kg, kunlar)}`);
    }
    return t.join('\n');
  });

  const moshinaSoni = new Set(royxat.flatMap((g) => g.moshinalar)).size;
  const sarlavha = `📦 Zakazlar — ${sanaNomi(manba.sana)}, ${tungimi(manba.smena) ? 'tungi' : 'kunduzgi'} smena\n${royxat.length} ta zakaz · ${moshinaSoni} ta moshina`;

  // Telegram chegarasi: qatorlar (va ularning hajmi) o'rtasidan bo'linmaydi
  const xabarlar: string[] = [];
  let xabar = sarlavha;
  for (const b of bloklar) {
    if (xabar.length + 2 + b.length > XABAR_CHEGARASI) {
      xabarlar.push(xabar);
      xabar = b;
    } else xabar += `\n\n${b}`;
  }
  xabarlar.push(xabar);
  return xabarlar;
}
