'use client';
import React, { useState, useEffect } from 'react';
import { Oyna, Maydon, Tanlash, Tugma, cn } from '@/components/ui';
import {
  davomatHisobi,
  faolIshchilar,
  ismKaliti,
  lavozimBormi,
  lavozimOzgarishlari,
  lavozimQismlari,
  oyKunlariSoni,
  telefonKaliti,
  telefonRaqamlari,
  type DavomatJadvali,
  type Ishchi,
  type Lavozim,
  type LavozimOzgarishi
} from '@/lib/hisob';

interface XodimModalProps {
  ochiq: boolean;
  yopish: () => void;
  tanlanganXodim: any | null;
  lavozimlarBazasi: any[];
  saqlash: (xodimData: { id?: number | string; ism: string; lavozimi: string; telefon: string; lavozimOzgarishlari?: LavozimOzgarishi[] }) => void;
  ochirish?: (id: number | string, ism: string) => void;
  // Shu oy ro'yxati: takror ismni tekshirish uchun
  ishchilar?: Ishchi[];
  // Oy ichida lavozim o'zgarishi uchun: qaysi oy, shu oy davomati va bugungi sana (YYYY-MM-DD)
  oy?: string;
  davomat?: DavomatJadvali;
  bugun?: string;
  // Admin raqami (9 ta raqam; faqat admin kirganda ma'lum) — xodimga yozib bo'lmaydi
  adminTelefoni?: string;
}

// Lavozimning ro'yxatdagi aniq nomi (katta-kichik harf farq qilsa ham tanlovda tanlangan bo'lib tursin)
function royxatdagiNomi(nom: string, lavozimlar: Lavozim[]): string {
  const toza = String(nom ?? '').trim();
  return lavozimlar.find((l) => String(l?.nomi ?? '').trim().toLowerCase() === toza.toLowerCase())?.nomi ?? toza;
}

