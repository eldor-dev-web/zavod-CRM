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
  brakJadvali: (oy: string) => `zavod_brak_jadval_${oy}`, // eski qo'lda yoziladigan brak jadvali: endi o'qilmaydi va yozilmaydi
  eslatmalar: (oy: string) => `zavod_eslatmalar_${oy}`,
  premiyalar: (oy: string) => `zavod_premiyalar_${oy}`, // Premiya daftari: avans bilan bir xil qatorlar, lekin oylikka QO'SHILADI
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

// BRAK METRI (Igna siniq, Lyc xato, me'yor) kiritilganda: faqat raqam va bitta nuqta qoladi.
// Vergul nuqtaga aylanadi (telefon klaviaturasida vergul bo'lsa ham), harf va bo'sh joy yozilmaydi: "0,5" -> "0.5", "1m" -> "1".
export function metrTozalash(qiymat: string): string {
  const t = String(qiymat ?? '').replace(/,/g, '.').replace(/[^\d.]/g, '');
  const nuqta = t.indexOf('.');
  return nuqta === -1 ? t : t.slice(0, nuqta + 1) + t.slice(nuqta + 1).replace(/\./g, '');
}

// ANIQ SON: kiritilganidek to'liq ko'rsatiladi — butun qismi ham, kasr qismi ham (2.25 -> "2.25"; 3435.75 -> "3 435.75").
// Faqat kompyuter hisobidagi shovqin olib tashlanadi (2.5 + 0.1 = 2.6000000000000001 -> "2.6") — haqiqiy raqam tushib qolmaydi.
// Ming xonalari bo'sh joy, kasr nuqta bilan. Sahifalar, PDF'lar va bot — hammasi shu funksiyadan.
export function aniqSon(n: number): string {
  const x = Number(n);
  if (!Number.isFinite(x)) return '0';
  const toza = Math.round(x * 1e6) / 1e6;
  const [butun, kasr] = String(Math.abs(toza)).split('.');
  return `${toza < 0 ? '-' : ''}${butun.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${kasr ? '.' + kasr : ''}`;
}

// Pul (so'm): 1234567 -> "1 234 567". Hisobdan kasr chiqsa (34 499.25) — u ham ko'rsatiladi, yaxlitlanmaydi.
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

// Lavozim nomlari solishtirilganda katta-kichik harf va chetdagi bo'sh joy farq qilmaydi ("Operator " = "operator")
const lavozimKaliti = (nom: unknown) => String(nom ?? '').trim().toLowerCase();

// Operator lavozimimi (nomida "operator" so'zi bor): qo'shimcha moshina faqat operator kunlariga hisoblanadi
export function lavozimOperatormi(nom: unknown): boolean {
  return lavozimKaliti(nom).includes('operator');
}

// Xodim HOZIR operatormi (hozirgi lavozimi bo'yicha)
export function operatormi(ishchi: Ishchi): boolean {
  return lavozimOperatormi(ishchiLavozimi(ishchi));
}

export function faolIshchilar(ishchilar: unknown): Ishchi[] {
  return Array.isArray(ishchilar) ? ishchilar.filter((i) => i && String(i.ism ?? '').trim() !== '') : [];
}

export function lavozimStavkasi(lavozimNomi: string, lavozimlar: Lavozim[]): number {
  if (!lavozimNomi || !Array.isArray(lavozimlar)) return 0;
  const nom = lavozimKaliti(lavozimNomi);
  const topildi = lavozimlar.find((l) => lavozimKaliti(l?.nomi) === nom);
  return topildi ? son(topildi.stavka) : 0;
}

// Lavozim sozlamalarda bormi. Yo'q bo'lsa — o'sha kunlar 0 so'mdan hisoblanadi (Dashboard "Diqqat" va PDF ogohlantiradi)
export function lavozimBormi(lavozimNomi: string, lavozimlar: Lavozim[]): boolean {
  const nom = lavozimKaliti(lavozimNomi);
  return nom !== '' && Array.isArray(lavozimlar) && lavozimlar.some((l) => lavozimKaliti(l?.nomi) === nom);
}

