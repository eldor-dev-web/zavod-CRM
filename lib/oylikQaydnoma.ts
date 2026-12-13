// ============================================================
// OYLIK TO'LOV QAYDNOMASI — adminning (boshqaruvchi) shaxsiy Telegramiga PDF
// Har oyning 6-sanasi ertalab (oy qulflangandan keyin) o'tgan oy uchun bir marta yuboriladi.
// Raqamlar Telegram botdagi hisob bilan bir xil (lib/oylikServer.ts + ishchiOyligi).
// Rulon kanaliga HECH QACHON yuborilmaydi.
// ============================================================
import prisma from '@/lib/prisma';
import { aniqSon, ishchiOyligi, pulFormat, son, type OylikNatija } from '@/lib/hisob';
import { oldingiOy, toshkentVaqtMatni } from '@/lib/sana';
import { oyYopilganmi } from '@/lib/oyQulfi';
import { PdfSahifa, pdfYasash, pdfMatn, qisqartirish } from '@/lib/pdf';
import { BAND_MUDDATI_MS, botTokeni, telegramgaYuborish } from '@/lib/hisobot';
import { oyIshchilari, oylikManbalari } from '@/lib/oylikServer';

// Faqat server uchun kalitlar (/api/xotira ularni qurilmalarga bermaydi va yozdirmaydi)
// Qabul qiluvchi — admin. Kalit nomi eski ("boshliq") qoldirildi: mavjud ulanish saqlanadi.
export const BOSHLIQ_KALITI = 'zavod_oylik_boshliq';
export const YUBORILDI_PREFIKSI = 'zavod_oylik_yuborildi_'; // zavod_oylik_yuborildi_2026-12
// Birinchi avtomatik qaydnoma: dekabr 2026 (noyabrdagi sinov ma'lumotlari yuborilmaydi)
export const OYLIK_BOSHLANISH_OYI = '2026-12';
// Qaydnoma shu soatdan oldin ketmaydi (Toshkent vaqti) — budilnik tez-tez ishlasa ham yarim tunda ketib qolmaydi
const YUBORISH_SOATI = 8;

// --- ADMIN (qaydnomani oluvchi) ---
export type Boshliq = { telefon: string; chatId?: number | string; ulanganVaqt?: string };

// Telefon raqamning oxirgi 9 ta raqami (+998 90 123 45 67 -> 901234567)
export const telefonniTozalash = (tel: unknown) => String(tel ?? '').replace(/\D/g, '').slice(-9);

export async function boshliqniOqish(): Promise<Boshliq> {
  const qator = await prisma.tizimXotira.findUnique({ where: { kalit: BOSHLIQ_KALITI } });
  const v = qator?.qiymat as Record<string, unknown> | null | undefined;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { telefon: '' };
  const b: Boshliq = { telefon: typeof v.telefon === 'string' ? v.telefon : '' };
  if (typeof v.chatId === 'number' || (typeof v.chatId === 'string' && v.chatId)) b.chatId = v.chatId;
  if (typeof v.ulanganVaqt === 'string') b.ulanganVaqt = v.ulanganVaqt;
  return b;
}

async function boshliqniYozish(b: Boshliq) {
  const qiymat: Record<string, string | number> = { telefon: b.telefon };
  if (b.chatId !== undefined) qiymat.chatId = b.chatId;
  if (b.ulanganVaqt) qiymat.ulanganVaqt = b.ulanganVaqt;
  await prisma.tizimXotira.upsert({ where: { kalit: BOSHLIQ_KALITI }, update: { qiymat }, create: { kalit: BOSHLIQ_KALITI, qiymat } });
}

export const boshliqUlanganmi = (b: Boshliq) => b.telefon.length === 9 && b.chatId !== undefined;

// Bu chat raqami Sozlamalardagi admin raqami bilan tasdiqlangan admin chatimi (bot admin tugmalari uchun)
export async function adminChatimi(chatId: number | string): Promise<boolean> {
  const b = await boshliqniOqish();
  return boshliqUlanganmi(b) && String(b.chatId) === String(chatId);
}

// Sozlamalar: admin telefonini saqlash. Raqam o'zgarsa eski ulanish bekor bo'ladi (yangi odam qaytadan ulanadi).
export async function boshliqTelefoniniSaqlash(telefon: string): Promise<Boshliq> {
  const eski = await boshliqniOqish();
  const yangi: Boshliq = telefon === eski.telefon ? eski : { telefon };
  await boshliqniYozish(yangi);
  return yangi;
}

