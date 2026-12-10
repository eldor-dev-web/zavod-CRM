import { NextRequest, NextResponse } from 'next/server';
import { sorovRoli } from '@/lib/sessiya';
import { davomatKatakOyi, oyYopilganmi } from '@/lib/oyQulfi';
import { oldingiOy, toshkentOy, toshkentSana } from '@/lib/sana';
import { davomatgaQoshish, oyDavomati, oylarDavomati, type DavomatKatagi } from '@/lib/davomatServer';
import { moshinaQiymati } from '@/lib/hisob';

// DAVOMAT — har oy alohida saqlanadi (lib/davomatServer.ts), har bir katak (ishchi + kun) alohida birlashtiriladi.
// GET /api/davomat?oy=2026-11 — faqat shu oy. Brauzer butun jadvalni emas, faqat o'zgargan kataklarni yuboradi.
const OY_SHAKLI = /^\d{4}-\d{2}$/;

export async function GET(req: NextRequest) {
  if (!(await sorovRoli(req))) return NextResponse.json({ xato: 'Tizimga kiring' }, { status: 401 });
  const oy = req.nextUrl.searchParams.get('oy');
  if (oy && OY_SHAKLI.test(oy)) return NextResponse.json({ oy, davomat: await oyDavomati(oy) });
  // Oy ko'rsatilmagan — yangilanmagan (eski versiyadagi) sahifa: oxirgi 3 oy birga
  const joriy = toshkentOy();
  const ikkiOyOldin = oldingiOy(oldingiOy(joriy));
  return NextResponse.json({ davomat: await oylarDavomati([ikkiOyOldin, oldingiOy(joriy), joriy]) });
}

export async function POST(req: NextRequest) {
  const rol = await sorovRoli(req);
  if (!rol) return NextResponse.json({ xato: 'Tizimga kiring' }, { status: 401 });
  if (rol !== 'admin' && rol !== 'master') return NextResponse.json({ xato: 'Davomatni faqat admin yoki master belgilaydi' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const kataklar = body?.kataklar;
  if (!kataklar || typeof kataklar !== 'object' || Array.isArray(kataklar)) {
    return NextResponse.json({ xato: 'Ma\'lumot noto\'g\'ri' }, { status: 400 });
  }

  const bugun = toshkentSana();
  const qabul: Record<string, DavomatKatagi> = {};
  const rad: string[] = [];
  for (const [kalit, qiymat] of Object.entries(kataklar).slice(0, 2000)) {
    const oy = davomatKatakOyi(kalit);
    if (!oy || kalit.length > 120) continue;
    if (oyYopilganmi(oy, bugun)) {
      rad.push(kalit); // yopilgan oy — hech kim o'zgartira olmaydi
      continue;
    }
    const v = (qiymat || {}) as { status?: unknown; moshina?: unknown };
    // Qo'shimcha moshina: faqat 0–9 butun son; boshqasi (15, 1.5) saqlanmaydi — bo'sh (lib/hisob.ts moshinaQiymati)
    qabul[kalit] = { status: v.status === '+' ? '+' : '', moshina: moshinaQiymati(v.moshina) };
  }

  if (Object.keys(qabul).length > 0) await davomatgaQoshish(qabul);
  return NextResponse.json({ ok: true, qabul: Object.keys(qabul).length, rad });
}
