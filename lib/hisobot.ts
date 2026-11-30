// ============================================================
// SMENA HISOBOTI -> TELEGRAM KANAL (PDF)
// Faqat serverda ishlatiladi.
// Qoidalar:
//  - bo'sh smena (birorta rulon kiritilmagan) yuborilmaydi;
//  - bir smena bir marta yuboriladi; keyin ma'lumoti o'zgarsa "Yangilangan" bo'lib qayta yuboriladi;
//  - bir vaqtda ikki so'rov kelsa ham faqat bittasi yuboradi;
//  - tugagan smena hisoboti smena almashgandan 3 SOAT KEYIN yuboriladi (shu vaqt ichidagi tuzatishlar ham kirsin).
// ============================================================

import { createHash } from 'crypto';
import prisma from '@/lib/prisma';
import { moshinaNomi, moshinaRaqami } from '@/lib/moshina';
import { PdfSahifa, pdfYasash, qisqartirish, pdfMatn } from '@/lib/pdf';
import { toshkentVaqtMatni } from '@/lib/sana';
import { birXilSmena, oldingiSmena, smenaNomi, smenaQisqa, smenaTartibi, tungimi, type SmenaNuqtasi } from '@/lib/smena';
import { joriySmenaYozuvi } from '@/lib/joriySmena';
import { moshinaBraklari } from '@/lib/braklar';
import { oyBrakMeyyori } from '@/lib/braklarServer';

export const HISOBOT_PREFIKSI = 'zavod_hisobot_'; // har smena uchun: zavod_hisobot_2026-11-21_DEN
export const HISOBOT_KECHIKISHI_MS = 3 * 60 * 60 * 1000; // smena almashgandan keyin 3 soat kutiladi
// "Yuborilmoqda" belgisi shuncha vaqtdan eski bo'lsa — yuborish o'rtasida uzilib qolgan, qayta urinish mumkin
export const BAND_MUDDATI_MS = 5 * 60 * 1000;

type Qator = { moshina: string; brend: string; operator: string; lux: number; igna: number; rulon: number; kg: number; tartib: number; kalit: string };
export type HisobotNatijasi =
  | { holat: 'yuborildi'; yangilangan: boolean }
  | { holat: 'bosh' | 'takror' | 'band' | 'topilmadi' | 'sozlanmagan' | 'kutilmoqda' }
  | { holat: 'xato'; sabab: string };

const sanaKorinishi = (s: string) => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
const kgFormat = (n: number) => {
  const [butun, kasr] = (Math.round(n * 10) / 10).toFixed(1).split('.');
  return `${butun.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${kasr === '0' ? '' : '.' + kasr}`;
};
const sonFormat = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
// Brak (metr): bo'lmasa "-"
const brakFormat = (n: number) => (n > 0 ? kgFormat(n) : '-');

export async function botTokeni(): Promise<string> {
  if (process.env.TELEGRAM_BOT_TOKEN) return process.env.TELEGRAM_BOT_TOKEN.trim();
  const y = await prisma.tizimXotira.findUnique({ where: { kalit: 'zavod_telegram_bot_token' } });
  const q = y?.qiymat;
  return typeof q === 'string' ? q.replace(/^"|"$/g, '').trim() : '';
}

// Noyob moshinalar soni (bir moshina bir necha zakazda ishlagan bo'lsa ham bitta)
const moshinalarSoni = (qatorlar: Qator[]) => new Set(qatorlar.map((q) => q.kalit)).size;

