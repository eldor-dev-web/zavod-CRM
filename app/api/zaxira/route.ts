import { NextRequest, NextResponse } from 'next/server';
import { sorovRoli } from '@/lib/sessiya';
import { zaxiraHolati, zaxiraOmbori } from '@/lib/zaxira';

// ZAXIRA HOLATI (faqat admin): Sozlamalardagi "Zaxira" qatori va Asosiy paneldagi "Diqqat" uchun.
// Faqat ko'rsatadi — tugma yo'q, zaxira o'zi har kuni 11:00 da olinadi (/api/zaxira/olish).
export async function GET(req: NextRequest) {
  if ((await sorovRoli(req)) !== 'admin') return NextResponse.json({ xato: 'Faqat admin uchun' }, { status: 403 });
  const ombor = zaxiraOmbori();
  const h = await zaxiraHolati(!!ombor?.sinov);
  return NextResponse.json({
    sozlangan: !!ombor,
    sinov: !!ombor?.sinov,
    oxirgi: h?.oxirgi ? { sana: h.oxirgi.sana, vaqt: h.oxirgi.vaqt } : null,
    xato: h?.holat === 'xato'
  });
}
