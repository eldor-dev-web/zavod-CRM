import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { aniqSon, avansQatorlari, ishchiOyligi, pulFormat, type Ishchi } from '@/lib/hisob';
import { oyIshchilari, oylikManbalari, xotiradanOlish } from '@/lib/oylikServer';
import { adminChatimi, boshliqniUlash, oyToliqNomi, soralganQaydnoma } from '@/lib/oylikQaydnoma';
import { telegramgaYuborish } from '@/lib/hisobot';
import { oldingiOy, toshkentOy, toshkentSana } from '@/lib/sana';
import { OY_YOPILISH_KUNI } from '@/lib/oyQulfi';
import { ZAKAZ_NAMUNA, zakazBuyrugi, zakazJavobi, zakazlarRoyxati } from '@/lib/zakazHisobi';
import { qurilmaTugmasi } from '@/lib/qurilmalar';

// Raqam so'raydigan doimiy tugma (har safar bosib oylikni ko'rish mumkin)
const RAQAM_TUGMASI = {
  keyboard: [[{ text: '📱 Oylik hisobotni ko\'rish', request_contact: true }]],
  resize_keyboard: true
};

// Admin ulanishi (Sozlamalar → Telegram → "Telegramda ochish": t.me/<bot>?start=admin) — istalgan kuni ishlaydi
const BOSHLIQ_TUGMASI = {
  keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true
};

// Telefon raqamning oxirgi 9 ta raqami (+998 90 123 45 67 -> 901234567)
function raqamniTozalash(tel: unknown) {
  return String(tel ?? '').replace(/\D/g, '').slice(-9);
}

// Telegram HTML uchun maxsus belgilarni xavfsiz qilish
function htmlXavfsiz(matn: unknown) {
  return String(matn ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function telegramXabarYuborish(token: string, chatId: number | string, text: string, replyMarkup?: unknown) {
  try {
    const javob = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
      })
    });
    if (!javob.ok) console.error('Telegram sendMessage xatosi:', javob.status, await javob.text());
  } catch (err) {
    console.error('Telegramga ulanib bo\'lmadi:', err);
  }
}

// Oy nomlari (o'zbekcha)
const OY_NOMLARI = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const oyNomi = (oy: string) => OY_NOMLARI[Number(oy.slice(5, 7)) - 1] || oy;

// Avans yoki premiya daftaridan shu xodimning izoh yozilgan qatorlari: "    ↳ 10-dekabr, 500 000 — izoh"
function izohliQatorlar(matn: string, ism: string, ismlar?: string[]): string[] {
  return avansQatorlari(matn, ism, ismlar)
    .filter((a) => a.izoh)
    .map((a) => {
      const [kun, oyRaqami] = a.sana.split('.').map(Number);
      const sana = kun && oyRaqami ? `${kun}-${OY_NOMLARI[oyRaqami - 1] || ''}, ` : '';
      return `    ↳ <i>${sana}${pulFormat(a.summa)} — ${htmlXavfsiz(a.izoh)}</i>`;
    });
}