// Bazadan smenani o'qib, jadval qatorlariga aylantirish
async function smenaQatorlari(sana: string, smenaTuri: string) {
  const smena = await prisma.smena.findFirst({
    where: { sana, smenaTuri },
    include: { moshinalar: { include: { rulonlar: true } } }
  });
  if (!smena) return null;
  // Brak — Braklar sahifasidagidek: shu oyning kechirim me'yori bilan (me'yordan kami sanalmaydi)
  const meyyor = await oyBrakMeyyori(sana.slice(0, 7));

  const royxat = smena.moshinalar
    .map((m, i) => {
      const toldirilgan = m.rulonlar.filter((r) => typeof r.kg === 'number' && r.kg > 0);
      const n = moshinaRaqami(m.raqam);
      const brak = moshinaBraklari(m.rulonlar.map((r) => ({ nuqsonlar: { 'Igna siniq': r.ignaSiniq, 'Lyc xato': r.lycXato } })), meyyor);
      return {
        nomi: n ? moshinaNomi(n) : m.raqam?.trim() || `#${i + 1}`,
        lot: (m.lot || '').trim(),
        brend: (m.brend || '').trim(),
        operator: (m.operator || '').trim() || '-',
        lux: brak.lux,
        igna: brak.igna,
        rulon: toldirilgan.length,
        kg: toldirilgan.reduce((j, r) => j + (r.kg as number), 0),
        tartib: n ?? 100000 + i,
        // Bir moshinada smena ichida zakaz almashgan bo'lsa: avval tugagan zakaz, keyin yangisi
        zakaz: m.zakazTugadi ? 0 : 1,
        joy: m.tartib,
        kalit: n ? `n${n}` : `i${i}`
      };
    })
    // Kg yozilgan rulon yoki brak bor moshinalar (kg hali yozilmagan rulondagi brak ham tushib qolmasin)
    .filter((q) => q.rulon > 0 || q.lux > 0 || q.igna > 0)
    .sort((a, b) => a.tartib - b.tartib || a.zakaz - b.zakaz || a.joy - b.joy);

  // Bir moshina bir necha zakazda ishlagan bo'lsa — qatorlar lot bilan ajratiladi: "MK-8 (L-212)"
  const soni = new Map<string, number>();
  royxat.forEach((q) => soni.set(q.kalit, (soni.get(q.kalit) || 0) + 1));
  const tartibi = new Map<string, number>();
  const qatorlar: Qator[] = royxat.map((q) => {
    const z = (tartibi.get(q.kalit) || 0) + 1;
    tartibi.set(q.kalit, z);
    return {
      moshina: (soni.get(q.kalit) || 0) > 1 ? `${q.nomi} (${q.lot || `${z}-zakaz`})` : q.nomi,
      brend: q.brend,
      operator: q.operator,
      lux: q.lux,
      igna: q.igna,
      rulon: q.rulon,
      kg: q.kg,
      tartib: q.tartib,
      kalit: q.kalit
    };
  });

  return { master: (smena.master || '').trim(), kontrolchi: (smena.kontrolchi || '').trim(), qatorlar };
}

