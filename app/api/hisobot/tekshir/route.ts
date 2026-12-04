import { NextRequest, NextResponse } from 'next/server';
import { joriySmenaYozuvi } from '@/lib/joriySmena';
import { kechiktirilganHisobotniYuborish, type KechiktirilganNatija } from '@/lib/hisobot';
import { oylikQaydnomasiniYuborish } from '@/lib/oylikQaydnoma';
import { zaxiraOlish } from '@/lib/zaxira';
import { toshkentSana } from '@/lib/sana';

// Ish vaqti chegarasi (soniya)
export const maxDuration = 60;

// Qo'shimcha budilnik (vercel.json -> crons). Hozir bepul tarifda har kuni 12:00 da;
// Vercel Pro'ga o'tilganda — har 15 daqiqada ("*/15 * * * *"), shunda hech qaysi sahifa ochiq bo'lmasa ham hisobot aniq 3 soatda ketadi.
// Faqat yuborilmay qolgan narsani yuboradi (yuborilgani qayta ketmaydi):
//  1) tugagan smenaga 3 soat bo'lgan va hisoboti hali yuborilmagan bo'lsa — kanalga;
//  2) o'tgan oy oylik qaydnomasi hali ketmagan bo'lsa (6-sanadan, 08:00 dan keyin) — adminga;
//  3) kechagi kun zaxirasi (11:00) olinmay qolgan bo'lsa — 12:00 dan keyin bir marta yana urinadi; bu ham bo'lmasa adminga bitta xabar (lib/zaxira.ts).
// Tuzatilgan smena hisobotlari bu yerda emas — kunlik 08:00 tekshiruvda (/api/hisobot/kunlik) almashtiriladi.
export async function GET(req: NextRequest) {
  const kalit = process.env.CRON_SECRET;
  if (!kalit || req.headers.get('authorization') !== `Bearer ${kalit}`) {
    return NextResponse.json({ xato: 'Ruxsat yo\'q' }, { status: 401 });
  }

  let rulon: KechiktirilganNatija;
  try {
    const { joriy, updatedAt } = await joriySmenaYozuvi();
    rulon = await kechiktirilganHisobotniYuborish(joriy, updatedAt);
  } catch (e) {
    console.error('Hisobot tekshiruvi xatosi:', e);
    rulon = { holat: 'xato', sabab: 'Ichki xato' };
  }

  // Oylik qaydnoma (o'zi ichida xatoni ushlaydi; rulon qismidagi xato unga ta'sir qilmaydi)
  const oylik = await oylikQaydnomasiniYuborish(toshkentSana());

  // Zaxira (o'zi ichida xatoni ushlaydi; olingan bo'lsa hech narsa qilmaydi)
  const zaxira = await zaxiraOlish(toshkentSana(), { tur: 'kunduzgi' });

  // Telegramga yuborib bo'lmasa yoki zaxira olinmasa — 500 (kuzatish uchun)
  const xato = rulon.holat === 'xato' || oylik.holat === 'xato' || zaxira.holat === 'xato';
  return NextResponse.json({ ok: !xato, ...rulon, oylik, zaxira }, { status: xato ? 500 : 200 });
}