// Sozlamalar → "Uzish": Telegram ulanishi bekor qilinadi (raqam qoladi, keyin qaytadan ulash mumkin)
export async function boshliqniUzish(): Promise<Boshliq> {
  const b = await boshliqniOqish();
  const yangi: Boshliq = { telefon: b.telefon };
  await boshliqniYozish(yangi);
  return yangi;
}

// Bot: kimdir O'Z raqamini yubordi. Raqam Sozlamalardagi admin raqamiga mos bo'lsa — chatni eslab qolamiz.
export async function boshliqniUlash(tozaTel: string, chatId: number | string): Promise<boolean> {
  const b = await boshliqniOqish();
  if (b.telefon.length !== 9 || b.telefon !== tozaTel) return false;
  await boshliqniYozish({ telefon: b.telefon, chatId, ulanganVaqt: new Date().toISOString() });
  return true;
}

// Botning @nomi (Sozlamalardagi "Telegramda ochish" havolasi uchun: t.me/<nomi>?start=admin)
let botNomiKeshi: string | null = null;
export async function botNomi(): Promise<string> {
  if (botNomiKeshi) return botNomiKeshi;
  const token = await botTokeni();
  if (!token) return '';
  try {
    const javob = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(5000) });
    const d = await javob.json();
    const nom = typeof d?.result?.username === 'string' ? d.result.username : '';
    if (nom) botNomiKeshi = nom;
    return nom;
  } catch {
    return '';
  }
}

// --- HISOB ---
const OY_NOMLARI = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const oyNomi = (oy: string) => OY_NOMLARI[Number(oy.slice(5, 7)) - 1] || oy;
export const oyToliqNomi = (oy: string) => `${oyNomi(oy)} ${oy.slice(0, 4)}`; // "Dekabr 2026"

export type QaydnomaQatori = {
  ism: string;
  lavozim: string;
  kun: number;
  moshina: number | null; // faqat operatorlarda
  hisoblangan: number;
  brak: number; // brak jarimasi, so'm
  avans: number;
  premiya: number; // Premiya daftaridan (oylikka qo'shiladi)
  sof: number; // qo'lga tegadi — kassadan beriladigan pul (qarzdorga 0)
  qarz: number; // avans va brak jarimasi ishlagan pulidan ko'p bo'lsa — farqi (keyingi oyga o'z-o'zidan o'tmaydi)
  lavozimTopilmadi: boolean; // lavozimi sozlamalarda yo'q — o'sha kunlar 0 so'm (qizil)
  izoh: string | null; // qator ostidagi hisob izohi: oy ichida lavozim o'zgargan yoki lavozimi sozlamalarda yo'q
};

export type QaydnomaJamlari = {
  ishchilar: number;
  kun: number;
  moshina: number;
  hisoblangan: number;
  brak: number;
  avans: number;
  premiya: number;
  sof: number; // kassadan haqiqatda beriladigan pul (qarzdorlar 0 deb olinadi)
  qarz: number; // qarzdorlarning jami qarzi
  qarzdorlar: number;
  igna: number; // igna brak, metr
  lux: number; // lux brak, metr
};

// Qator ostidagi izoh (PDF shrifti faqat lotin: tire va "x" bilan).
// Oy ichida lavozim o'zgargan: "1-14: 10 kun x 175 000 (Operator) + 3 moshina x 20 000 = 1 810 000  |  15-31: 12 kun x 300 000 (mexaynik) = 3 600 000"
export function hisobIzohi(o: OylikNatija, moshinaNarxi: number): string | null {
  if (o.qismlar.length > 1) {
    return o.qismlar
      .map((q) => {
        let t = `${q.dan}-${q.gacha}: ${q.kun} kun x ${pulFormat(q.stavka)} (${q.lavozim || '-'}${q.topildi ? '' : ", sozlamalarda yo'q"})`;
        if (q.operator && q.moshina > 0) t += ` + ${q.moshina} moshina x ${pulFormat(moshinaNarxi)}`;
        return `${t} = ${pulFormat(q.asosiy + q.qoshimcha)}`;
      })
      .join('  |  ');
  }
  if (!o.lavozimTopilmadi) return null;
  return o.lavozim
    ? `Lavozim "${o.lavozim}" sozlamalarda yo'q - ${o.jamiKun} kun 0 so'mdan hisoblandi`
    : `Lavozim tanlanmagan - ${o.jamiKun} kun 0 so'mdan hisoblandi`;
}

