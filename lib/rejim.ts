// ============================================================
// YORUG' / QORONG'I REJIM (faqat brauzerda). Har qurilma o'z tanlovini eslab qoladi — boshqa qurilmalarga ta'sir
// qilmaydi (kalit "_zavod_" bilan boshlanadi, bazaga yuborilmaydi). Boshida — Yorug'.
// "Avtomatik" — telefon yoki kompyuterning o'z sozlamasiga qarab (u o'zgarsa, sayt ham darhol o'zgaradi).
// Sahifa chizilishidan oldin qo'llanadi (app/layout.tsx dagi kichik skript) — oq "chaqnash" bo'lmaydi.
// ============================================================

export type Rejim = 'yorug' | 'qorongu' | 'avto';
export const REJIM_KALITI = '_zavod_rejim';
export const REJIMLAR: { qiymat: Rejim; nomi: string; ikonka: 'quyosh' | 'oy' | 'avto' }[] = [
  { qiymat: 'yorug', nomi: "Yorug'", ikonka: 'quyosh' },
  { qiymat: 'qorongu', nomi: "Qorong'u", ikonka: 'oy' },
  { qiymat: 'avto', nomi: 'Avtomatik', ikonka: 'avto' }
];

const tizimQoronguMi = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;

export function rejimniOqish(): Rejim {
  try {
    const r = localStorage.getItem(REJIM_KALITI);
    return r === 'qorongu' || r === 'avto' ? r : 'yorug';
  } catch {
    return 'yorug';
  }
}

export function rejimniQollash(r: Rejim) {
  const qorongu = r === 'qorongu' || (r === 'avto' && tizimQoronguMi());
  document.documentElement.setAttribute('data-mode', qorongu ? 'dark' : 'light');
}

export function rejimniSaqlash(r: Rejim) {
  try {
    localStorage.setItem(REJIM_KALITI, r);
  } catch {}
  rejimniQollash(r);
}

// app/layout.tsx <head> ichida: sahifa chizilishidan oldin ishlaydi (React yuklanishini kutmaydi)
export const REJIM_SKRIPTI = `(function(){try{var r=localStorage.getItem('${REJIM_KALITI}');var q=r==='qorongu'||(r==='avto'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-mode',q?'dark':'light');}catch(e){}})();`;
