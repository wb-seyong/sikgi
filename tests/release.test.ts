import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { activate, expire, inspect, lock, prepare, textOf } from '../scripts/release.ts';
import { rowText, totalText } from '../src/lib/answers.ts';
import { DAY } from '../src/lib/rules.ts';
import { CHOOSING, EXPIRED, TEXT } from '../src/lib/text.ts';

const KEYS = ['test-key-genrank', 'test-key-youtube'];
const GENRES = [{ slug: 'a', questionSlug: 'q-a' }, { slug: 'b', questionSlug: 'q-b' }];
const GENRANK = { genres: { a: { total: 3, channels: {}, answers: 3, timed: 1 }, b: { total: 2, channels: {}, answers: 2, timed: 0 } } };
const look = (dir: string, genres: typeof GENRES, keys: string[], purged = false) => inspect(dir, genres, keys, GENRANK, purged);
const grains = (n: number, on: number) => Array.from({ length: n }, (_, i) => `<svg class="grain${i < on ? ' on' : ''}"></svg>`).join('');
const temp = () => mkdtempSync(join(tmpdir(), 'sikgi-'));

function site(dir: string, { open = true, collectedAt = new Date().toISOString() } = {}) {
  for (const d of ['genre/a', 'genre/b', 'videos']) mkdirSync(join(dir, d), { recursive: true });
  const data = { genres: GENRES.map((g) => ({ ...g, closed: { 20: open ? null : '영상이 적어요' } })) };
  writeFileSync(join(dir, 'index.html'), `<h1>x</h1><p>${totalText({ answers: 5, timed: 1 })}</p>${GENRES.map((g) => {
    const c = GENRANK.genres[g.slug as 'a' | 'b'];
    return `<li>${grains(c.answers, c.timed)}<p>${rowText(c)}</p><a href="https://www.genrank.com/ko-kr/q/${g.questionSlug}">x</a></li>`;
  }).join('')}<script type="application/json" id="data">${JSON.stringify(data)}</script>`);
  for (const p of ['404.html', 'genre/a/index.html', 'genre/b/index.html']) writeFileSync(join(dir, p), '<h1>x</h1>');
  for (const g of GENRES) writeFileSync(join(dir, `videos/${g.slug}-20.json`), '[{"id":"x"}]');
  writeFileSync(join(dir, 'version.json'), JSON.stringify({ collectedAt }));
  return dir;
}

test('검사: 정상이면 통과하고 빠진 것이 있으면 막는다', () => {
  assert.deepEqual(look(site(temp()), GENRES, KEYS), []);
  assert.match(look(site(temp()), [...GENRES, { slug: 'c', questionSlug: 'q-c' }], KEYS).join(), /genre\/c/);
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
  for (const say of [EXPIRED, CHOOSING, TEXT.done, '영상 목록을 받지 못했어요', '이 영상은 여기서 못 틀어요', '다시 시도']) {
    assert.match(look(change('genre/a/index.html', '</h1>', `</h1><p hidden>${say}</p>`), GENRES, KEYS).join(), /genre\/a\/index\.html에 고장으로/, say);
  }
  assert.match(look(change('index.html', 'q/q-b', 'q/'), GENRES, KEYS).join(), /b의 GenRank 질문 링크/);
  // 스크립트 안의 주소는 링크로 치지 않는다
  assert.match(look(change('index.html', '<a href="https://www.genrank.com/ko-kr/q/q-a">x</a>', '<script>x=\'href="https://www.genrank.com/ko-kr/q/q-a"\'</script>'), GENRES, KEYS).join(), /a의 GenRank 질문 링크/);
  // 길이를 적은 답의 편수는 글과 밥알이 모두 데이터와 같아야 한다
  assert.match(look(change('index.html', '답 5편', '답 6편'), GENRES, KEYS).join(), /합계가 없어요/);
  assert.match(look(change('index.html', '3편 중 1편', '3편 중 2편'), GENRES, KEYS).join(), /a의 답 편수/);
  assert.match(look(change('index.html', `<li>${grains(2, 0)}`, `<li>${grains(1, 0)}`), GENRES, KEYS).join(), /b의 답 편수/);
  assert.match(inspect(site(temp()), GENRES, KEYS, null).join(), /답 편수가 없어요/);
  // 데이터가 정말 없으면 안내 화면을 공개한다
  assert.deepEqual(look(change('index.html', '</h1>', `</h1><p>${EXPIRED}</p>`, { open: false }), GENRES, KEYS, true), []);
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
  assert.ok(existsSync(join(root, 'current/index.html')));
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
