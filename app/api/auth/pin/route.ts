import { NextRequest, NextResponse } from 'next/server';
import { pinlarniOlish, pinlarniSaqlash, pinTogriMi } from '@/lib/pinlar';
import { SESSIYA_COOKIE, SESSIYA_COOKIE_SOZLAMASI, sessiyaYaratish, sorovRoli, sorovSessiyasi } from '@/lib/sessiya';

// PIN-kodlarni faqat admin ko'radi va o'zgartiradi

export async function GET(req: NextRequest) {
  if ((await sorovRoli(req)) !== 'admin') return NextResponse.json({ xato: 'Ruxsat yo\'q' }, { status: 403 });
  // Baza o'qilmasa — xato (standart PIN'lar ko'rsatilmaydi: ular haqiqiy PIN emas)
  try {
    return NextResponse.json(await pinlarniOlish());
  } catch (err) {
    console.error('PIN-kodlarni o\'qib bo\'lmadi:', err);
    return NextResponse.json({ xato: 'PIN-kodlarni bazadan o\'qib bo\'lmadi — birozdan keyin qayta urinib ko\'ring' }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const sessiya = await sorovSessiyasi(req);
  if (sessiya?.rol !== 'admin') return NextResponse.json({ xato: 'Ruxsat yo\'q' }, { status: 403 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ xato: 'Noto\'g\'ri so\'rov' }, { status: 400 });
  }

  const { admin, master, kontrolchi, mexanik } = body || {};
  if (![admin, master, kontrolchi, mexanik].every(pinTogriMi)) {
    return NextResponse.json({ xato: 'Har bir PIN-kod aynan 6 ta raqamdan iborat bo\'lishi kerak' }, { status: 400 });
  }
  if (new Set([admin, master, kontrolchi, mexanik]).size !== 4) {
    return NextResponse.json({ xato: 'PIN-kodlar bir-biridan farq qilishi kerak' }, { status: 400 });
  }

  try {
    // PIN'i o'zgargan rollarning eski kirishlari bekor bo'ladi; PIN'ni almashtirgan adminning o'zi chiqib ketmaydi —
    // uning kirishi yangi versiya bilan yangilanadi
    const versiya = await pinlarniSaqlash({ admin, master, kontrolchi, mexanik });
    const javob = NextResponse.json({ ok: true });
    javob.cookies.set(SESSIYA_COOKIE, await sessiyaYaratish('admin', versiya.admin, sessiya.qurilma), SESSIYA_COOKIE_SOZLAMASI);
    return javob;
  } catch (err) {
    console.error('PIN saqlash xatosi:', err);
    return NextResponse.json({ xato: 'Bazaga saqlab bo\'lmadi. Baza ulanishini tekshiring.' }, { status: 500 });
  }
}
