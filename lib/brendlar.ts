// ============================================================
// BREND RO'YXATI — Rulonlar → moshina kartasi → Brend maydoni (components/ApparatCard.tsx, BrendMaydoni)
// Bitta umumiy ro'yxat (oyga bog'liq emas): zavod_brendlar = ["Adidas", "Nike", ...]. Admin va master qo'shadi va o'chiradi.
// Kartada brend avvalgidek oddiy matn bo'lib saqlanadi: ro'yxatdan o'chirilgan brend eski kartalarda, Arxivda
// va smena hisobotida o'zgarmaydi.
// ============================================================
export const BRENDLAR_KALITI = 'zavod_brendlar';

// "  adidas " = "Adidas" = "ADIDAS" — bitta brend (takror qo'shilmaydi)
export const brendNomi = (b: unknown) => String(b ?? '').trim().replace(/\s+/g, ' ');
export const brendKaliti = (b: unknown) => brendNomi(b).toLowerCase();

// Saqlangan qiymatdan toza ro'yxat: bo'sh va takror nomlarsiz (birinchi yozilgani qoladi)
export function brendlarRoyxati(qiymat: unknown): string[] {
  let r: unknown = qiymat;
  if (typeof r === 'string') {
    try {
      r = JSON.parse(r);
    } catch {
      r = [];
    }
  }
  if (!Array.isArray(r)) return [];
  const korilgan = new Set<string>();
  const natija: string[] = [];
  r.forEach((b) => {
    const nom = brendNomi(b);
    const k = nom.toLowerCase();
    if (nom && !korilgan.has(k)) {
      korilgan.add(k);
      natija.push(nom);
    }
  });
  return natija;
}

// Ikki qurilma bir vaqtda o'zgartirsa (lib/birlashtirish.ts): ikkalasi qo'shgan brendlar qoladi,
// birida o'chirilgani o'chadi — bir qurilma ikkinchisining ustidan yozmaydi
export function brendlarniBirlashtirish(asos: unknown, men: unknown, ular: unknown): string[] {
  const A = new Set(brendlarRoyxati(asos).map(brendKaliti));
  const M = brendlarRoyxati(men);
  const U = brendlarRoyxati(ular);
  const mK = new Set(M.map(brendKaliti));
  const uK = new Set(U.map(brendKaliti));
  const qoladi = (k: string) => (A.has(k) ? mK.has(k) && uK.has(k) : true);
  return brendlarRoyxati([...M, ...U].filter((b) => qoladi(brendKaliti(b))));
}

// --- Brauzer (localStorage; bazaga BazaSinxron o'zi yuboradi) ---
export function brendlarniOqish(): string[] {
  try {
    return brendlarRoyxati(localStorage.getItem(BRENDLAR_KALITI) || '[]');
  } catch {
    return [];
  }
}

// Qo'shish: shunday brend allaqachon bo'lsa — o'sha nom qaytadi (takror qo'shilmaydi)
export function brendQoshish(nom: string): string {
  const toza = brendNomi(nom);
  const royxat = brendlarniOqish();
  const bor = royxat.find((b) => brendKaliti(b) === brendKaliti(toza));
  if (bor || !toza) return bor || '';
  localStorage.setItem(BRENDLAR_KALITI, JSON.stringify([...royxat, toza]));
  return toza;
}

export function brendOchirish(nom: string) {
  localStorage.setItem(BRENDLAR_KALITI, JSON.stringify(brendlarniOqish().filter((b) => brendKaliti(b) !== brendKaliti(nom))));
}
