import { setTimeout as sleep } from 'node:timers/promises';

const TRIES = 4;
const MAX_WAIT = 120; // 초. 하루 한도 소진처럼 이보다 길면 기다리지 않고 실패로 본다

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function retryAfter(header: string | null, now = Date.now()): number {
  if (!header) return 5;
  const n = Number(header);
  if (Number.isFinite(n)) return Math.max(0, n);
  const at = Date.parse(header);
  return Number.isNaN(at) ? 5 : Math.max(0, Math.ceil((at - now) / 1000));
}

/** 429와 503은 Retry-After만큼 기다렸다 다시 시도한다. 키는 헤더로만 보내고 오류 문구에는 경로만 적는다 */
export async function getJson<T>(url: string, headers: Record<string, string>): Promise<T> {
  const where = new URL(url).pathname;
  for (let i = 1; ; i++) {
    let res: Response;
    try {
      res = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
      if (res.ok) return (await res.json()) as T;
    } catch (e) {
      if (i >= TRIES) throw new Error(`${where}: 연결 실패 (${(e as Error).name})`);
      await sleep(2000 * i);
      continue;
    }
    await res.body?.cancel();
    if (res.status !== 429 && res.status !== 503) throw new HttpError(res.status, `${where}: HTTP ${res.status}`);
    const wait = retryAfter(res.headers.get('retry-after'));
    if (i >= TRIES || wait > MAX_WAIT) throw new HttpError(res.status, `${where}: HTTP ${res.status}, ${wait}초 뒤 가능`);
    console.log(`${where}: HTTP ${res.status}, ${wait}초 기다려요 (${i}/${TRIES - 1})`);
    await sleep(wait * 1000);
  }
}