// Xodim qo'shish / tahrirlash oynasi (telefonda pastdan chiqadi)
export default function XodimModal({ ochiq, yopish, tanlanganXodim, lavozimlarBazasi, saqlash, ochirish, ishchilar = [], oy = '', davomat = {}, bugun = '', adminTelefoni = '' }: XodimModalProps) {
  const [ism, setIsm] = useState('');
  const [lavozimi, setLavozimi] = useState('');
  const [telefon, setTelefon] = useState('');
  const [xatolik, setXatolik] = useState<{ ism?: string; lavozimi?: string; kundan?: string; telefon?: string }>({});
  // Tahrir boshlangandagi lavozim va shu oydagi lavozim o'zgarishlari ("Oxirgi o'zgarishni bekor qilish" ularni o'zgartiradi)
  const [asosLavozim, setAsosLavozim] = useState('');
  const [ozgarishlar, setOzgarishlar] = useState<LavozimOzgarishi[]>([]);
  // Yangi lavozimda qaysi kundan ishlayapti ("1" — butun oy)
  const [kundan, setKundan] = useState('');

  useEffect(() => {
    if (tanlanganXodim) {
      const saqlangan = String(tanlanganXodim.lavozimi ?? '').trim();
      setIsm(tanlanganXodim.ism || '');
      setLavozimi(royxatdagiNomi(saqlangan, lavozimlarBazasi));
      setTelefon(tanlanganXodim.telefon || '+998 ');
      setAsosLavozim(saqlangan);
      setOzgarishlar(lavozimOzgarishlari(tanlanganXodim));
    } else {
      setIsm('');
      setLavozimi(lavozimlarBazasi[0]?.nomi || '');
      setTelefon('+998 ');
      setAsosLavozim('');
      setOzgarishlar([]);
    }
    setKundan('');
    setXatolik({});
  }, [tanlanganXodim, ochiq, lavozimlarBazasi]);

  // --- OY ICHIDA LAVOZIM O'ZGARISHI ---
  // Shu oy kun belgilangan xodimning lavozimi o'zgarsa — "qaysi kundan?" so'raladi: oldingi kunlar eski lavozim stavkasida qoladi.
  // Hali kun belgilanmagan bo'lsa — butun oy yangi lavozimda (so'ralmaydi).
  const kunlarSoni = oy ? oyKunlariSoni(oy) : 31;
  const joriyOy = !!oy && bugun.slice(0, 7) === oy;
  const songgiKun = joriyOy ? Math.min(Number(bugun.slice(8, 10)) || kunlarSoni, kunlarSoni) : kunlarSoni; // kelajak kun tanlanmaydi
  const xodimDavomati = tanlanganXodim && oy ? davomatHisobi(tanlanganXodim.id, oy, davomat) : null;
  const davomatBor = !!xodimDavomati && (xodimDavomati.jamiKun > 0 || xodimDavomati.jamiMoshina > 0);
  const lavozimOzgardi = !!tanlanganXodim && asosLavozim !== '' && lavozimi.trim().toLowerCase() !== asosLavozim.toLowerCase();
  const kunSorash = lavozimOzgardi && davomatBor;
  const oxirgiOzgarish = ozgarishlar[ozgarishlar.length - 1];
  const engKichikKun = Math.max(2, oxirgiOzgarish?.kun ?? 2);
  const kunVariantlari = Array.from({ length: Math.max(0, songgiKun - engKichikKun + 1) }, (_, i) => engKichikKun + i);

  // Saqlanadigan o'zgarishlar ro'yxati (yoki xato matni)
  const yakuniyOzgarishlar = (): LavozimOzgarishi[] | string => {
    if (!lavozimOzgardi) return ozgarishlar;
    if (!davomatBor) return [];
    const k = Number(kundan);
    if (!k) return 'Yangi lavozimda qaysi kundan ishlayotganini tanlang';
    if (k === 1) return [];
    if (oxirgiOzgarish && k < oxirgiOzgarish.kun) return `Oxirgi o'zgarish ${oxirgiOzgarish.kun}-kundan — undan oldingi kunni tanlab bo'lmaydi`;
    if (oxirgiOzgarish && k === oxirgiOzgarish.kun) {
      // Shu kuni yana o'zgardi: o'sha kungacha bo'lgan lavozim o'zgarmaydi, shu kundan boshlab — yangisi
      const qolgan = ozgarishlar.slice(0, -1);
      return oxirgiOzgarish.eski.toLowerCase() === lavozimi.trim().toLowerCase() ? qolgan : [...qolgan, oxirgiOzgarish];
    }
    return [...ozgarishlar, { kun: k, eski: asosLavozim }];
  };

  // Natija oldindan: qaysi kunlar qaysi lavozimda va necha kun ishlagan (hisob ham aynan shunday bo'ladi)
  const yakuniy = yakuniyOzgarishlar();
  const qismlarKorinishi =
    tanlanganXodim && oy && typeof yakuniy !== 'string' && (kunSorash || ozgarishlar.length > 0)
      ? lavozimQismlari({ ...tanlanganXodim, lavozimi, lavozimOzgarishlari: yakuniy }, oy).map((q) => ({
          ...q,
          kun: davomatHisobi(tanlanganXodim.id, oy, davomat, q.dan, q.gacha).jamiKun
        }))
      : null;

  const oxirgiOzgarishniBekorQilish = () => {
    if (!oxirgiOzgarish) return;
    setAsosLavozim(oxirgiOzgarish.eski);
    setLavozimi(royxatdagiNomi(oxirgiOzgarish.eski, lavozimlarBazasi));
    setOzgarishlar(ozgarishlar.slice(0, -1));
    setKundan('');
    setXatolik({});
  };

  // Sozlamalarda yo'q lavozim (eski yozuv) ham ro'yxatda ko'rinsin — aks holda tanlov bo'sh ko'rinadi
  const royxatdaYoq = Array.from(new Set([asosLavozim, lavozimi.trim()].filter((n) => n && !lavozimBormi(n, lavozimlarBazasi))));

  // Takror ism saqlanmaydi: shu oy ro'yxatida boshqa xodimda bor bo'lsa (tahrirlanayotgan xodimning o'zi hisobga olinmaydi).
  // Katta-kichik harf, ortiqcha bo'sh joy va tutuq belgisining turi farq qilmaydi. Server ham tekshiradi (app/api/xotira).
  const takrorQator = ism.trim()
    ? faolIshchilar(ishchilar).findIndex((x) => x.id !== tanlanganXodim?.id && ismKaliti(x.ism) === ismKaliti(ism))
    : -1;
  const takrorXabari = takrorQator >= 0 ? `«${ism.trim()}» — bu ism ro'yxatda bor (${takrorQator + 1}-qator)` : '';

  // Bir xil telefon va admin raqami saqlanmaydi: bot xodimni raqami bo'yicha topadi va boshqa odamning oyligini ko'rsatib qo'yadi.
  // Raqamlar oxirgi 9 ta raqam bo'yicha solishtiriladi ("+998 90 111 11 11" = "901111111"). Server ham tekshiradi.
  const telefonKalit = telefonKaliti(telefon);
  const telefonEgasi = telefonKalit
    ? faolIshchilar(ishchilar).find((x) => x.id !== tanlanganXodim?.id && telefonKaliti(x.telefon) === telefonKalit)
    : undefined;
  const telefonXabari =
    telefonKalit && telefonKalit === adminTelefoni
      ? "Bu raqam admin raqami — xodimga yozib bo'lmaydi"
      : telefonEgasi
        ? `Bu raqam «${String(telefonEgasi.ism ?? '').trim()}»da bor`
        : '';

  const formaniSaqlash = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ism.trim()) {
      setXatolik({ ism: 'Xodim ismini kiriting' });
      return;
    }
    if (takrorXabari) return;
    if (!lavozimi) {
      setXatolik({ lavozimi: 'Lavozimni tanlang' });
      return;
    }
    // Bo'sh telefon tekshirilmaydi; chala bo'lsa (9 tadan kam raqam) saqlanmaydi
    const telefonUzunligi = telefonRaqamlari(telefon).length;
    if (telefonUzunligi > 0 && telefonUzunligi < 9) {
      setXatolik({ telefon: "Telefon 9 ta raqam bo'lishi kerak: 90 123 45 67 (yoki bo'sh qoldiring)" });
      return;
    }
    if (telefonXabari) return;
    if (typeof yakuniy === 'string') {
      setXatolik({ kundan: yakuniy });
      return;
    }
    saqlash({
      id: tanlanganXodim?.id,
      ism: ism.trim(),
      lavozimi,
      telefon: telefon.trim(),
      ...(tanlanganXodim ? { lavozimOzgarishlari: yakuniy } : {})
    });
    yopish();
  };

  return (
    <Oyna ochiq={ochiq} yopish={yopish} sarlavha={tanlanganXodim ? 'Xodimni tahrirlash' : 'Yangi xodim'} kenglik="max-w-sm">
      <form onSubmit={formaniSaqlash} className="space-y-4">
        <Maydon
          yorliq="Ism-familiya"
          autoFocus
          value={ism}
          onChange={(e) => {
            setIsm(e.target.value);
            if (xatolik.ism) setXatolik({});
          }}
          placeholder="Ismni kiriting"
          xato={xatolik.ism || takrorXabari || undefined}
        />

        <Tanlash
          yorliq="Lavozim"
          value={lavozimi}
          onChange={(e) => {
            setLavozimi(e.target.value);
            // Joriy oyda — bugundan (o'zgartirsa bo'ladi); o'tgan oyda kun tanlanishi shart
            setKundan(joriyOy && songgiKun >= engKichikKun ? String(songgiKun) : '');
            if (xatolik.lavozimi || xatolik.kundan) setXatolik({});
          }}
          xato={xatolik.lavozimi}
        >
          <option value="" disabled>
            Tanlang...
          </option>
          {lavozimlarBazasi.map((l: any) => (
            <option key={l.id} value={l.nomi}>
              {l.nomi} — {Number(l.stavka).toLocaleString('ru-RU')} UZS
            </option>
          ))}
          {royxatdaYoq.map((n) => (
            <option key={`yoq_${n}`} value={n}>
              {n} — sozlamalarda yo&apos;q
            </option>
          ))}
        </Tanlash>

        {kunSorash && (
          <Tanlash
            yorliq="Yangi lavozimda qaysi kundan?"
            izoh="Undan oldingi kunlar eski lavozim stavkasida hisoblanadi"
            value={kundan}
            onChange={(e) => {
              setKundan(e.target.value);
              if (xatolik.kundan) setXatolik({});
            }}
            xato={xatolik.kundan}
          >
            <option value="" disabled>
              Tanlang...
            </option>
            <option value="1">1-kundan — butun oy</option>
            {kunVariantlari.map((k) => (
              <option key={k} value={k}>
                {k}-kundan{joriyOy && k === songgiKun ? ' (bugun)' : ''}
              </option>
            ))}
          </Tanlash>
        )}

        {qismlarKorinishi && (
          <div className="rounded-boshqaruv border border-chiziq bg-sirt-2 px-3 py-2 text-xs text-matn-2">
            <p className="mb-1 font-semibold text-matn-3">Bu oy lavozimi bo&apos;yicha</p>
            {qismlarKorinishi.map((q) => (
              <div key={q.dan} className="flex items-baseline justify-between gap-2 py-0.5">
                <span className="min-w-0 truncate">
                  {q.dan === 1 && q.gacha === kunlarSoni ? 'Butun oy' : `${q.dan}–${q.gacha}-kunlar`}:{' '}
                  <span className={cn('font-semibold', lavozimBormi(q.lavozim, lavozimlarBazasi) ? 'text-matn' : 'text-xato')}>{q.lavozim || '—'}</span>
                </span>
                <span className="shrink-0 tabular-nums">{q.kun} kun</span>
              </div>
            ))}
            {oxirgiOzgarish && !lavozimOzgardi && (
              <button type="button" onClick={oxirgiOzgarishniBekorQilish} className="mt-1.5 text-xs font-medium text-asosiy hover:underline">
                Oxirgi o&apos;zgarishni bekor qilish ({oxirgiOzgarish.kun}-kundan: {oxirgiOzgarish.eski} → {asosLavozim})
              </button>
            )}
          </div>
        )}

        <Maydon
          yorliq="Telefon raqam"
          izoh="Telegram botdagi raqami bilan bir xil bo'lsin"
          type="tel"
          inputMode="tel"
          value={telefon}
          onChange={(e) => {
            setTelefon(e.target.value);
            if (xatolik.telefon) setXatolik({});
          }}
          placeholder="+998 90 123 45 67"
          xato={xatolik.telefon || telefonXabari || undefined}
        />

        <div className="flex items-center gap-2 pt-1">
          {tanlanganXodim && ochirish && (
            <Tugma
              ikonka="ochirish"
              aria-label="Xodimni o'chirish"
              title="Xodimni o'chirish"
              className="text-xato! hover:bg-xato-och! px-3!"
              onClick={() => {
                ochirish(tanlanganXodim.id, tanlanganXodim.ism);
                yopish();
              }}
            />
          )}
          <Tugma type="submit" tur="asosiy" ikonka="tasdiq" toliq className="flex-1">
            Saqlash
          </Tugma>
        </div>
      </form>
    </Oyna>
  );
}