export async function qaydnomaMalumoti(oy: string): Promise<{ qatorlar: QaydnomaQatori[]; jami: QaydnomaJamlari }> {
  const [ishchilar, manbalar] = await Promise.all([oyIshchilari(oy), oylikManbalari(oy)]);
  const qatorlar: QaydnomaQatori[] = [];
  const jami: QaydnomaJamlari = { ishchilar: 0, kun: 0, moshina: 0, hisoblangan: 0, brak: 0, avans: 0, premiya: 0, sof: 0, qarz: 0, qarzdorlar: 0, igna: 0, lux: 0 };

  for (const ishchi of ishchilar) {
    const o = ishchiOyligi(ishchi, oy, manbalar);
    // Ishlagan kuni ham, puli ham, avansi ham, premiyasi ham, brak jarimasi ham yo'q ishchi ro'yxatga kirmaydi.
    // Kun ishlagan, lekin lavozimi sozlamalarda yo'q (0 so'm) ishchi KIRADI — qizil bilan, ko'rinib tursin.
    if (o.jamiKun === 0 && o.hisoblangan === 0 && o.avans === 0 && o.premiya === 0 && o.brakJarima === 0) continue;
    qatorlar.push({
      ism: String(ishchi.ism ?? '').trim(),
      lavozim: o.lavozim || 'Xodim',
      kun: o.jamiKun,
      // Faqat operator kunlaridagi (hisoblangan) moshina
      moshina: o.operator ? o.hisobMoshina : null,
      hisoblangan: o.hisoblangan,
      brak: o.brakJarima,
      avans: o.avans,
      premiya: o.premiya,
      // Qo'lga tegadi minus bo'lsa — xodimga pul berilmaydi (0), farqi qarz bo'lib alohida ko'rsatiladi
      sof: Math.max(0, o.sof),
      qarz: o.sof < 0 ? -o.sof : 0,
      lavozimTopilmadi: o.lavozimTopilmadi,
      izoh: hisobIzohi(o, son(manbalar.operatorQoshimcha))
    });
    jami.kun += o.jamiKun;
    jami.moshina += o.hisobMoshina;
    jami.hisoblangan += o.hisoblangan;
    jami.brak += o.brakJarima;
    jami.avans += o.avans;
    jami.premiya += o.premiya;
    // "Qo'lga beriladi" — kassadan haqiqatda chiqadigan pul: minus summa boshqalarnikidan ayrilmaydi
    jami.sof += Math.max(0, o.sof);
    if (o.sof < 0) {
      jami.qarz += -o.sof;
      jami.qarzdorlar += 1;
    }
    jami.igna += o.brakIgna;
    jami.lux += o.brakLux;
  }
  jami.ishchilar = qatorlar.length;
  return { qatorlar, jami };
}

// --- PDF ---
type Rang = [number, number, number];
const KULRANG: Rang = [0.42, 0.45, 0.52];
const OCH_KULRANG: Rang = [0.55, 0.58, 0.63];
const YASHIL: Rang = [0.05, 0.5, 0.25];
const QIZIL: Rang = [0.8, 0.15, 0.15];
const ASOSIY: Rang = [0.31, 0.27, 0.9];
const PANJARA: Rang = [0.84, 0.86, 0.9];

const sonFormat = (n: number) => aniqSon(n);
// Aniq son (yaxlitlanmaydi)
export const metrFormat = (n: number) => aniqSon(n);
const ishorali = (n: number, f: (x: number) => string) => (n > 0 ? `+${f(n)}` : f(n));

// O'tgan oy bilan farq matni: "+7 500 000 (+4.7%)"
export function farqMatni(oldin: number, hozir: number, f: (x: number) => string): string {
  const farq = hozir - oldin;
  if (Math.abs(farq) < 0.05) return '0';
  if (oldin === 0) return ishorali(farq, f);
  const foiz = Math.round((farq / oldin) * 1000) / 10;
  return `${ishorali(farq, f)} (${foiz > 0 ? '+' : ''}${String(foiz)}%)`;
}

