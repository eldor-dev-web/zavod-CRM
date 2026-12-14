// ============================================================
// BRAUZER <-> BAZA SINXRONIZATSIYASI
// - Har bir o'zgarish avval shu kompyuterga yoziladi, keyin bazaga yuboriladi.
// - Baza ulanmagan bo'lsa o'zgarish NAVBATga tushadi va baza qaytganda avtomatik yuboriladi.
// - Navbatdagi (hali yuborilmagan) ma'lumot ustiga bazadagi eski nusxa hech qachon yozilmaydi.
// Faqat brauzerda ishlatiladi.
// ============================================================

import { oldingiOy, sanagaKunQoshish, toshkentOy, toshkentSana } from '@/lib/sana';
import { davomatKatakOyi } from '@/lib/oyQulfi';
import { birlashtir, type Ziddiyat } from '@/lib/birlashtirish';
import { smenaHolati, type SmenaHolati } from '@/lib/smenaBirlashtirish';
import { REJIM_KALITI } from '@/lib/rejim';

const NAVBAT_KALITI = '_zavod_navbat';
const KOCHISH_BELGISI = '_zavod_navbat_v1';

// Faqat shu qurilmaga tegishli kalitlar (boshqa kompyuterlarga tarqatilmaydi)
const MAHALLIY_KALITLAR = ['zavod_parollar', 'zavod_foydalanuvchi', 'zavod_oxirgi_sana', 'zavod_oxirgi_smena'];

// Smenalar alohida jadvalda (/api/smena), davomat oyma-oy (/api/davomat) saqlanadi — umumiy xotiraga qo'shilmaydi
export function sinxronlanadimi(kalit: string): boolean {
  return (
    kalit.startsWith('zavod_') &&
    !MAHALLIY_KALITLAR.includes(kalit) &&
    !kalit.startsWith('zavod_smena_') &&
    !kalit.startsWith('zavod_davomat_')
  );
}

// Eski umumiy davomat yozuvi (endi ishlatilmaydi; bazada zaxira sifatida turadi)
export const DAVOMAT_KALITI = 'zavod_xodim_davomati';
const DAVOMAT_NAVBATI = '_zavod_davomat_kutmoqda'; // { katakKaliti: qiymat } — hali bazaga yetmagan kataklar
export const DAVOMAT_IDSI = 'd:davomat';
const RAD_ETILGANLAR = '_zavod_rad_etilganlar'; // arxivga kechikib tushgan, qabul qilinmagan smena ma'lumotlari

// localStorage.setItem bo'lganda bazaga avtomatik yuboriladimi
export const yuboriladimi = (kalit: string) => sinxronlanadimi(kalit) && kalit !== DAVOMAT_KALITI;

export const xotiraIdsi = (kalit: string) => `x:${kalit}`;
export const smenaIdsi = (sana: string, smena: string) => `s:${sana}|${smena}`;
// Smena hisoboti (PDF -> Telegram kanal) so'rovi ham navbat orqali: internet bo'lmasa keyin yuboriladi
export const hisobotIdsi = (sana: string, smena: string) => `h:${sana}|${smena}`;
export const smenaMahalliyKaliti = (sana: string, smena: string) => `zavod_smena_${sana}_${smena}`;

// Smena "asosi": shu qurilma bu smenani bazadan oxirgi marta ko'rgan (yoki muvaffaqiyatli saqlagan) holati.
// Har saqlashda serverga yuboriladi — server shu orqali qurilma nimani o'zgartirganini biladi va boshqa
// qurilmalarning yozuvlari ustidan yozmaydi (lib/smenaBirlashtirish.ts). Faqat shu qurilmada turadi.
const SMENA_ASOS_PREFIKSI = '_zavod_smena_asos__';
const smenaAsosKaliti = (sana: string, smena: string) => `${SMENA_ASOS_PREFIKSI}${sana}_${smena}`;

export function smenaAsosiniOl(sana: string, smena: string): SmenaHolati | null {
  try {
    const a = JSON.parse(localStorage.getItem(smenaAsosKaliti(sana, smena)) || 'null');
    return a && typeof a === 'object' ? smenaHolati(a) : null;
  } catch {
    return null;
  }
}

export function smenaAsosiniYoz(sana: string, smena: string, holat: unknown) {
  try {
    yozish(smenaAsosKaliti(sana, smena), JSON.stringify(smenaHolati(holat)));
  } catch {}
}

