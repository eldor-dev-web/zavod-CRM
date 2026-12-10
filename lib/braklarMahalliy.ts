// Brauzer: braklarni serverdan olish; baza ulanmasa — shu qurilmadagi smena nusxalaridan xuddi shu qoida bilan
import { faolIshchilar, KALIT, oyMeyyori, son, type BrakMeyyori, type SozlamaTarixi } from '@/lib/hisob';
import { oqish, oyIshchilari } from '@/lib/mahalliyXotira';
import { smenalardanBraklar, type BrakSmenasi, type BraklarNatijasi } from '@/lib/braklar';

function mahalliyBraklar(oy: string): BraklarNatijasi {
  const smenalar: BrakSmenasi[] = [];
  const naqsh = new RegExp(`^zavod_smena_${oy}-\\d{2}_`);
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !naqsh.test(k)) continue;
    try {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const smena = d.smena ?? d.smenaTuri;
      const moshinalar = Array.isArray(d.moshinalar) ? d.moshinalar : Object.values(d.moshinalar || {});
      if (d.sana && smena) smenalar.push({ sana: d.sana, smena: String(smena), moshinalar });
    } catch {}
  }

  // Braklar faqat smenalardan (eski brak jadvali o'qilmaydi — lib/braklarServer.ts)
  if (smenalar.length === 0) return { jadval: {}, topilmadi: [], manba: 'mahalliy' };

  const joriy = oqish<Partial<BrakMeyyori>>(KALIT.brakMeyyori, {});
  const meyyor = oyMeyyori(oy, { igna: son(joriy?.igna), lux: son(joriy?.lux) }, oqish<SozlamaTarixi>(KALIT.sozlamaTarixi, {}));
  const natija = smenalardanBraklar(smenalar, faolIshchilar(oyIshchilari(oy)), meyyor);
  return { jadval: natija.jadval, topilmadi: natija.topilmadi, manba: 'mahalliy' };
}

export async function braklarniOlish(oy: string): Promise<BraklarNatijasi> {
  try {
    const res = await fetch(`/api/braklar?oy=${oy}&t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      if (d && typeof d.jadval === 'object') return { jadval: d.jadval || {}, topilmadi: Array.isArray(d.topilmadi) ? d.topilmadi : [], manba: d.manba || 'smenalar' };
    }
  } catch {}
  return mahalliyBraklar(oy);
}