// Hisobot matni (faqat 0 dan katta qatorlar chiqadi)
async function hisobotMatni(ishchi: Ishchi, oy: string) {
  const manbalar = await oylikManbalari(oy);
  const o = ishchiOyligi(ishchi, oy, manbalar);

  const qatorlar = [
    `👤 <b>${htmlXavfsiz(ishchi.ism)}</b> (${htmlXavfsiz(o.lavozim || 'Xodim')})`,
    `📅 <b>Oy:</b> ${oy}`,
    '',
    `• <b>Ishlagan kuni:</b> ${o.jamiKun} kun`
  ];
  // Oy ichida lavozim o'zgargan bo'lsa — har lavozim alohida: necha kun, qaysi stavkada
  if (o.qismlar.length > 1) {
    o.qismlar.forEach((q) => {
      qatorlar.push(`    ↳ <i>${q.dan}–${q.gacha}: ${htmlXavfsiz(q.lavozim || 'Xodim')} — ${q.kun} kun × ${pulFormat(q.stavka)} = ${pulFormat(q.asosiy)}</i>`);
    });
  }
  // Faqat operator kunlaridagi moshina hisoblanadi
  if (o.hisobMoshina > 0) qatorlar.push(`• <b>Qo'shimcha moshina:</b> ${o.hisobMoshina} ta`);
  if (o.hisoblangan > 0) qatorlar.push(`• <b>Hisoblangan:</b> ${pulFormat(o.hisoblangan)} UZS`);
  // Premiya — oylikka qo'shiladi; ostida izoh yozilgan premiyalar (avansdagi kabi)
  if (o.premiya > 0) {
    qatorlar.push(`• <b>Premiya:</b> +${pulFormat(o.premiya)} UZS`);
    izohliQatorlar(manbalar.premiyalar ?? '', String(ishchi.ism ?? ''), manbalar.ismlar).forEach((q) => qatorlar.push(q));
  }
  if (o.brakJarima > 0) {
    // Metrlar aniq son ko'rinishida (0,1 + 0,2 = "0,3", kompyuter shovqinisiz) — sahifa va PDF bilan bir xil
    const metrlar = [o.brakIgna > 0 ? `igna ${aniqSon(o.brakIgna)} m` : '', o.brakLux > 0 ? `lux ${aniqSon(o.brakLux)} m` : '']
      .filter(Boolean)
      .join(', ');
    qatorlar.push(`• <b>Brak jarimasi:</b> -${pulFormat(o.brakJarima)} UZS (${metrlar})`);
  }
  if (o.avans > 0) {
    qatorlar.push(`• <b>Olingan avans:</b> -${pulFormat(o.avans)} UZS`);
    // Ostida: faqat izoh yozilgan avanslar (nima uchun olingani), sanasi va summasi bilan
    izohliQatorlar(manbalar.eslatmalar, String(ishchi.ism ?? ''), manbalar.ismlar).forEach((q) => qatorlar.push(q));
  }
  qatorlar.push('', `💵 <b>Qo'lga tegadi: ${pulFormat(o.sof)} UZS</b>`);
  // Bot o'tgan oyni oy yopilishidan oldin ko'rsatadi: admin shu kunlarda tuzatsa, yakuniy raqam boshqacha bo'lishi mumkin
  qatorlar.push(
    '',
    `ℹ️ <i>Bu oraliq hisob. Xato bo'lsa ${OY_YOPILISH_KUNI - 1}-sanagacha rahbarga ayting — yakuniy hisob ${OY_YOPILISH_KUNI}-sanada.</i>`
  );

  return qatorlar.join('\n');
}

// ADMIN: bot kim kirganini raqami orqali taniydi. Raqam Sozlamalardagi admin raqamiga mos bo'lsa — shu chat admin chati
// (lib/oylikQaydnoma.ts boshliqniUlash) va unda oylik PDF tugmalari doim turadi (istalgan kun, cheklovsiz).
const OTGAN_OY_PDF = "📄 O'tgan oy PDF";
const JORIY_OY_PDF = '📄 Joriy oy PDF';
const ZAKAZLAR = '📦 Zakazlar';
const ADMIN_TUGMALARI = {
  keyboard: [[{ text: OTGAN_OY_PDF }, { text: JORIY_OY_PDF }], [{ text: ZAKAZLAR }]],
  resize_keyboard: true,
  is_persistent: true
};

