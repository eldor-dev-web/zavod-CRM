import { NextRequest, NextResponse } from 'next/server';
import { sorovRoli } from '@/lib/sessiya';
import {
  boshliqniOqish,
  boshliqTelefoniniSaqlash,
  boshliqUlanganmi,
  botNomi,
  sinovQaydnomasiniYuborish,
  telefonniTozalash,
  type Boshliq
} from '@/lib/oylikQaydnoma';

// OYLIK QAYDNOMA SOZLAMASI (faqat admin, Sozlamalar sahifasi)
// GET  — boshliq telefoni, botga ulanganmi, ulanish havolasi uchun bot nomi
// POST { amal: 'telefon', telefon } — boshliq telefonini saqlash (o'zgarsa eski ulanish bekor)
// POST { amal: 'sinov' } — joriy oy bo'yicha "SINOV" PDF'ni boshliqqa yuborish

async function holat(b: Boshliq) {
  return { telefon: b.telefon, ulangan: boshliqUlanganmi(b), botNomi: await botNomi() };
}

const SINOV_XATOLARI: Record<string, string> = {
  ulanmagan: 'Boshliq hali botga ulanmagan',
  sozlanmagan: 'Telegram bot sozlanmagan',
  bosh: 'Bu oyda hisoblanadigan oylik yo\'q'
};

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

  if (body?.amal === 'sinov') {
    const natija = await sinovQaydnomasiniYuborish();
    if (natija.holat === 'yuborildi') return NextResponse.json({ ok: true });
    const xato = natija.holat === 'xato' ? 'Telegramga yuborib bo\'lmadi' : SINOV_XATOLARI[natija.holat] || 'Yuborib bo\'lmadi';
    return NextResponse.json({ xato }, { status: 400 });
  }

  return NextResponse.json({ xato: 'Noma\'lum amal' }, { status: 400 });
}