// Bitta smenaning saqlashlari shu qurilmada ketma-ket ketadi (oldingisi tugamaguncha keyingisi yuborilmaydi)
const smenaZanjiri = new Map<string, Promise<unknown>>();
function ketmaKet<T>(id: string, ish: () => Promise<T>): Promise<T> {
  const oldingi = smenaZanjiri.get(id) ?? Promise.resolve();
  const joriy = oldingi.catch(() => {}).then(ish);
  smenaZanjiri.set(id, joriy);
  joriy.finally(() => {
    if (smenaZanjiri.get(id) === joriy) smenaZanjiri.delete(id);
  }).catch(() => {});
  return joriy;
}

// Shu smenaning saqlashi hozir yuborilmoqdami. Tugaguncha bazadan kelgan nusxa ekranga qo'yilmaydi:
// aks holda keyingi saqlash boshqa qurilmaning eng so'nggi o'zgarishini eski qiymatga qaytarib qo'yishi mumkin.
export const smenaYuborilmoqdami = (sana: string, smena: string) => smenaZanjiri.has(smenaIdsi(sana, smena));

// --- Holat (ekrandagi belgi uchun) ---
export type SinxronHolati = { kutmoqda: number; yuborilmoqda: boolean; ulanmagan: boolean; navbatBoshi: number | null };
let yuborilmoqda = false;
let ulanmagan = false;

function yozish(kalit: string, qiymat: string) {
  // Asl setItem: navbat kaliti "zavod_" bilan boshlanmaydi, baribir to'g'ridan-to'g'ri yozamiz
  Storage.prototype.setItem.call(window.localStorage, kalit, qiymat);
}

export function navbat(): string[] {
  try {
    const n = JSON.parse(localStorage.getItem(NAVBAT_KALITI) || '[]');
    return Array.isArray(n) ? n : [];
  } catch {
    return [];
  }
}

// Navbat qachondan beri bo'sh emas (30 daqiqadan oshsa — qizil ogohlantirish)
const NAVBAT_BOSHI = '_zavod_navbat_boshi';
function navbatBoshi(): number | null {
  const n = Number(localStorage.getItem(NAVBAT_BOSHI));
  return n > 0 ? n : null;
}

function navbatniYozish(royxat: string[]) {
  const yangi = Array.from(new Set(royxat));
  yozish(NAVBAT_KALITI, JSON.stringify(yangi));
  if (yangi.length === 0) localStorage.removeItem(NAVBAT_BOSHI);
  else if (!navbatBoshi()) yozish(NAVBAT_BOSHI, String(Date.now()));
  holatniTarqatish();
}

export const navbatdami = (id: string) => navbat().includes(id);

export function joriyHolat(): SinxronHolati {
  return { kutmoqda: navbat().length, yuborilmoqda, ulanmagan, navbatBoshi: navbat().length ? navbatBoshi() : null };
}

function holatniTarqatish() {
  window.dispatchEvent(new CustomEvent<SinxronHolati>('zavod_sinxron', { detail: joriyHolat() }));
}

// --- So'rov yuborish ---
type Natija = 'ok' | 'xato' | 'rad';

// Kirish bekor (muddati tugagan yoki PIN almashtirilgan): kirish sahifasiga.
// Avval cookie ham o'chiriladi — PIN almashtirilganda tokenning imzosi hali to'g'ri, aks holda kirish sahifasi
// uni "kirgan" deb bosh sahifaga qaytarib yuborardi.
let chiqilmoqda = false;
function sessiyaTugadi() {
  if (window.location.pathname === '/login' || chiqilmoqda) return;
  chiqilmoqda = true;
  localStorage.removeItem('zavod_foydalanuvchi');
  fetch('/api/auth/logout', { method: 'POST' })
    .catch(() => {})
    .finally(() => window.location.assign('/login'));
}

async function postQilish(url: string, malumot: unknown): Promise<Natija> {
  return (await postBatafsil(url, malumot)).natija;
}

// Javob shuncha vaqtda kelmasa (internet "osilib" qolsa) — so'rov to'xtatiladi va navbatga tushadi, keyin qayta
// yuboriladi. Server ulgurgan bo'lsa ham zarar yo'q: qayta yuborish bir xil natija beradi (birlashtirish/versiya).
const SOROV_MUDDATI_MS = 30 * 1000;

