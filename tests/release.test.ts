import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { activate, expire, inspect, lock, prepare, textOf } from '../scripts/release.ts';
import { agreeCount, agreeNames, totalText } from '../src/lib/answers.ts';
import { KINDS, MINUTES, SOURCE, mealSlug, minuteText, outOf100 } from '../src/lib/meal.ts';
import { DAY } from '../src/lib/rules.ts';
import { EXPIRED, TEXT, oldAnswersText, staleText } from '../src/lib/text.ts';

const KEYS = ['test-key-genrank', 'test-key-youtube'];
const GENRES = [{ slug: 'a', title: '가 유튜브 채널', questionSlug: 'q-a', today: true }, { slug: 'b', title: '나 유튜브 채널', questionSlug: 'q-b', today: false }];
const GENRANK = { genres: {
  a: { total: 3, channels: {}, answers: 3, timed: 1, agree: { total: 3, places: 4, all: ['하나'] } },
  b: { total: 2, channels: {}, answers: 2, timed: 0, agree: { total: 2, places: 3, all: [] } },
} };
const TITLE = '이 영상은 고장, 실패 "그리고" 오류'; // 영상 제목에는 어떤 말이든 들어갈 수 있다
const VIDEOS = Array.from({ length: 20 }, (_, i) => ({ id: `video-id-${String(i).padStart(2, '0')}`, title: TITLE, channel: `c${i % 5}`, sec: 767 }));
const TODAY = `<section id="today"><h3 data-today-title>${TITLE.replaceAll('"', '&quot;')}</h3><p>채널, 12분 47초</p><a href="/sikgi/?time=20&#38;mood=a&#38;v=video-id-07">x</a></section>`;
const look = (dir: string, genres: typeof GENRES, keys: string[], purged = false) => inspect(dir, genres, keys, GENRANK, purged);
const grains = (n: number, on: number) => Array.from({ length: n }, (_, i) => `<svg class="grain${i < on ? ' on' : ''}"></svg>`).join('');
const temp = () => mkdtempSync(join(tmpdir(), 'sikgi-'));

