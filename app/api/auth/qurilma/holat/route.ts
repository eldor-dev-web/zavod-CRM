import { NextRequest, NextResponse } from 'next/server';
import { pinMalumoti } from '@/lib/pinlar';
import { belgiTogrimi, kutishHolati, QURILMA_COOKIE } from '@/lib/qurilmalar';
import { BOSH_SAHIFA, ROL_ISMLARI, SESSIYA_COOKIE, SESSIYA_COOKIE_SOZLAMASI, sessiyaYaratish } from '@/lib/sessiya';

// Kirish sahifasi qurilma tasdig'ini kutayotganda (har 3 soniya) so'raydi — kirmasdan ochiladi (proxy.ts OCHIQ_API).
// Admin 10 daqiqa ichida ruxsat bersa — shu yerda kirish beriladi (bir marta). Javob: { holat, ... }
export async function GET(req: NextRequest) {
  const belgi = req.cookies.get(QURILMA_COOKIE)?.value;
  if (!belgiTogrimi(belgi)) return NextResponse.json({ holat: 'yoq' });
  try {
    const { versiya } = await pinMalumoti();
    const natija = await kutishHolati(belgi, versiya);
    if (natija.holat !== 'kirish') return NextResponse.json({ holat: natija.holat });
    const { rol, id } = natija;
    const javob = NextResponse.json({ holat: 'kirish', rol, ism: ROL_ISMLARI[rol], boshSahifa: BOSH_SAHIFA[rol] });
    javob.cookies.set(SESSIYA_COOKIE, await sessiyaYaratish(rol, versiya[rol], id), SESSIYA_COOKIE_SOZLAMASI);
    return javob;
  } catch (err) {
    console.error('Qurilma holati:', err);
    return NextResponse.json({ holat: 'kutilmoqda' });
  }
}
