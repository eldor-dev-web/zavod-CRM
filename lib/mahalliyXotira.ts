// Brauzer xotirasi (localStorage) bilan ishlash uchun yordamchilar.
// Faqat brauzerda (client component'larda) chaqiriladi.

import { faolIshchilar, KALIT, yangiOyNusxasi, type Ishchi } from '@/lib/hisob';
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

// "Shu oy ko'chirildi" belgisi: ishchilar yangi oyga oyiga faqat BIR MARTA ko'chiriladi.
// Belgi bor oyda ro'yxatga hech qachon avtomatik tegilmaydi — qo'shish/olib tashlashni admin o'zi boshqaradi.
export const kochirishBelgisi = (oy: string) => `zavod_kochirildi_ishchilar_${oy}`;

// Tanlangan oyning ishchilar ro'yxati.
// Joriy oy ro'yxati yo'q yoki bo'sh bo'lsa va bu oy hali ko'chirilmagan bo'lsa — oxirgi to'liq oydagi HAMMA xodim
// barcha ma'lumoti (ism, lavozim, telefon...) va o'sha ID'lari bilan BIR MARTA ko'chiriladi. Shunda xodimning davomati,
// braki, botdagi oyligi bitta ID bilan bog'langan qoladi. (Server ham 1-sanada 08:00 da shuni qiladi — lib/oylikServer.ts.)
export function oyIshchilari(oy: string): Ishchi[] {
  const kalit = KALIT.ishchilar(oy);
  const saqlangan = oqish<unknown>(kalit, null);
  const royxat = Array.isArray(saqlangan) ? (saqlangan as Ishchi[]) : [];
  if (faolIshchilar(royxat).length > 0) return royxat;

  // O'tgan oylar uchun ro'yxat o'ylab topilmaydi
  const joriyOy = toshkentOy();
  if (oy < joriyOy) return royxat;
  // Bu oy allaqachon ko'chirilgan — qayta tegmaymiz
  if (oy === joriyOy && localStorage.getItem(kochirishBelgisi(oy)) !== null) return royxat;

  const oldingiKalitlar: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && /^zavod_ishchilar_\d{4}-\d{2}$/.test(k) && k < kalit) oldingiKalitlar.push(k);
  }
  oldingiKalitlar.sort().reverse();

  for (const k of oldingiKalitlar) {
    const xodimlar = faolIshchilar(oqish<unknown>(k, []));
    if (xodimlar.length === 0) continue;

    // Hamma xodim, barcha ma'lumoti bilan (soni va lavozimidan qat'i nazar); o'tgan oydagi lavozim o'zgarishlari olinmaydi
    const nusxa: Ishchi[] = xodimlar.map(yangiOyNusxasi);

    // Faqat joriy oy saqlanadi (kelgusi oyni ko'rganda — faqat ko'rsatiladi: haqiqiy ko'chirish o'sha oyning 1-sanasida).
    // Saqlashga ruxsati borlar: admin, master
    const rol = joriyRol();
    if (oy === joriyOy && (rol === 'admin' || rol === 'master')) {
      localStorage.setItem(kalit, JSON.stringify(nusxa));
      localStorage.setItem(kochirishBelgisi(oy), JSON.stringify({ manba: k.slice(-7), soni: nusxa.length, vaqt: new Date().toISOString() }));
    }
    return nusxa;
  }
  return royxat;
}
