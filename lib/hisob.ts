// ============================================================
// YAGONA HISOB-KITOB FAYLI
// Oylik, brak jarimasi va avans faqat shu yerda hisoblanadi.
// Dashboard, Ishchilar, Braklar, Notes va Telegram bot shundan foydalanadi,
// shuning uchun hamma joyda raqamlar bir xil chiqadi.
// ============================================================

export type Ishchi = {
  id: number | string;
  ism?: string;
  lavozimi?: string;
  telefon?: string;
  [boshqa: string]: unknown;
};

export type Lavozim = { id: number | string; nomi: string; stavka: number | string };

export type BrakStavkalari = { ignaSinigi: number; luxXatosi: number };
// Brak kechirim me'yori: rulon katagidagi brak shundan kam bo'lsa hisoblanmaydi (metr)
export type BrakMeyyori = { igna: number; lux: number };

export type DavomatJadvali = Record<string, any>;
export type BrakJadvali = Record<string, { igna?: number | string; lux?: number | string } | undefined>;

// Standart qiymatlar (sozlamalarda hali hech narsa kiritilmagan bo'lsa)
export const STANDART_LAVOZIMLAR: Lavozim[] = [
  { id: 1, nomi: 'Operator', stavka: 175000 },
  { id: 2, nomi: 'Nachalnik mexanik', stavka: 500000 },
  { id: 3, nomi: 'mexaynik', stavka: 300000 }
];
export const STANDART_OPERATOR_QOSHIMCHA = 20000;
export const STANDART_BRAK_STAVKALARI: BrakStavkalari = { ignaSinigi: 8000, luxXatosi: 10000 };

// Xotiradagi kalitlar nomi (bitta joyda, adashib ketmaslik uchun)
export const KALIT = {
  ishchilar: (oy: string) => `zavod_ishchilar_${oy}`,
  davomat: 'zavod_xodim_davomati', // eski umumiy yozuv (endi har oy alohida: lib/davomatServer.ts, lib/sinxron.ts)
  lavozimlar: 'zavod_lavozimlar_bazasi',
  operatorQoshimcha: 'zavod_operator_qoshimcha',
  brakStavkalari: 'zavod_brak_stavkalari',
  brakMeyyori: 'zavod_brak_meyyori',
  brakJadvali: (oy: string) => `zavod_brak_jadval_${oy}`,
  eslatmalar: (oy: string) => `zavod_eslatmalar_${oy}`,
  sozlamaTarixi: 'zavod_sozlamalar_tarixi'
} as const;

// --- SOZLAMALAR TARIXI ---
// Admin stavka yoki narxni o'zgartirsa, o'tgan oylarning oyligi ESKI sozlama bilan hisoblanishi kerak.
// Shuning uchun har oy uchun amal qilgan sozlama saqlanadi: { "2026-10": {...}, "2026-11": {...} }
export type OySozlamasi = {
  lavozimlar: Lavozim[];
  operatorQoshimcha: number;
  brakStavkalari: BrakStavkalari;
  brakMeyyori?: BrakMeyyori;
};
export type SozlamaTarixi = Record<string, Partial<OySozlamasi>>;

// Berilgan oyda amal qilgan sozlama
export function oySozlamasi(oy: string, joriy: OySozlamasi, tarix: SozlamaTarixi | null | undefined): OySozlamasi {
  const oylar = Object.keys(tarix || {}).filter((k) => /^\d{4}-\d{2}$/.test(k)).sort();
  if (!tarix || oylar.length === 0) return joriy;
  const oldingilar = oylar.filter((k) => k <= oy);
  // Birinchi yozuvdan oldingi oylar uchun eng birinchi yozuv (o'shanda o'zgarishdan oldingi qiymatlar saqlangan)
  const tanlangan = tarix[oldingilar.length ? oldingilar[oldingilar.length - 1] : oylar[0]] || {};
  return {
    lavozimlar: Array.isArray(tanlangan.lavozimlar) ? tanlangan.lavozimlar : joriy.lavozimlar,
    operatorQoshimcha: tanlangan.operatorQoshimcha ?? joriy.operatorQoshimcha,
    brakStavkalari: { ...joriy.brakStavkalari, ...(tanlangan.brakStavkalari || {}) }
  };
}