async function postBatafsil(url: string, malumot: unknown): Promise<{ natija: Natija; status: number; javob: any }> {
  const toxtatish = new AbortController();
  const taymer = setTimeout(() => toxtatish.abort(), SOROV_MUDDATI_MS);
  try {
    const body = JSON.stringify(malumot);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      cache: 'no-store',
      signal: toxtatish.signal,
      // keepalive faqat kichik so'rovlarga ruxsat etiladi (64 KB chegarasi)
      keepalive: body.length < 60000
    });
    const javob = await res.json().catch(() => null);
    if (res.ok) return { natija: 'ok', status: res.status, javob };
    if (res.status === 401) {
      sessiyaTugadi();
      return { natija: 'xato', status: 401, javob };
    }
    // 403/400: ruxsat yo'q yoki noto'g'ri — qayta urinishdan foyda yo'q
    if (res.status >= 400 && res.status < 500) {
      console.warn('Server qabul qilmadi:', url, res.status, javob);
      return { natija: 'rad', status: res.status, javob };
    }
    return { natija: 'xato', status: res.status, javob };
  } catch {
    return { natija: 'xato', status: 0, javob: null };
  } finally {
    clearTimeout(taymer);
  }
}

// --- ARXIVGA KECHIKIB TUSHGAN MA'LUMOT ---
// Server smenani arxivda deb qabul qilmasa: ma'lumot shu qurilmada saqlanadi, ekranda qizil ogohlantirish
// chiqadi va Telegram kanalga xabar ketadi. Arxivning o'zi o'zgarmaydi.
export type RadEtilgan = { vaqt: number; sana: string; smena: string; malumot: unknown; korildi?: boolean };

export function radEtilganlar(): RadEtilgan[] {
  try {
    const r = JSON.parse(localStorage.getItem(RAD_ETILGANLAR) || '[]');
    return Array.isArray(r) ? r : [];
  } catch {
    return [];
  }
}

export function radEtilganlarniKorildi() {
  yozish(RAD_ETILGANLAR, JSON.stringify(radEtilganlar().map((r) => ({ ...r, korildi: true })).slice(0, 30)));
  window.dispatchEvent(new Event('zavod_rad_etildi'));
}

function arxivRadEtdi(sana: string, smena: string, malumot: any) {
  const yangi: RadEtilgan = { vaqt: Date.now(), sana, smena, malumot };
  yozish(RAD_ETILGANLAR, JSON.stringify([yangi, ...radEtilganlar()].slice(0, 30)));
  window.dispatchEvent(new Event('zavod_rad_etildi'));
  postQilish('/api/smena/rad', { sana, smena, moshinalar: malumot?.moshinalar || [] });
}

// --- DAVOMAT: katakma-katak ---
function davomatNavbati(): Record<string, unknown> {
  try {
    const n = JSON.parse(localStorage.getItem(DAVOMAT_NAVBATI) || '{}');
    return n && typeof n === 'object' ? n : {};
  } catch {
    return {};
  }
}

export const davomatKutayotganlar = davomatNavbati;

// Davomat har oy alohida: bazada "zavod_davomat_YYYY-MM", shu qurilmada — oxirgi oylar keshi (bazaga yuborilmaydi).
// Telefon xotirasi to'lib qolmasligi uchun keshda faqat oxirgi 3 oy (va hozir ochilgan oy) turadi.
const DAVOMAT_KESH_PREFIKSI = '_zavod_davomat__';
const KESHDA_OYLAR = 3;
export const davomatKeshKaliti = (oy: string) => `${DAVOMAT_KESH_PREFIKSI}${oy}`;

function davomatKeshi(oy: string): Record<string, unknown> {
  try {
    const q = JSON.parse(localStorage.getItem(davomatKeshKaliti(oy)) || '{}');
    return q && typeof q === 'object' ? q : {};
  } catch {
    return {};
  }
}

// Oyning davomati: kesh + shu qurilmada hali bazaga yetmagan kataklar
export function davomatOyi(oy: string): Record<string, unknown> {
  const kutmoqda = Object.fromEntries(Object.entries(davomatNavbati()).filter(([k]) => davomatKatakOyi(k) === oy));
  return { ...davomatKeshi(oy), ...kutmoqda };
}

function davomatKeshlariniTozalash(ochiqOy: string) {
  let chegara = toshkentOy();
  for (let i = 1; i < KESHDA_OYLAR; i++) chegara = oldingiOy(chegara);
  const ochiriladi: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith(DAVOMAT_KESH_PREFIKSI)) continue;
    const oy = k.slice(DAVOMAT_KESH_PREFIKSI.length);
    if (oy < chegara && oy !== ochiqOy) ochiriladi.push(k);
  }
  ochiriladi.forEach((k) => localStorage.removeItem(k));
  // Eski umumiy yozuvning shu qurilmadagi nusxasi endi kerak emas (bazada zaxira turibdi)
  localStorage.removeItem(DAVOMAT_KALITI);
}