// Admin so'ragan oylik PDF (6-sanadagi avtomatik PDF bilan bir xil; oy yopilmagan bo'lsa "oraliq")
async function adminPdfYuborish(token: string, chatId: number | string, oy: string, bugun: string) {
  try {
    const n = await soralganQaydnoma(oy, bugun);
    if (!n) {
      await telegramXabarYuborish(token, chatId, `${oyToliqNomi(oy)}: bu oyda hisob yo'q.`, ADMIN_TUGMALARI);
      return;
    }
    await telegramgaYuborish(
      token,
      String(chatId),
      n.pdf,
      `Oylik_${oy}${n.oraliq ? '_oraliq' : ''}.pdf`,
      `${oyToliqNomi(oy)} oyligi${n.oraliq ? ' — oraliq hisob (oy hali yopilmagan)' : ''}`
    );
  } catch (err) {
    console.error('Bot: admin PDF tayyorlab bo\'lmadi:', err);
    await telegramXabarYuborish(token, chatId, 'Hozir PDF\'ni tayyorlab bo\'lmadi. Birozdan keyin qayta urinib ko\'ring.', ADMIN_TUGMALARI);
  }
}

// Admin yozgan matn: zakaz hisobi (moshina + lot) yoki hajm (lib/zakazHisobi.ts). Tushunarsiz bo'lsa — namuna
async function adminZakazSorovi(token: string, chatId: number | string, matn: string) {
  const buyruq = zakazBuyrugi(matn);
  if (!buyruq) {
    await telegramXabarYuborish(token, chatId, ZAKAZ_NAMUNA, ADMIN_TUGMALARI);
    return;
  }
  try {
    await telegramXabarYuborish(token, chatId, await zakazJavobi(buyruq), ADMIN_TUGMALARI);
  } catch (err) {
    console.error('Bot: zakaz hisobini olib bo\'lmadi:', err);
    await telegramXabarYuborish(token, chatId, 'Hozir ma\'lumotni olib bo\'lmadi, birozdan keyin urinib ko\'ring.', ADMIN_TUGMALARI);
  }
}

// "📦 Zakazlar": hozirgi smenadagi hamma zakazlar (lib/zakazHisobi.ts zakazlarRoyxati; uzun bo'lsa — bir necha xabar)
async function adminZakazlar(token: string, chatId: number | string) {
  try {
    for (const xabar of await zakazlarRoyxati()) await telegramXabarYuborish(token, chatId, xabar, ADMIN_TUGMALARI);
  } catch (err) {
    console.error('Bot: zakazlar ro\'yxatini olib bo\'lmadi:', err);
    await telegramXabarYuborish(token, chatId, 'Hozir ma\'lumotni olib bo\'lmadi, birozdan keyin urinib ko\'ring.', ADMIN_TUGMALARI);
  }
}

// Baza javob bermadi — oylik taxminiy raqam bilan ko'rsatilmaydi; bu urinish 3 tadan biri hisoblanmaydi
const VAQTINCHA_XATO = 'Hozir hisobni olib bo\'lmadi. 1–2 daqiqadan keyin qayta urinib ko\'ring.';

// --- HISOBOT JADVALI ---
// Bot faqat har oyning 1–5 kunlari ochiq va O'TGAN oyning hisobotini ko'rsatadi.
// Bu 5 kun ichida har bir ishchi hisobotni ko'pi bilan 3 marta ko'ra oladi.
const OCHIQ_KUNLAR = 5;
const MAKS_KORISH = 3;
// { "901234567": { oy: "2026-12", soni: 2, sana: "2026-12-02" } } — shu oyda necha marta ko'rgani
// (eski ko'rinish: { "901234567": "2026-12-02" } — shu oyda 1 marta ko'rgan deb o'qiladi)
const SOROVLAR_KALITI = 'zavod_bot_sorovlar';
type KorishYozuvi = { oy: string; soni: number; sana: string };


function keyingiOyBoshi(oy: string) {
  const [y, m] = oy.split('-').map(Number);
  const keyingi = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return `1-${oyNomi(keyingi)}`;
}

