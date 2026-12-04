// Brauzer xotirasi (localStorage) bilan ishlash uchun yordamchilar.
// Faqat brauzerda (client component'larda) chaqiriladi.

import { faolIshchilar, KALIT, type Ishchi } from '@/lib/hisob';
import { toshkentOy } from '@/lib/sana';

export function oqish<T>(kalit: string, standart: T): T {
  try {
    const matn = localStorage.getItem(kalit);
    return matn === null ? standart : (JSON.parse(matn) as T);
  } catch {
    return standart;
  }
}

export function joriyRol(): string {
  return oqish<{ rol?: string }>('zavod_foydalanuvchi', {}).rol || '';
}

// Tanlangan oyning ishchilar ro'yxati.
// Bu oy uchun ro'yxat yo'q YOKI bo'sh bo'lsa (yangi oy boshlandi), oxirgi to'liq oydagi HAMMA xodim
// barcha ma'lumoti (ism, lavozim, telefon...) va o'sha ID'lari bilan ko'chiriladi. Shunda yangi oyda ham
// ro'yxat darrov chiqadi va xodimning davomati, braki, botdagi oyligi bitta ID bilan bog'langan qoladi.
// (Server ham har kuni 08:00 da shuni tekshiradi — lib/oylikServer.ts, oyIshchilariniTaminlash.)
export function oyIshchilari(oy: string): Ishchi[] {
  const kalit = KALIT.ishchilar(oy);
  const saqlangan = oqish<unknown>(kalit, null);
  if (Array.isArray(saqlangan) && faolIshchilar(saqlangan).length > 0) return saqlangan as Ishchi[];

  // O'tgan oylarni ko'rganda ro'yxatni o'ylab topmaymiz: faqat joriy va keyingi oylar uchun ko'chiramiz
  if (oy < toshkentOy()) return Array.isArray(saqlangan) ? (saqlangan as Ishchi[]) : [];

  const oldingiKalitlar: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && /^zavod_ishchilar_\d{4}-\d{2}$/.test(k) && k < kalit) oldingiKalitlar.push(k);
  }
  oldingiKalitlar.sort().reverse();

  for (const k of oldingiKalitlar) {
    const xodimlar = faolIshchilar(oqish<unknown>(k, []));
    if (xodimlar.length === 0) continue;

    // Hamma xodim, barcha ma'lumoti bilan (soni va lavozimidan qat'i nazar)
    const nusxa: Ishchi[] = xodimlar.map((x) => ({ ...x, ism: String(x.ism).trim() }));

    // Ro'yxatni faqat uni o'zgartirishga ruxsati borlar saqlaydi (admin, master)
    const rol = joriyRol();
    if (rol === 'admin' || rol === 'master') localStorage.setItem(kalit, JSON.stringify(nusxa));
    return nusxa;
  }
  return Array.isArray(saqlangan) ? (saqlangan as Ishchi[]) : [];
}