// Oyni bazadan olish (keshni yangilaydi). Internet bo'lmasa — null (kesh o'zgarmaydi).
export async function davomatOyiniYangilash(oy: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`/api/davomat?oy=${oy}&t=${Date.now()}`, { cache: 'no-store' });
    if (res.status === 401) {
      sessiyaTugadi();
      return null;
    }
    if (!res.ok) return null;
    const bazadagi = (await res.json())?.davomat;
    if (!bazadagi || typeof bazadagi !== 'object') return null;
    const kalit = davomatKeshKaliti(oy);
    const matn = JSON.stringify(bazadagi);
    if (localStorage.getItem(kalit) !== matn) {
      yozish(kalit, matn);
      davomatKeshlariniTozalash(oy);
      yangilandiDeb([kalit]);
    }
    return davomatOyi(oy);
  } catch {
    return null;
  }
}

let davomatTaymeri: number | null = null;

// Bitta katakni yozish: darhol shu qurilmaga (o'sha oyning keshiga), 700 ms dan keyin bazaga (faqat shu katak)
export function davomatKatakYozish(katak: string, qiymat: unknown) {
  const oy = davomatKatakOyi(katak);
  if (oy) {
    try {
      yozish(davomatKeshKaliti(oy), JSON.stringify({ ...davomatKeshi(oy), [katak]: qiymat }));
    } catch {}
  }
  yozish(DAVOMAT_NAVBATI, JSON.stringify({ ...davomatNavbati(), [katak]: qiymat }));
  if (davomatTaymeri) clearTimeout(davomatTaymeri);
  davomatTaymeri = window.setTimeout(() => {
    davomatTaymeri = null;
    yuborishYokiNavbat(DAVOMAT_IDSI);
  }, 700);
}

async function davomatniYuborish(): Promise<Natija> {
  const yuborilgan = davomatNavbati();
  if (Object.keys(yuborilgan).length === 0) return 'ok';
  const { natija, javob } = await postBatafsil('/api/davomat', { kataklar: yuborilgan });
  if (natija === 'xato') return 'xato';
  // Oy yopilgani sababli server qabul qilmagan kataklar — qizil ogohlantirish (qaysi xodimning qaysi kuni), boshqa ma'lumotlardagi kabi
  if (natija === 'ok' && Array.isArray(javob?.rad) && javob.rad.length > 0) davomatRadEtildi(javob.rad.map(String));
  // Yuborilgan (yoki yopilgan oy sababli rad etilgan) kataklarni navbatdan olib tashlaymiz,
  // agar shu orada ular yana o'zgarmagan bo'lsa
  const hozirgi = davomatNavbati();
  Object.keys(yuborilgan).forEach((k) => {
    if (JSON.stringify(hozirgi[k]) === JSON.stringify(yuborilgan[k])) delete hozirgi[k];
  });
  yozish(DAVOMAT_NAVBATI, JSON.stringify(hozirgi));
  return natija;
}

// Rad etilgan davomat kataklari ("<ishchiId>_<oy>_<kun>") -> har oy uchun bitta ogohlantirish:
// "oy yopilgandan keyin yetib keldi va saqlanmadi — Ali Valiyev: 28-kun; Vali Aliyev: 29, 30-kun"
function davomatRadEtildi(kataklar: string[]) {
  const oylar = new Map<string, Map<string, number[]>>(); // oy -> xodim ID -> kunlar
  kataklar.forEach((k) => {
    const m = k.match(/^(.+)_(\d{4}-\d{2})_(\d{1,2})$/);
    if (!m) return;
    const [, id, oy, kun] = m;
    if (!oylar.has(oy)) oylar.set(oy, new Map());
    const xodimlar = oylar.get(oy)!;
    xodimlar.set(id, [...(xodimlar.get(id) ?? []), Number(kun)]);
  });
  oylar.forEach((xodimlar, oy) => {
    const ismlar: Record<string, string> = {};
    try {
      const royxat = JSON.parse(localStorage.getItem(`zavod_ishchilar_${oy}`) || '[]');
      if (Array.isArray(royxat)) royxat.forEach((x) => x && x.id !== undefined && (ismlar[String(x.id)] = String(x.ism ?? '').trim()));
    } catch {}
    const qismlar = Array.from(xodimlar.entries()).map(
      ([id, kunlar]) => `${ismlar[id] || `xodim ${id}`}: ${Array.from(new Set(kunlar)).sort((a, b) => a - b).join(', ')}-kun`
    );
    saqlanmadiDeb(`zavod_davomat_${oy}`, `oy yopilgandan keyin yetib keldi va saqlanmadi — ${qismlar.join('; ')}`);
  });
}

