// SMENANI BAZAGA YOZISH (POST /api/smena tranzaksiyasi ichida). Bazadagi holatni o'qiydi, brauzer yuborgani bilan
// birlashtiradi (lib/smenaBirlashtirish.ts) va faqat haqiqatan o'zgargan moshinalarni yozadi.
import { randomUUID } from 'crypto';
import type { Prisma } from '@prisma/client';
import type { Rol } from '@/lib/sessiya';
import {
  MOSHINA_MAYDONLARI,
  rolBoyichaCheklash,
  rulonlarTeng,
  smenaHolati,
  smenaniBirlashtirish,
  type SmenaHolati,
  type SmenaRulon
} from '@/lib/smenaBirlashtirish';
import { brendTozalash, lotTozalash } from '@/lib/hisob';

// Rulon nuqsonlari bazada alohida ustunlarda
const NUQSON_USTUNLARI = {
  Patlak: 'patlak',
  'Lyc xato': 'lycXato',
  'Igna siniq': 'ignaSiniq',
  'Yog izi': 'yogIzi',
  Kumas: 'kumas'
} as const;

type BazaRuloni = { tartibRaqam: number; kg: number | null; vaqt: string | null } & Record<
  (typeof NUQSON_USTUNLARI)[keyof typeof NUQSON_USTUNLARI],
  string | null
>;

const bazaRulonidan = (r: BazaRuloni) => ({
  kg: r.kg ?? '',
  vaqt: r.vaqt ?? '',
  nuqsonlar: Object.fromEntries(Object.entries(NUQSON_USTUNLARI).map(([nom, ustun]) => [nom, r[ustun] ?? '']))
});

function rulonniBazaga(r: SmenaRulon, i: number) {
  const kg = r.kg === '' ? NaN : parseFloat(r.kg);
  return {
    tartibRaqam: i + 1,
    kg: Number.isFinite(kg) ? kg : null,
    vaqt: r.vaqt,
    patlak: r.nuqsonlar['Patlak'] || '',
    lycXato: r.nuqsonlar['Lyc xato'] || '',
    ignaSiniq: r.nuqsonlar['Igna siniq'] || '',
    yogIzi: r.nuqsonlar['Yog izi'] || '',
    kumas: r.nuqsonlar['Kumas'] || ''
  };
}

export const ID_SHAKLI = /^[A-Za-z0-9_-]{1,64}$/;

// asos === null — eski versiya: to'liq almashtirish (avvalgi xatti-harakat)
export async function smenaniSaqlash(
  tx: Prisma.TransactionClient,
  sana: string,
  smena: string,
  mijoz: SmenaHolati,
  asos: SmenaHolati | null,
  rol: Rol
): Promise<void> {
  // 1. Smena yo'q bo'lsa — yaratamiz (sana + smena bo'yicha bitta yozuv qoidasi ikkinchi nusxaga yo'l qo'ymaydi)
  await tx.$executeRaw`
    INSERT INTO "Smena" ("id", "sana", "smenaTuri", "kontrolchi", "master", "createdAt")
    VALUES (${randomUUID()}, ${sana}, ${smena}, '', '', NOW())
    ON CONFLICT ("sana", "smenaTuri") DO NOTHING
  `;
  // 2. Shu smenaning saqlashlari navbat bilan: boshqa so'rov tugaguncha kutadi
  const qulf = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Smena" WHERE "sana" = ${sana} AND "smenaTuri" = ${smena} FOR UPDATE
  `;
  const smenaId = qulf[0]?.id;
  if (!smenaId) throw new Error('Smena topilmadi');

  // 3. Bazadagi hozirgi holat
  const mavjud = await tx.smena.findUniqueOrThrow({
    where: { id: smenaId },
    include: { moshinalar: { orderBy: { tartib: 'asc' }, include: { rulonlar: { orderBy: { tartibRaqam: 'asc' } } } } }
  });
  const server = smenaHolati({
    kontrolchi: mavjud.kontrolchi,
    master: mavjud.master,
    moshinalar: mavjud.moshinalar.map((m) => ({ ...m, rulonlar: m.rulonlar.map(bazaRulonidan) }))
  });

  // 4. Birlashtirish (eski versiya — to'liq almashtirish)
  // Rol bo'yicha: har kim faqat o'z qismini o'zgartira oladi (master — kartalar, kontrolchi — rulonlar)
  const natija = rolBoyichaCheklash(server, asos ? smenaniBirlashtirish(server, mijoz, asos) : mijoz, rol);

  // 5. Faqat o'zgarganini yozamiz
  if (natija.kontrolchi !== mavjud.kontrolchi || natija.master !== mavjud.master) {
    await tx.smena.update({ where: { id: smenaId }, data: { kontrolchi: natija.kontrolchi, master: natija.master } });
  }

  const bazadagi = new Map(mavjud.moshinalar.map((m) => [m.id, m]));
  const serverdagi = new Map(server.moshinalar.map((m) => [m.id, m]));

  // Yangi moshina ID'si boshqa smenada band bo'lsa (deyarli imkonsiz) — yangi ID
  const yangiIdlar = natija.moshinalar.filter((m) => !bazadagi.has(m.id)).map((m) => m.id);
  const band = new Set(
    yangiIdlar.length
      ? (await tx.moshina.findMany({ where: { id: { in: yangiIdlar } }, select: { id: true } })).map((x) => x.id)
      : []
  );

  for (const [i, m] of natija.moshinalar.entries()) {
    const maydonlar = {
      raqam: m.raqam,
      talimoti: m.talimoti,
      // Lot — faqat raqam, brend — qat'iy yozuv (lib/hisob.ts): eski ilova boshqacha yuborsa ham bazaga toza qiymat tushadi
      brend: brendTozalash(m.brend).trim(),
      ip: m.ip,
      lot: lotTozalash(m.lot),
      operator: m.operator,
      operatorId: m.operatorId,
      zakazTugadi: m.zakazTugadi
    };
    const eski = bazadagi.get(m.id);
    const s = serverdagi.get(m.id);
    if (!eski || !s) {
      await tx.moshina.create({
        data: {
          id: band.has(m.id) ? randomUUID() : m.id,
          smenaId,
          tartib: i,
          ...maydonlar,
          rulonlar: { create: m.rulonlar.map(rulonniBazaga) }
        }
      });
      continue;
    }
    if (eski.tartib !== i || m.zakazTugadi !== s.zakazTugadi || MOSHINA_MAYDONLARI.some((k) => m[k] !== s[k])) {
      await tx.moshina.update({ where: { id: m.id }, data: { ...maydonlar, tartib: i } });
    }
    if (!rulonlarTeng(m.rulonlar, s.rulonlar)) {
      await tx.rulon.deleteMany({ where: { moshinaId: m.id } });
      if (m.rulonlar.length > 0) {
        await tx.rulon.createMany({ data: m.rulonlar.map((r, j) => ({ ...rulonniBazaga(r, j), moshinaId: m.id })) });
      }
    }
  }

  const qoladi = new Set(natija.moshinalar.map((m) => m.id));
  const ochiriladi = mavjud.moshinalar.filter((m) => !qoladi.has(m.id)).map((m) => m.id);
  if (ochiriladi.length > 0) await tx.moshina.deleteMany({ where: { id: { in: ochiriladi } } });
}
