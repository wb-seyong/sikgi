// 버전 폴더 검사, 교체, 정리. root/releases/{시각} 에 만들고 root/current 링크가 공개 중인 버전을 가리킨다
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { agreeCount, agreeNames, agreeTitle, leastAgreed, sum, totalText } from '../src/lib/answers.ts';
import type { ClientData } from '../src/lib/data.ts';
import { KINDS, MINUTES, SOURCE, mealSlug, minuteText, outOf100 } from '../src/lib/meal.ts';
import { lengthText } from '../src/lib/pick.ts';
import { DAY, PURGE_DAYS, closedReason, type Video } from '../src/lib/rules.ts';
import { TODAY_TIME } from '../src/lib/today.ts';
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
const BROKEN = /지 못(?:해|했)|수 없어요\. 나중에|못 틀어요|다시 시도|고르는 중|오래 걸리고|다 보여드렸어요|목록에 없어|데이터가 없|영상이 없|실패|고장|오류/;

const TODAY = /<section id="today".*?<\/section>/s;

/** 공개해도 되는지 본다. 문제 목록을 돌려주며, 비어 있으면 통과다. purged는 보관 기한 때문에 영상 데이터를 지운 상태 */
export function inspect(dir: string, genres: Pick<Genre, 'slug' | 'title' | 'questionSlug' | 'today'>[], keys: string[], genrank: Pick<Genrank, 'genres'> | null, purged = false): string[] {
  const bad: string[] = [];
  for (const page of ['index.html', '404.html', ...genres.map((g) => `genre/${g.slug}/index.html`)]) {
    if (!existsSync(join(dir, page)) || !/<h1[\s>]/.test(readFileSync(join(dir, page), 'utf8'))) bad.push(`${page}이 없거나 비었어요`);
  }
  bad.push(...checkMeal(dir));
  if (existsSync(join(dir, 'index.html')) && !purged) {
    try {
      const json = /<script type="application\/json" id="data">(.*?)<\/script>/s.exec(readFileSync(join(dir, 'index.html'), 'utf8'))![1];
      const open = (JSON.parse(json) as ClientData).genres.flatMap((g) =>
        Object.entries(g.closed).filter(([, why]) => !why).map(([time]) => `${g.slug}-${time}.json`));
      if (!open.length) bad.push('고를 수 있는 칸이 하나도 없어요');
      for (const f of open) if (!(JSON.parse(readFileSync(join(dir, 'videos', f), 'utf8')) as unknown[]).length) bad.push(`videos/${f}이 비었어요`);
    } catch { bad.push('첫 화면의 데이터를 읽을 수 없어요'); }
    for (const f of filesIn(dir).filter((x) => x.endsWith('.html'))) {
      // 영상 제목은 유튜브에서 온 글이라 어떤 말이든 들어갈 수 있다
      const found = BROKEN.exec(textOf(readFileSync(f, 'utf8').replace(/<h3 data-today-title.*?<\/h3>/s, '')));
      if (found) bad.push(`${f.slice(dir.length + 1)}에 고장으로 읽힐 말이 있어요: "${found.input.slice(Math.max(0, found.index - 20), found.index + 20)}"`);
    }
    const first = readFileSync(join(dir, 'index.html'), 'utf8').replace(/<script\b.*?<\/script>/gs, '');
    for (const g of genres) if (!first.includes(`href="https://www.genrank.com/ko-kr/q/${g.questionSlug}"`)) bad.push(`첫 화면에 ${g.slug}의 GenRank 질문 링크가 없어요`);
    bad.push(...checkToday(dir, first, genres));
    // 화면의 숫자와 밥알 수가 데이터와 같은지 본다
    const counted = genres.flatMap((g) => { const c = genrank?.genres[g.slug]; return c?.agree ? [{ ...g, ...c }] : []; });
    if (counted.length < genres.length) bad.push('data/genrank.json에 답 편수나 나온 곳 수가 없어요');
    else {
      const text = textOf(first);
      if (!text.includes(totalText(sum(counted)))) bad.push('첫 화면에 답 편수 합계가 없어요');
      if (!text.includes(agreeTitle(leastAgreed(counted)).join(' '))) bad.push('첫 화면에 모두 꼽은 채널 제목이 없거나 데이터와 달라요');
      for (const { slug, questionSlug, agree } of counted) {
        const row = first.split('<li').find((x) => x.includes(`/q/${questionSlug}"`))?.split('</li>')[0] ?? '';
        const said = textOf(`<li${row}`);
        if (!said.includes(agreeCount(agree)) || !said.includes(agreeNames(agree).replace(/\s+/g, ' '))
          || row.match(/class="grain[ "]/g)?.length !== agree.places || (row.match(/class="grain on"/g)?.length ?? 0) !== agree.all.length)
          bad.push(`첫 화면에 ${slug}의 나온 곳 수가 없거나 데이터와 달라요`);
      }
    }
  } else if (purged && existsSync(join(dir, 'index.html')) && TODAY.test(readFileSync(join(dir, 'index.html'), 'utf8'))) bad.push('영상 데이터를 지웠는데 오늘의 한 편이 남아 있어요');
  if (keys.length < 2 || keys.some((k) => k.length < 10)) bad.push('API 키를 읽지 못해 노출 검사를 할 수 없어요');
  else if (existsSync(dir)) for (const f of filesIn(dir)) {
    const body = readFileSync(f);
    if (keys.some((k) => body.includes(k))) bad.push(`${f.slice(dir.length + 1)}에 API 키가 들어 있어요`);
  }
  return bad;
}