// ============================================================
// VERSIYA VA BIRLASHTIRISH
// Har bir kalit uchun "asos" — bazadan oxirgi olingan (yoki saqlangan) nusxa va uning versiyasi.
// Saqlashda server shu versiyani tekshiradi; bazada yangirog'i bo'lsa — 409, qurilma birlashtirib qayta yuboradi.
// ============================================================
const ASOS_PREFIKSI = '_zavod_asos__';
const ASOS_TAYYOR = '_zavod_asos_tayyor'; // kamida bir marta to'liq olingan (shundan keyin yangi kalit "asos: null" bilan ketadi)
const OXIRGI_TORTISH = '_zavod_oxirgi_tortish';
const ZIDDIYATLAR = '_zavod_ziddiyatlar';
const SAQLANMADI = '_zavod_saqlanmadi';

type Asos = { v: string; q: string };

function asosOl(kalit: string): Asos | null {
  try {
    const a = JSON.parse(localStorage.getItem(ASOS_PREFIKSI + kalit) || 'null');
    return a && typeof a.v === 'string' && typeof a.q === 'string' ? a : null;
  } catch {
    return null;
  }
}

function asosYoz(kalit: string, v: unknown, q: string) {
  if (kalit === DAVOMAT_KALITI || !v) return; // davomat katakma-katak saqlanadi
  try {
    yozish(ASOS_PREFIKSI + kalit, JSON.stringify({ v: new Date(String(v)).toISOString(), q }));
  } catch {}
}

const qiymatMatni = (q: unknown) => (typeof q === 'string' ? q : JSON.stringify(q ?? null));

// Boshqa qurilmadan yangi ma'lumot kelganda sahifalar o'z ekranini yangilaydi (sahifa qayta yuklanmaydi)
function yangilandiDeb(kalitlar: string[]) {
  if (kalitlar.length) window.dispatchEvent(new CustomEvent('zavod_xotira_yangilandi', { detail: { kalitlar } }));
}

// --- Jiddiy ogohlantirishlar ---
export type SaqlangZiddiyat = Ziddiyat & { id: string; vaqt: number; korildi?: boolean };

export function ziddiyatlar(): SaqlangZiddiyat[] {
  try {
    const r = JSON.parse(localStorage.getItem(ZIDDIYATLAR) || '[]');
    return Array.isArray(r) ? r : [];
  } catch {
    return [];
  }
}

function ziddiyatlarniQoshish(yangi: Ziddiyat[]) {
  if (!yangi.length) return;
  const vaqt = Date.now();
  const royxat = [...yangi.map((z, i) => ({ ...z, id: `${vaqt}_${i}`, vaqt })), ...ziddiyatlar()].slice(0, 30);
  yozish(ZIDDIYATLAR, JSON.stringify(royxat));
  window.dispatchEvent(new Event('zavod_ziddiyat'));
}

export function ziddiyatniKorildi(id: string) {
  yozish(ZIDDIYATLAR, JSON.stringify(ziddiyatlar().map((z) => (z.id === id ? { ...z, korildi: true } : z))));
  window.dispatchEvent(new Event('zavod_ziddiyat'));
}

export type Saqlanmagan = { vaqt: number; kalit: string; sabab: string; korildi?: boolean };

export function saqlanmaganlar(): Saqlanmagan[] {
  try {
    const r = JSON.parse(localStorage.getItem(SAQLANMADI) || '[]');
    return Array.isArray(r) ? r : [];
  } catch {
    return [];
  }
}

export function saqlanmaganlarniKorildi() {
  yozish(SAQLANMADI, JSON.stringify(saqlanmaganlar().map((r) => ({ ...r, korildi: true })).slice(0, 30)));
  window.dispatchEvent(new Event('zavod_saqlanmadi'));
}

function saqlanmadiDeb(kalit: string, sabab: string) {
  yozish(SAQLANMADI, JSON.stringify([{ vaqt: Date.now(), kalit, sabab }, ...saqlanmaganlar()].slice(0, 30)));
  window.dispatchEvent(new Event('zavod_saqlanmadi'));
}

// Kalitning odamga tushunarli nomi (ogohlantirishlar uchun)
export function kalitNomi(kalit: string): string {
  const oy = kalit.match(/(\d{4})-(\d{2})$/);
  const oyM = oy ? ` (${oy[2]}.${oy[1]})` : '';
  if (kalit.startsWith('zavod_eslatmalar_')) return `Avans daftari${oyM}`;
  if (kalit.startsWith('zavod_premiyalar_')) return `Premiya${oyM}`;
  if (kalit === 'zavod_brendlar') return "Brendlar ro'yxati";
  if (kalit.startsWith('zavod_ishchilar_')) return `Ishchilar ro'yxati${oyM}`;
  if (kalit.startsWith('zavod_moshina_')) return 'Texnik xizmat';
  if (kalit.startsWith('zavod_brak_')) return `Braklar sozlamasi${oyM}`;
  if (kalit.startsWith('zavod_davomat_')) return `Davomat${oyM}`;
  return 'Sozlamalar';
}

