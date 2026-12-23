// 버전 폴더 검사, 교체, 정리. root/releases/{시각} 에 만들고 root/current 링크가 공개 중인 버전을 가리킨다
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { rowText, sum, totalText } from '../src/lib/answers.ts';
import type { ClientData } from '../src/lib/data.ts';
import { DAY, PURGE_DAYS } from '../src/lib/rules.ts';
import type { Genrank, Genre } from '../src/lib/types.ts';

const LOCK_HOURS = 2;

/** 동시에 두 번 돌지 않게 한다. 얻으면 푸는 함수, 이미 돌고 있으면 null */
export function lock(path: string, now = Date.now()): (() => void) | null {
  if (existsSync(path)) {
    const pid = Number(readFileSync(path, 'utf8'));
    let alive = false;
    try { process.kill(pid, 0); alive = pid > 0; } catch (e) { alive = (e as NodeJS.ErrnoException).code === 'EPERM'; }
    // 서버가 꺼졌다 켜지면 같은 번호를 다른 프로그램이 쓸 수 있어, 오래된 잠금은 풀린 것으로 본다
    if (alive && now - statSync(path).mtimeMs < LOCK_HOURS * 3_600_000) return null;
    rmSync(path, { force: true });
  }
  try { writeFileSync(path, String(process.pid), { flag: 'wx' }); } catch { return null; }
  return () => rmSync(path, { force: true });
}

const filesIn = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));

/** 태그, script, style을 뺀 글. 자바스크립트 없이 읽는 도구가 보는 내용이다 */
export const textOf = (html: string) =>
  html.replace(/<!--.*?-->|<(script|style)\b.*?<\/\1>/gs, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&quot;|&#34;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();

// 데이터가 정상일 때 첫 HTML에 있으면 고장으로 읽힐 말. 한 장르만 영상이 모자란 것은 실제 상태라서 넣지 않는다
const BROKEN = /지 못(?:해|했)|수 없어요\. 나중에|못 틀어요|다시 시도|고르는 중|다 보여드렸어요|목록에 없어|데이터가 없|영상이 없|실패|고장|오류/;

/** 공개해도 되는지 본다. 문제 목록을 돌려주며, 비어 있으면 통과다. purged는 보관 기한 때문에 영상 데이터를 지운 상태 */
export function inspect(dir: string, genres: Pick<Genre, 'slug' | 'questionSlug'>[], keys: string[], genrank: Pick<Genrank, 'genres'> | null, purged = false): string[] {
  const bad: string[] = [];
  for (const page of ['index.html', '404.html', ...genres.map((g) => `genre/${g.slug}/index.html`)]) {
    if (!existsSync(join(dir, page)) || !/<h1[\s>]/.test(readFileSync(join(dir, page), 'utf8'))) bad.push(`${page}이 없거나 비었어요`);
  }
  if (existsSync(join(dir, 'index.html')) && !purged) {
    try {
      const json = /<script type="application\/json" id="data">(.*?)<\/script>/s.exec(readFileSync(join(dir, 'index.html'), 'utf8'))![1];
      const open = (JSON.parse(json) as ClientData).genres.flatMap((g) =>
        Object.entries(g.closed).filter(([, why]) => !why).map(([time]) => `${g.slug}-${time}.json`));
      if (!open.length) bad.push('고를 수 있는 칸이 하나도 없어요');
      for (const f of open) if (!(JSON.parse(readFileSync(join(dir, 'videos', f), 'utf8')) as unknown[]).length) bad.push(`videos/${f}이 비었어요`);
    } catch { bad.push('첫 화면의 데이터를 읽을 수 없어요'); }
    for (const f of filesIn(dir).filter((x) => x.endsWith('.html'))) {
      const found = BROKEN.exec(textOf(readFileSync(f, 'utf8')));
      if (found) bad.push(`${f.slice(dir.length + 1)}에 고장으로 읽힐 말이 있어요: "${found.input.slice(Math.max(0, found.index - 20), found.index + 20)}"`);
    }
    const first = readFileSync(join(dir, 'index.html'), 'utf8').replace(/<script\b.*?<\/script>/gs, '');
    for (const g of genres) if (!first.includes(`href="https://www.genrank.com/ko-kr/q/${g.questionSlug}"`)) bad.push(`첫 화면에 ${g.slug}의 GenRank 질문 링크가 없어요`);
    // 길이를 적은 답의 편수가 데이터와 같은지, 글과 밥알을 모두 본다
    const counted = genres.map((g) => genrank?.genres[g.slug]);
    if (!counted.every((c) => c?.answers)) bad.push('data/genrank.json에 답 편수가 없어요');
    else {
      if (!textOf(first).includes(totalText(sum(counted as { answers: number; timed: number }[])))) bad.push('첫 화면에 답 편수 합계가 없어요');
      for (const [i, g] of genres.entries()) {
        const row = first.split('<li').find((x) => x.includes(`/q/${g.questionSlug}"`)) ?? '';
        const { answers, timed } = counted[i]!;
        if (!textOf(`<li${row}`).includes(rowText({ answers, timed })) || row.match(/class="grain[ "]/g)?.length !== answers || (row.match(/class="grain on"/g)?.length ?? 0) !== timed)
          bad.push(`첫 화면에 ${g.slug}의 답 편수가 없거나 데이터와 달라요`);
      }
    }
  }
  if (keys.length < 2 || keys.some((k) => k.length < 10)) bad.push('API 키를 읽지 못해 노출 검사를 할 수 없어요');
  else if (existsSync(dir)) for (const f of filesIn(dir)) {
    const body = readFileSync(f);
    if (keys.some((k) => body.includes(k))) bad.push(`${f.slice(dir.length + 1)}에 API 키가 들어 있어요`);
  }
  return bad;
}

