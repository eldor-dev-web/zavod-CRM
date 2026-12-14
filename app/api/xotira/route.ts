import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { PIN_KALITI } from '@/lib/pinlar';
import { sorovRoli, type Rol } from '@/lib/sessiya';
import { kalitOyi, oyYopilganmi } from '@/lib/oyQulfi';
import { toshkentSana } from '@/lib/sana';
import {
  avansdaIsmniAlmashtirish,
  avansOchirishXatosi,
  faolIshchilar,
  ishchilarRoyxatiXatosi,
  ismKaliti,
  jsonOchish,
  KALIT,
  lavozimlarXatosi,
  matnOchish,
  ochirishXatosi,
  oySozlamasi,
  premiyaOchirishXatosi,
  STANDART_BRAK_STAVKALARI,
  STANDART_LAVOZIMLAR,
  yangiOyNusxasi,
  type Ishchi,
  type SozlamaTarixi
} from '@/lib/hisob';
import { oyDavomati } from '@/lib/davomatServer';
import { boshliqniOqish } from '@/lib/oylikQaydnoma';
import { URINISH_PREFIKSI } from '@/lib/kirishCheklovi';
import { BRENDLAR_KALITI } from '@/lib/brendlar';

// Bu kalitlarni faqat admin o'zgartira oladi (Sozlamalar sahifasi)
const FAQAT_ADMIN_KALITLAR = [
  'zavod_lavozimlar_bazasi',
  'zavod_operator_qoshimcha',
  'zavod_brak_stavkalari',
  'zavod_brak_meyyori',
  'zavod_sozlamalar_tarixi',
  'zavod_moshinalar_soni',
  'zavod_telegram_bot_token'
];

// Avans va Premiya daftari (pul ma'lumoti) — faqat admin ko'radi va o'zgartiradi
const FAQAT_ADMIN_PREFIKSLAR = ['zavod_eslatmalar_', 'zavod_premiyalar_'];

// Bu kalitlarni admin va master o'zgartiradi (Ishchilar sahifasi)
const ADMIN_MASTER_PREFIKSLAR = ['zavod_ishchilar_', 'zavod_xodim_davomati'];

// Texnik xizmat: moshina limitlari va hisoblagich tarixi (admin va mexanik)
const TEXNIK_KALITLAR = ['zavod_moshina_limitlari', 'zavod_moshina_hisoblagich'];

// Yangi oyga ko'chirish belgisi (lib/mahalliyXotira.ts) — avvalgidek: mexanikdan boshqa hamma
const KOCHIRISH_BELGISI_PREFIKSI = 'zavod_kochirildi_ishchilar_';

// Kim nimani yoza oladi. Ilova bazaga faqat shu ro'yxatdagi ma'lumotlarni yozadi — ro'yxatda yo'q kalit RAD etiladi
// (aks holda brauzer vositalari orqali istalgan yozuvni yozish mumkin edi).
function yozishgaRuxsat(rol: Rol, kalit: string) {
  if (TEXNIK_KALITLAR.includes(kalit)) return rol === 'admin' || rol === 'mexanik';
  if (FAQAT_ADMIN_KALITLAR.includes(kalit)) return rol === 'admin';
  if (FAQAT_ADMIN_PREFIKSLAR.some((p) => kalit.startsWith(p))) return rol === 'admin';
  if (ADMIN_MASTER_PREFIKSLAR.some((p) => kalit.startsWith(p))) return rol === 'admin' || rol === 'master';
  if (kalit.startsWith(KOCHIRISH_BELGISI_PREFIKSI)) return rol !== 'mexanik';
  // Brendlar ro'yxati (Rulonlar → Brend): admin va master qo'shadi va o'chiradi
  if (kalit === BRENDLAR_KALITI) return rol === 'admin' || rol === 'master';
  return false;
}

// Ism o'zgargan xodimlar: shu oy Avans va Premiya daftaridagi ularning qatorlari ham yangi ismga o'tadi
// (qator xodimga ism orqali bog'langan). Shu orada qurilma ham daftarni saqlagan bo'lsa — qayta o'qib yana urinadi.
async function avansdaIsmlarniYangilash(oy: string, eski: Ishchi[], yangi: Ishchi[]) {
  await daftardaIsmlarniYangilash(KALIT.eslatmalar(oy), eski, yangi);
  await daftardaIsmlarniYangilash(KALIT.premiyalar(oy), eski, yangi);
}