async function xotiraniYuborish(kalit: string, urinish = 0): Promise<Natija> {
  const qiymat = localStorage.getItem(kalit);
  if (qiymat === null) return 'ok';
  const asos = asosOl(kalit);
  const malumot: Record<string, unknown> = { kalit, qiymat };
  if (asos) malumot.asos = asos.v;
  else if (localStorage.getItem(ASOS_TAYYOR)) malumot.asos = null;

  const { natija, status, javob } = await postBatafsil('/api/xotira', malumot);
  if (natija === 'ok') {
    asosYoz(kalit, javob?.updatedAt, qiymat);
    return 'ok';
  }

  // Bazada yangiroq nusxa — birlashtiramiz va qayta yuboramiz
  if (status === 409 && javob && urinish < 3) {
    const bazadagi = qiymatMatni(javob.qiymat);
    const hozirgi = localStorage.getItem(kalit) ?? qiymat;
    const r = birlashtir(kalit, asos?.q ?? null, hozirgi, bazadagi);
    yozish(kalit, r.qiymat);
    asosYoz(kalit, javob.updatedAt, bazadagi);
    ziddiyatlarniQoshish(r.ziddiyatlar);
    yangilandiDeb([kalit]);
    if (r.qiymat === bazadagi) return 'ok';
    return xotiraniYuborish(kalit, urinish + 1);
  }

  if (natija === 'rad') saqlanmadiDeb(kalit, String(javob?.xato || 'Server qabul qilmadi'));
  return natija;
}

// Bazadan yangiliklarni olish. toliq=true — hammasi (ilova ochilganda), aks holda faqat oxirgi tekshiruvdan keyin o'zgarganlar
let tortilmoqda = false;
export async function bazadanTortish(toliq = false): Promise<void> {
  if (tortilmoqda) return;
  tortilmoqda = true;
  try {
    const dan = toliq ? null : localStorage.getItem(OXIRGI_TORTISH);
    const res = await fetch(`/api/xotira${dan ? `?dan=${encodeURIComponent(dan)}` : ''}`, { cache: 'no-store' });
    if (res.status === 401) {
      sessiyaTugadi();
      return;
    }
    if (!res.ok) return;
    const malumotlar = await res.json();
    if (!Array.isArray(malumotlar)) return;

    let engKech = dan ? Date.parse(dan) : 0;
    const ozgargan: string[] = [];
    const yangiZiddiyatlar: Ziddiyat[] = [];

    malumotlar.forEach((item: { kalit: string; qiymat: unknown; updatedAt?: string }) => {
      const v = item.updatedAt ? Date.parse(item.updatedAt) : 0;
      if (v > engKech) engKech = v;
      if (!sinxronlanadimi(item.kalit)) return;
      const kalit = item.kalit;
      const bazadagi = qiymatMatni(item.qiymat);
      const mahalliy = localStorage.getItem(kalit);

      // Shu qurilmada hali yuborilmagan o'zgarish bor — ustidan yozmaymiz, birlashtiramiz
      if (yuborilmaganmi(kalit)) {
        const asos = asosOl(kalit);
        if (mahalliy !== null && mahalliy !== bazadagi && (!asos || Date.parse(asos.v) !== v)) {
          const r = birlashtir(kalit, asos?.q ?? null, mahalliy, bazadagi);
          if (r.qiymat !== mahalliy) {
            yozish(kalit, r.qiymat);
            ozgargan.push(kalit);
          }
          yangiZiddiyatlar.push(...r.ziddiyatlar);
        }
        asosYoz(kalit, item.updatedAt, bazadagi);
        return;
      }

      if (mahalliy !== bazadagi) {
        yozish(kalit, bazadagi);
        ozgargan.push(kalit);
      }
      asosYoz(kalit, item.updatedAt, bazadagi);
    });

    if (toliq) yozish(ASOS_TAYYOR, '1');
    // 5 soniya ustma-ust: shu paytda saqlangan narsa o'tkazib yuborilmasin (qayta ko'rish zarar qilmaydi)
    if (engKech) yozish(OXIRGI_TORTISH, new Date(engKech - 5000).toISOString());
    ziddiyatlarniQoshish(yangiZiddiyatlar);
    yangilandiDeb(ozgargan);
  } catch (err) {
    console.error('Bazadan olishda xato:', err);
  } finally {
    tortilmoqda = false;
  }
}