// --- OY ICHIDA LAVOZIM O'ZGARISHI ---
// Xodim oy o'rtasida boshqa lavozimga o'tsa, o'tgan kunlari ESKI lavozim stavkasi bilan hisoblanadi.
// Shu oy ro'yxatidagi xodim yozuvida saqlanadi: lavozimOzgarishlari: [{ kun: 15, eski: "Operator" }] —
// 1–14-kunlar "Operator", 15-kundan boshlab hozirgi lavozimi (lavozimi). Bir necha marta o'zgarsa — kun tartibida.
// "1-kundan" (butun oy) tanlansa yozuv saqlanmaydi. Yangi oyga ko'chirilganda o'chiriladi (yangiOyNusxasi).
export type LavozimOzgarishi = { kun: number; eski: string };
export type LavozimQismi = { dan: number; gacha: number; lavozim: string };

export function lavozimOzgarishlari(ishchi: Ishchi | null | undefined): LavozimOzgarishi[] {
  const royxat = ishchi?.lavozimOzgarishlari;
  if (!Array.isArray(royxat)) return [];
  return royxat
    .map((o) => ({ kun: Number(o?.kun), eski: String(o?.eski ?? '').trim() }))
    .filter((o) => Number.isInteger(o.kun) && o.kun >= 2 && o.kun <= 31 && o.eski !== '')
    .sort((a, b) => a.kun - b.kun);
}

// Shu kuni xodim qaysi lavozimda ishlagan
export function kunLavozimi(ishchi: Ishchi, kun: number): string {
  const o = lavozimOzgarishlari(ishchi).find((x) => x.kun > kun);
  return o ? o.eski : ishchiLavozimi(ishchi);
}

// Shu oyning birorta kunida operator bo'lganmi (Braklar sahifasi: oy o'rtasida boshqa lavozimga o'tgan operatorning braki ham ko'rinsin)
export function oydaOperatorBolganmi(ishchi: Ishchi): boolean {
  return operatormi(ishchi) || lavozimOzgarishlari(ishchi).some((o) => lavozimOperatormi(o.eski));
}

// Oy kunlari lavozim bo'yicha bo'laklarga: [{ dan: 1, gacha: 14, lavozim: "Operator" }, { dan: 15, gacha: 31, lavozim: "mexaynik" }].
// O'zgarish bo'lmasa — bitta bo'lak (butun oy). Yonma-yon bir xil lavozim bitta bo'lakka qo'shiladi.
export function lavozimQismlari(ishchi: Ishchi, oy: string): LavozimQismi[] {
  const oxirgi = oyKunlariSoni(oy);
  const qismlar: LavozimQismi[] = [];
  const qosh = (dan: number, gacha: number, lavozim: string) => {
    if (gacha < dan) return;
    const oldingi = qismlar[qismlar.length - 1];
    if (oldingi && lavozimKaliti(oldingi.lavozim) === lavozimKaliti(lavozim)) oldingi.gacha = gacha;
    else qismlar.push({ dan, gacha, lavozim });
  };
  let dan = 1;
  for (const o of lavozimOzgarishlari(ishchi)) {
    qosh(dan, Math.min(o.kun - 1, oxirgi), o.eski);
    dan = Math.max(dan, o.kun);
  }
  qosh(dan, oxirgi, ishchiLavozimi(ishchi));
  return qismlar;
}

// Lavozimi (yoki shu oydagi eski lavozimi) sozlamalarda yo'q xodimlar — o'sha kunlari 0 so'mdan hisoblanadi
export function lavozimiTopilmaganlar(ishchilar: unknown, lavozimlar: Lavozim[]): Ishchi[] {
  return faolIshchilar(ishchilar).filter((x) =>
    [ishchiLavozimi(x), ...lavozimOzgarishlari(x).map((o) => o.eski)].some((nom) => !lavozimBormi(nom, lavozimlar))
  );
}

// Yangi oyga ko'chirish: xodim barcha ma'lumoti va o'sha ID bilan; faqat o'tgan oydagi lavozim o'zgarishlari olinmaydi
// (yangi oy hozirgi lavozimdan boshlanadi). Qurilma (lib/mahalliyXotira.ts) ham, server (lib/oylikServer.ts) ham shundan.
export function yangiOyNusxasi(ishchi: Ishchi): Ishchi {
  const nusxa: Ishchi = { ...ishchi, ism: String(ishchi.ism ?? '').trim() };
  delete nusxa.lavozimOzgarishlari;
  return nusxa;
}