async function daftardaIsmlarniYangilash(kalit: string, eski: Ishchi[], yangi: Ishchi[]) {
  const yangiIsmlar = new Map(yangi.map((x) => [String(x.id), String(x.ism ?? '').trim()]));
  const ozgarganlar = eski
    .map((x) => ({ eskiIsm: String(x.ism ?? '').trim(), yangiIsm: yangiIsmlar.get(String(x.id)) ?? '' }))
    .filter((o) => o.yangiIsm && ismKaliti(o.eskiIsm) !== ismKaliti(o.yangiIsm));
  if (ozgarganlar.length === 0) return;

  for (let urinish = 0; urinish < 3; urinish++) {
    const qator = await prisma.tizimXotira.findUnique({ where: { kalit } });
    if (!qator) return;
    const asl = matnOchish(qator.qiymat);
    let matn = asl;
    let ismlar = eski.map((x) => String(x.ism ?? '').trim());
    for (const o of ozgarganlar) {
      matn = avansdaIsmniAlmashtirish(matn, o.eskiIsm, o.yangiIsm, ismlar);
      ismlar = ismlar.map((i) => (ismKaliti(i) === ismKaliti(o.eskiIsm) ? o.yangiIsm : i));
    }
    if (matn === asl) return;
    const r = await prisma.tizimXotira.updateMany({ where: { kalit, updatedAt: qator.updatedAt }, data: { qiymat: matn, updatedAt: new Date() } });
    if (r.count > 0) return;
  }
}

// Ro'yxatdan olib tashlangan xodimlardan birortasining shu oyda davomati bo'lsa — xato matni (lib/hisob.ts ochirishXatosi)
async function ishlaganOchirildi(oy: string, eski: Ishchi[], yangi: Ishchi[]): Promise<string | null> {
  const qolgan = new Set(yangi.map((x) => String(x.id)));
  const ochirilgan = eski.filter((x) => !qolgan.has(String(x.id)));
  if (ochirilgan.length === 0) return null;
  const [davomat, avansQatori, premiyaQatori] = await Promise.all([
    oyDavomati(oy),
    prisma.tizimXotira.findUnique({ where: { kalit: KALIT.eslatmalar(oy) } }),
    prisma.tizimXotira.findUnique({ where: { kalit: KALIT.premiyalar(oy) } })
  ]);
  // Avans yoki premiya olgan xodim ham o'chirilmaydi (qatori egasiz qolmasin) — lib/hisob.ts avansOchirishXatosi, premiyaOchirishXatosi
  const eslatmalar = matnOchish(avansQatori?.qiymat);
  const premiyalar = matnOchish(premiyaQatori?.qiymat);
  const ismlar = eski.map((x) => String(x.ism ?? '').trim());
  for (const x of ochirilgan) {
    const xato = ochirishXatosi(x, oy, davomat) ?? avansOchirishXatosi(x, eslatmalar, ismlar) ?? premiyaOchirishXatosi(x, premiyalar, ismlar);
    if (xato) return xato;
  }
  return null;
}

// Shu oy ishchilari. Ro'yxat hali tuzilmagan bo'lsa — oxirgi oydagisi (yangi oyga shundan ko'chiriladi)
async function joriyOyXodimlari(oy: string): Promise<Ishchi[]> {
  const kalit = KALIT.ishchilar(oy);
  const bu = await prisma.tizimXotira.findUnique({ where: { kalit } });
  const royxat = faolIshchilar(jsonOchish<unknown>(bu?.qiymat, []));
  if (royxat.length > 0) return royxat;
  const oldingilar = await prisma.tizimXotira.findMany({
    where: { kalit: { startsWith: 'zavod_ishchilar_', lt: kalit } },
    orderBy: { kalit: 'desc' },
    take: 12
  });
  for (const r of oldingilar) {
    const xodimlar = faolIshchilar(jsonOchish<unknown>(r.qiymat, []));
    if (xodimlar.length > 0) return xodimlar.map(yangiOyNusxasi);
  }
  return [];
}