const currentName = (root: string) => {
  try { return basename(readlinkSync(join(root, 'current'))); } catch { return null; }
};

/** 링크를 한 번에 바꾸고, 새 버전과 바로 전 버전만 남긴다 */
export function activate(root: string, name: string) {
  const previous = currentName(root);
  const link = join(root, 'current');
  const tmp = `${link}.tmp`;
  rmSync(tmp, { force: true });
  symlinkSync(join('releases', name), tmp);
  renameSync(tmp, link);
  prune(root, [name, previous]);
}

/** 남길 버전 말고는 지운다. 만들다 만 폴더도 치운다 */
function prune(root: string, keep: (string | null)[]) {
  for (const x of readdirSync(join(root, 'releases'))) if (!keep.includes(x)) rmSync(join(root, 'releases', x), { recursive: true, force: true });
}

/** 보관 기한이 된 영상 목록을 버전 폴더에서도 지운다. 공개 중인 버전은 화면을 남기고 영상 목록만 비운다 */
export function expire(root: string, now = Date.now()): string[] {
  const done: string[] = [];
  const releases = join(root, 'releases');
  if (!existsSync(releases)) return done;
  for (const x of readdirSync(releases)) {
    const dir = join(releases, x);
    let at: string | null = null;
    try { at = (JSON.parse(readFileSync(join(dir, 'version.json'), 'utf8')) as { collectedAt: string | null }).collectedAt; } catch { /* 날짜를 모르면 아래에서 폴더 시각으로 본다 */ }
    const age = now - (at ? Date.parse(at) : lstatSync(dir).mtimeMs);
    if (age < PURGE_DAYS * DAY) continue;
    if (x !== currentName(root)) rmSync(dir, { recursive: true, force: true });
    else {
      const videos = join(dir, 'videos');
      const full = existsSync(videos) ? readdirSync(videos).filter((f) => statSync(join(videos, f)).size > 2) : [];
      if (!full.length) continue;
      for (const f of full) writeFileSync(join(videos, f), '[]');
    }
    done.push(x);
  }
  return done;
}

export const prepare = (root: string) => mkdirSync(join(root, 'releases'), { recursive: true });
