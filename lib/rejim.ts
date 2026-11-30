// ============================================================
// YORUG' / QORONG'I REJIM (faqat brauzerda). Har qurilma o'z tanlovini eslab qoladi — boshqa qurilmalarga ta'sir
// qilmaydi (kalit "_zavod_" bilan boshlanadi, bazaga yuborilmaydi). Boshida — Yorug'.
// Sahifa chizilishidan oldin qo'llanadi (app/layout.tsx dagi kichik skript) — oq "chaqnash" bo'lmaydi.
// ============================================================

export type Rejim = 'yorug' | 'qorongu';
export const REJIM_KALITI = '_zavod_rejim';
export const REJIMLAR: { qiymat: Rejim; nomi: string; ikonka: 'quyosh' | 'oy' }[] = [
  { qiymat: 'yorug', nomi: "Yorug'", ikonka: 'quyosh' },
  { qiymat: 'qorongu', nomi: "Qorong'u", ikonka: 'oy' }
];

export function rejimniOqish(): Rejim {
  try {
    return localStorage.getItem(REJIM_KALITI) === 'qorongu' ? 'qorongu' : 'yorug';
  } catch {
    return 'yorug';
  }
}

export function rejimniSaqlash(r: Rejim) {
  try {
    localStorage.setItem(REJIM_KALITI, r);
  } catch {}
  document.documentElement.setAttribute('data-mode', r === 'qorongu' ? 'dark' : 'light');
}

// app/layout.tsx <head> ichida: sahifa chizilishidan oldin ishlaydi (React yuklanishini kutmaydi)
export const REJIM_SKRIPTI = `(function(){try{var q=localStorage.getItem('${REJIM_KALITI}')==='qorongu';document.documentElement.setAttribute('data-mode',q?'dark':'light');}catch(e){}})();`;
