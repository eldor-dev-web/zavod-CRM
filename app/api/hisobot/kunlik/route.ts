import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { smenaHisobotiniYuborish } from '@/lib/hisobot';
import { oylikQaydnomasiniYuborish } from '@/lib/oylikQaydnoma';
import { oyIshchilariniTaminlash } from '@/lib/oylikServer';
import { sanagaKunQoshish, toshkentSana } from '@/lib/sana';

// Ish vaqti chegarasi (soniya): Vercel'ning har qanday sozlamasida yetarli bo'lishi uchun aniq yozilgan
export const maxDuration = 60;

// Har kuni ertalab 08:00 da Vercel o'zi chaqiradi (vercel.json -> crons).
// 1) Oxirgi 2 kunning smena hisobotlari: yuborilmay qolgani yuboriladi; yuborilgandan keyin raqamlari tuzatilgani
//    (masalan, kg keyin yozilgan) — kanaldagi o'sha xabar ichida PDF almashtiriladi. O'zgarmaganlari qayta ketmaydi.
//    Hozirgina tugagan smena (almashganiga 3 soat bo'lmagan) bu yerda yuborilmaydi — 3 soatdan keyin ketadi.
// 2) Oyning 6-sanasidan boshlab: o'tgan oy oylik qaydnomasi adminga (bir marta, lib/oylikQaydnoma.ts).
// 3) Har oyning 1-sanasida (oyiga bir marta): o'tgan oydagi hamma xodim yangi oyga ko'chiriladi (lib/oylikServer.ts).
// Har bir qism alohida: biri xato bersa ham, qolgani ishlaydi.
export async function GET(req: NextRequest) {
  const kalit = process.env.CRON_SECRET;
  if (!kalit || req.headers.get('authorization') !== `Bearer ${kalit}`) {
    return NextResponse.json({ xato: 'Ruxsat yo\'q' }, { status: 401 });
  }

  const bugun = toshkentSana();

  // Yangi oy (faqat 1-sanada, oyiga bir marta): ishchilar ro'yxati o'tgan oydan ko'chiriladi. Boshqa kunlari tegilmaydi.
  let ishchilar: unknown = null;
  if (bugun.endsWith('-01')) {
    try {
      ishchilar = await oyIshchilariniTaminlash(bugun.slice(0, 7));
    } catch (e) {
      console.error('Ishchilarni yangi oyga ko\'chirib bo\'lmadi:', e);
      ishchilar = { holat: 'xato' };
    }
  }

  const natijalar: Record<string, unknown>[] = [];
  try {
    const sanalar = [sanagaKunQoshish(bugun, -2), sanagaKunQoshish(bugun, -1)];
    const smenalar = await prisma.smena.findMany({ where: { sana: { in: sanalar } }, select: { sana: true, smenaTuri: true } });
    for (const s of smenalar.sort((a, b) => `${a.sana}${a.smenaTuri}`.localeCompare(`${b.sana}${b.smenaTuri}`))) {
      try {
        natijalar.push({ ...s, ...(await smenaHisobotiniYuborish(s.sana, s.smenaTuri)) });
      } catch (e) {
        console.error(`Smena hisoboti tekshiruvi xatosi (${s.sana} ${s.smenaTuri}):`, e);
        natijalar.push({ ...s, holat: 'xato' });
      }
    }
  } catch (e) {
    console.error('Kunlik smena tekshiruvi xatosi:', e);
  }

  // Oylik qaydnoma (o'zi ichida xatoni ushlaydi)
  const oylik = await oylikQaydnomasiniYuborish(bugun);
  return NextResponse.json({ ok: true, ishchilar, natijalar, oylik });
}