// Sozlama o'zgarganda tarixni yangilash.
// Agar joriy oydan oldingi yozuv bo'lmasa, o'tgan oy uchun ESKI qiymatlar ham yozib qo'yiladi.
export function tarixniYangilash(tarix: SozlamaTarixi | null | undefined, joriyOy: string, oldingiOyKaliti: string, eski: OySozlamasi, yangi: OySozlamasi): SozlamaTarixi {
  const natija: SozlamaTarixi = { ...(tarix || {}) };
  if (!Object.keys(natija).some((k) => k < joriyOy)) natija[oldingiOyKaliti] = eski;
  // Eski yozuvlarda keyin qo'shilgan sozlama (masalan, brak me'yori) bo'lmasa, uning ESKI qiymati yoziladi —
  // shunda o'tgan oylar yangi qiymat bilan qayta hisoblanib ketmaydi
  Object.keys(natija).forEach((k) => {
    if (k < joriyOy) natija[k] = { ...eski, ...natija[k] };
  });
  natija[joriyOy] = yangi;
  return natija;
}

// Berilgan oyda amal qilgan brak me'yori (tarixda bo'lmasa — hozirgi qiymat)
export function oyMeyyori(oy: string, joriy: BrakMeyyori, tarix: SozlamaTarixi | null | undefined): BrakMeyyori {
  const oylar = Object.keys(tarix || {}).filter((k) => /^\d{4}-\d{2}$/.test(k)).sort();
  if (!tarix || oylar.length === 0) return joriy;
  const oldingilar = oylar.filter((k) => k <= oy);
  const m = tarix[oldingilar.length ? oldingilar[oldingilar.length - 1] : oylar[0]]?.brakMeyyori;
  return m ? { igna: son(m.igna), lux: son(m.lux) } : joriy;
}

// Bazadagi qiymat ba'zan matn ko'rinishida saqlangan bo'ladi ("[...]"). Uni obyektga aylantiramiz.
export function jsonOchish<T>(qiymat: unknown, standart: T): T {
  if (qiymat === null || qiymat === undefined) return standart;
  if (typeof qiymat === 'string') {
    try {
      return JSON.parse(qiymat) as T;
    } catch {
      return standart;
    }
  }
  return qiymat as T;
}