async function idniYuborish(id: string): Promise<Natija> {
  if (id.startsWith('x:')) return xotiraniYuborish(id.slice(2));
  if (id.startsWith('s:')) {
    const [sana, smena] = id.slice(2).split('|');
    return ketmaKet(id, async (): Promise<Natija> => {
      // Navbat kelganda eng oxirgi holat o'qiladi
      const matn = localStorage.getItem(smenaMahalliyKaliti(sana, smena));
      if (!matn) return 'ok';
      let malumot: any;
      try {
        malumot = JSON.parse(matn);
      } catch {
        return 'rad';
      }
      const { natija, status } = await postBatafsil('/api/smena', { ...malumot, asos: smenaAsosiniOl(sana, smena) });
      // Asos faqat muvaffaqiyatli saqlangandan keyin yangilanadi (internet uzilsa — eski asos bilan qayta yuboriladi)
      if (natija === 'ok') smenaAsosiniYoz(sana, smena, malumot);
      if (natija === 'rad' && status === 403) arxivRadEtdi(sana, smena, malumot);
      return natija;
    });
  }
  if (id === DAVOMAT_IDSI) return davomatniYuborish();
  if (id.startsWith('h:')) {
    const [sana, smena] = id.slice(2).split('|');
    return postQilish('/api/hisobot/smena', { sana, smena });
  }
  return 'ok';
}

// Darhol yuborish; bo'lmasa navbatga qo'yish
export async function yuborishYokiNavbat(id: string): Promise<Natija> {
  const natija = await idniYuborish(id);
  if (natija === 'xato') {
    ulanmagan = true;
    navbatniYozish([...navbat(), id]);
  } else {
    if (natija === 'ok') ulanmagan = false;
    if (navbatdami(id)) navbatniYozish(navbat().filter((x) => x !== id));
    else holatniTarqatish();
  }
  return natija;
}

// Navbatdagilarni ketma-ket yuborish (birinchi ulanish xatosida to'xtaydi)
export async function navbatniYuborish() {
  if (yuborilmoqda || navbat().length === 0) return;
  yuborilmoqda = true;
  holatniTarqatish();
  for (const id of navbat()) {
    const natija = await idniYuborish(id);
    if (natija === 'xato') {
      ulanmagan = true;
      break;
    }
    ulanmagan = false;
    navbatniYozish(navbat().filter((x) => x !== id));
  }
  yuborilmoqda = false;
  holatniTarqatish();
}

// --- Xotira kalitlarini kechiktirib yuborish (tez-tez bosishda faqat oxirgi qiymat ketadi) ---
const taymerlar = new Map<string, number>();

export function kechiktiribYuborish(kalit: string, ms = 700) {
  const eski = taymerlar.get(kalit);
  if (eski) clearTimeout(eski);
  taymerlar.set(
    kalit,
    window.setTimeout(() => {
      taymerlar.delete(kalit);
      yuborishYokiNavbat(xotiraIdsi(kalit));
    }, ms)
  );
}

// Sahifa yopilayotganda kutib turganlarni darhol jo'natish
export function kutayotganlarniDarholYuborish() {
  if (davomatTaymeri) {
    clearTimeout(davomatTaymeri);
    davomatTaymeri = null;
    yuborishYokiNavbat(DAVOMAT_IDSI);
  }
  taymerlar.forEach((t, kalit) => {
    clearTimeout(t);
    yuborishYokiNavbat(xotiraIdsi(kalit));
  });
  taymerlar.clear();
}

// --- TIZIMDAN CHIQISH (K15) ---
// Sahifalardagi kechiktirilgan saqlashlar (masalan, Rulonlar sahifasi smenani 1.2 soniyadan keyin yuboradi).
// Chiqishdan oldin ular ham darhol yuboriladi — oxirgi soniyadagi o'zgarish yo'qolmasin.
const kutayotganYuborishlar = new Set<() => Promise<unknown> | undefined>();
export function kutayotganYuborishniRoyxatga(fn: () => Promise<unknown> | undefined): () => void {
  kutayotganYuborishlar.add(fn);
  return () => {
    kutayotganYuborishlar.delete(fn);
  };
}

