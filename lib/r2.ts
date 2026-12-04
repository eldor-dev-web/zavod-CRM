// ============================================================
// CLOUDFLARE R2 OMBORI — zaxira fayllari uchun (faqat server)
// R2 Amazon S3 bilan bir xil tilda ishlaydi. So'rovlar AWS "Signature V4" bilan imzolanadi.
// Qo'shimcha paket kerak emas: Node'ning o'zidagi crypto yetarli.
// Kalitlar faqat Vercel sozlamalarida (Environment Variables) turadi, kodda ham, bazada ham yo'q:
//   R2_HISOB_ID     — Cloudflare hisob raqami (Account ID)
//   R2_KALIT_ID     — API kaliti ID (Access Key ID)
//   R2_MAXFIY_KALIT — API maxfiy kaliti (Secret Access Key)
//   R2_OMBOR        — ombor nomi (masalan: zavod-zaxira)
// ============================================================
import { createHash, createHmac } from 'node:crypto';

export type R2Sozlamasi = { hisob: string; kalitId: string; maxfiy: string; ombor: string };

export function r2Sozlamasi(): R2Sozlamasi | null {
  const hisob = process.env.R2_HISOB_ID?.trim().toLowerCase(); // manzilda kichik harf (imzo bilan mos bo'lishi uchun)
  const kalitId = process.env.R2_KALIT_ID?.trim();
  const maxfiy = process.env.R2_MAXFIY_KALIT?.trim();
  const ombor = process.env.R2_OMBOR?.trim();
  return hisob && kalitId && maxfiy && ombor ? { hisob, kalitId, maxfiy, ombor } : null;
}

const sha256 = (d: string | Uint8Array) => createHash('sha256').update(d).digest('hex');
const hmac = (k: string | Buffer, d: string) => createHmac('sha256', k).update(d).digest();

// AWS qoidasi bo'yicha manzil qismini kodlash (harf, raqam, - _ . ~ dan boshqasi %XX)
const qismKodlash = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
export const yolKodlash = (yol: string) => yol.split('/').map(qismKodlash).join('/');

// Imzo (AWS Signature V4). Sarlavhalar kichik harfda, host ham ichida bo'lishi kerak.
export function imzoQoyish(o: {
  usul: string;
  yol: string; // "/ombor/kalit" — allaqachon kodlangan
  sarlavhalar: Record<string, string>;
  yukXeshi: string;
  vaqt: string; // 20260105T040000Z
  hudud: string;
  xizmat: string;
  kalitId: string;
  maxfiy: string;
}): string {
  const nomlar = Object.keys(o.sarlavhalar).map((n) => n.toLowerCase()).sort();
  const qiymat = (n: string) => String(Object.entries(o.sarlavhalar).find(([k]) => k.toLowerCase() === n)?.[1] ?? '').trim();
  const kanonikSarlavhalar = nomlar.map((n) => `${n}:${qiymat(n)}\n`).join('');
  const imzolanganlar = nomlar.join(';');
  const kanonikSorov = [o.usul, o.yol, '', kanonikSarlavhalar, imzolanganlar, o.yukXeshi].join('\n');
  const kun = o.vaqt.slice(0, 8);
  const doira = `${kun}/${o.hudud}/${o.xizmat}/aws4_request`;
  const imzolanadigan = ['AWS4-HMAC-SHA256', o.vaqt, doira, sha256(kanonikSorov)].join('\n');
  const kalit = hmac(hmac(hmac(hmac(`AWS4${o.maxfiy}`, kun), o.hudud), o.xizmat), 'aws4_request');
  const imzo = createHmac('sha256', kalit).update(imzolanadigan).digest('hex');
  return `AWS4-HMAC-SHA256 Credential=${o.kalitId}/${doira}, SignedHeaders=${imzolanganlar}, Signature=${imzo}`;
}

const SOROV_VAQTI_MS = 30_000;

async function sorov(s: R2Sozlamasi, usul: 'PUT' | 'GET' | 'HEAD', kalit: string, tana?: Uint8Array): Promise<Response> {
  const host = `${s.hisob}.r2.cloudflarestorage.com`;
  const yol = `/${yolKodlash(s.ombor)}/${yolKodlash(kalit)}`;
  const vaqt = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); // 20260105T040000Z
  const yukXeshi = sha256(tana ?? '');
  const sarlavhalar: Record<string, string> = { host, 'x-amz-content-sha256': yukXeshi, 'x-amz-date': vaqt };
  const authorization = imzoQoyish({ usul, yol, sarlavhalar, yukXeshi, vaqt, hudud: 'auto', xizmat: 's3', kalitId: s.kalitId, maxfiy: s.maxfiy });
  return fetch(`https://${host}${yol}`, {
    method: usul,
    headers: {
      'x-amz-content-sha256': yukXeshi,
      'x-amz-date': vaqt,
      authorization,
      ...(tana ? { 'content-type': 'application/gzip' } : {})
    },
    body: tana ? Buffer.from(tana) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(SOROV_VAQTI_MS)
  });
}

const xatoMatni = async (usul: string, j: Response) => `R2 ${usul}: ${j.status} ${(await j.text().catch(() => '')).slice(0, 200)}`;

export async function r2Yuklash(s: R2Sozlamasi, kalit: string, tana: Uint8Array): Promise<void> {
  const j = await sorov(s, 'PUT', kalit, tana);
  if (!j.ok) throw new Error(await xatoMatni('PUT', j));
}

export async function r2Olish(s: R2Sozlamasi, kalit: string): Promise<Uint8Array> {
  const j = await sorov(s, 'GET', kalit);
  if (!j.ok) throw new Error(await xatoMatni('GET', j));
  return new Uint8Array(await j.arrayBuffer());
}

export async function r2Bormi(s: R2Sozlamasi, kalit: string): Promise<boolean> {
  const j = await sorov(s, 'HEAD', kalit);
  if (j.status === 404) return false;
  if (!j.ok) throw new Error(`R2 HEAD: ${j.status}`);
  return true;
}
