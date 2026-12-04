// ============================================================
// ZAXIRADAN TIKLASH — faqat dasturchi uchun, faqat falokat bo'lganda (saytda tugma yo'q)
// Zaxira faylini (kunlik/2027-03-15.json.gz yoki oylik/2027-03.json.gz) BO'SH bazaga yozadi.
// Ishlab turgan, ichida ma'lumot bor bazaga hech qachon yozmaydi — tasodifan ustidan yozib yuborilmaydi.
//
// Qadamlar:
//  1. Neon'da yangi bo'sh baza oching (yoki yangi branch) va ulanish manzilini oling.
//  2. Unda jadvallarni yarating:          DATABASE_URL="<yangi manzil>" npx prisma db push
//  3. Cloudflare R2 omboridan kerakli zaxira faylini kompyuterga yuklab oling.
//  4. Tiklang:                             TIKLASH_BAZA_URL="<yangi manzil>" node scripts/zaxira-tiklash.mjs <fayl.json.gz>
//     (Windows PowerShell: $env:TIKLASH_BAZA_URL="<yangi manzil>"; node scripts/zaxira-tiklash.mjs <fayl.json.gz>)
//  5. Vercel → Settings → Environment Variables: DATABASE_URL ni yangi manzilga almashtiring va qayta deploy qiling.
// Ulanish manzili maxfiy: chatga yozmang, skrinshot qilmang.
// ============================================================
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import prismaPaketi from '@prisma/client';

const { PrismaClient, Prisma } = prismaPaketi;
const QISM = 500; // bir yozishda nechta qator

function chiqish(matn) {
  console.error(`\n✗ ${matn}\n`);
  process.exit(1);
}

const fayl = process.argv[2];
const url = process.env.TIKLASH_BAZA_URL;
if (!fayl) chiqish('Zaxira faylini ko\'rsating: node scripts/zaxira-tiklash.mjs <fayl.json.gz>');
if (!url) chiqish('TIKLASH_BAZA_URL ko\'rsatilmagan (yangi bo\'sh bazaning ulanish manzili). Fayl boshidagi yo\'riqnomani o\'qing.');

let m;
try {
  m = JSON.parse(gunzipSync(readFileSync(fayl)).toString('utf8'));
} catch (e) {
  chiqish(`Faylni o'qib bo'lmadi: ${e instanceof Error ? e.message : e}`);
}
if (m?.dastur !== 'zavod-crm' || m?.versiya !== 1) chiqish('Bu zavod-crm zaxira fayli emas (yoki versiyasi boshqa)');
const j = m.jadvallar ?? {};
const JADVALLAR = ['smena', 'moshina', 'rulon', 'tizimXotira'];
for (const n of JADVALLAR) {
  if (!Array.isArray(j[n]) || j[n].length !== m.sonlar?.[n]) chiqish(`Zaxira fayli to'liq emas (${n})`);
}

const prisma = new PrismaClient({ datasourceUrl: url });
const sonlar = async (db) => ({
  smena: await db.smena.count(),
  moshina: await db.moshina.count(),
  rulon: await db.rulon.count(),
  tizimXotira: await db.tizimXotira.count()
});
const matn = (s) => `${s.smena} smena, ${s.moshina} moshina, ${s.rulon} rulon, ${s.tizimXotira} yozuv`;

try {
  console.log(`Zaxira: ${m.sana} (${matn(m.sonlar)})`);
  const bor = await sonlar(prisma);
  if (Object.values(bor).some((n) => n > 0)) {
    chiqish(`Baza bo'sh emas (${matn(bor)}). Tiklash faqat yangi bo'sh bazaga qilinadi.`);
  }

  // Hammasi bitta tranzaksiyada: oxirigacha yozilmasa — hech narsa yozilmaydi (yarim-yorti baza qolmaydi)
  await prisma.$transaction(
    async (tx) => {
      const yoz = async (model, qatorlar) => {
        for (let i = 0; i < qatorlar.length; i += QISM) await tx[model].createMany({ data: qatorlar.slice(i, i + QISM) });
      };
      await yoz('smena', j.smena);
      await yoz('moshina', j.moshina);
      await yoz('rulon', j.rulon);
      // JSON ichidagi null — Prisma'da alohida belgi bilan yoziladi
      await yoz('tizimXotira', j.tizimXotira.map((q) => ({ ...q, qiymat: q.qiymat === null ? Prisma.JsonNull : q.qiymat })));
    },
    { maxWait: 20_000, timeout: 10 * 60_000 }
  );

  const keyin = await sonlar(prisma);
  if (JADVALLAR.some((n) => keyin[n] !== m.sonlar[n])) chiqish(`Sonlar mos kelmadi: bazada ${matn(keyin)}`);
  console.log(`\n✓ Tiklandi: ${matn(keyin)}`);
  console.log('Endi Vercel\'da DATABASE_URL ni shu bazaga almashtiring va qayta deploy qiling.\n');
} catch (e) {
  chiqish(`Tiklashda xato: ${e instanceof Error ? e.message : e}`);
} finally {
  await prisma.$disconnect();
}
