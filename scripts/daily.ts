// 매일 한 번: 수집 → 새 폴더에 빌드 → 검사 → 링크 교체
// npm run daily [-- --cached | --cached-youtube]   옵션은 수집기에 그대로 넘긴다
// 종료 코드 0 정상 / 1 수집이 일부 실패했지만 남은 데이터로 교체함 / 2 빌드나 검사에 실패해 지금 버전을 유지함 / 75 이미 돌고 있음
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import type { Genrank, Genre } from '../src/lib/types.ts';
import { activate, expire, inspect, lock, prepare } from './release.ts';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const ROOT = join(REPO, 'site');
const KEYS = ['GENRANK_API_KEY', 'YOUTUBE_API_KEY'];
const MINUTE = 60_000;

const kst = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
const log = (text: string) => console.log(`[${kst()} KST] ${text}`);

function run(args: string[], minutes: number, env: NodeJS.ProcessEnv) {
  const r = spawnSync(process.execPath, args, { cwd: REPO, env, encoding: 'utf8', timeout: minutes * MINUTE, maxBuffer: 64 << 20 });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(), why: r.error?.message ?? `종료 코드 ${r.status ?? r.signal}` };
}

/** 만들어서 검사까지 통과하면 교체한다. 실패하면 이유를 던진다 */
function release(name: string, dir: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' };
  for (const k of KEYS) delete env[k]; // 빌드에는 키가 필요 없다
  const built = run(['node_modules/astro/bin/astro.mjs', 'build', '--outDir', dir], 15, env);
  if (!built.ok) throw new Error(`빌드 실패 (${built.why})\n${built.out.split('\n').slice(-25).join('\n')}`);

  const file = existsSync(join(REPO, '.env')) ? parseEnv(readFileSync(join(REPO, '.env'), 'utf8')) : {};
  const keys = KEYS.map((k) => file[k] ?? process.env[k] ?? '');
  const genres = JSON.parse(readFileSync(join(REPO, 'genres.json'), 'utf8')) as Genre[];
  const purged = !existsSync(join(REPO, 'data/videos'));
  const bad = inspect(dir, genres, keys, JSON.parse(readFileSync(join(REPO, 'data/genrank.json'), 'utf8')) as Genrank, purged);
  if (bad.length) throw new Error(`검사 실패: ${bad.join(' / ')}`);
  activate(ROOT, name);
  log(`검사 통과, ${name}으로 교체했어요${purged ? '. 영상 데이터가 없어 안내 화면만 나와요' : ''}`);
}

prepare(ROOT);
const unlock = lock(join(ROOT, 'daily.lock'));
if (!unlock) {
  log('이미 돌고 있어서 그만둬요');
  process.exit(75);
}
let code = 0;
try {
  log('시작');
  const collected = run(['collector/main.ts', ...process.argv.slice(2)], 40, process.env);
  console.log(collected.out);
  if (!collected.ok) {
    code = 1;
    log(`수집이 일부 실패했어요 (${collected.why}). 남은 데이터로 계속해요`);
  }
  const name = kst().replace(/[-:]/g, '').replace(' ', '-');
  const dir = join(ROOT, 'releases', name);
  try {
    release(name, dir);
  } catch (e) {
    code = 2;
    rmSync(dir, { recursive: true, force: true });
    log(`${(e as Error).message}\n지금 버전을 유지해요`);
  }
} finally {
  const old = expire(ROOT);
  if (old.length) log(`보관 기한이 된 영상 목록을 지웠어요: ${old.join(', ')}`);
  log(`끝, 종료 코드 ${code}`);
  unlock();
}
process.exitCode = code;