// Ishchi shu oyda hisobotni necha marta ko'rgan
async function korishSoni(tozaTel: string, joriyOy: string): Promise<number> {
  const d = await xotiradanOlish<Record<string, unknown>>(SOROVLAR_KALITI, {});
  const y = d && typeof d === 'object' ? d[tozaTel] : undefined;
  if (typeof y === 'string') return y.startsWith(joriyOy) ? 1 : 0; // eski ko'rinish
  if (y && typeof y === 'object' && (y as KorishYozuvi).oy === joriyOy) return Number((y as KorishYozuvi).soni) || 0;
  return 0;
}

// Ko'rishni yozish: faqat shu ishchining yozuvi almashtiriladi (bitta so'rov bilan — bir vaqtda bosgan
// boshqa ishchilarning yozuvi yo'qolmaydi). Har ishchida bitta yozuv, keyingi oyda ustidan yoziladi.
async function sorovniYozish(tozaTel: string, yozuv: KorishYozuvi) {
  try {
    const qiymat = JSON.stringify({ [tozaTel]: yozuv });
    await prisma.$executeRaw`
      INSERT INTO "TizimXotira" ("kalit", "qiymat", "updatedAt")
      VALUES (${SOROVLAR_KALITI}, ${qiymat}::jsonb, NOW())
      ON CONFLICT ("kalit") DO UPDATE SET
        "qiymat" = (CASE WHEN jsonb_typeof("TizimXotira"."qiymat") = 'object' THEN "TizimXotira"."qiymat" ELSE '{}'::jsonb END)
                   || ${qiymat}::jsonb,
        "updatedAt" = NOW()
    `;
  } catch (err) {
    console.error('Bot so\'rovini yozib bo\'lmadi:', err);
  }
}

// Ishchini raqami bo'yicha topish. Raqam kimniki — eng yangi (joriy oy) ro'yxat hal qiladi (tuzatishlar shu yerda qilinadi);
// hisob esa o'sha ID ning o'tgan oy yozuvidan (o'sha oydagi ism va lavozim) — oylik PDF bilan bir xil.
// Joriy ro'yxatda umuman yo'q odam (ishdan ketgan) — o'tgan oy ro'yxatidan raqami bo'yicha.
// Joriy ro'yxatda bor-u, raqami almashtirilgan bo'lsa — eski raqam bilan uning hisobi ochilmaydi.
async function ishchiniTopish(tozaTel: string, hisobotOyi: string): Promise<Ishchi | null> {
  const mos = (i: Ishchi) => raqamniTozalash(i.telefon) === tozaTel;
  const birXil = (a: Ishchi, b: Ishchi) => String(a.id) === String(b.id);
  const [otganOy, joriyOy] = await Promise.all([oyIshchilari(hisobotOyi), oyIshchilari(toshkentOy())]);

  const yangi = joriyOy.find(mos);
  if (yangi) return otganOy.find((x) => birXil(x, yangi)) || yangi;

  const eski = otganOy.find(mos);
  return eski && !joriyOy.some((x) => birXil(x, eski)) ? eski : null;
}