// Lavozimlar ro'yxati yoki sozlamalar tarixi saqlanishidan oldin (lib/hisob.ts lavozimlarXatosi):
// yangi takror nom va shu oy xodimi bor lavozimni o'chirish saqlanmaydi. Tarixda — shu oy yozuvidagi lavozimlar.
async function lavozimlarTekshiruvi(kalit: string, eskiQiymat: unknown, qiymat: unknown): Promise<string | null> {
  const oy = toshkentSana().slice(0, 7);
  let eski: unknown;
  let yangi: unknown;
  if (kalit === KALIT.lavozimlar) {
    eski = jsonOchish<unknown>(eskiQiymat, STANDART_LAVOZIMLAR);
    yangi = jsonOchish<unknown>(qiymat, null);
  } else {
    yangi = jsonOchish<SozlamaTarixi | null>(qiymat, null)?.[oy]?.lavozimlar;
    if (!Array.isArray(yangi)) return null;
    // Shu oy uchun shu paytgacha amal qilgan ro'yxat (tarixda bo'lmasa — lavozimlar bazasi)
    const baza = await prisma.tizimXotira.findUnique({ where: { kalit: KALIT.lavozimlar } });
    const joriy = { lavozimlar: jsonOchish(baza?.qiymat, STANDART_LAVOZIMLAR), operatorQoshimcha: 0, brakStavkalari: STANDART_BRAK_STAVKALARI };
    eski = oySozlamasi(oy, joriy, jsonOchish<SozlamaTarixi>(eskiQiymat, {})).lavozimlar;
  }
  if (!Array.isArray(yangi)) return null;
  return lavozimlarXatosi(eski, yangi, await joriyOyXodimlari(oy));
}

// 1. Bazadan barcha xotira ma'lumotlarini o'qish (PIN-kodlarsiz)
export async function GET(req: NextRequest) {
  const rol = await sorovRoli(req);
  if (!rol) return NextResponse.json({ xato: 'Tizimga kiring' }, { status: 401 });

  try {
    // Smenalar o'z jadvalida (/api/smena), qurilma sozlamalari esa har bir kompyuterning o'zida turadi.
    // Ularni bu yerda yubormaymiz, aks holda yillar o'tib har sahifa ochilishi juda og'irlashadi.
    // ?dan=<vaqt> — faqat shu vaqtdan keyin o'zgarganlar (har 45 soniyadagi tekshiruv uchun)
    const danMatn = req.nextUrl.searchParams.get('dan');
    const dan = danMatn ? new Date(danMatn) : null;
    const barchaMalumot = await prisma.tizimXotira.findMany({
      where: {
        AND: [
          ...(dan && !isNaN(dan.getTime()) ? [{ updatedAt: { gt: dan } }] : []),
          { kalit: { notIn: [PIN_KALITI, 'zavod_telegram_bot_token', 'zavod_oxirgi_sana', 'zavod_oxirgi_smena', 'zavod_foydalanuvchi', 'zavod_bot_sorovlar', 'zavod_rad_etilganlar'] } },
          { NOT: { kalit: { startsWith: 'zavod_smena_' } } },
          // Smena hisobotlari qachon yuborilgani — faqat server uchun
          { NOT: { kalit: { startsWith: 'zavod_hisobot_' } } },
          // Oylik qaydnoma: boshliqning Telegram chati va yuborilgan oylar — faqat server uchun
          { NOT: { kalit: { startsWith: 'zavod_oylik_' } } },
          // Zaxira holati — faqat server uchun (lib/zaxira.ts)
          { NOT: { kalit: { startsWith: 'zavod_zaxira_' } } },
          // Kirish urinishlari hisobi — faqat server uchun (lib/kirishCheklovi.ts)
          { NOT: { kalit: { startsWith: URINISH_PREFIKSI } } },
          // Davomat oyma-oy /api/davomat?oy= orqali olinadi; eski umumiy yozuv — faqat zaxira
          { NOT: { kalit: { startsWith: 'zavod_davomat_' } } },
          { NOT: { kalit: 'zavod_xodim_davomati' } },
          // Avans daftarini faqat admin oladi
          ...(rol === 'admin' ? [] : FAQAT_ADMIN_PREFIKSLAR.map((p) => ({ NOT: { kalit: { startsWith: p } } })))
        ]
      }
    });
    return NextResponse.json(barchaMalumot, { status: 200 });
  } catch (error) {
    console.error('Xotira GET xatosi:', error);
    return NextResponse.json([], { status: 500 });
  }
}