const png = (w: number, h: number) => { const b = Buffer.alloc(33); b.write('\x89PNG', 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const HOW_LONG = `<section id="how-long"><h2>내 한 끼는 몇 분일까요?</h2>${KINDS.map((k) => `<li><h3>${k.name}</h3> <span>${k.range}</span> <b>${outOf100(k)}</b></li>`).join('')}<p>${SOURCE}</p></section>`;

function site(dir: string, { open = true, collectedAt = new Date().toISOString() } = {}) {
  for (const d of ['genre/a', 'genre/b', 'videos', 'og', 'card', ...MINUTES.map((m) => `meal/${mealSlug(m)}`)]) mkdirSync(join(dir, d), { recursive: true });
  const data = { collectedAt, genres: GENRES.map((g) => ({ ...g, closed: { 20: open ? null : '영상이 적어요' } })) };
  writeFileSync(join(dir, 'index.html'), `<h1>x</h1>${open ? TODAY : ''}${HOW_LONG}<h2>AI 2곳이 모두 꼽은 <br>나 채널은 0곳이에요</h2><p>${totalText({ answers: 5, timed: 1 })}</p>${GENRES.map((g) => {
    const { agree } = GENRANK.genres[g.slug as 'a' | 'b'];
    return `<li>${grains(agree.places, agree.all.length)}<b>${agreeCount(agree)}</b><p>${agreeNames(agree)}</p><a href="https://www.genrank.com/ko-kr/q/${g.questionSlug}">x</a></li>`;
  }).join('')}<script type="application/json" id="data">${JSON.stringify(data)}</script>`);
  for (const p of ['404.html', 'genre/a/index.html', 'genre/b/index.html']) writeFileSync(join(dir, p), '<h1>x</h1>');
  for (const m of MINUTES) {
    const slug = mealSlug(m);
    writeFileSync(join(dir, `meal/${slug}/index.html`), `<title>친구의 한 끼는 ${minuteText(m)}, 나는 몇 분일까요?</title><meta name="robots" content="noindex"><meta content="https://x/og/meal-${slug}.png">`);
    writeFileSync(join(dir, `og/meal-${slug}.png`), png(1200, 630));
    writeFileSync(join(dir, `card/${slug}.png`), png(1080, 1350));
  }
  for (const g of GENRES) writeFileSync(join(dir, `videos/${g.slug}-20.json`), open ? JSON.stringify(VIDEOS) : '[]');
  writeFileSync(join(dir, 'version.json'), JSON.stringify({ collectedAt }));
  return dir;
}

test('검사: 정상이면 통과하고 빠진 것이 있으면 막는다', () => {
  assert.deepEqual(look(site(temp()), GENRES, KEYS), []);
  assert.match(look(site(temp()), [...GENRES, { slug: 'c', title: '다', questionSlug: 'q-c', today: true }], KEYS).join(), /genre\/c/);
  assert.match(look(temp(), GENRES, KEYS).join(), /index\.html/);
  const closed = site(temp(), { open: false });
  assert.match(look(closed, GENRES, KEYS).join(), /고를 수 있는 칸/);
  assert.deepEqual(look(closed, GENRES, KEYS, true), []); // 기한이 지나 데이터를 지운 때는 안내 화면을 공개한다
  const empty = site(temp());
  writeFileSync(join(empty, 'videos/a-20.json'), '[]');
  assert.match(look(empty, GENRES, KEYS).join(), /a-20/);
});

test('검사: 정상인데 고장으로 읽힐 말이 있거나 GenRank 질문 링크가 빠지면 막는다', () => {
  assert.equal(textOf('<!-- 실패 --><style>실패</style><p hidden>한 &quot;줄&quot;</p>\n<script type="a">실패</script>'), '한 "줄"');
  const change = (file: string, from: string, to: string, opt = {}) => {
    const dir = site(temp(), opt);
    writeFileSync(join(dir, file), readFileSync(join(dir, file), 'utf8').replace(from, to));
    return dir;
  };
  for (const say of [EXPIRED, '고르는 중이에요', '조금 오래 걸리고 있어요', TEXT.done, staleText(0), oldAnswersText('12월 20일 주'), '영상 목록을 받지 못했어요', '이 영상은 여기서 못 틀어요', '다시 시도']) {
    assert.match(look(change('genre/a/index.html', '</h1>', `</h1><p hidden>${say}</p>`), GENRES, KEYS).join(), /genre\/a\/index\.html에 고장으로/, say);
  }
  assert.match(look(change('index.html', 'q/q-b', 'q/'), GENRES, KEYS).join(), /b의 GenRank 질문 링크/);
  // 스크립트 안의 주소는 링크로 치지 않는다
  assert.match(look(change('index.html', '<a href="https://www.genrank.com/ko-kr/q/q-a">x</a>', '<script>x=\'href="https://www.genrank.com/ko-kr/q/q-a"\'</script>'), GENRES, KEYS).join(), /a의 GenRank 질문 링크/);
  // 화면의 숫자와 밥알 수는 데이터와 같아야 한다
  assert.match(look(change('index.html', '답 5편', '답 6편'), GENRES, KEYS).join(), /합계가 없어요/);
  assert.match(look(change('index.html', '나 채널은 0곳', '나 채널은 1곳'), GENRES, KEYS).join(), /제목이 없거나/);
  assert.match(look(change('index.html', '4곳 중 1곳', '4곳 중 2곳'), GENRES, KEYS).join(), /a의 나온 곳 수/);
  assert.match(look(change('index.html', '채널: 하나', '채널: 둘'), GENRES, KEYS).join(), /a의 나온 곳 수/);
  assert.match(look(change('index.html', `<li>${grains(3, 0)}`, `<li>${grains(2, 0)}`), GENRES, KEYS).join(), /b의 나온 곳 수/);
  assert.match(look(change('index.html', `<li>${grains(3, 0)}`, `<li>${grains(3, 1)}`), GENRES, KEYS).join(), /b의 나온 곳 수/);
  assert.match(inspect(site(temp()), GENRES, KEYS, null).join(), /나온 곳 수가 없어요/);
  // 오늘의 한 편은 고를 영상이 있으면 있어야 하고, 목록에 있는 영상이어야 한다
  assert.match(look(change('index.html', TODAY, ''), GENRES, KEYS).join(), /오늘의 한 편이 없어요/);
  assert.match(look(change('index.html', 'v=video-id-07', 'v=video-id-99'), GENRES, KEYS).join(), /영상 목록에 없어요/);
  assert.match(look(change('index.html', 'mood=a', 'mood=b'), GENRES, KEYS).join(), /영상 목록에 없어요/, '쓰지 않는 장르의 영상');
  assert.deepEqual(look(change('index.html', TODAY, ''), GENRES.map((g) => ({ ...g, today: false })), KEYS), [], '쓰는 장르가 없으면 구역이 없어도 된다');
  assert.match(look(change('index.html', '12분 47초', '12분 48초'), GENRES, KEYS).join(), /제목이나 길이가/);
  assert.match(look(site(temp()), GENRES, KEYS, true).join(), /오늘의 한 편이 남아/);
  // 데이터가 정말 없으면 안내 화면을 공개한다
  assert.deepEqual(look(change('index.html', '</h1>', `</h1><p>${EXPIRED}</p>`, { open: false }), GENRES, KEYS, true), []);
});

test('검사: 한 끼 페이지나 카드 그림, 첫 화면의 한 끼 구역이 빠지면 막는다', () => {
  const broken = (run: (dir: string) => void) => { const dir = site(temp()); run(dir); return look(dir, GENRES, KEYS); };
  const edit = (file: string, from: string, to: string) => (dir: string) => {
    const text = readFileSync(join(dir, file), 'utf8');
    assert.ok(text.includes(from));
    writeFileSync(join(dir, file), text.replace(from, to));
  };
  assert.deepEqual(broken((d) => rmSync(join(d, 'meal/13'), { recursive: true })), ['meal/13/이 없거나 내용이 달라요']);
  assert.deepEqual(broken(edit('meal/60-plus/index.html', 'noindex', 'index')), ['meal/60-plus/이 없거나 내용이 달라요']);
  assert.deepEqual(broken((d) => rmSync(join(d, 'og/meal-60-plus.png'))), ['og/meal-60-plus.png가 없거나 크기가 달라요']);
  assert.deepEqual(broken((d) => writeFileSync(join(d, 'card/1.png'), png(1200, 630))), ['card/1.png가 없거나 크기가 달라요']);
  assert.deepEqual(broken(edit('index.html', HOW_LONG, '')), ['첫 화면에 한 끼 구역이 없거나 내용이 달라요']);
  assert.deepEqual(broken(edit('index.html', '45명쯤', '44명쯤')), ['첫 화면에 한 끼 구역이 없거나 내용이 달라요']);
  assert.deepEqual(broken((d) => writeFileSync(join(d, 'sitemap.xml'), '<loc>https://x/sikgi/meal/13/</loc>')), ['sitemap.xml에 한 끼 페이지가 있어요']);
});

test('검사: 키가 들어 있거나 키를 읽지 못하면 막고, 키 값은 적지 않는다', () => {
  const dir = site(temp());
  writeFileSync(join(dir, 'videos/z.js'), `x="${KEYS[1]}"`);
  const bad = look(dir, GENRES, KEYS).join();
  assert.match(bad, /videos\/z\.js에 API 키/);
  assert.ok(!bad.includes(KEYS[1]));
  assert.match(look(site(temp()), GENRES, ['', KEYS[1]]).join(), /노출 검사를 할 수 없어요/);
});

test('교체: 링크를 바꾸고 이전 버전 1개만 남긴다', () => {
  const root = temp();
  prepare(root);
  for (const v of ['1', '2', '3']) { site(join(root, 'releases', v)); activate(root, v); }
  assert.equal(readlinkSync(join(root, 'current')), join('releases', '3'));
  assert.ok(existsSync(join(root, 'current/index.html')));
  assert.deepEqual(readdirSync(join(root, 'releases')).sort(), ['2', '3']);
});

test('보관: 기한이 되면 이전 버전은 지우고 공개 중인 버전은 영상 목록만 비운다', () => {
  const root = temp();
  prepare(root);
  const now = Date.now();
  const at = (days: number) => new Date(now - days * DAY).toISOString();
  site(join(root, 'releases/old'), { collectedAt: at(29.5) });
  activate(root, 'old');
  site(join(root, 'releases/new'), { collectedAt: at(28.9) });
  activate(root, 'new');
  assert.deepEqual(expire(root, now), ['old']);
  assert.deepEqual(expire(root, now + DAY), ['new']);
  assert.equal(readFileSync(join(root, 'current/videos/a-20.json'), 'utf8'), '[]');
  // 첫 화면은 남기되 영상 제목을 지우고, 브라우저가 만료로 알게 한다
  const page = readFileSync(join(root, 'current/index.html'), 'utf8');
  assert.ok(page.includes('<h2>') && !page.includes(TITLE.slice(0, 8)) && page.includes('"collectedAt":null'));
  assert.deepEqual(expire(root, now + 2 * DAY), []);
});

test('잠금: 돌고 있으면 막고, 끝났거나 죽은 실행의 잠금은 넘겨받는다', () => {
  const path = join(temp(), 'daily.lock');
  const unlock = lock(path)!;
  assert.equal(lock(path), null);
  unlock();
  writeFileSync(path, '999999');
  lock(path)!();
  writeFileSync(path, String(process.pid));
  utimesSync(path, new Date(0), new Date(0));
  assert.ok(lock(path));
});