export type QaydnomaChizmasi = {
  oy: string;
  qatorlar: QaydnomaQatori[];
  jami: QaydnomaJamlari;
  oldingi: { oy: string; jami: QaydnomaJamlari } | null; // null — solishtirish chiqmaydi
  vaqt: string; // toshkentVaqtMatni(): "2026-12-06 08:00"
  oraliq?: boolean; // oy hali yopilmagan (admin botdan so'rab olgan PDF): raqamlar o'zgarishi mumkin
};

// Jadval ustunlari (yotiq A4: 842 x 595, chap/o'ng chegara 36)
const CHAP = 36;
const ONG = 806;
const USTUNLAR: { nom: string; x: number; w: number; ong?: boolean }[] = [
  { nom: 'T/r', x: 36, w: 24 },
  { nom: 'F.I.Sh', x: 60, w: 132 },
  { nom: 'Lavozim', x: 192, w: 94 },
  { nom: 'Kun', x: 286, w: 34, ong: true },
  { nom: 'Moshina', x: 320, w: 46, ong: true },
  { nom: 'Hisoblangan', x: 366, w: 78, ong: true },
  { nom: 'Premiya', x: 444, w: 74, ong: true },
  { nom: 'Brak', x: 518, w: 66, ong: true },
  { nom: 'Avans', x: 584, w: 74, ong: true },
  { nom: "Qo'lga tegadi", x: 658, w: 80, ong: true },
  { nom: 'Imzo', x: 738, w: 68 }
];
const QATOR = 18;
const IZOH_QATORI = 13; // qator ostidagi hisob izohi
const PASTKI_CHEGARA = 551; // bundan pastda faqat bet raqami

