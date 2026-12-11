import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { sorovRoli } from '@/lib/sessiya';
import { tahrirlashMumkinmi } from '@/lib/smena';
import { joriySmena } from '@/lib/joriySmena';
import { BOSH_SMENA, smenaHolati } from '@/lib/smenaBirlashtirish';
import { ID_SHAKLI, smenaniSaqlash } from '@/lib/smenaSaqlash';

// SMENANI SAQLASH. Brauzer butun smenani va "oxirgi ko'rgan holati"ni (asos) yuboradi. Server bazadagi holat bilan
// birlashtiradi (lib/smenaBirlashtirish.ts) va faqat haqiqatan o'zgargan moshinalarni yozadi. Shunda master va
// kontrolchi bir vaqtda yozsa ham bir-birining yozuvini o'chirib yubormaydi.
export async function POST(request: NextRequest) {
  try {
    const rol = await sorovRoli(request);
    if (!rol) return NextResponse.json({ error: 'Tizimga kiring' }, { status: 401 });
    // Mexanik Rulonlar sahifasiga kirmaydi — smenaga yozmaydi. Master va kontrolchi faqat o'z qismini (lib/smenaBirlashtirish.ts)
    if (rol === 'mexanik') return NextResponse.json({ error: 'Smenaga yozishga ruxsatingiz yo\'q' }, { status: 403 });

    const body = await request.json().catch(() => null);
    const sana = body?.sana;
    const smena = body?.smena;
    if (typeof sana !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(sana) || typeof smena !== 'string' || !smena) {
      return NextResponse.json({ error: 'Sana yoki smena noto\'g\'ri' }, { status: 400 });
    }

    // Arxiv himoyasi: faqat joriy va tugagan (bitta oldingi) smenani o'zgartirish mumkin.
    // Qolgan smenalar arxiv — ularni HECH KIM (admin ham) o'zgartira olmaydi.
    if (!tahrirlashMumkinmi(sana, smena, await joriySmena())) {
      return NextResponse.json({ error: 'Bu smena arxivda. Arxivni hech kim o\'zgartira olmaydi.' }, { status: 403 });
    }

    const mijoz = smenaHolati(body);
    // Noto'g'ri ko'rinishdagi ID (bo'lmasligi kerak) — yangi ID beriladi
    mijoz.moshinalar = mijoz.moshinalar.map((m) => (ID_SHAKLI.test(m.id) ? m : { ...m, id: randomUUID() }));
    // Bir xil ID ikki marta kelsa — birinchisi (bazaga ikki marta yozib bo'lmaydi)
    const korilgan = new Set<string>();
    mijoz.moshinalar = mijoz.moshinalar.filter((m) => !korilgan.has(m.id) && !!korilgan.add(m.id));
    // Qaysi usulda yoziladi:
    //  - asos bor — birlashtirish (boshqa qurilmalarning yozuvlari saqlanadi);
    //  - yangi versiya (v: 2), lekin asos bilinmaydi — bo'sh asos bilan birlashtirish (hech narsa o'chirilmaydi);
    //  - eski versiyadagi sahifa yoki yangilanishdan oldin navbatda qolgan ma'lumot (v yo'q) — avvalgidek to'liq
    //    almashtirish. Ularda moshina ID'lari eskirgan bo'lishi mumkin; birlashtirilsa moshinalar ikki marta yozilardi.
    const asos =
      body?.asos && typeof body.asos === 'object' ? smenaHolati(body.asos) : body?.v === 2 ? BOSH_SMENA : null;

    await prisma.$transaction((tx) => smenaniSaqlash(tx, sana, smena, mijoz, asos, rol), {
      // Baza uyquda bo'lsa uyg'onishiga bir necha soniya ketadi
      maxWait: 10000,
      timeout: 20000
    });

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error('Smena saqlashda xato:', error);
    return NextResponse.json({ error: 'Smena saqlanmadi' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const sana = searchParams.get('sana');
    const smena = searchParams.get('smena');

    if (!sana || !smena) {
      return NextResponse.json({ error: 'Sana va smena tanlanmagan' }, { status: 400 });
    }

    const topilganSmena = await prisma.smena.findUnique({
      where: { sana_smenaTuri: { sana, smenaTuri: smena } },
      include: {
        moshinalar: {
          orderBy: { tartib: 'asc' },
          include: { rulonlar: { orderBy: { tartibRaqam: 'asc' } } }
        }
      }
    });

    let frontendSmena = null;
    if (topilganSmena) {
      frontendSmena = {
        ...topilganSmena,
        moshinalar: topilganSmena.moshinalar.map((m) => ({
          ...m,
          id: m.id,
          rulonlar: m.rulonlar.map((r, idx) => ({
            id: r.tartibRaqam || idx + 1,
            kg: r.kg !== null && r.kg !== undefined ? String(r.kg) : '',
            vaqt: r.vaqt || '',
            nuqsonlar: {
              Patlak: r.patlak || '',
              'Lyc xato': r.lycXato || '',
              'Igna siniq': r.ignaSiniq || '',
              'Yog izi': r.yogIzi || '',
              Kumas: r.kumas || ''
            }
          }))
        }))
      };
    }
    return NextResponse.json({ smena: frontendSmena || null }, { status: 200 });
  } catch (error) {
    console.error('Smenani yuklashda xato:', error);
    return NextResponse.json({ error: 'Smenani yuklashda xato' }, { status: 500 });
  }
}
