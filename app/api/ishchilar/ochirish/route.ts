import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { sorovRoli } from '@/lib/sessiya';
import { avansOchirishXatosi, faolIshchilar, jsonOchish, KALIT, matnOchish, premiyaOchirishXatosi } from '@/lib/hisob';

// Xodimni o'chirishdan OLDIN tekshirish (Ishchilar sahifasi): shu oyda avans yoki premiya olganmi.
// Master qurilmasida Avans va Premiya daftari yo'q — shuning uchun server tekshiradi. Summa qaytarilmaydi, faqat xato matni.
// GET /api/ishchilar/ochirish?oy=2026-12&id=123 -> { xato: string | null }
export async function GET(req: NextRequest) {
  const rol = await sorovRoli(req);
  if (rol !== 'admin' && rol !== 'master') return NextResponse.json({ xato: 'Ruxsat yo\'q' }, { status: 403 });
  const oy = req.nextUrl.searchParams.get('oy') ?? '';
  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!/^\d{4}-\d{2}$/.test(oy) || !id) return NextResponse.json({ xato: 'Noto\'g\'ri so\'rov' }, { status: 400 });

  const [royxatQatori, avansQatori, premiyaQatori] = await Promise.all([
    prisma.tizimXotira.findUnique({ where: { kalit: KALIT.ishchilar(oy) } }),
    prisma.tizimXotira.findUnique({ where: { kalit: KALIT.eslatmalar(oy) } }),
    prisma.tizimXotira.findUnique({ where: { kalit: KALIT.premiyalar(oy) } })
  ]);
  const royxat = faolIshchilar(jsonOchish<unknown>(royxatQatori?.qiymat, []));
  const ishchi = royxat.find((x) => String(x.id) === id);
  // Bazada hali yo'q xodim (endigina qo'shilgan) — avansi ham, premiyasi ham bo'lishi mumkin emas
  if (!ishchi) return NextResponse.json({ xato: null });
  const ismlar = royxat.map((x) => String(x.ism ?? '').trim());
  const xato =
    avansOchirishXatosi(ishchi, matnOchish(avansQatori?.qiymat), ismlar) ??
    premiyaOchirishXatosi(ishchi, matnOchish(premiyaQatori?.qiymat), ismlar);
  return NextResponse.json({ xato });
}