/** PNG의 가로×세로. 읽을 수 없으면 빈 글 */
function pngSize(path: string): string {
  const b = existsSync(path) ? readFileSync(path) : Buffer.alloc(0);
  return b.length > 24 && b.toString('latin1', 1, 4) === 'PNG' ? `${b.readUInt32BE(16)}×${b.readUInt32BE(20)}` : '';
}

/** 한 끼 페이지와 카드 그림이 빠짐없이 있고, 첫 화면에 한 끼 구역이 있는지 */
function checkMeal(dir: string): string[] {
  const bad: string[] = [];
  for (const min of MINUTES) {
    const slug = mealSlug(min);
    const page = join(dir, `meal/${slug}/index.html`);
    const html = existsSync(page) ? readFileSync(page, 'utf8') : '';
    if (!html.includes(`친구의 한 끼는 ${minuteText(min)}, 나는 몇 분일까요?`) || !html.includes(`/og/meal-${slug}.png"`) || !html.includes('content="noindex"'))
      bad.push(`meal/${slug}/이 없거나 내용이 달라요`);
    if (pngSize(join(dir, `og/meal-${slug}.png`)) !== '1200×630') bad.push(`og/meal-${slug}.png가 없거나 크기가 달라요`);
    if (pngSize(join(dir, `card/${slug}.png`)) !== '1080×1350') bad.push(`card/${slug}.png가 없거나 크기가 달라요`);
  }
  const first = existsSync(join(dir, 'index.html')) ? /<section id="how-long".*?<\/section>/s.exec(readFileSync(join(dir, 'index.html'), 'utf8'))?.[0] ?? '' : '';
  const text = textOf(first);
  if (!['내 한 끼는 몇 분일까요?', SOURCE, ...KINDS.map((k) => `${k.name} ${k.range} ${outOf100(k)}`)].every((x) => text.includes(x)))
    bad.push('첫 화면에 한 끼 구역이 없거나 내용이 달라요');
  if (existsSync(join(dir, 'sitemap.xml')) && readFileSync(join(dir, 'sitemap.xml'), 'utf8').includes('/meal/')) bad.push('sitemap.xml에 한 끼 페이지가 있어요');
  return bad;
}

/** 오늘의 한 편에 쓰는 장르 중 20분 칸이 하나라도 열려 있으면 오늘의 한 편이 있어야 하고, 그 장르 목록에 있는 영상이어야 한다 */
function checkToday(dir: string, first: string, genres: Pick<Genre, 'slug' | 'today'>[]): string[] {
  const html = TODAY.exec(first)?.[0];
  const lists = genres.filter((g) => g.today).map((g) => `${g.slug}-${TODAY_TIME}.json`).filter((f) => existsSync(join(dir, 'videos', f)));
  const read = (f: string) => JSON.parse(readFileSync(join(dir, 'videos', f), 'utf8')) as Video[];
  if (!html) return lists.some((f) => !closedReason(read(f))) ? ['첫 화면에 오늘의 한 편이 없어요'] : [];
  const [, mood, id] = /href="[^"]*[?;&]mood=([\w-]+)[^"]*[;&]v=([\w-]{11})"/.exec(html) ?? [];
  const file = `${mood}-${TODAY_TIME}.json`;
  const video = lists.includes(file) && read(file).find((v) => v.id === id);
  if (!video) return ['오늘의 한 편이 영상 목록에 없어요'];
  const text = textOf(html);
  return [video.title.replace(/\s+/g, ' ').trim(), lengthText(video.sec)].every((x) => text.includes(x)) ? [] : ['오늘의 한 편의 제목이나 길이가 데이터와 달라요'];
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

/** 보관 기한이 된 영상 목록을 버전 폴더에서도 지운다. 공개 중인 버전은 화면을 남기고 영상 목록과 오늘의 한 편만 비운다 */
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
      // 첫 화면에 들어간 영상 제목도 유튜브 데이터라 함께 지운다. 받은 때를 비우면 브라우저가 만료 안내를 보여준다
      const page = join(dir, 'index.html');
      if (existsSync(page)) {
        writeFileSync(`${page}.tmp`, readFileSync(page, 'utf8').replace(TODAY, '').replace(/"collectedAt":"[^"]*"/, '"collectedAt":null'));
        renameSync(`${page}.tmp`, page);
      }
      for (const f of full) writeFileSync(join(videos, f), '[]');
    }
    done.push(x);
  }
  return done;
}

export const prepare = (root: string) => mkdirSync(join(root, 'releases'), { recursive: true });
