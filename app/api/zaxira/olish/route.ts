import { NextRequest, NextResponse } from 'next/server';
import { sorovRoli } from '@/lib/sessiya';
import { zaxiraOlish } from '@/lib/zaxira';
import { toshkentSana } from '@/lib/sana';

// Ish vaqti chegarasi (soniya)
export const maxDuration = 60;

// AVTOMATIK ZAXIRA: har kecha 04:00 da (Toshkent) Vercel o'zi chaqiradi (vercel.json -> crons).
// Bugungi zaxira allaqachon olingan bo'lsa — hech narsa qilmaydi. Olinmasa — 12:00 da /api/hisobot/tekshir yana urinadi.
// Kompyuterda (npm run dev) sinash uchun admin bu manzilni brauzerda ochishi mumkin — fayl .next/zaxira-sinov/ ga yoziladi.
export async function GET(req: NextRequest) {
  const kalit = process.env.CRON_SECRET;
  const cron = !!kalit && req.headers.get('authorization') === `Bearer ${kalit}`;
  const sinov = process.env.NODE_ENV !== 'production' && (await sorovRoli(req)) === 'admin';
  if (!cron && !sinov) return NextResponse.json({ xato: 'Ruxsat yo\'q' }, { status: 401 });

  const natija = await zaxiraOlish(toshkentSana(), { tur: 'kechki' });
  return NextResponse.json({ ok: natija.holat !== 'xato', ...natija }, { status: natija.holat === 'xato' ? 500 : 200 });
}
