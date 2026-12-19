'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { Maydon, Oyna, Tugma, oyMatni, tasdiqla, xabarBer } from '@/components/ui';
import { toshkentVaqtMatni } from '@/lib/sana';

// Sozlamalar → "Xavfsizlik · Qurilmalar" (faqat admin): qaysi telefon va kompyuterlar tizimga kira oladi.
// Yangi qurilma to'g'ri PIN tersa — so'rov shu yerda va adminning Telegramida chiqadi (lib/qurilmalar.ts).

type Rol = 'admin' | 'master' | 'kontrolchi' | 'mexanik';
type Qurilma = {
  id: string;
  rol: Rol;
  holat: 'kutilmoqda' | 'ruxsat' | 'rad';
  turi: string;
  nom: string;
  soralgan: string;
  hal: string | null;
  oxirgiKirish: string | null;
  shu: boolean;
};

const ROL_NOMLARI: Record<Rol, string> = { admin: 'Admin', master: 'Master', kontrolchi: 'Kontrolchi', mexanik: 'Mexanik' };

// "19-dekabr, 18:52" (Toshkent vaqti)
function vaqtMatni(iso: string | null): string {
  if (!iso) return '';
  const v = toshkentVaqtMatni(new Date(iso));
  return `${Number(v.slice(8, 10))}-${oyMatni(v.slice(0, 7)).split(' ')[0].toLowerCase()}, ${v.slice(11, 16)}`;
}

