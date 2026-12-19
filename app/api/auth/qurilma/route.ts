import { NextRequest, NextResponse } from 'next/server';
import { sorovSessiyasi } from '@/lib/sessiya';
import { holatniOzgartirish, nomBerish, qurilmalarniOqish, qurilmaniOchirish, type AmalNatijasi } from '@/lib/qurilmalar';

// Sozlamalar → Qurilmalar (faqat admin): ro'yxat va amallar (ruxsat, rad, o'chirish, nom berish).
// Qurilma belgilarining xeshi qurilmalarga berilmaydi.

export async function GET(req: NextRequest) {
  const s = await sorovSessiyasi(req);
  if (s?.rol !== 'admin') return NextResponse.json({ xato: 'Ruxsat yo\'q' }, { status: 403 });
  try {
    const royxat = await qurilmalarniOqish();
    return NextResponse.json({
      qurilmalar: royxat.map((q) => ({
        id: q.id,
        rol: q.rol,
        holat: q.holat,
        turi: q.turi,
        nom: q.nom,
        soralgan: q.soralgan,
        hal: q.hal ?? null,
        oxirgiKirish: q.oxirgiKirish ?? null,
        shu: q.id === s.qurilma
      }))
    });
  } catch (err) {
    console.error('Qurilmalar ro\'yxati:', err);
    return NextResponse.json({ xato: 'Ro\'yxatni o\'qib bo\'lmadi — birozdan keyin qayta urinib ko\'ring' }, { status: 503 });
  }
}

const XATOLAR: Record<Exclude<AmalNatijasi, 'bajarildi'>, string> = {
  yoq: 'Qurilma topilmadi — ro\'yxat yangilandi',
  allaqachon: 'Bu so\'rov allaqachon ko\'rib chiqilgan',
  oxirgiAdmin: 'Oxirgi admin qurilmasini o\'chirib bo\'lmaydi'
};

export async function POST(req: NextRequest) {
  if ((await sorovSessiyasi(req))?.rol !== 'admin') return NextResponse.json({ xato: 'Ruxsat yo\'q' }, { status: 403 });
  const body = await req.json().catch(() => null);
  const amal = body?.amal;
  const id = typeof body?.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ xato: 'Noto\'g\'ri so\'rov' }, { status: 400 });
  try {
    let natija: AmalNatijasi;
    if (amal === 'ruxsat' || amal === 'rad') natija = await holatniOzgartirish(id, amal, false);
    else if (amal === 'ochirish') natija = await qurilmaniOchirish(id);
    else if (amal === 'nom' && typeof body?.nom === 'string') natija = await nomBerish(id, body.nom);
    else return NextResponse.json({ xato: 'Noto\'g\'ri so\'rov' }, { status: 400 });
    if (natija !== 'bajarildi') return NextResponse.json({ xato: XATOLAR[natija] }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Qurilma amali:', err);
    return NextResponse.json({ xato: 'Saqlab bo\'lmadi — birozdan keyin qayta urinib ko\'ring' }, { status: 503 });
  }
}
