import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { sorovRoli } from '@/lib/sessiya';
import { tahrirlashMumkinmi } from '@/lib/smena';
import { joriySmena } from '@/lib/joriySmena';

export async function POST(request: NextRequest) {
  try {
    const rol = await sorovRoli(request);
    if (!rol) return NextResponse.json({ error: 'Tizimga kiring' }, { status: 401 });

    const body = await request.json();
    const { sana, smena, kontrolchi, master, moshinalar = [] } = body;

    if (typeof sana !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(sana) || typeof smena !== 'string' || !smena) {
      return NextResponse.json({ error: 'Sana yoki smena noto\'g\'ri' }, { status: 400 });
    }

    // Arxiv himoyasi: faqat joriy va tugagan (bitta oldingi) smenani o'zgartirish mumkin.
    // Qolgan smenalar arxiv — ularni HECH KIM (admin ham) o'zgartira olmaydi.
    if (!tahrirlashMumkinmi(sana, smena, await joriySmena())) {
      return NextResponse.json({ error: 'Bu smena arxivda. Arxivni hech kim o\'zgartira olmaydi.' }, { status: 403 });
    }

    const prismaMoshinalar = moshinalar.map((m: any) => ({
      raqam: m.raqam || "",
      talimoti: m.talimoti || "",
      brend: m.brend || "",
      ip: m.ip || "",
      lot: m.lot || "",
      operator: m.operator || "",
      operatorId: m.operatorId ? String(m.operatorId) : "",
      rulonlar: {
        create: (m.rulonlar || []).map((r: any, index: number) => {
          let kgVal = null;
          if (r.kg && String(r.kg).trim() !== "") {
            const parsed = parseFloat(String(r.kg).replace(',', '.'));
            if (!isNaN(parsed)) kgVal = parsed;
          }
          
          return {
            tartibRaqam: index + 1,
            kg: kgVal,
            vaqt: r.vaqt || "",
            patlak: r.nuqsonlar?.["Patlak"] || "",
            lycXato: r.nuqsonlar?.["Lyc xato"] || "",
            ignaSiniq: r.nuqsonlar?.["Igna siniq"] || "",
            yogIzi: r.nuqsonlar?.["Yog izi"] || "",
            kumas: r.nuqsonlar?.["Kumas"] || ""
          };
        })
      }
    }));

    // Bitta so'rovda: bor bo'lsa yangilanadi, yo'q bo'lsa yaratiladi (bazada sana + smena bo'yicha bitta yozuv qoidasi bor).
    // Ikki qurilma bir vaqtda birinchi marta saqlasa, ikkinchisi "allaqachon bor" xatosini oladi — u holda qayta urinadi
    // va endi yangilash yo'li bilan ketadi.
    const saqlash = () =>
      prisma.smena.upsert({
        where: { sana_smenaTuri: { sana, smenaTuri: smena } },
        update: {
          kontrolchi: kontrolchi || '',
          master: master || '',
          moshinalar: { deleteMany: {}, create: prismaMoshinalar }
        },
        create: {
          sana,
          smenaTuri: smena,
          kontrolchi: kontrolchi || '',
          master: master || '',
          moshinalar: { create: prismaMoshinalar }
        }
      });

    let natija;
    try {
      natija = await saqlash();
    } catch (e) {
      if ((e as { code?: string })?.code !== 'P2002') throw e;
      natija = await saqlash();
    }
    return NextResponse.json(natija, { status: 200 });
  } catch (error) {
    console.error("Smena saqlashda xato:", error);
    return NextResponse.json({ error: "Smena saqlanmadi" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const sana = searchParams.get('sana');
    const smena = searchParams.get('smena');

    if (!sana || !smena) {
      return NextResponse.json({ error: "Sana va smena tanlanmagan" }, { status: 400 });
    }

    const topilganSmena = await prisma.smena.findUnique({
      where: { sana_smenaTuri: { sana, smenaTuri: smena } },
      include: {
        moshinalar: { 
          include: {
            rulonlar: {orderBy: { tartibRaqam: 'asc' }}
          }
         }
      }
    });

    let frontendSmena = null;
    if (topilganSmena) {
       frontendSmena = {
         ...topilganSmena,
         moshinalar: topilganSmena.moshinalar.map((m: any) => ({
           ...m,
           id: m.id,
           rulonlar: m.rulonlar.map((r: any, idx: number) => ({
             id: r.tartibRaqam || idx + 1,
              kg: r.kg !== null && r.kg !== undefined ? String(r.kg) : "",
             vaqt: r.vaqt || "",
             nuqsonlar: {
               "Patlak": r.patlak || "",
               "Lyc xato": r.lycXato || "",
               "Igna siniq": r.ignaSiniq || "",
               "Yog izi": r.yogIzi || "",
               "Kumas": r.kumas || ""
             }
           }))
         }))
       };
    }
    return NextResponse.json({ smena: frontendSmena || null }, { status: 200 });
  } catch (error) {
    console.error("Smenani yuklashda xato:", error);
    return NextResponse.json({ error: "Smenani yuklashda xato" }, { status: 500 });
  }
}