// TELEGRAM WEBHOOK
// Oyning 1–5 kunlari ishchi raqamini tugma orqali yuboradi -> o'tgan oy hisoboti qaytadi (5 kun ichida 1 marta).
export async function POST(req: Request) {
  // So'rov haqiqatan Telegramdan kelganini tekshirish. Maxfiy so'z (TELEGRAM_WEBHOOK_SECRET) MAJBURIY:
  // o'rnatilmagan bo'lsa bot ishlamaydi — aks holda soxta so'rov bilan xodim oyligini olish yoki o'zini admin qilib qo'yish mumkin.
  const webhookSiri = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!webhookSiri) {
    console.error("TELEGRAM_WEBHOOK_SECRET o'rnatilmagan — bot so'rovlari qabul qilinmaydi");
    return NextResponse.json({ ok: false }, { status: 503 });
  }
  if (req.headers.get('x-telegram-bot-api-secret-token') !== webhookSiri) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  try {
    const body = await req.json();

    // Qurilma so'rovidagi tugma (✅ Ruxsat berish / ❌ Rad etish) — faqat admin chatidan qabul qilinadi
    const cb = body?.callback_query;
    if (cb) {
      const cbChat = cb.message?.chat;
      if (cbChat?.type === 'private' && cbChat.id !== undefined && (await adminChatimi(cbChat.id))) {
        const cbToken =
          process.env.TELEGRAM_BOT_TOKEN || String(await xotiradanOlish<unknown>('zavod_telegram_bot_token', '')).trim();
        if (cbToken) await qurilmaTugmasi(cbToken, cb);
      }
      return NextResponse.json({ ok: true });
    }

    const message = body?.message;
    if (!message?.chat || message.chat.type !== 'private') return NextResponse.json({ ok: true });

    const token =
      process.env.TELEGRAM_BOT_TOKEN || String(await xotiradanOlish<unknown>('zavod_telegram_bot_token', '')).trim();
    if (!token) return NextResponse.json({ ok: false, error: 'Bot token topilmadi' });

    const chatId = message.chat.id;
    const contact = message.contact;

    // Bugun hisobot ochiqmi (Toshkent vaqti bilan oyning 1–5 kunlari)
    const bugun = toshkentSana();
    const kun = Number(bugun.slice(8, 10));
    const joriyOy = bugun.slice(0, 7);
    const hisobotOyi = oldingiOy(joriyOy);
    // Sinov uchun: Vercel'da BOT_SINOV_REJIMI=1 qo'yilsa, bot har kuni ochiq bo'ladi
    const ochiq = kun <= OCHIQ_KUNLAR || process.env.BOT_SINOV_REJIMI === '1';
    const yopiqMatn =
      `Oylik hisobotlari har oyning 1–${OCHIQ_KUNLAR} kunlari ochiladi.\n` +
      `Keyingi hisobot: <b>${keyingiOyBoshi(joriyOy)}</b> kuni (${oyNomi(joriyOy)} oyi uchun).`;

    // 1-HOLAT: Ishchi telefon raqamini yuborgan
    if (contact?.phone_number) {
      // Faqat O'Z raqamini qabul qilamiz (boshqa odamning kontaktini emas)
      if (!message.from || contact.user_id !== message.from.id) {
        await telegramXabarYuborish(
          token,
          chatId,
          `Iltimos, boshqa odamning kontaktini emas, pastdagi tugma orqali <b>o'z raqamingizni</b> yuboring.`,
          RAQAM_TUGMASI
        );
        return NextResponse.json({ ok: true });
      }

      // Admin: raqami Sozlamalardagiga mos bo'lsa — oylik qaydnoma shu chatga keladigan bo'ladi
      const boshliqTel = raqamniTozalash(contact.phone_number);
      if (boshliqTel.length === 9 && (await boshliqniUlash(boshliqTel, chatId))) {
        await telegramXabarYuborish(
          token,
          chatId,
          "✅ Siz admin sifatida tanildingiz. Har oy 6-sanada oylik PDF shu yerga o'zi keladi. Istalgan payt pastdagi tugmalar bilan ham olishingiz mumkin.",
          ADMIN_TUGMALARI
        );
        return NextResponse.json({ ok: true });
      }

      // Hisobot faqat oyning 1–5 kunlari
      if (!ochiq) {
        await telegramXabarYuborish(token, chatId, yopiqMatn, { remove_keyboard: true });
        return NextResponse.json({ ok: true });
      }

      const tozaTel = raqamniTozalash(contact.phone_number);
      let ishchi: Ishchi | null = null;
      try {
        ishchi = tozaTel.length === 9 ? await ishchiniTopish(tozaTel, hisobotOyi) : null;
      } catch (err) {
        console.error('Bot: ishchilar ro\'yxatini o\'qib bo\'lmadi:', err);
        await telegramXabarYuborish(token, chatId, VAQTINCHA_XATO, RAQAM_TUGMASI);
        return NextResponse.json({ ok: true });
      }

      if (!ishchi) {
        await telegramXabarYuborish(
          token,
          chatId,
          'Raqamingiz tizimdan topilmadi. Raqamingizni Ishchilar bo\'limiga kiritish uchun rahbarga murojaat qiling.',
          RAQAM_TUGMASI
        );
        return NextResponse.json({ ok: true });
      }

      // 1–5 kunlar ichida ko'pi bilan 3 marta
      const soni = await korishSoni(tozaTel, joriyOy);
      if (soni >= MAKS_KORISH) {
        await telegramXabarYuborish(
          token,
          chatId,
          `Siz ${oyNomi(hisobotOyi)} oyi hisobotini ${MAKS_KORISH} marta ko'rdingiz.\n` +
            `Keyingi hisobot: <b>${keyingiOyBoshi(joriyOy)}</b> kuni ochiladi.`,
          { remove_keyboard: true }
        );
        return NextResponse.json({ ok: true });
      }

      // Oylik faqat hamma ma'lumot o'qilgandan keyin ko'rsatiladi (lib/oylikServer.ts)
      let hisobot: string;
      try {
        hisobot = await hisobotMatni(ishchi, hisobotOyi);
      } catch (err) {
        console.error('Bot: oylik hisobini tayyorlab bo\'lmadi:', err);
        await telegramXabarYuborish(token, chatId, VAQTINCHA_XATO, RAQAM_TUGMASI);
        return NextResponse.json({ ok: true });
      }
      await telegramXabarYuborish(token, chatId, hisobot, { remove_keyboard: true });
      await sorovniYozish(tozaTel, { oy: joriyOy, soni: soni + 1, sana: bugun });
      return NextResponse.json({ ok: true });
    }

    const matn = String(message.text ?? '').trim();

    // ADMIN CHATI (raqami orqali tanilgan): oylik PDF tugmalari — istalgan kun, cheklovsiz;
    // "📦 Zakazlar" (yoki "zakazlar") — hamma zakazlar; boshqa har qanday matn — zakaz hisobi ("Saf, MK-12-14, lot-20")
    if (await adminChatimi(chatId)) {
      if (matn === OTGAN_OY_PDF) await adminPdfYuborish(token, chatId, hisobotOyi, bugun);
      else if (matn === JORIY_OY_PDF) await adminPdfYuborish(token, chatId, joriyOy, bugun);
      else if (matn === ZAKAZLAR || matn.toLowerCase() === 'zakazlar') await adminZakazlar(token, chatId);
      else await adminZakazSorovi(token, chatId, matn);
      return NextResponse.json({ ok: true });
    }

    // 2-HOLAT: admin ulanish havolasi (/start admin; eski havola /start boshliq ham) — raqam so'raymiz
    if (['/start admin', '/admin', '/start boshliq', '/boshliq'].includes(matn)) {
      await telegramXabarYuborish(token, chatId, 'Oylik qaydnoma uchun telefon raqamingizni yuboring:', BOSHLIQ_TUGMASI);
      return NextResponse.json({ ok: true });
    }

    // 3-HOLAT: /start yoki boshqa har qanday xabar.
    // Yopiq kunlarda ham raqam tugmasi qoladi: admin istalgan kuni raqamini yuborib tanilishi uchun
    if (!ochiq) {
      await telegramXabarYuborish(token, chatId, yopiqMatn, RAQAM_TUGMASI);
      return NextResponse.json({ ok: true });
    }
    await telegramXabarYuborish(
      token,
      chatId,
      `${oyNomi(hisobotOyi).replace(/^./, (h) => h.toUpperCase())} oyi hisobotingizni ko'rish uchun pastdagi tugmani bosib telefon raqamingizni tasdiqlang:`,
      RAQAM_TUGMASI
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Telegram webhook xatosi:', error);
    return NextResponse.json({ ok: true });
  }
}