// --- DAVOMAT: ishlagan kun va qo'shimcha moshinalar ---
// dan/gacha berilsa — faqat shu kunlar (lavozim bo'laklari uchun)
export function davomatHisobi(ishchiId: Ishchi['id'], oy: string, davomat: DavomatJadvali, dan = 1, gacha = oyKunlariSoni(oy)) {
  let jamiKun = 0;
  let jamiMoshina = 0;
  const kunlar = Math.min(gacha, oyKunlariSoni(oy));
  for (let kun = Math.max(1, dan); kun <= kunlar; kun++) {
    const d = davomat?.[`${ishchiId}_${oy}_${kun}`];
    if (!d) continue;
    if (d === '+' || d.status === '+' || d.holat === '+') jamiKun += 1;
    jamiMoshina += son(d.moshina);
  }
  return { jamiKun, jamiMoshina };
}

// --- QO'SHIMCHA MOSHINA KATAGI: faqat bitta raqam (0–9) ---
// Yozilayotgan qiymat: '' — katak bo'shatildi; son — yangi qiymat; null — qabul qilinmaydi (oldingi qiymat qoladi).
// "1.5" -> 1 (nuqta/verguldan keyingisi tashlanadi), "15" -> null (ikki raqam: 1 o'rniga 15 bo'lib qolmasin).
export function moshinaKiritish(qiymat: string): number | '' | null {
  const r = String(qiymat ?? '').split(/[.,]/)[0].replace(/\D/g, '');
  if (r === '') return String(qiymat ?? '').trim() === '' ? '' : null;
  return r.length === 1 ? Number(r) : null;
}

// Server: saqlanadigan qiymat faqat 0–9 butun son yoki bo'sh. Boshqasi (15, 1.5, matn) saqlanmaydi — bo'sh.
export function moshinaQiymati(qiymat: unknown): number | '' {
  const t = String(qiymat ?? '').trim();
  return /^\d$/.test(t) ? Number(t) : '';
}

// --- MOSHINA KARTASI: LOT VA BREND (Rulonlar bo'limi va server bir xil qoida bilan; bot ham shunga tayanadi) ---
// Lot — faqat raqam: "L-20" -> "20"
export const lotTozalash = (qiymat: unknown) => String(qiymat ?? '').replace(/\D/g, '');
// Brend — faqat lotin harflari, raqam, bo'sh joy, chiziqcha va "&"; ketma-ket bo'sh joy — bitta.
// (Boshida bo'sh joy bo'lmaydi; oxirgisi yozish paytida qoladi — so'zlar orasiga bo'sh joy qo'yish uchun; server saqlashda uni ham kesadi.)
export const brendTozalash = (qiymat: unknown) => String(qiymat ?? '').replace(/[^A-Za-z0-9 &-]/g, '').replace(/ {2,}/g, ' ').replace(/^ /, '');

// --- ISHLAGAN XODIMNI O'CHIRISH ---
// Shu oyda davomati (kun belgisi yoki qo'shimcha moshina) bor xodim ro'yxatdan o'chirilmaydi: aks holda ishlagan kunlari
// oylik hisobotidan (jadval, PDF, bot) tushib qoladi. Ketgan xodim 1-sanadan keyin yangi oy ro'yxatidan o'chiriladi.
// Ma'lumoti yo'q xodim (masalan, xato qo'shilgan) o'chiriladi. Natija: xato matni yoki null (o'chirsa bo'ladi).
export function ochirishXatosi(ishchi: Ishchi, oy: string, davomat: DavomatJadvali): string | null {
  const { jamiKun, jamiMoshina } = davomatHisobi(ishchi.id, oy, davomat);
  if (jamiKun === 0 && jamiMoshina === 0) return null;
  const nima = jamiKun > 0 ? `bu oyda ${jamiKun} kun ishlagan` : "bu oy davomatida qo'shimcha moshina bor";
  return `«${String(ishchi.ism ?? '').trim()}» ${nima} — o'chirib bo'lmaydi. Yangi oyga o'tgach, yangi oy ro'yxatidan o'chiring.`;
}