export function qaydnomaChizish(o: QaydnomaChizmasi): Uint8Array {
  const sarlavhaMatni = `Oylik to'lov qaydnomasi - ${oyToliqNomi(o.oy)}`;
  const sahifalar: PdfSahifa[] = [];
  let s = new PdfSahifa(true);
  let y = 0;
  let jadvalBoshi = 0;
  // Shu betdagi izoh qatorlari: ichki tik chiziqlar ularni kesib o'tmaydi (izoh butun qator bo'ylab yoziladi)
  let uzilishlar: [number, number][] = [];

  const katak = (u: (typeof USTUNLAR)[number], asos: number, matn: string, opt: { qalin?: boolean; rang?: Rang; olcham?: number } = {}) => {
    const olcham = opt.olcham ?? 9.5;
    const toza = qisqartirish(pdfMatn(matn), olcham, u.w - 10, opt.qalin);
    s.matn(u.ong ? u.x + u.w - 5 : u.x + 5, asos, toza, { olcham, qalin: opt.qalin, rang: opt.rang, ong: u.ong });
  };

  const jadvalSarlavhasi = () => {
    s.tortburchak(CHAP, y, ONG - CHAP, 22, [0.94, 0.95, 0.97]);
    USTUNLAR.forEach((u) => katak(u, y + 14.5, u.nom, { qalin: true, rang: [0.35, 0.38, 0.45], olcham: 8.5 }));
    jadvalBoshi = y;
    y += 22;
  };

  // Shu betdagi jadval panjarasi (tik chiziqlar va tashqi chegara)
  const jadvalniYopish = () => {
    if (y <= jadvalBoshi) return;
    USTUNLAR.forEach((u, i) => {
      if (i < 2) return s.tikChiziq(u.x, jadvalBoshi, y, PANJARA); // chap chegara va T/r ustuni — butun
      let bosh = jadvalBoshi;
      uzilishlar.forEach(([a, b]) => {
        if (a > bosh) s.tikChiziq(u.x, bosh, a, PANJARA);
        bosh = b;
      });
      if (y > bosh) s.tikChiziq(u.x, bosh, y, PANJARA);
    });
    s.tikChiziq(ONG, jadvalBoshi, y, PANJARA);
    s.chiziq(CHAP, jadvalBoshi, ONG, PANJARA);
    s.chiziq(CHAP, y, ONG, PANJARA);
  };

  const yangiBet = (jadvalBilan: boolean) => {
    if (jadvalBilan) jadvalniYopish();
    sahifalar.push(s);
    s = new PdfSahifa(true);
    uzilishlar = [];
    s.tortburchak(0, 0, s.kenglik, 6, ASOSIY);
    s.matn(CHAP, 34, `${sarlavhaMatni} (davomi)`, { olcham: 11, qalin: true });
    y = 48;
    jadvalBoshi = y;
    if (jadvalBilan) jadvalSarlavhasi();
  };

  // 1. SARLAVHA
  s.tortburchak(0, 0, s.kenglik, 6, ASOSIY);
  s.matn(CHAP, 44, sarlavhaMatni, { olcham: 17, qalin: true });
  const v = o.vaqt;
  s.matn(ONG, 40, `Tuzildi: ${v.slice(8, 10)}.${v.slice(5, 7)}.${v.slice(0, 4)} ${v.slice(11, 16)}`, { olcham: 9, rang: OCH_KULRANG, ong: true });
  // Oy hali yopilmagan — bu PDF bo'yicha oylik to'lanmasin
  if (o.oraliq) s.matn(ONG, 54, "Oraliq hisob - oy hali yopilmagan, raqamlar o'zgarishi mumkin", { olcham: 9, qalin: true, rang: QIZIL, ong: true });

  // 2. UMUMIY RAQAMLAR (5 ta)
  const kartalar: { nom: string; qiymat: string; yashil?: boolean }[] = [
    { nom: 'Ishchilar', qiymat: `${o.jami.ishchilar} nafar` },
    { nom: "Hisoblangan, so'm", qiymat: pulFormat(o.jami.hisoblangan) },
    { nom: "Premiya, so'm", qiymat: pulFormat(o.jami.premiya) },
    { nom: "Ushlanma (brak + avans), so'm", qiymat: pulFormat(o.jami.brak + o.jami.avans) },
    { nom: "Qo'lga beriladi, so'm", qiymat: pulFormat(o.jami.sof), yashil: true }
  ];
  const kartaW = (ONG - CHAP - 10 * (kartalar.length - 1)) / kartalar.length;
  kartalar.forEach((k, i) => {
    const x = CHAP + i * (kartaW + 10);
    s.tortburchak(x, 62, kartaW, 46, k.yashil ? [0.9, 0.965, 0.92] : [0.955, 0.96, 0.97]);
    s.matn(x + 12, 79, k.nom, { olcham: 8.5, rang: k.yashil ? YASHIL : KULRANG });
    s.matn(x + 12, 99, k.qiymat, { olcham: 15, qalin: true, rang: k.yashil ? YASHIL : undefined });
  });

  // 3. ASOSIY JADVAL
  y = 124;
  jadvalSarlavhasi();
  o.qatorlar.forEach((q, i) => {
    const izohlar = [
      ...(q.qarz > 0 ? [{ matn: `Qarz: ${pulFormat(q.qarz)} - avans va brak ishlagan pulidan ko'p`, rang: QIZIL }] : []),
      ...(q.izoh ? [{ matn: q.izoh, rang: q.lavozimTopilmadi ? QIZIL : KULRANG }] : [])
    ];
    const balandlik = QATOR + izohlar.length * IZOH_QATORI;
    if (y + balandlik > PASTKI_CHEGARA) yangiBet(true);
    if (i % 2 === 1) s.tortburchak(CHAP, y, ONG - CHAP, balandlik, [0.985, 0.987, 0.992]);
    s.chiziq(CHAP, y, ONG, PANJARA); // qatorning ustki chizig'i (fon ustidan chiziladi)
    const asos = y + 12.5;
    katak(USTUNLAR[0], asos, String(i + 1), { rang: OCH_KULRANG });
    katak(USTUNLAR[1], asos, q.ism, { qalin: true });
    katak(USTUNLAR[2], asos, q.lavozim, { rang: q.lavozimTopilmadi ? QIZIL : KULRANG });
    katak(USTUNLAR[3], asos, String(q.kun));
    katak(USTUNLAR[4], asos, q.moshina === null ? '-' : String(q.moshina));
    katak(USTUNLAR[5], asos, pulFormat(q.hisoblangan));
    katak(USTUNLAR[6], asos, q.premiya > 0 ? pulFormat(q.premiya) : '-', { rang: q.premiya > 0 ? undefined : OCH_KULRANG });
    katak(USTUNLAR[7], asos, q.brak > 0 ? pulFormat(q.brak) : '-', { rang: q.brak > 0 ? undefined : OCH_KULRANG });
    katak(USTUNLAR[8], asos, q.avans > 0 ? pulFormat(q.avans) : '-', { rang: q.avans > 0 ? undefined : OCH_KULRANG });
    katak(USTUNLAR[9], asos, pulFormat(q.sof), { qalin: true });
    y += QATOR;
    // Qator ostidagi izohlar (qarz; oy ichida lavozim o'zgargan / lavozimi sozlamalarda yo'q) — F.I.Sh ustunidan o'ngga, kichik
    izohlar.forEach((z) => {
      const x = USTUNLAR[1].x + 5;
      s.matn(x, y + 8.5, qisqartirish(pdfMatn(z.matn), 7.5, ONG - 5 - x), { olcham: 7.5, rang: z.rang });
      uzilishlar.push([y, y + IZOH_QATORI]);
      y += IZOH_QATORI;
    });
  });

  // JAMI qatori
  if (y + 22 > PASTKI_CHEGARA) yangiBet(true);
  s.tortburchak(CHAP, y, ONG - CHAP, 22, [0.93, 0.92, 1]);
  const ja = y + 14.5;
  katak(USTUNLAR[1], ja, 'Jami', { qalin: true });
  katak(USTUNLAR[2], ja, `${o.jami.ishchilar} ishchi`, { rang: KULRANG });
  katak(USTUNLAR[3], ja, sonFormat(o.jami.kun), { qalin: true });
  katak(USTUNLAR[4], ja, sonFormat(o.jami.moshina), { qalin: true });
  katak(USTUNLAR[5], ja, pulFormat(o.jami.hisoblangan), { qalin: true });
  katak(USTUNLAR[6], ja, pulFormat(o.jami.premiya), { qalin: true });
  katak(USTUNLAR[7], ja, pulFormat(o.jami.brak), { qalin: true });
  katak(USTUNLAR[8], ja, pulFormat(o.jami.avans), { qalin: true });
  katak(USTUNLAR[9], ja, pulFormat(o.jami.sof), { qalin: true });
  y += 22;
  jadvalniYopish();

  // Qarzdorlar: ularning qarzi "Qo'lga beriladi"ga kirmagan (Hisoblangan + Premiya - Ushlanma = Qo'lga beriladi - Qarz)
  if (o.jami.qarzdorlar > 0) {
    if (y + 20 > PASTKI_CHEGARA) yangiBet(false);
    const matn = `Qarzdorlar: ${o.jami.qarzdorlar} xodim, jami qarz ${pulFormat(o.jami.qarz)} so'm - "Qo'lga beriladi"ga kirmagan`;
    s.matn(CHAP, y + 15, pdfMatn(matn), { olcham: 9, qalin: true, rang: QIZIL });
    y += 20;
  }

  // 4. IMZOLAR (jadval tagida)
  if (y + 46 > PASTKI_CHEGARA) yangiBet(false);
  const iy = y + 34;
  s.matn(CHAP, iy, 'Boshliq:', { olcham: 10, rang: KULRANG });
  s.chiziq(CHAP + 50, iy + 2, CHAP + 250, [0.55, 0.58, 0.63], 0.7);
  s.matn(CHAP + 310, iy, 'Hisobchi:', { olcham: 10, rang: KULRANG });
  s.chiziq(CHAP + 364, iy + 2, CHAP + 564, [0.55, 0.58, 0.63], 0.7);
  y = iy + 10;

  // 5. O'TGAN OY BILAN SOLISHTIRISH (eng pastda)
  if (o.oldingi) {
    const a = o.oldingi.jami;
    const b = o.jami;
    const qatorlar: { nom: string; oldin: number; hozir: number; f: (x: number) => string; rangli: boolean }[] = [
      { nom: "Hisoblangan oylik, so'm", oldin: a.hisoblangan, hozir: b.hisoblangan, f: pulFormat, rangli: false },
      { nom: "Premiya, so'm", oldin: a.premiya, hozir: b.premiya, f: pulFormat, rangli: false },
      { nom: 'Igna brak, metr', oldin: a.igna, hozir: b.igna, f: metrFormat, rangli: true },
      { nom: 'Lux brak, metr', oldin: a.lux, hozir: b.lux, f: metrFormat, rangli: true },
      { nom: "Brak jarimasi, so'm", oldin: a.brak, hozir: b.brak, f: pulFormat, rangli: true }
    ];
    const kerak = 30 + 22 + qatorlar.length * QATOR;
    if (y + kerak > PASTKI_CHEGARA) yangiBet(false);
    const X = { nom: CHAP + 8, oldin: CHAP + 330, hozir: CHAP + 440, farq: CHAP + 592 };
    const KENG = 600;
    s.matn(CHAP, y + 24, "O'tgan oy bilan solishtirish", { olcham: 11, qalin: true });
    y += 32;
    const boshi = y;
    s.tortburchak(CHAP, y, KENG, 22, [0.94, 0.95, 0.97]);
    const r: Rang = [0.35, 0.38, 0.45];
    s.matn(X.nom, y + 14.5, "Ko'rsatkich", { olcham: 8.5, qalin: true, rang: r });
    s.matn(X.oldin, y + 14.5, oyNomi(o.oldingi.oy), { olcham: 8.5, qalin: true, rang: r, ong: true });
    s.matn(X.hozir, y + 14.5, oyNomi(o.oy), { olcham: 8.5, qalin: true, rang: r, ong: true });
    s.matn(X.farq, y + 14.5, 'Farq', { olcham: 8.5, qalin: true, rang: r, ong: true });
    y += 22;
    qatorlar.forEach((q) => {
      const asos = y + 12.5;
      const farq = q.hozir - q.oldin;
      const rang: Rang | undefined = !q.rangli || Math.abs(farq) < 0.05 ? undefined : farq < 0 ? YASHIL : QIZIL;
      s.matn(X.nom, asos, q.nom, { olcham: 9.5 });
      s.matn(X.oldin, asos, q.f(q.oldin), { olcham: 9.5, rang: KULRANG, ong: true });
      s.matn(X.hozir, asos, q.f(q.hozir), { olcham: 9.5, qalin: true, ong: true });
      s.matn(X.farq, asos, farqMatni(q.oldin, q.hozir, q.f), { olcham: 9.5, qalin: !!rang, rang, ong: true });
      y += QATOR;
      s.chiziq(CHAP, y, CHAP + KENG, PANJARA);
    });
    s.chiziq(CHAP, boshi, CHAP + KENG, PANJARA);
    s.tikChiziq(CHAP, boshi, y, PANJARA);
    s.tikChiziq(CHAP + KENG, boshi, y, PANJARA);
  }

  sahifalar.push(s);
  sahifalar.forEach((p, i) => {
    p.matn(CHAP, 575, 'Zavod CRM', { olcham: 8.5, rang: OCH_KULRANG });
    if (sahifalar.length > 1) p.matn(ONG, 575, `${i + 1} / ${sahifalar.length}`, { olcham: 8.5, rang: OCH_KULRANG, ong: true });
  });
  return pdfYasash(sahifalar);
}