// Har qanday qiymatni songa aylantirish ("12,5" -> 12.5, "" -> 0)
export function son(qiymat: unknown): number {
  if (qiymat === null || qiymat === undefined || qiymat === '') return 0;
  const n = Number(String(qiymat).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

// ANIQ SON: kiritilganidek to'liq ko'rsatiladi — butun qismi ham, kasr qismi ham (2,25 -> "2,25"; 3435,75 -> "3 435,75").
// Faqat kompyuter hisobidagi shovqin olib tashlanadi (2,5 + 0,1 = 2,6000000000000001 -> "2,6") — haqiqiy raqam tushib qolmaydi.
// Ming xonalari bo'sh joy, kasr vergul bilan. Sahifalar, PDF'lar va bot — hammasi shu funksiyadan.
export function aniqSon(n: number): string {
  const x = Number(n);
  if (!Number.isFinite(x)) return '0';
  const toza = Math.round(x * 1e6) / 1e6;
  const [butun, kasr] = String(Math.abs(toza)).split('.');
  return `${toza < 0 ? '-' : ''}${butun.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${kasr ? ',' + kasr : ''}`;
}

// Pul (so'm): 1234567 -> "1 234 567". Hisobdan kasr chiqsa (34 499,25) — u ham ko'rsatiladi, yaxlitlanmaydi.
export function pulFormat(summa: number): string {
  return aniqSon(summa);
}

export function oyKunlariSoni(oy: string): number {
  const [yil, oyRaqami] = oy.split('-').map(Number);
  if (!yil || !oyRaqami) return 31;
  return new Date(yil, oyRaqami, 0).getDate();
}

export function ishchiLavozimi(ishchi: Ishchi): string {
  return String(ishchi.lavozimi ?? ishchi.lavozim ?? ishchi.mutaxassislik ?? '').trim();
}

export function operatormi(ishchi: Ishchi): boolean {
  return ishchiLavozimi(ishchi).toLowerCase().includes('operator');
}

export function faolIshchilar(ishchilar: unknown): Ishchi[] {
  return Array.isArray(ishchilar) ? ishchilar.filter((i) => i && String(i.ism ?? '').trim() !== '') : [];
}

export function lavozimStavkasi(lavozimNomi: string, lavozimlar: Lavozim[]): number {
  if (!lavozimNomi || !Array.isArray(lavozimlar)) return 0;
  const nom = lavozimNomi.trim().toLowerCase();
  const topildi = lavozimlar.find((l) => String(l.nomi).trim().toLowerCase() === nom);
  return topildi ? son(topildi.stavka) : 0;
}

// --- DAVOMAT: ishlagan kun va qo'shimcha moshinalar ---
export function davomatHisobi(ishchiId: Ishchi['id'], oy: string, davomat: DavomatJadvali) {
  let jamiKun = 0;
  let jamiMoshina = 0;
  const kunlar = oyKunlariSoni(oy);
  for (let kun = 1; kun <= kunlar; kun++) {
    const d = davomat?.[`${ishchiId}_${oy}_${kun}`];
    if (!d) continue;
    if (d === '+' || d.status === '+' || d.holat === '+') jamiKun += 1;
    jamiMoshina += son(d.moshina);
  }
  return { jamiKun, jamiMoshina };
}

// --- BRAK: jadvaldagi metrlar (kechirim me'yori rulon kiritilganda allaqachon hisobga olingan) ---
export function brakHisobi(ishchiId: Ishchi['id'], oy: string, brakJadvali: BrakJadvali, stavkalar: BrakStavkalari) {
  let igna = 0;
  let lux = 0;
  const kunlar = oyKunlariSoni(oy);
  for (let kun = 1; kun <= kunlar; kun++) {
    const b = brakJadvali?.[`${ishchiId}_${kun}`];
    if (!b) continue;
    igna += son(b.igna);
    lux += son(b.lux);
  }
  const jarima = igna * son(stavkalar?.ignaSinigi) + lux * son(stavkalar?.luxXatosi);
  return { igna, lux, jarima };
}

// --- AVANS: Notes (bloknot) ichidagi summalar ---
const SOZ_BELGILARI = "\\p{L}\\p{N}'ʻʼ‘’`";
const regexXavfsiz = (matn: string) => matn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// --- ISMLARNI SOLISHTIRISH ---
// Katta-kichik harf, ortiqcha bo'sh joy va tutuq belgisining turi farq qilmaydi: "G'ayrat  Aliyev" = "gʻayrat aliyev".
// Ishchilar oynasi (takror ism), Avans daftari, bot, PDF va server — hammasi shu qoida bilan solishtiradi.
const TUTUQLAR = "'ʻʼ‘’`´";
export function ismKaliti(ism: unknown): string {
  return String(ism ?? '')
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
const birXilIsm = (a: unknown, b: unknown) => ismKaliti(a) === ismKaliti(b);

// Ismni matn ichidan topish qolipi: tutuq belgisining istalgan turi va so'zlar orasidagi istalgan bo'sh joy mos keladi.
// Ism alohida so'z sifatida qidiriladi ("Ali" "Alisher" ichida topilmaydi).
function ismQolipi(ism: string): string {
  return ism
    .trim()
    .split(/\s+/)
    .map((soz) => Array.from(soz).map((h) => (TUTUQLAR.includes(h) ? `[${TUTUQLAR}]` : regexXavfsiz(h))).join(''))
    .join('\\s+');
}
const ismRegexi = (ism: string, bayroq: string) => new RegExp(`(?<![${SOZ_BELGILARI}])${ismQolipi(ism)}(?![${SOZ_BELGILARI}])`, bayroq);

// Ro'yxatdagi takror ismlar: [{ ism: "Ali", soni: 2 }] (ism ro'yxatdagi birinchi yozilishi bilan)
export function takrorIsmlar(ishchilar: unknown): { ism: string; soni: number }[] {
  const sanoq = new Map<string, { ism: string; soni: number }>();
  faolIshchilar(ishchilar).forEach((x) => {
    const k = ismKaliti(x.ism);
    const bor = sanoq.get(k);
    if (bor) bor.soni += 1;
    else sanoq.set(k, { ism: String(x.ism).trim(), soni: 1 });
  });
  return Array.from(sanoq.values()).filter((t) => t.soni > 1);
}

// Ism qatorda ALOHIDA so'z sifatida bormi ("Ali" "Alisher" ichida topilmaydi)
export function ismQatordaBormi(qator: string, ism: string): boolean {
  const toza = ism.trim();
  if (!toza) return false;
  return ismRegexi(toza, 'iu').test(qator);
}

// QOIDA: bitta qatorda faqat BIRINCHI summa avans hisoblanadi (sana qavsi [07.12] hisobga olinmaydi).
// Undan keyingi hamma narsa izoh: izohdagi raqamlar (yil, kg, telefon) avansga qo'shilmaydi.
//   "[07.12] Ali Valiyev — 200,000 — 2026 yil uchun" -> 200 000 (izoh: "2026 yil uchun")
// Summalarni "odamcha" yozilgan bo'lsa ham tushunish:
//   300000, 300 000, 300,000, 1.500.000, 300 ming, 300k, 1,5 mln, 2 million
// Qo'shimcha so'z (ming/mln) faqat 1000 dan kichik songa ko'paytiriladi: "300000 ming" = 300 000 (xato yozilgan deb qaraladi).
// Sanalar ([05.11]) va 1000 dan kichik sonlar (masalan "12 kun") summa hisoblanmaydi.
const SUMMA_TOKENI =
  /(?<![\p{L}\p{N}])(\d{1,3}(?:[ ,.]\d{3})+|\d+(?:[.,]\d{1,2})?)(?:\s*(ming|минг|mln|million|миллион|млн|k|к)(?![\p{L}]))?(?![\p{N}])/giu;

export type SummaTokeni = { matn: string; qiymat: number; joy: number };

export function summaTokenlari(qator: string): SummaTokeni[] {
  const sanasiz = qator.replace(/\[\d{1,2}\.\d{1,2}\]/g, (m) => ' '.repeat(m.length));
  const natija: SummaTokeni[] = [];
  for (const t of sanasiz.matchAll(SUMMA_TOKENI)) {
    const [butun, raqam, qoshimcha] = t;
    const guruhli = /^\d{1,3}(?:[ ,.]\d{3})+$/.test(raqam);
    if (!guruhli && !qoshimcha && raqam.replace(/\D/g, '').length > 9) continue; // telefon raqami va h.k.
    let qiymat = guruhli ? Number(raqam.replace(/\D/g, '')) : Number(raqam.replace(',', '.'));
    if (qoshimcha && qiymat < 1000) {
      const q = qoshimcha.toLowerCase();
      qiymat *= q === 'ming' || q === 'минг' || q === 'k' || q === 'к' ? 1000 : 1_000_000;
    }
    qiymat = Math.round(qiymat);
    if (qiymat >= 1000) natija.push({ matn: butun, qiymat, joy: t.index ?? 0 });
  }
  return natija;
}

// Qatorning avans summasi: faqat birinchi summa (qolgan raqamlar — izoh)
function qatordagiSummalar(qator: string): number {
  return summaTokenlari(qator)[0]?.qiymat ?? 0;
}

// ism berilsa faqat o'sha xodimning qatorlari, berilmasa butun bloknot yig'indisi
// Qator kimga tegishli. Bir ism boshqa topilgan uzunroq ism ichida bo'lsa ("Ali" < "Ali Valiyev"),
// qator faqat uzunroq ismga tegishli. Natijada 2+ xil ishchi qolsa — qator noaniq (hech kimga hisoblanmaydi).
export function qatorEgalari(qator: string, ismlar: string[]): string[] {
  const sanasiz = qator.replace(/\[\d{1,2}\.\d{1,2}\]/g, '');
  const oraliqlar: { ism: string; bosh: number; oxir: number }[] = [];
  // Har bir ism bir marta qidiriladi (takror ismlar bitta deb)
  const yagona = new Map<string, string>();
  ismlar.forEach((i) => {
    const t = String(i ?? '').trim();
    if (t && !yagona.has(ismKaliti(t))) yagona.set(ismKaliti(t), t);
  });
  yagona.forEach((ism) => {
    for (const m of sanasiz.matchAll(ismRegexi(ism, 'giu'))) oraliqlar.push({ ism, bosh: m.index ?? 0, oxir: (m.index ?? 0) + m[0].length });
  });
  const qolgan = oraliqlar.filter(
    (a) => !oraliqlar.some((b) => b !== a && b.oxir - b.bosh > a.oxir - a.bosh && b.bosh <= a.bosh && b.oxir >= a.oxir)
  );
  const natija: string[] = [];
  qolgan.forEach((o) => {
    if (!natija.some((n) => birXilIsm(n, o.ism))) natija.push(o.ism);
  });
  return natija;
}

// --- AVANS QATORI KIMGA HISOBLANADI — YAGONA QOIDA (Avans daftari, bot, PDF shundan foydalanadi) ---
// ismlar — shu oy ro'yxatidagi BARCHA ismlar, takrorlari bilan. Qator HECH KIMGA hisoblanmaydi, agar:
//  - egasiz: qatordagi ism shu oy ro'yxatida yo'q;
//  - bir_nechta: qatorda 2 xil xodim yozilgan;
//  - takror_ism: ism ro'yxatda 2+ xodimda — qaysi biriniki noma'lum, shuning uchun ikki marta ushlanmaydi.
export type AvansQatorSababi = 'egasiz' | 'bir_nechta' | 'takror_ism';
export type AvansQatorHolati = { summa: number; ega: string | null; sabab: AvansQatorSababi | null; soni?: number };

export function avansQatoriHolati(qator: string, ismlar: string[]): AvansQatorHolati {
  const summa = qatordagiSummalar(qator);
  const egalar = qatorEgalari(qator, ismlar);
  if (egalar.length === 0) return { summa, ega: null, sabab: 'egasiz' };
  if (egalar.length > 1) return { summa, ega: null, sabab: 'bir_nechta' };
  const soni = ismlar.filter((i) => birXilIsm(i, egalar[0])).length;
  if (soni > 1) return { summa, ega: null, sabab: 'takror_ism', soni };
  return { summa, ega: egalar[0], sabab: null };
}

// Qator shu ishchiga tegishlimi. ismlar (barcha ishchilar) berilsa — yagona qoida (yuqoridagi);
// berilmasa — eski qoida (ism qatorda bormi).
function qatorShuIshchigami(qator: string, ism: string, ismlar?: string[]): boolean {
  if (ismlar && ismlar.length > 0) {
    const h = avansQatoriHolati(qator, ismlar.some((i) => birXilIsm(i, ism)) ? ismlar : [...ismlar, ism]);
    return h.ega !== null && birXilIsm(h.ega, ism);
  }
  return ismQatordaBormi(qator.replace(/\[\d{1,2}\.\d{1,2}\]/g, ''), ism);
}

// ism berilsa faqat o'sha xodimning qatorlari, berilmasa butun bloknot yig'indisi
export function avansYigindisi(eslatmalar: string, ism?: string, ismlar?: string[]): number {
  if (!eslatmalar?.trim()) return 0;
  return eslatmalar
    .split('\n')
    .filter((qator) => !ism || qatorShuIshchigami(qator, ism, ismlar))
    .reduce((jami, qator) => jami + qatordagiSummalar(qator), 0);
}

// Oy jami: faqat aniq bitta xodimga hisoblangan qatorlar (yagona qoida — PDF'dagi jami avans bilan bir xil)
export function avansJami(eslatmalar: string, ismlar: string[]): number {
  if (!eslatmalar?.trim()) return 0;
  return eslatmalar.split('\n').reduce((j, q) => {
    const h = avansQatoriHolati(q, ismlar);
    return h.ega !== null ? j + h.summa : j;
  }, 0);
}

// Summasi bor, lekin hech kimga hisoblanmagan qatorlar soni (Avans daftaridagi ogohlantirish uchun)
export function hisoblanmaganQatorlarSoni(eslatmalar: string, ismlar: string[]): number {
  if (!eslatmalar?.trim()) return 0;
  return eslatmalar.split('\n').filter((q) => {
    const h = avansQatoriHolati(q, ismlar);
    return h.summa > 0 && h.ega === null;
  }).length;
}

// --- AVANS DAFTARI: qatorlarni ajratish (Avans daftari sahifasi va Telegram bot uchun) ---
export type AvansQatori = { sana: string; summa: number; izoh: string };

// "[05.11] Ali — 300,000 — kasallik uchun" -> "kasallik uchun"
// "[05.11] Ali — 300,000 — 2026 yil uchun" -> "2026 yil uchun"
export function izohAjratish(qator: string, ism?: string): string {
  let m = qator.replace(/\[\d{1,2}\.\d{1,2}\]/g, ' ');
  if (ism?.trim()) {
    m = m.replace(ismRegexi(ism.trim(), 'giu'), ' ');
  }
  // Faqat hisoblangan (birinchi) summa olib tashlanadi — izohdagi raqamlar o'z joyida qoladi
  const summa = summaTokenlari(m)[0];
  if (summa) m = m.slice(0, summa.joy) + ' ' + m.slice(summa.joy + summa.matn.length);
  return m
    .replace(/(\s*[—–-]\s*){2,}/g, ' — ')
    .replace(/^[\s—–\-:;,.]+|[\s—–\-:;,.]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Ishchining summasi bor qatorlari: sana (kk.oo), summa va izoh
export function avansQatorlari(eslatmalar: string, ism: string, ismlar?: string[]): AvansQatori[] {
  if (!eslatmalar?.trim() || !ism?.trim()) return [];
  return eslatmalar
    .split('\n')
    .filter((q) => qatorShuIshchigami(q, ism, ismlar))
    .map((q) => ({
      sana: (q.match(/\[(\d{1,2}\.\d{1,2})\]/) || [])[1] || '',
      summa: qatordagiSummalar(q),
      izoh: izohAjratish(q, ism)
    }))
    .filter((q) => q.summa > 0);
}

// --- ISM O'ZGARGANDA: avans qatorlari ham yangi ismga o'tadi ---
// Egasi aniq shu xodim bo'lgan qatorlarda eski ism yangisiga almashtiriladi (summa, sana, izoh o'zgarmaydi).
// ismlar — o'zgarishdan OLDINGI ro'yxat ismlari (takrorlari bilan). Eski ism 2+ xodimda bo'lsa, qatorlarga
// tegilmaydi (ular qaysi xodimniki noma'lum) — ularning soni "takror"da qaytadi, admin ogohlantiriladi.
export function avansdaIsmniAlmashtirish(
  eslatmalar: string,
  eskiIsm: string,
  yangiIsm: string,
  ismlar: string[]
): { matn: string; soni: number; takror: number } {
  const re = ismRegexi(eskiIsm, 'giu');
  const yangi = yangiIsm.trim();
  let soni = 0;
  let takror = 0;
  const matn = String(eslatmalar ?? '')
    .split('\n')
    .map((q) => {
      const h = avansQatoriHolati(q, ismlar);
      if (h.sabab === 'takror_ism' && h.summa > 0 && qatorEgalari(q, ismlar).some((e) => birXilIsm(e, eskiIsm))) {
        takror++;
        return q;
      }
      if (h.ega === null || !birXilIsm(h.ega, eskiIsm)) return q;
      const almashgan = q.replace(re, () => yangi);
      if (almashgan !== q) soni++;
      return almashgan;
    })
    .join('\n');
  return { matn, soni, takror };
}

// --- SERVER: Ishchilar ro'yxatini saqlashdan oldin (app/api/xotira) ---
// Xato matnini yoki null qaytaradi:
//  - admin bo'lmagan odam mavjud xodimning ismini o'zgartirgan bo'lsa;
//  - ro'yxatga YANGI takror ism qo'shilgan bo'lsa (avvaldan bor takror boshqa o'zgarishlarga xalaqit bermaydi).
export function ishchilarRoyxatiXatosi(eski: unknown, yangi: unknown, adminmi: boolean): string | null {
  const eskiR = faolIshchilar(eski);
  const yangiR = faolIshchilar(yangi);
  if (!adminmi) {
    const eskiIsmlar = new Map(eskiR.map((x) => [String(x.id), ismKaliti(x.ism)]));
    if (yangiR.some((x) => eskiIsmlar.has(String(x.id)) && eskiIsmlar.get(String(x.id)) !== ismKaliti(x.ism))) {
      return "Ismni faqat admin o'zgartiradi";
    }
  }
  const avvalgi = new Set(takrorIsmlar(eskiR).map((t) => ismKaliti(t.ism)));
  const yangiTakror = takrorIsmlar(yangiR).find((t) => !avvalgi.has(ismKaliti(t.ism)));
  return yangiTakror ? `«${yangiTakror.ism}» — bu ism ro'yxatda bor` : null;
}

// --- OYLIK: hammasi bir joyda ---
export type OylikManbalari = {
  davomat: DavomatJadvali;
  lavozimlar: Lavozim[];
  operatorQoshimcha: number;
  brakJadvali: BrakJadvali;
  brakStavkalari: BrakStavkalari;
  eslatmalar: string;
  // Shu oyning barcha ishchilari ismlari: avans qatori kimga tegishli ekanini aniq topish uchun
  // ("Ali Valiyev — 200,000" faqat Ali Valiyevga, "Ali"ga emas)
  ismlar?: string[];
};

export type OylikNatija = {
  lavozim: string;
  operator: boolean;
  stavka: number;
  jamiKun: number;
  jamiMoshina: number;
  asosiy: number; // kun x stavka
  qoshimcha: number; // operator: moshina x qo'shimcha narx
  hisoblangan: number; // asosiy + qo'shimcha (ushlanmalarsiz)
  brakIgna: number;
  brakLux: number;
  brakJarima: number;
  avans: number;
  sof: number; // qo'lga tegadigan: hisoblangan - brak - avans
};

export function ishchiOyligi(ishchi: Ishchi, oy: string, m: OylikManbalari): OylikNatija {
  const lavozim = ishchiLavozimi(ishchi);
  const operator = operatormi(ishchi);
  const stavka = lavozimStavkasi(lavozim, m.lavozimlar);
  const { jamiKun, jamiMoshina } = davomatHisobi(ishchi.id, oy, m.davomat);
  const asosiy = jamiKun * stavka;
  const qoshimcha = operator ? jamiMoshina * son(m.operatorQoshimcha) : 0;
  const hisoblangan = asosiy + qoshimcha;
  const brak = brakHisobi(ishchi.id, oy, m.brakJadvali, m.brakStavkalari);
  const avans = avansYigindisi(m.eslatmalar, String(ishchi.ism ?? ''), m.ismlar);

  return {
    lavozim,
    operator,
    stavka,
    jamiKun,
    jamiMoshina,
    asosiy,
    qoshimcha,
    hisoblangan,
    brakIgna: brak.igna,
    brakLux: brak.lux,
    brakJarima: brak.jarima,
    avans,
    sof: hisoblangan - brak.jarima - avans
  };
}