export function pdfChizish(o: { sana: string; smena: string; master: string; qatorlar: Qator[]; yangilangan: boolean }): Uint8Array {
  const CHAP = 40;
  const ONG = 555;
  const USTUN = { moshina: CHAP + 10, brend: 122, operator: 200, lux: 378, igna: 428, rulon: 482, kg: ONG - 10 };
  const QATOR = 18; // 35 ta moshina bitta A4 sahifaga sig'adi
  const jami = (k: 'lux' | 'igna' | 'rulon' | 'kg') => o.qatorlar.reduce((j, q) => j + q[k], 0);

  const sahifalar: PdfSahifa[] = [];
  let s = new PdfSahifa();
  let y = 0;

  const sarlavha = (davomi: boolean) => {
    s.tortburchak(0, 0, PdfSahifa.KENGLIK, 6, [0.31, 0.27, 0.9]);
    s.matn(CHAP, 50, 'Zavod CRM - Smena hisoboti', { olcham: 17, qalin: true });
    if (o.yangilangan) s.matn(ONG, 50, 'YANGILANGAN', { olcham: 10, qalin: true, rang: [0.85, 0.45, 0.05], ong: true });
    const smenaNomi = tungimi(o.smena) ? 'NOCH (Tungi)' : 'DEN (Kunduzgi)';
    s.matn(CHAP, 72, `Sana: ${sanaKorinishi(o.sana)}     Smena: ${smenaNomi}${o.master ? `     Master: ${o.master}` : ''}${davomi ? '     (davomi)' : ''}`, {
      olcham: 10.5,
      rang: [0.3, 0.33, 0.4]
    });
    // Jadval sarlavhasi
    s.tortburchak(CHAP, 92, ONG - CHAP, 22, [0.94, 0.95, 0.97]);
    const r: [number, number, number] = [0.35, 0.38, 0.45];
    s.matn(USTUN.moshina, 107, 'Moshina', { olcham: 9.5, qalin: true, rang: r });
    s.matn(USTUN.brend, 107, 'Brend', { olcham: 9.5, qalin: true, rang: r });
    s.matn(USTUN.operator, 107, 'Operator', { olcham: 9.5, qalin: true, rang: r });
    s.matn(USTUN.lux, 107, 'Lux xato, m', { olcham: 9.5, qalin: true, rang: r, ong: true });
    s.matn(USTUN.igna, 107, 'Igna, m', { olcham: 9.5, qalin: true, rang: r, ong: true });
    s.matn(USTUN.rulon, 107, 'Rulonlar', { olcham: 9.5, qalin: true, rang: r, ong: true });
    s.matn(USTUN.kg, 107, 'KG', { olcham: 9.5, qalin: true, rang: r, ong: true });
    y = 114;
  };

  sarlavha(false);
  o.qatorlar.forEach((q, i) => {
    if (y + QATOR > 786) {
      sahifalar.push(s);
      s = new PdfSahifa();
      sarlavha(true);
    }
    if (i % 2 === 1) s.tortburchak(CHAP, y, ONG - CHAP, QATOR, [0.985, 0.987, 0.992]);
    const asos = y + 12.8;
    s.matn(USTUN.moshina, asos, qisqartirish(pdfMatn(q.moshina), 10, USTUN.brend - USTUN.moshina - 6, true), { olcham: 10, qalin: true });
    s.matn(USTUN.brend, asos, qisqartirish(pdfMatn(q.brend || '-'), 10, USTUN.operator - USTUN.brend - 8), { olcham: 10 });
    s.matn(USTUN.operator, asos, qisqartirish(pdfMatn(q.operator), 10, USTUN.lux - 58 - USTUN.operator), { olcham: 10 });
    s.matn(USTUN.lux, asos, brakFormat(q.lux), { olcham: 10, ong: true });
    s.matn(USTUN.igna, asos, brakFormat(q.igna), { olcham: 10, ong: true });
    s.matn(USTUN.rulon, asos, sonFormat(q.rulon), { olcham: 10, ong: true });
    s.matn(USTUN.kg, asos, kgFormat(q.kg), { olcham: 10, ong: true });
    y += QATOR;
    s.chiziq(CHAP, y, ONG);
  });

  // JAMI
  if (y + 30 > 790) {
    sahifalar.push(s);
    s = new PdfSahifa();
    sarlavha(true);
  }
  s.tortburchak(CHAP, y + 2, ONG - CHAP, 24, [0.93, 0.92, 1]);
  s.matn(USTUN.moshina, y + 18, 'JAMI', { olcham: 10.5, qalin: true });
  s.matn(USTUN.brend, y + 18, `${moshinalarSoni(o.qatorlar)} ta moshina`, { olcham: 9.5, rang: [0.35, 0.38, 0.45] });
  s.matn(USTUN.lux, y + 18, brakFormat(jami('lux')), { olcham: 10.5, qalin: true, ong: true });
  s.matn(USTUN.igna, y + 18, brakFormat(jami('igna')), { olcham: 10.5, qalin: true, ong: true });
  s.matn(USTUN.rulon, y + 18, sonFormat(jami('rulon')), { olcham: 10.5, qalin: true, ong: true });
  s.matn(USTUN.kg, y + 18, kgFormat(jami('kg')), { olcham: 10.5, qalin: true, ong: true });

  sahifalar.push(s);
  const vaqt = toshkentVaqtMatni();
  sahifalar.forEach((p, i) => {
    p.matn(CHAP, 815, `Yaratildi: ${vaqt.slice(8, 10)}.${vaqt.slice(5, 7)}.${vaqt.slice(0, 4)} ${vaqt.slice(11)}`, { olcham: 8.5, rang: [0.55, 0.58, 0.63] });
    if (sahifalar.length > 1) p.matn(ONG, 815, `${i + 1} / ${sahifalar.length}`, { olcham: 8.5, rang: [0.55, 0.58, 0.63], ong: true });
  });
  return pdfYasash(sahifalar);
}