// 2. Bazaga ma'lumotni saqlash yoki yangilash
export async function POST(req: NextRequest) {
  const rol = await sorovRoli(req);
  if (!rol) return NextResponse.json({ xato: 'Tizimga kiring' }, { status: 401 });

  try {
    const { kalit, qiymat, asos } = await req.json();
    if (typeof kalit !== 'string' || !kalit.startsWith('zavod_')) {
      return NextResponse.json({ xato: 'Noto\'g\'ri kalit' }, { status: 400 });
    }
    // Smenalar faqat /api/smena orqali saqlanadi
    if (kalit.startsWith('zavod_smena_')) {
      return NextResponse.json({ ok: true, eslatma: 'Smenalar alohida saqlanadi' }, { status: 200 });
    }
    // Bot so'rovlari faqat server (Telegram bot) tomonidan yoziladi
    // Davomat endi katakma-katak /api/davomat orqali saqlanadi (butun jadval ustidan yozilmaydi)
    if (kalit === 'zavod_xodim_davomati' || kalit.startsWith('zavod_davomat_')) {
      return NextResponse.json({ ok: true, eslatma: 'Davomat /api/davomat orqali saqlanadi' }, { status: 200 });
    }
    // Eski brak jadvali endi ishlatilmaydi (braklar faqat smenalardan — lib/braklarServer.ts): saqlanmaydi.
    // Xato qaytarilmaydi — eski qurilmalarda "saqlanmadi" ogohlantirishi chiqmasin
    if (kalit.startsWith('zavod_brak_jadval_')) {
      return NextResponse.json({ ok: true, eslatma: 'Eski brak jadvali endi ishlatilmaydi' }, { status: 200 });
    }
    // Oy yopilgan bo'lsa (6-sanadan keyin o'tgan oy): ishchilar, braklar, avans daftarini hech kim o'zgartira olmaydi
    const oy = kalitOyi(kalit);
    if (oy && oyYopilganmi(oy, toshkentSana())) {
      return NextResponse.json({ xato: 'Oy yopilgan — o\'zgartirib bo\'lmaydi' }, { status: 403 });
    }
    if (kalit === 'zavod_bot_sorovlar' || kalit === 'zavod_joriy_smena' || kalit === 'zavod_rad_etilganlar' || kalit.startsWith('zavod_hisobot_') || kalit.startsWith('zavod_oylik_') || kalit.startsWith('zavod_zaxira_') || kalit.startsWith(URINISH_PREFIKSI)) {
      return NextResponse.json({ ok: true, eslatma: 'Bot ma\'lumoti' }, { status: 200 });
    }
    if (kalit === PIN_KALITI) {
      return NextResponse.json({ xato: 'PIN-kodlar faqat maxsus oyna orqali o\'zgartiriladi' }, { status: 403 });
    }
    if (!yozishgaRuxsat(rol, kalit)) {
      return NextResponse.json({ xato: 'Bu ma\'lumotni o\'zgartirishga ruxsatingiz yo\'q' }, { status: 403 });
    }

    // Ishchilar ro'yxati (avans qatori xodimga ism orqali bog'langan):
    //  1) yangi takror ism, boshqa xodimda bor telefon raqami va admin raqami saqlanmaydi (bot boshqa odamning oyligini ko'rsatmasin);
    //  2) shu oyda davomati bor xodim ro'yxatdan olib tashlanmaydi (ishlagan kunlari oylik hisobotidan tushib qolmasin);
    //  3) ism o'zgargan bo'lsa — saqlangandan keyin shu oy Avans daftaridagi qatorlar ham yangi ismga o'tadi.
    // Ro'yxat bazada hali yo'q bo'lsa (yangi oyga ko'chirish) — tekshirilmaydi.
    let eskiRoyxat: Ishchi[] | null = null;
    if (oy && kalit.startsWith('zavod_ishchilar_')) {
      const bazada = await prisma.tizimXotira.findUnique({ where: { kalit } });
      if (bazada) {
        eskiRoyxat = faolIshchilar(jsonOchish<unknown>(bazada.qiymat, []));
        const yangiRoyxat = faolIshchilar(jsonOchish<unknown>(qiymat, []));
        const adminTelefoni = (await boshliqniOqish()).telefon;
        const xato = ishchilarRoyxatiXatosi(eskiRoyxat, yangiRoyxat, adminTelefoni) ?? (await ishlaganOchirildi(oy, eskiRoyxat, yangiRoyxat));
        if (xato) return NextResponse.json({ xato }, { status: 400 });
      }
    }
    // Lavozimlar (Sozlamalar): takror nom va shu oy xodimi bor lavozimni o'chirish saqlanmaydi — aks holda xodim oyligi 0 bo'lib qoladi.
    // Versiyasi eskirgan yozuv tekshirilmaydi: u baribir 409 oladi, qurilma birlashtirib qayta yuboradi (o'shanda tekshiriladi).
    if (kalit === KALIT.lavozimlar || kalit === KALIT.sozlamaTarixi) {
      const bazada = await prisma.tizimXotira.findUnique({ where: { kalit } });
      const versiyaMos =
        asos === undefined || !bazada || (asos !== null && new Date(String(asos)).getTime() === new Date(bazada.updatedAt).getTime());
      if (versiyaMos) {
        const xato = await lavozimlarTekshiruvi(kalit, bazada?.qiymat, qiymat);
        if (xato) return NextResponse.json({ xato }, { status: 400 });
      }
    }

    const saqlangach = async () => {
      if (!eskiRoyxat || !oy) return;
      await avansdaIsmlarniYangilash(oy, eskiRoyxat, faolIshchilar(jsonOchish<unknown>(qiymat, []))).catch((e) =>
        console.error('Avans/premiya qatorlarini yangi ismga o\'tkazib bo\'lmadi:', e)
      );
    };

    // Versiyasiz (eski qurilma) — avvalgidek ustidan yoziladi
    if (asos === undefined) {
      const saqlandi = await prisma.tizimXotira.upsert({
        where: { kalit },
        update: { qiymat },
        create: { kalit, qiymat }
      });
      await saqlangach();
      return NextResponse.json(saqlandi, { status: 200 });
    }

    // Bazada yangiroq nusxa bo'lsa — ustidan yozilmaydi, qurilmaga bazadagi nusxa qaytariladi (u birlashtiradi)
    const ziddiyat = async () => {
      const bazada = await prisma.tizimXotira.findUnique({ where: { kalit } });
      return NextResponse.json({ xato: 'ziddiyat', qiymat: bazada?.qiymat ?? null, updatedAt: bazada?.updatedAt ?? null }, { status: 409 });
    };

    if (asos === null) {
      // Qurilma bu ma'lumotni bazada yo'q deb biladi
      try {
        const saqlandi = await prisma.tizimXotira.create({ data: { kalit, qiymat } });
        return NextResponse.json(saqlandi, { status: 200 });
      } catch {
        return ziddiyat();
      }
    }

    const asosVaqti = new Date(String(asos));
    if (isNaN(asosVaqti.getTime())) return NextResponse.json({ xato: 'Versiya noto\'g\'ri' }, { status: 400 });
    const yangilandi = await prisma.tizimXotira.updateMany({
      where: { kalit, updatedAt: asosVaqti },
      data: { qiymat, updatedAt: new Date() }
    });
    if (yangilandi.count === 0) {
      const bormi = await prisma.tizimXotira.findUnique({ where: { kalit } });
      if (bormi) return ziddiyat();
      const saqlandi = await prisma.tizimXotira.create({ data: { kalit, qiymat } });
      return NextResponse.json(saqlandi, { status: 200 });
    }
    await saqlangach();
    const saqlandi = await prisma.tizimXotira.findUnique({ where: { kalit } });
    return NextResponse.json(saqlandi, { status: 200 });
  } catch (error) {
    console.error('Xotira POST xatosi:', error);
    return NextResponse.json({ xato: 'Saqlashda xatolik' }, { status: 500 });
  }
}