export default function Qurilmalar() {
  const [royxat, setRoyxat] = useState<Qurilma[]>([]);
  const [yuklandi, setYuklandi] = useState(false);
  const [xato, setXato] = useState('');
  const [band, setBand] = useState(''); // amal bajarilayotgan qurilma
  const [nomOynasi, setNomOynasi] = useState<Qurilma | null>(null);
  const [yangiNom, setYangiNom] = useState('');

  const yuklash = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/qurilma', { cache: 'no-store' });
      const d = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(d.qurilmalar)) {
        setRoyxat(d.qurilmalar);
        setXato('');
      } else setXato(d.xato || 'Qurilmalar ro\'yxatini yuklab bo\'lmadi');
    } catch {
      setXato('Serverga ulanib bo\'lmadi');
    } finally {
      setYuklandi(true);
    }
  }, []);

  // Yangi so'rovlar ko'rinib turishi uchun ro'yxat har 20 soniyada yangilanadi
  useEffect(() => {
    const boshlash = setTimeout(yuklash, 0);
    const taymer = setInterval(yuklash, 20_000);
    return () => {
      clearTimeout(boshlash);
      clearInterval(taymer);
    };
  }, [yuklash]);

  const amal = async (q: Qurilma, nima: 'ruxsat' | 'rad' | 'ochirish' | 'nom', nom?: string): Promise<boolean> => {
    setBand(q.id);
    try {
      const res = await fetch('/api/auth/qurilma', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amal: nima, id: q.id, nom })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        xabarBer(d.xato || 'Saqlab bo\'lmadi', 'xato');
        return false;
      }
      return true;
    } catch {
      xabarBer('Serverga ulanib bo\'lmadi', 'xato');
      return false;
    } finally {
      setBand('');
      await yuklash();
    }
  };

  const ochirish = async (q: Qurilma) => {
    const ha = await tasdiqla({
      sarlavha: 'Qurilmani o\'chirasizmi?',
      matn: `${q.nom || q.turi} · ${ROL_NOMLARI[q.rol]}`,
      tasdiqMatni: 'O\'chirish',
      xavfli: true
    });
    if (ha && (await amal(q, 'ochirish'))) xabarBer('Qurilma o\'chirildi');
  };

  const nomniSaqlash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomOynasi) return;
    if (await amal(nomOynasi, 'nom', yangiNom)) setNomOynasi(null);
  };

  const kutilayotganlar = royxat.filter((q) => q.holat === 'kutilmoqda').sort((a, b) => b.soralgan.localeCompare(a.soralgan));
  const ruxsatlar = royxat
    .filter((q) => q.holat === 'ruxsat')
    .sort((a, b) => Number(b.shu) - Number(a.shu) || (b.oxirgiKirish ?? '').localeCompare(a.oxirgiKirish ?? ''));
  const radlar = royxat.filter((q) => q.holat === 'rad').sort((a, b) => (b.hal ?? '').localeCompare(a.hal ?? ''));

  const qator = 'flex flex-wrap min-h-14 items-center gap-x-3 gap-y-2 px-3 md:px-4 py-2.5';
  const guruh = 'overflow-hidden rounded-karta border border-chiziq bg-sirt divide-y divide-chiziq';
  const kichikSarlavha = 'mt-3 mb-1.5 px-1 text-xs font-semibold text-matn-3';
  const tavsif = (q: Qurilma) => (
    <div className="min-w-48 flex-1">
      <div className="truncate text-[15px] font-semibold text-matn">
        {q.nom || q.turi}
        {q.shu && <span className="ml-1.5 text-xs font-medium text-matn-3">· shu qurilma</span>}
      </div>
      <div className="text-xs text-matn-2">
        {ROL_NOMLARI[q.rol]}
        {q.nom ? ` · ${q.turi}` : ''}
        {q.holat === 'kutilmoqda' && ` · so'ralgan: ${vaqtMatni(q.soralgan)}`}
        {q.holat === 'ruxsat' && q.oxirgiKirish && ` · oxirgi kirish: ${vaqtMatni(q.oxirgiKirish)}`}
        {q.holat === 'rad' && ` · rad etilgan: ${vaqtMatni(q.hal)}`}
      </div>
    </div>
  );

  return (
    <section className="mb-6">
      <h2 className="mb-2 px-1 text-sm font-semibold text-matn-2">Xavfsizlik · Qurilmalar</h2>

      {kutilayotganlar.length > 0 && (
        <>
          <p className={kichikSarlavha}>Kutilayotganlar</p>
          <div className={guruh}>
            {kutilayotganlar.map((q) => (
              <div key={q.id} className={qator}>
                {tavsif(q)}
                <div className="flex gap-2">
                  <Tugma kichik tur="asosiy" yuklanmoqda={band === q.id} disabled={!!band} onClick={() => amal(q, 'ruxsat')}>
                    Ruxsat berish
                  </Tugma>
                  <Tugma kichik disabled={!!band} onClick={() => amal(q, 'rad')}>
                    Rad etish
                  </Tugma>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <p className={kichikSarlavha}>Ruxsat berilganlar</p>
      <div className={guruh}>
        {ruxsatlar.map((q) => (
          <div key={q.id} className={qator}>
            {tavsif(q)}
            <div className="flex gap-2">
              <Tugma
                kichik
                tur="shaffof"
                ikonka="tahrir"
                disabled={!!band}
                onClick={() => {
                  setYangiNom(q.nom);
                  setNomOynasi(q);
                }}
              >
                Nom berish
              </Tugma>
              <Tugma kichik tur="shaffof" ikonka="ochirish" yuklanmoqda={band === q.id} disabled={!!band} onClick={() => ochirish(q)}>
                O&apos;chirish
              </Tugma>
            </div>
          </div>
        ))}
        {yuklandi && ruxsatlar.length === 0 && <div className={`${qator} text-sm text-matn-3`}>Hali qurilma yo&apos;q</div>}
      </div>

      {radlar.length > 0 && (
        <>
          <p className={kichikSarlavha}>Rad etilganlar</p>
          <div className={guruh}>
            {radlar.map((q) => (
              <div key={q.id} className={qator}>
                {tavsif(q)}
                <Tugma kichik yuklanmoqda={band === q.id} disabled={!!band} onClick={() => amal(q, 'ruxsat')}>
                  Ruxsat berish
                </Tugma>
              </div>
            ))}
          </div>
        </>
      )}

      {xato && <p className="mt-1.5 px-1 text-xs font-semibold text-xato">{xato}</p>}

      <Oyna
        ochiq={!!nomOynasi}
        yopish={() => setNomOynasi(null)}
        sarlavha="Qurilmaga nom berish"
        yopibBolmaydi={!!band}
        amallar={
          <>
            <Tugma onClick={() => setNomOynasi(null)} disabled={!!band}>
              Bekor qilish
            </Tugma>
            <Tugma tur="asosiy" type="submit" form="qurilma-nomi" yuklanmoqda={!!band}>
              Saqlash
            </Tugma>
          </>
        }
      >
        <form id="qurilma-nomi" onSubmit={nomniSaqlash}>
          <Maydon
            yorliq="Nomi"
            value={yangiNom}
            maxLength={40}
            autoFocus
            placeholder="Masalan, Ali telefoni"
            onChange={(e) => setYangiNom(e.target.value)}
          />
        </form>
      </Oyna>
    </section>
  );
}
