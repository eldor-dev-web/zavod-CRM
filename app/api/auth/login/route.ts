import { NextRequest, NextResponse } from 'next/server';
import { pinMalumoti, pinTogriMi } from '@/lib/pinlar';
import { eskiUrinishlarniOchirish, urinishlarniTozalash, urinishniYozish } from '@/lib/kirishCheklovi';
import { BOSH_SAHIFA, ROL_ISMLARI, ROLLAR, SESSIYA_COOKIE, SESSIYA_COOKIE_SOZLAMASI, sessiyaYaratish } from '@/lib/sessiya';
import {
  admingaSorovYuborish,
  belgiTogrimi,
  kirishQarori,
  QURILMA_COOKIE,
  QURILMA_COOKIE_SOZLAMASI,
  qurilmaTuri,
  yangiBelgi,
  type KirishQarori
} from '@/lib/qurilmalar';

function mijozIp(req: NextRequest) {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'nomalum';
}

export async function POST(req: NextRequest) {
  const ip = mijozIp(req);

  let pin: unknown;
  try {
    ({ pin } = await req.json());
  } catch {
    return NextResponse.json({ xato: 'Noto\'g\'ri so\'rov' }, { status: 400 });
  }

  // Baza javob bermasa kirish rad etiladi: standart PIN'larga qaytilmaydi (lib/pinlar.ts)
  let rol: (typeof ROLLAR)[number] | undefined;
  let versiya = 0;
  try {
    // PIN taxminiga qarshi: bitta IP'dan 5 daqiqada 10 ta noto'g'ri urinish (hisob bazada — lib/kirishCheklovi.ts)
    if (!(await urinishniYozish(ip))) {
      return NextResponse.json({ xato: 'Juda ko\'p noto\'g\'ri urinish. 5 daqiqadan keyin qayta urinib ko\'ring.' }, { status: 429 });
    }
    const malumot = await pinMalumoti();
    rol = pinTogriMi(pin) ? ROLLAR.find((r) => malumot.pinlar[r] === pin) : undefined;
    if (rol) versiya = malumot.versiya[rol];
  } catch (err) {
    console.error('Kirish: bazani o\'qib bo\'lmadi:', err);
    return NextResponse.json({ xato: 'Baza bilan aloqa yo\'q — birozdan keyin qayta urinib ko\'ring' }, { status: 503 });
  }

  if (!rol) {
    await eskiUrinishlarniOchirish().catch(() => {});
    return NextResponse.json({ xato: 'PIN-kod noto\'g\'ri' }, { status: 401 });
  }

  // Qurilma shu rol uchun ruxsat berilganmi (lib/qurilmalar.ts). Belgisi yo'q brauzer yangi belgi oladi
  const eskiBelgi = req.cookies.get(QURILMA_COOKIE)?.value;
  const belgi = belgiTogrimi(eskiBelgi) ? eskiBelgi : yangiBelgi();
  let qaror: KirishQarori;
  try {
    qaror = await kirishQarori(belgi, rol, qurilmaTuri(req.headers.get('user-agent')), versiya);
  } catch (err) {
    console.error('Kirish: qurilmalar ro\'yxatini o\'qib bo\'lmadi:', err);
    return NextResponse.json({ xato: 'Baza bilan aloqa yo\'q — birozdan keyin qayta urinib ko\'ring' }, { status: 503 });
  }
  // Belgi har javobda yangilanadi (muddati uzayadi)
  const belgiBilan = (javob: NextResponse) => {
    javob.cookies.set(QURILMA_COOKIE, belgi, QURILMA_COOKIE_SOZLAMASI);
    return javob;
  };
  if (qaror.tur === 'rad') {
    return belgiBilan(NextResponse.json({ xato: 'Bu qurilmaga ruxsat berilmagan' }, { status: 403 }));
  }
  if (qaror.tur === 'kutish') {
    // Admin hali ruxsat bermagan: yangi so'rov bo'lsa — adminning Telegramiga xabar.
    // Urinishlar hisobi tozalanmaydi — kutish so'rovlari ham 5 daqiqada 10 tadan oshmaydi.
    if (qaror.yangi) await admingaSorovYuborish(qaror.yangi).catch((err) => console.error('Qurilma so\'rovi:', err));
    return belgiBilan(NextResponse.json({ kutish: true }, { status: 202 }));
  }

  await urinishlarniTozalash(ip).catch(() => {});

  const javob = NextResponse.json({ rol, ism: ROL_ISMLARI[rol], boshSahifa: BOSH_SAHIFA[rol] });
  javob.cookies.set(SESSIYA_COOKIE, await sessiyaYaratish(rol, versiya, qaror.id), SESSIYA_COOKIE_SOZLAMASI);
  // Eski (himoyasiz) cookie'ni o'chirib tashlaymiz
  javob.cookies.set('zavod_rol', '', { path: '/', maxAge: 0 });
  return belgiBilan(javob);
}