// Shu oyda avans olgan xodim ham o'chirilmaydi: aks holda uning avans qatori egasiz qoladi — hech kimdan ushlanmaydi,
// "Oy jami"ga ham kirmaydi. Xabarda summa yo'q (masterga avans summasi ko'rinmasligi kerak).
// eslatmalar — shu oy Avans daftari; ismlar — shu oy ro'yxatidagi barcha ismlar.
export function avansOchirishXatosi(ishchi: Ishchi, eslatmalar: string, ismlar: string[]): string | null {
  const ism = String(ishchi.ism ?? '').trim();
  if (!ism || avansYigindisi(eslatmalar, ism, ismlar) <= 0) return null;
  return `«${ism}» bu oyda avans olgan — o'chirib bo'lmaydi. Yangi oyga o'tgach, yangi oy ro'yxatidan o'chiring.`;
}

// Premiya ham xuddi shunday: shu oyda premiya olgan xodim o'chirilmaydi (premiya qatori egasiz qolmasin).
// premiyalar — shu oy Premiya daftari (qatorlar avansdagi bilan bir xil formatda).
export function premiyaOchirishXatosi(ishchi: Ishchi, premiyalar: string, ismlar: string[]): string | null {
  const ism = String(ishchi.ism ?? '').trim();
  if (!ism || avansYigindisi(premiyalar, ism, ismlar) <= 0) return null;
  return `«${ism}» bu oyda premiya olgan — o'chirib bo'lmaydi. Yangi oyga o'tgach, yangi oy ro'yxatidan o'chiring.`;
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

// --- TELEFON ---
// Bot xodimni raqamning oxirgi 9 ta raqami bo'yicha topadi: "+998 90 111 11 11" = "998901111111" = "901111111".
// Shuning uchun ikki xodimda bir xil raqam bo'lsa, bot ikkalasiga ham birinchisining oyligini ko'rsatadi — bunga yo'l qo'yilmaydi.

// Telefonning "+998" dan keyingi raqamlari (ko'pi bilan 9 ta). Yolg'iz "+998" — bo'sh.
export function telefonRaqamlari(tel: unknown): string {
  const r = String(tel ?? '').replace(/^\s*\+?998(?=\D|$)/, '').replace(/\D/g, '');
  return r.length > 9 ? r.slice(-9) : r;
}

// Solishtirish kaliti: to'liq 9 ta raqam. Chala yoki bo'sh bo'lsa — '' (hech kimga mos kelmaydi).
export function telefonKaliti(tel: unknown): string {
  const r = telefonRaqamlari(tel);
  return r.length === 9 ? r : '';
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
// Qator egasi — SUMMADAN OLDIN yozilgan ism. Summadan keyingisi izoh: undagi raqamlar ham, ismlar ham hisobga ta'sir qilmaydi
// ("Vali — 200,000 — Ali uchun" -> faqat Vali). Summadan oldin ism bo'lmasa (qo'lda boshqacha yozilgan qator) — butun qator bo'yicha.
export function qatorEgalari(qator: string, ismlar: string[]): string[] {
  const summa = summaTokenlari(qator)[0];
  if (summa) {
    const oldingi = egalarniTopish(qator.slice(0, summa.joy), ismlar);
    if (oldingi.length > 0) return oldingi;
  }
  return egalarniTopish(qator, ismlar);
}

// Matn ichidagi xodim ismlari (bir ism boshqasining ichida bo'lsa — faqat uzunrog'i)
function egalarniTopish(qator: string, ismlar: string[]): string[] {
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

// Qator shu ishchiga tegishlimi. ismlar (barcha ishchilar) berilsa — aniq qoida (yuqoridagi);
// berilmasa — eski qoida (ism qatorda bormi).
function qatorShuIshchigami(qator: string, ism: string, ismlar?: string[]): boolean {
  if (ismlar && ismlar.length > 0) {
    const e = qatorEgalari(qator, ismlar.some((i) => birXilIsm(i, ism)) ? ismlar : [...ismlar, ism]);
    return e.length === 1 && birXilIsm(e[0], ism);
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

// Oy jami: faqat aniq bitta ishchiga tegishli qatorlar (noaniq qatorlar hech kimga hisoblanmaydi)
export function avansJami(eslatmalar: string, ismlar: string[]): number {
  if (!eslatmalar?.trim()) return 0;
  return eslatmalar
    .split('\n')
    .filter((q) => qatorEgalari(q, ismlar).length === 1)
    .reduce((j, q) => j + qatordagiSummalar(q), 0);
}

// Summasi bor, lekin bir nechta xil ishchi yozilgan qatorlar soni (ogohlantirish uchun)
export function noaniqQatorlarSoni(eslatmalar: string, ismlar: string[]): number {
  if (!eslatmalar?.trim()) return 0;
  return eslatmalar.split('\n').filter((q) => qatordagiSummalar(q) > 0 && qatorEgalari(q, ismlar).length > 1).length;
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

// --- ISM O'ZGARGANDA: avans qatorlari ham yangi ismga o'tadi (server qiladi — app/api/xotira) ---
// Egasi aniq shu xodim bo'lgan qatorlarda eski ism yangisiga almashtiriladi (summa, sana, izoh o'zgarmaydi).
// ismlar — o'zgarishdan OLDINGI ro'yxat ismlari.
export function avansdaIsmniAlmashtirish(eslatmalar: string, eskiIsm: string, yangiIsm: string, ismlar: string[]): string {
  const re = ismRegexi(eskiIsm, 'giu');
  const yangi = yangiIsm.trim();
  return String(eslatmalar ?? '')
    .split('\n')
    .map((q) => {
      const egalar = qatorEgalari(q, ismlar);
      return egalar.length === 1 && birXilIsm(egalar[0], eskiIsm) ? q.replace(re, () => yangi) : q;
    })
    .join('\n');
}

// --- SERVER: Ishchilar ro'yxatini saqlashdan oldin (app/api/xotira) ---
// Ro'yxatga YANGI takror ism, boshqa xodimda bor telefon raqami yoki admin raqami qo'shilgan bo'lsa — xato matni, aks holda null.
// Telefon: faqat yangi qo'shilgan yoki raqami o'zgargan xodim tekshiriladi (bazadagi eski takrorlar boshqa o'zgarishni to'xtatmaydi).
// adminTelefoni — Sozlamalardagi admin raqami (9 ta raqam): bot bu raqamni admin deb taniydi, xodimga yozilmaydi.
export function ishchilarRoyxatiXatosi(eski: unknown, yangi: unknown, adminTelefoni = ''): string | null {
  const avvalgi = new Set(takrorIsmlar(eski).map((t) => ismKaliti(t.ism)));
  const yangiTakror = takrorIsmlar(yangi).find((t) => !avvalgi.has(ismKaliti(t.ism)));
  if (yangiTakror) return `«${yangiTakror.ism}» — bu ism ro'yxatda bor`;

  const xodimlar = faolIshchilar(yangi);
  const eskiTelefon = new Map(faolIshchilar(eski).map((x) => [String(x.id), telefonKaliti(x.telefon)]));
  for (const x of xodimlar) {
    const k = telefonKaliti(x.telefon);
    if (!k || eskiTelefon.get(String(x.id)) === k) continue;
    if (k === adminTelefoni) return `«${String(x.ism ?? '').trim()}» — bu raqam admin raqami, xodimga yozib bo'lmaydi`;
    const boshqa = xodimlar.find((y) => String(y.id) !== String(x.id) && telefonKaliti(y.telefon) === k);
    if (boshqa) return `«${String(x.ism ?? '').trim()}» — bu raqam «${String(boshqa.ism ?? '').trim()}»da bor`;
  }
  return null;
}

// --- LAVOZIMLAR RO'YXATINI SAQLASHDAN OLDIN (Sozlamalar sahifasi va server: app/api/xotira) ---
//  1) yangi takror nom saqlanmaydi ("Mexanik" va "mexanik " — bitta lavozim);
//  2) shu oy xodimi bor lavozim o'chirilmaydi — aks holda o'sha xodimning oyligi 0 so'm bo'lib qoladi.
// ishchilar — shu oy ro'yxati. Natija: xato matni yoki null (saqlasa bo'ladi).
export function lavozimlarXatosi(eski: unknown, yangi: unknown, ishchilar: unknown): string | null {
  const royxat = (r: unknown): Lavozim[] => (Array.isArray(r) ? r.filter((l) => l && lavozimKaliti(l.nomi) !== '') : []);
  const takrorlar = (r: Lavozim[]) => {
    const sanoq = new Map<string, number>();
    r.forEach((l) => sanoq.set(lavozimKaliti(l.nomi), (sanoq.get(lavozimKaliti(l.nomi)) ?? 0) + 1));
    return Array.from(sanoq.entries()).filter(([, n]) => n > 1).map(([k]) => k);
  };
  const eskiR = royxat(eski);
  const yangiR = royxat(yangi);

  const eskiTakror = new Set(takrorlar(eskiR));
  const yangiTakror = takrorlar(yangiR).find((k) => !eskiTakror.has(k));
  if (yangiTakror) {
    const nom = yangiR.find((l) => lavozimKaliti(l.nomi) === yangiTakror)?.nomi;
    return `«${String(nom ?? '').trim()}» lavozimi ro'yxatda bor`;
  }

  const qolgan = new Set(yangiR.map((l) => lavozimKaliti(l.nomi)));
  const xodimlar = faolIshchilar(ishchilar);
  const ismlar = (r: Ishchi[]) =>
    r.slice(0, 3).map((x) => String(x.ism ?? '').trim()).join(', ') + (r.length > 3 ? ` va yana ${r.length - 3} ta` : '');
  for (const l of eskiR) {
    const k = lavozimKaliti(l.nomi);
    if (qolgan.has(k)) continue;
    const nom = String(l.nomi).trim();
    const hozir = xodimlar.filter((x) => lavozimKaliti(ishchiLavozimi(x)) === k);
    if (hozir.length > 0) return `«${nom}» lavozimida ${hozir.length} ta xodim bor: ${ismlar(hozir)}. Avval ularni boshqa lavozimga o'tkazing.`;
    const avval = xodimlar.filter((x) => lavozimOzgarishlari(x).some((o) => lavozimKaliti(o.eski) === k));
    if (avval.length > 0) return `«${nom}» lavozimida bu oy ${avval.length} ta xodim ishlagan: ${ismlar(avval)}. Bu lavozimni keyingi oyda o'chiring.`;
  }
  return null;
}

// Bazadagi oddiy matn (Avans daftari). Qurilma uni JSON qilmasdan saqlaydi; eski yozuv JSON-matn bo'lishi ham mumkin.
export function matnOchish(qiymat: unknown): string {
  if (typeof qiymat !== 'string') return '';
  try {
    const ochilgan = JSON.parse(qiymat);
    return typeof ochilgan === 'string' ? ochilgan : qiymat;
  } catch {
    return qiymat;
  }
}

// --- OYLIK: hammasi bir joyda ---
export type OylikManbalari = {
  davomat: DavomatJadvali;
  lavozimlar: Lavozim[];
  operatorQoshimcha: number;
  brakJadvali: BrakJadvali;
  brakStavkalari: BrakStavkalari;
  eslatmalar: string;
  // Premiya daftari (avans bilan bir xil qatorlar, summa oylikka qo'shiladi). Berilmasa — premiya 0
  premiyalar?: string;
  // Shu oyning barcha ishchilari ismlari: avans qatori kimga tegishli ekanini aniq topish uchun
  // ("Ali Valiyev — 200,000" faqat Ali Valiyevga, "Ali"ga emas)
  ismlar?: string[];
};

// Lavozim bo'lagi hisobi (oy ichida lavozim o'zgarmagan bo'lsa — bitta bo'lak, butun oy)
export type OylikQismi = LavozimQismi & {
  operator: boolean;
  stavka: number; // shu lavozimning smena stavkasi (sozlamalarda yo'q bo'lsa — 0)
  topildi: boolean; // lavozim sozlamalarda bormi
  kun: number; // shu bo'lakda ishlagan kuni
  moshina: number; // shu bo'lakdagi qo'shimcha moshina (hisobga faqat operator bo'lagida kiradi)
  asosiy: number; // kun x stavka
  qoshimcha: number; // operator bo'lagida: moshina x qo'shimcha narx
};

export type OylikNatija = {
  lavozim: string; // hozirgi lavozimi
  operator: boolean; // oyning birorta kunida operator bo'lgan
  stavka: number; // hozirgi lavozim stavkasi
  jamiKun: number;
  jamiMoshina: number; // davomatdagi jami qo'shimcha moshina
  hisobMoshina: number; // shundan hisoblangani (faqat operator kunlaridagi)
  qismlar: OylikQismi[]; // lavozim bo'laklari (bittadan ko'p bo'lsa — oy ichida lavozim o'zgargan)
  lavozimTopilmadi: boolean; // hozirgi lavozimi yoki ishlagan kunlaridagi lavozimi sozlamalarda yo'q (o'sha kunlar 0 so'm)
  asosiy: number; // kun x stavka (bo'laklar yig'indisi)
  qoshimcha: number; // operator kunlari: moshina x qo'shimcha narx
  hisoblangan: number; // asosiy + qo'shimcha (ushlanmalarsiz)
  brakIgna: number;
  brakLux: number;
  brakJarima: number;
  avans: number;
  premiya: number;
  sof: number; // qo'lga tegadigan: hisoblangan + premiya - brak - avans
};

export function ishchiOyligi(ishchi: Ishchi, oy: string, m: OylikManbalari): OylikNatija {
  const lavozim = ishchiLavozimi(ishchi);
  const stavka = lavozimStavkasi(lavozim, m.lavozimlar);
  const { jamiKun, jamiMoshina } = davomatHisobi(ishchi.id, oy, m.davomat);
  // Har bir kun o'sha kundagi lavozim stavkasi bilan (oy o'rtasida lavozim o'zgargan bo'lsa — bo'lakma-bo'lak)
  const qismlar: OylikQismi[] = lavozimQismlari(ishchi, oy).map((q) => {
    const d = davomatHisobi(ishchi.id, oy, m.davomat, q.dan, q.gacha);
    const qOperator = lavozimOperatormi(q.lavozim);
    const qStavka = lavozimStavkasi(q.lavozim, m.lavozimlar);
    return {
      ...q,
      operator: qOperator,
      stavka: qStavka,
      topildi: lavozimBormi(q.lavozim, m.lavozimlar),
      kun: d.jamiKun,
      moshina: d.jamiMoshina,
      asosiy: d.jamiKun * qStavka,
      qoshimcha: qOperator ? d.jamiMoshina * son(m.operatorQoshimcha) : 0
    };
  });
  const operator = qismlar.some((q) => q.operator);
  const hisobMoshina = qismlar.reduce((j, q) => j + (q.operator ? q.moshina : 0), 0);
  const asosiy = qismlar.reduce((j, q) => j + q.asosiy, 0);
  const qoshimcha = qismlar.reduce((j, q) => j + q.qoshimcha, 0);
  const lavozimTopilmadi = !lavozimBormi(lavozim, m.lavozimlar) || qismlar.some((q) => q.kun > 0 && !q.topildi);
  const hisoblangan = asosiy + qoshimcha;
  const brak = brakHisobi(ishchi.id, oy, m.brakJadvali, m.brakStavkalari);
  const avans = avansYigindisi(m.eslatmalar, String(ishchi.ism ?? ''), m.ismlar);
  // Premiya qatorlari avansdagi qoidalar bilan o'qiladi (birinchi summa, qator egasi — summadan oldingi ism)
  const premiya = avansYigindisi(m.premiyalar ?? '', String(ishchi.ism ?? ''), m.ismlar);

  return {
    lavozim,
    operator,
    stavka,
    jamiKun,
    jamiMoshina,
    hisobMoshina,
    qismlar,
    lavozimTopilmadi,
    asosiy,
    qoshimcha,
    hisoblangan,
    brakIgna: brak.igna,
    brakLux: brak.lux,
    brakJarima: brak.jarima,
    avans,
    premiya,
    sof: hisoblangan + premiya - brak.jarima - avans
  };
}