// --- YUBORISH ---
export type QaydnomaNatijasi =
  | { holat: 'yuborildi'; oy: string }
  | { holat: 'erta' | 'boshlanmagan' | 'oldin_yuborilgan' | 'band' | 'ulanmagan' | 'sozlanmagan' | 'bosh'; oy: string }
  | { holat: 'xato'; oy: string; sabab: string };

async function qaydnomaTayyorlash(oy: string, oraliq = false): Promise<Uint8Array | null> {
  const joriy = await qaydnomaMalumoti(oy);
  if (joriy.qatorlar.length === 0) return null;
  // Solishtirish: o'tgan oy ham haqiqiy ma'lumot bo'lsa (birinchi oyda chiqmaydi)
  const oo = oldingiOy(oy);
  let oldingi: QaydnomaChizmasi['oldingi'] = null;
  if (oo >= OYLIK_BOSHLANISH_OYI) {
    const m = await qaydnomaMalumoti(oo);
    if (m.qatorlar.length > 0) oldingi = { oy: oo, jami: m.jami };
  }
  return qaydnomaChizish({ oy, ...joriy, oldingi, vaqt: toshkentVaqtMatni(), oraliq });
}

// Admin botdan so'raganda (istalgan kun, cheklovsiz): 6-sanadagi avtomatik PDF bilan aynan bir xil.
// Oy hali yopilmagan bo'lsa — "Oraliq hisob" belgisi bilan. Hisob yo'q bo'lsa — null.
// Ma'lumot to'liq o'qilmasa — xato (lib/oylikServer.ts): taxminiy raqam bilan PDF chiqmaydi.
export async function soralganQaydnoma(oy: string, bugun: string): Promise<{ pdf: Uint8Array; oraliq: boolean } | null> {
  const oraliq = !oyYopilganmi(oy, bugun);
  const pdf = await qaydnomaTayyorlash(oy, oraliq);
  return pdf ? { pdf, oraliq } : null;
}

