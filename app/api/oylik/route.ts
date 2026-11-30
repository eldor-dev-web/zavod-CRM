import { NextRequest, NextResponse } from 'next/server';
import { sorovRoli } from '@/lib/sessiya';
import {
  boshliqniOqish,
  boshliqniUzish,
  boshliqTelefoniniSaqlash,
  boshliqUlanganmi,
  botNomi,
  telefonniTozalash,
  type Boshliq
} from '@/lib/oylikQaydnoma';

// OYLIK QAYDNOMA: ADMIN TELEGRAMI (faqat admin, Sozlamalar → Telegram)
// GET  — admin telefoni, botga ulanganmi, "Telegramda ochish" havolasi uchun bot nomi
// POST { amal: 'telefon', telefon } — telefonni saqlash (o'zgarsa eski ulanish bekor)
// POST { amal: 'uzish' } — Telegram ulanishini bekor qilish (raqam qoladi)
// Qaydnomaning o'zi har oy 6-sanada avtomatik ketadi (/api/hisobot/kunlik).

async function holat(b: Boshliq) {
  return { telefon: b.telefon, ulangan: boshliqUlanganmi(b), botNomi: await botNomi() };
}

export async function GET(req: NextRequest) {
  if ((await sorovRoli(req)) !== 'admin') return NextResponse.json({ xato: 'Faqat admin uchun' }, { status: 403 });
  return NextResponse.json(await holat(await boshliqniOqish()));
}

export async function POST(req: NextRequest) {
  if ((await sorovRoli(req)) !== 'admin') return NextResponse.json({ xato: 'Faqat admin uchun' }, { status: 403 });
  const body = await req.json().catch(() => null);

  if (body?.amal === 'telefon') {
    const raqamlar = String(body.telefon ?? '').replace(/\D/g, '');
    const telefon = raqamlar ? telefonniTozalash(raqamlar) : '';
    if (raqamlar && telefon.length !== 9) return NextResponse.json({ xato: 'Telefon raqam noto\'g\'ri' }, { status: 400 });
    return NextResponse.json(await holat(await boshliqTelefoniniSaqlash(telefon)));
  }

  if (body?.amal === 'uzish') return NextResponse.json(await holat(await boshliqniUzish()));

  return NextResponse.json({ xato: 'Noma\'lum amal' }, { status: 400 });
}