// Chiqishdan oldin: kutib turgan va navbatdagi hamma o'zgarishni yuborishga urinish.
// Natija — hali serverga yetmagan o'zgarishlar soni (0 — hammasi serverda; ekrandagi "N ta o'zgarish" bilan bir xil sanoq).
export async function chiqishOldidanYuborish(): Promise<number> {
  const ishlar: Promise<unknown>[] = [];
  kutayotganYuborishlar.forEach((fn) => {
    const p = fn();
    if (p) ishlar.push(p);
  });
  if (davomatTaymeri) {
    clearTimeout(davomatTaymeri);
    davomatTaymeri = null;
    ishlar.push(yuborishYokiNavbat(DAVOMAT_IDSI));
  }
  taymerlar.forEach((t, kalit) => {
    clearTimeout(t);
    ishlar.push(yuborishYokiNavbat(xotiraIdsi(kalit)));
  });
  taymerlar.clear();
  await Promise.allSettled(ishlar);
  // Navbat hozir boshqa joydan yuborilayotgan bo'lsa — tugashini kutamiz (ko'pi bilan 30 soniya)
  for (let i = 0; yuborilmoqda && i < 150; i++) await new Promise((r) => setTimeout(r, 200));
  await navbatniYuborish();
  return navbat().length;
}

// Chiqishda qurilma tozalanadi: barcha ish ma'lumotlari (ishchilar, avans daftari, sozlamalar, davomat, smena nusxalari,
// yuborish navbati) o'chiriladi — boshqa odam shu qurilmaga kirsa, oldingisining ma'lumoti va o'zgarishlari qolmaydi.
// Faqat qurilma sozlamalari qoladi (yorug'/qorong'i rejim). Keyingi kirishda hammasi serverdan qayta yuklanadi.
const QURILMA_SOZLAMALARI = [REJIM_KALITI, KOCHISH_BELGISI];
export function qurilmaniTozalash() {
  if (davomatTaymeri) clearTimeout(davomatTaymeri);
  davomatTaymeri = null;
  taymerlar.forEach((t) => clearTimeout(t));
  taymerlar.clear();
  const ochiriladi: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && (k.startsWith('zavod_') || k.startsWith('_zavod_')) && !QURILMA_SOZLAMALARI.includes(k)) ochiriladi.push(k);
  }
  ochiriladi.forEach((k) => localStorage.removeItem(k));
}

// Bu kalit hali bazaga yetib bormaganmi (shunda bazadagi nusxa uning ustiga yozilmaydi)
export const yuborilmaganmi = (kalit: string) => taymerlar.has(kalit) || navbatdami(xotiraIdsi(kalit));

// --- Bir martalik ko'chish: yangi tizimdan oldin shu kompyuterda kiritilgan ma'lumotlarni navbatga qo'yish ---
// (Avval baza ulanmaganda kiritilgan ma'lumotlar bazaga hech qachon yetib bormagan bo'lishi mumkin)
export function birinchiMartaNavbatgaQoyish() {
  if (localStorage.getItem(KOCHISH_BELGISI)) return;
  const idlar: string[] = [];
  const chegara = sanagaKunQoshish(toshkentSana(), -60);
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    const smena = k.match(/^zavod_smena_(\d{4}-\d{2}-\d{2})_(.+)$/);
    if (smena) {
      if (smena[1] >= chegara) idlar.push(smenaIdsi(smena[1], smena[2]));
    } else if (sinxronlanadimi(k)) {
      idlar.push(xotiraIdsi(k));
    }
  }
  navbatniYozish([...navbat(), ...idlar]);
  yozish(KOCHISH_BELGISI, '1');
}

// --- Eski mahalliy smena nusxalarini tozalash ---
// Brauzer xotirasi kichik (taxminan 5 MB). Yillar davomida to'lib qolmasligi uchun 45 kundan eski
// smenalarning MAHALLIY nusxasi o'chiriladi (bazada to'liq saqlanib qoladi). Navbatdagilarga tegilmaydi.
export function eskiNusxalarniTozalash(kunlar = 45) {
  const chegara = sanagaKunQoshish(toshkentSana(), -kunlar);
  const kutmoqda = navbat();
  const ochiriladi: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    const m = k?.match(/^zavod_smena_(\d{4}-\d{2}-\d{2})_(.+)$/);
    if (k && m && m[1] < chegara && !kutmoqda.includes(smenaIdsi(m[1], m[2]))) ochiriladi.push(k);
    const a = k?.match(/^_zavod_smena_asos__(\d{4}-\d{2}-\d{2})_(.+)$/);
    if (k && a && a[1] < chegara && !kutmoqda.includes(smenaIdsi(a[1], a[2]))) ochiriladi.push(k);
  }
  ochiriladi.forEach((k) => localStorage.removeItem(k));
}