async function yuborish(oy: string): Promise<QaydnomaNatijasi> {
  const boshliq = await boshliqniOqish();
  if (!boshliqUlanganmi(boshliq)) return { holat: 'ulanmagan', oy };
  const token = await botTokeni();
  if (!token) return { holat: 'sozlanmagan', oy };
  const pdf = await qaydnomaTayyorlash(oy);
  if (!pdf) return { holat: 'bosh', oy };
  await telegramgaYuborish(token, String(boshliq.chatId), pdf, `Oylik_${oy}.pdf`, `${oyToliqNomi(oy)} oyligi tayyor`);
  return { holat: 'yuborildi', oy };
}

// Har kuni 08:00 va 12:00 da (Vercel cron; Pro'dan keyin har 15 daqiqada) chaqiriladi.
// 6-sanadan boshlab o'tgan oy qaydnomasi hali ketmagan bo'lsa — yuboradi. Ketmay qolsa, keyingi urinishda yana.
// Bir marta yuborilgani qayta ketmaydi. Bir vaqtda ikki urinish kelsa ham — "band qilish" tufayli bir marta.
export async function oylikQaydnomasiniYuborish(bugun: string): Promise<QaydnomaNatijasi> {
  const oy = oldingiOy(bugun.slice(0, 7));
  if (!oyYopilganmi(oy, bugun) || Number(toshkentVaqtMatni().slice(11, 13)) < YUBORISH_SOATI) return { holat: 'erta', oy };
  if (oy < OYLIK_BOSHLANISH_OYI) return { holat: 'boshlanmagan', oy };
  const belgi = YUBORILDI_PREFIKSI + oy;
  try {
    const mavjud = await prisma.tizimXotira.findUnique({ where: { kalit: belgi } });
    const bandQiymat = { holat: 'yuborilmoqda', vaqt: new Date().toISOString() };
    if (mavjud) {
      const q = mavjud.qiymat as { holat?: string } | null;
      if (q?.holat !== 'yuborilmoqda') return { holat: 'oldin_yuborilgan', oy };
      if (Date.now() - mavjud.updatedAt.getTime() < BAND_MUDDATI_MS) return { holat: 'band', oy };
      // Eskirgan "yuborilmoqda" (yuborish o'rtasida uzilib qolgan) — qayta urinamiz
      const r = await prisma.tizimXotira.updateMany({ where: { kalit: belgi, updatedAt: mavjud.updatedAt }, data: { qiymat: bandQiymat, updatedAt: new Date() } });
      if (r.count === 0) return { holat: 'band', oy };
    } else {
      try {
        await prisma.tizimXotira.create({ data: { kalit: belgi, qiymat: bandQiymat } });
      } catch {
        return { holat: 'band', oy }; // boshqa urinish hozirgina band qildi
      }
    }

    let natija: QaydnomaNatijasi;
    try {
      natija = await yuborish(oy);
    } catch (err) {
      natija = { holat: 'xato', oy, sabab: err instanceof Error ? err.message : String(err) };
    }
    if (natija.holat === 'yuborildi') {
      await prisma.tizimXotira.update({ where: { kalit: belgi }, data: { qiymat: { holat: 'yuborildi', vaqt: new Date().toISOString() } } });
    } else {
      // Yuborilmadi (ulanmagan, Telegram ishlamadi...) — belgi olib tashlanadi, keyingi urinish qayta harakat qiladi
      await prisma.tizimXotira.delete({ where: { kalit: belgi } }).catch(() => {});
      if (natija.holat === 'xato') console.error('Oylik qaydnomani yuborib bo\'lmadi:', natija.sabab);
    }
    return natija;
  } catch (err) {
    console.error('Oylik qaydnomani yuborib bo\'lmadi:', err);
    return { holat: 'xato', oy, sabab: err instanceof Error ? err.message : String(err) };
  }
}