// PDF yuborish. Qaytaradi: Telegramdagi xabar raqami (keyin shu xabar ichida faylni almashtirish uchun)
export async function telegramgaYuborish(token: string, chatId: string, pdf: Uint8Array, faylNomi: string, izoh: string): Promise<number | null> {
  const forma = new FormData();
  forma.append('chat_id', chatId);
  forma.append('caption', izoh);
  forma.append('parse_mode', 'HTML');
  forma.append('document', new Blob([pdf as BlobPart], { type: 'application/pdf' }), faylNomi);
  const javob = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: forma });
  if (!javob.ok) throw new Error(`Telegram: ${javob.status} ${(await javob.text().catch(() => '')).slice(0, 200)}`);
  const d = await javob.json().catch(() => null);
  return typeof d?.result?.message_id === 'number' ? d.result.message_id : null;
}

// Kanaldagi mavjud xabar ichida PDF'ni almashtirish (yangi xabar chiqmaydi, hech kimga bildirishnoma bormaydi).
// Bot o'z xabarini vaqt chegarasisiz tahrirlay oladi. Xabar kanaldan o'chirilgan bo'lsa — 'topilmadi'.
export async function telegramFayliniAlmashtirish(
  token: string,
  chatId: string,
  xabarId: number,
  pdf: Uint8Array,
  faylNomi: string,
  izoh: string
): Promise<'almashtirildi' | 'topilmadi'> {
  const forma = new FormData();
  forma.append('chat_id', chatId);
  forma.append('message_id', String(xabarId));
  forma.append('media', JSON.stringify({ type: 'document', media: 'attach://fayl', caption: izoh, parse_mode: 'HTML' }));
  forma.append('fayl', new Blob([pdf as BlobPart], { type: 'application/pdf' }), faylNomi);
  const javob = await fetch(`https://api.telegram.org/bot${token}/editMessageMedia`, { method: 'POST', body: forma });
  if (javob.ok) return 'almashtirildi';
  const matn = await javob.text().catch(() => '');
  if (javob.status === 400 && /not modified/i.test(matn)) return 'almashtirildi';
  if (javob.status === 400 && /not found|can't be edited|MESSAGE_ID_INVALID/i.test(matn)) return 'topilmadi';
  throw new Error(`Telegram: ${javob.status} ${matn.slice(0, 200)}`);
}

// Smena hisoboti yozuvi (zavod_hisobot_<sana>_<DEN|NOCH>)
type HisobotYozuvi = { iz?: string; holat?: string; vaqt?: string; xabarId?: number; oldingi?: HisobotYozuvi | null };

// Smena hisobotini yuborish vaqti keldimi:
//  - hali tugamagan (joriy yoki keyingi) smena — yo'q;
//  - hozirgina tugagan smena — almashganiga 3 soat bo'lgan bo'lsa;
//  - undan eski smenalar — ha.
async function yuborishVaqtimi(sana: string, smenaTuri: string): Promise<boolean> {
  const { joriy, updatedAt } = await joriySmenaYozuvi();
  const s = { sana, smena: smenaNomi(smenaTuri) };
  if (smenaTartibi(s) >= smenaTartibi(joriy)) return false;
  if (birXilSmena(s, oldingiSmena(joriy.sana, joriy.smena))) return Date.now() - updatedAt.getTime() >= HISOBOT_KECHIKISHI_MS;
  return true;
}

// Asosiy funksiya: smena hisobotini (kerak bo'lsa) kanalga yuborish
export async function smenaHisobotiniYuborish(sana: string, smenaTuri: string): Promise<HisobotNatijasi> {
  const chatId = (process.env.TELEGRAM_HISOBOT_CHAT_ID || '').trim();
  const token = await botTokeni();
  if (!chatId || !token) return { holat: 'sozlanmagan' };
  if (!(await yuborishVaqtimi(sana, smenaTuri))) return { holat: 'kutilmoqda' };

  const malumot = await smenaQatorlari(sana, smenaTuri);
  if (!malumot) return { holat: 'topilmadi' };
  if (malumot.qatorlar.length === 0) return { holat: 'bosh' };

  // O'zgarish izi: PDF'dagi hamma raqam va yozuvlar (brend, brak, rulon, kg). Kech yozilgan brak yoki kg — iz o'zgaradi.
  const izOl = (qiymat: unknown) => createHash('sha256').update(JSON.stringify(qiymat)).digest('hex').slice(0, 24);
  const iz = `v2:${izOl({ master: malumot.master, qatorlar: malumot.qatorlar.map(({ moshina, brend, operator, lux, igna, rulon, kg, tartib }) => ({ moshina, brend, operator, lux, igna, rulon, kg, tartib })) })}`;
  // Eski ko'rinishdagi iz (braklar qo'shilishidan oldin yuborilganlar uchun): faqat ko'rinish o'zgargani uchun qayta yuborilmasin
  const izEski = izOl({
    master: malumot.master,
    qatorlar: malumot.qatorlar.filter((q) => q.rulon > 0).map(({ moshina, operator, rulon, kg, tartib }) => ({ moshina, operator, rulon, kg, tartib }))
  });
  const kalit = `${HISOBOT_PREFIKSI}${sana}_${smenaQisqa(smenaTuri)}`;
  const mavjud = await prisma.tizimXotira.findUnique({ where: { kalit } });
  const yozuv = (mavjud?.qiymat ?? null) as HisobotYozuvi | null;
  // Boshqa so'rov hozir yuboryapti — kutamiz. Eskirgan "yuborilmoqda" (yuborish o'rtasida uzilib qolgan) — undan oldingi holat haqiqiy
  const bandMi = yozuv?.holat === 'yuborilmoqda';
  if (bandMi && mavjud && Date.now() - mavjud.updatedAt.getTime() < BAND_MUDDATI_MS) return { holat: 'band' };
  const eski = bandMi ? (yozuv?.oldingi ?? null) : yozuv;
  // Bir marta yuborilgan, raqamlar o'zgarmagan — qayta yuborilmaydi
  if (eski?.holat === 'yuborildi' && eski.iz === iz) return { holat: 'takror' };
  // Xabar raqami saqlanmagan eski yozuv (almashtirib bo'lmaydi): raqamlari o'zgarmagan bo'lsa — yangi PDF yubormaymiz
  if (eski?.holat === 'yuborildi' && typeof eski.xabarId !== 'number' && eski.iz === izEski) return { holat: 'takror' };

  // Navbatni "band qilish": bir vaqtda kelgan ikkinchi so'rov yubormaydi
  const bandQiymat: HisobotYozuvi = { iz, holat: 'yuborilmoqda', vaqt: toshkentVaqtMatni(), oldingi: eski };
  try {
    if (!mavjud) {
      await prisma.tizimXotira.create({ data: { kalit, qiymat: bandQiymat } });
    } else {
      const r = await prisma.tizimXotira.updateMany({ where: { kalit, updatedAt: mavjud.updatedAt }, data: { qiymat: bandQiymat, updatedAt: new Date() } });
      if (r.count === 0) return { holat: 'band' };
    }
  } catch {
    return { holat: 'band' }; // boshqa so'rov allaqachon yaratib bo'lgan
  }

  // Avval yuborilgan, raqamlar tuzatilgan (ko'pincha keyin yozilgan brak yoki kg):
  //  - xabar raqami bor — kanaldagi o'sha xabar ichida PDF almashtiriladi (yangi xabar chiqmaydi, belgisiz);
  //  - xabar raqami yo'q (bu o'zgarishdan oldin yuborilganlar) — avvalgidek "Yangilangan" belgili yangi PDF.
  const almashtirish = eski?.holat === 'yuborildi' && typeof eski.xabarId === 'number';
  const yangilangan = eski?.holat === 'yuborildi' && !almashtirish;
  try {
    const pdf = pdfChizish({ sana, smena: smenaTuri, master: malumot.master, qatorlar: malumot.qatorlar, yangilangan });
    const qisqa = smenaQisqa(smenaTuri);
    const jamiKg = malumot.qatorlar.reduce((j, q) => j + q.kg, 0);
    const jamiRulon = malumot.qatorlar.reduce((j, q) => j + q.rulon, 0);
    const izoh =
      `${qisqa === 'DEN' ? '☀️' : '🌙'} <b>${sanaKorinishi(sana)} · ${qisqa}</b>\n` +
      `${kgFormat(jamiKg)} kg · ${sonFormat(jamiRulon)} rulon · ${moshinalarSoni(malumot.qatorlar)} moshina` +
      (malumot.master ? `\nMaster: ${malumot.master.replace(/[<>&]/g, '')}` : '') +
      (malumot.kontrolchi ? `\nKontrolchi: ${malumot.kontrolchi.replace(/[<>&]/g, '')}` : '') +
      (yangilangan ? '\n🔄 Yangilangan' : '');
    const faylNomi = `${sanaKorinishi(sana)} ${qisqa}${yangilangan ? ' (yangilangan)' : ''}.pdf`;
    let xabarId: number | null = null;
    if (almashtirish && eski?.xabarId && (await telegramFayliniAlmashtirish(token, chatId, eski.xabarId, pdf, faylNomi, izoh)) === 'almashtirildi') {
      xabarId = eski.xabarId;
    } else {
      // Birinchi marta, yoki asl xabar kanaldan o'chirilgan bo'lsa — yangi xabar
      xabarId = await telegramgaYuborish(token, chatId, pdf, faylNomi, izoh);
    }
    const yuborildi: HisobotYozuvi = { iz, holat: 'yuborildi', vaqt: toshkentVaqtMatni() };
    if (xabarId !== null) yuborildi.xabarId = xabarId;
    await prisma.tizimXotira.update({ where: { kalit }, data: { qiymat: yuborildi } });
    return { holat: 'yuborildi', yangilangan: almashtirish || yangilangan };
  } catch (e) {
    // Yuborilmadi: keyingi urinishda qayta yuborilishi uchun belgini qaytaramiz
    try {
      if (eski) await prisma.tizimXotira.update({ where: { kalit }, data: { qiymat: eski } });
      else await prisma.tizimXotira.delete({ where: { kalit } });
    } catch {}
    return { holat: 'xato', sabab: e instanceof Error ? e.message : String(e) };
  }
}

// Tugagan smena hisobotini birinchi marta yuborish — smena almashganidan 3 soat o'tgach.
// Chaqiruvchilar: tashqi budilnik (/api/hisobot/tekshir, har 15 daqiqada) va Rulonlar sahifasi (/api/smena/joriy).
// Ikkalasi bir vaqtda chaqirsa ham PDF ikki marta ketmaydi (smenaHisobotiniYuborish ichida "band qilish" qulfi bor).
// Keyingi tuzatishlar bu yerda emas — kunlik 08:00 tekshiruvda kanaldagi xabar ichida almashtiriladi.
export type KechiktirilganNatija = HisobotNatijasi | { holat: 'erta' | 'oldin_yuborilgan' };
export async function kechiktirilganHisobotniYuborish(joriy: SmenaNuqtasi, updatedAt: Date): Promise<KechiktirilganNatija> {
  if (Date.now() - updatedAt.getTime() < HISOBOT_KECHIKISHI_MS) return { holat: 'erta' };
  const t = oldingiSmena(joriy.sana, joriy.smena);
  const belgi = await prisma.tizimXotira.findUnique({ where: { kalit: `${HISOBOT_PREFIKSI}${t.sana}_${smenaQisqa(t.smena)}` } });
  if (belgi) {
    // Allaqachon yuborilgan yoki hozir yuborilmoqda. Faqat eskirgan "yuborilmoqda" (uzilib qolgan) bo'lsa — qayta urinamiz
    const q = belgi.qiymat as HisobotYozuvi | null;
    const eskirganBand = q?.holat === 'yuborilmoqda' && Date.now() - belgi.updatedAt.getTime() >= BAND_MUDDATI_MS;
    if (!eskirganBand) return { holat: 'oldin_yuborilgan' };
  }
  return smenaHisobotiniYuborish(t.sana, t.smena);
}
