import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isInactive, isReplay, seconds, whyOut, type YtVideo } from '../collector/filter.ts';
import { countAgree, countAi, countLengths, isCurrent, keep, lengthsIn, type ApiResults, type Results } from '../collector/genrank.ts';
import { getJson, retryAfter } from '../collector/http.ts';
import { recoverDir, replaceDir } from '../collector/store.ts';
import { closedReason, slotOf } from '../src/lib/rules.ts';
import type { Channel, Genrank, Genre } from '../src/lib/types.ts';

const NOW = Date.parse('2026-12-22T00:00:00Z');
const video = (over: { [K in keyof YtVideo]?: Partial<YtVideo[K]> } = {}): YtVideo => ({
  id: 'x',
  snippet: { title: 't', publishedAt: '2026-12-01T00:00:00Z', liveBroadcastContent: 'none', ...(over.snippet as object) },
  contentDetails: { duration: 'PT15M', ...(over.contentDetails as object) },
  status: { privacyStatus: 'public', embeddable: true, madeForKids: false, ...(over.status as object) },
  ...(over.liveStreamingDetails && { liveStreamingDetails: over.liveStreamingDetails as object }),
});

test('시간 구분은 이상~미만이다', () => {
  const at = (m: number, s: number) => slotOf(m * 60 + s);
  assert.deepEqual([at(5, 59), at(6, 0), at(11, 59), at(12, 0), at(20, 59), at(21, 0), at(34, 59), at(35, 0), at(69, 59), at(70, 0)],
    [null, 10, 10, 20, 20, 30, 30, 40, 40, null]);
});

test('ISO 길이를 초로 바꾼다', () => {
  assert.deepEqual(['PT1H2M3S', 'P1DT1S', 'PT45S', 'P0D', undefined].map((x) => seconds(x)), [3723, 86401, 45, 0, 0]);
});

test('쓸 수 없는 영상을 이유별로 거른다', () => {
  const why = (o: Parameters<typeof video>[0], age: number | null = null) => whyOut(video(o), NOW, age);
  assert.equal(why({}), null);
  assert.equal(why({ snippet: { liveBroadcastContent: 'upcoming' } }), '라이브·예정');
  assert.equal(why({ status: { privacyStatus: 'unlisted' } }), '비공개');
  assert.equal(why({ status: { madeForKids: true } }), '아동용');
  assert.equal(why({ status: { madeForKids: undefined } }), '아동용');
  assert.equal(why({ status: { embeddable: false } }), '외부 재생 불가');
  assert.equal(why({ contentDetails: { regionRestriction: { blocked: ['KR'] } } }), '한국에서 막힘');
  assert.equal(why({ contentDetails: { regionRestriction: { allowed: ['US'] } } }), '한국에서 막힘');
  assert.equal(why({ contentDetails: { regionRestriction: { allowed: [] } } }), '한국에서 막힘');
  assert.equal(why({ contentDetails: { regionRestriction: { blocked: ['US'] } } }), null);
  assert.equal(why({ contentDetails: { contentRating: { ytRating: 'ytAgeRestricted' } } }), '연령 제한');
  assert.equal(why({ contentDetails: { duration: 'PT5M59S' } }), '길이');
  assert.equal(why({ contentDetails: { duration: 'PT70M' } }), '길이');
  assert.equal(why({ snippet: { publishedAt: '2026-06-25T00:00:00Z' } }, 180), null); // 정확히 180일
  assert.equal(why({ snippet: { publishedAt: '2026-06-24T00:00:00Z' } }, 180), '오래됨');
  assert.equal(why({ snippet: { publishedAt: '2010-01-01T00:00:00Z' } }), null);
});

test('라이브 다시보기는 빼고 프리미어는 남긴다', () => {
  const live = { actualStartTime: '2026-01-01T00:00:00Z', actualEndTime: '2026-01-01T01:00:00Z' };
  const at = (publishedAt: string) => isReplay(video({ snippet: { publishedAt }, liveStreamingDetails: live }));
  assert.deepEqual([at('2026-01-01T00:00:00Z'), at('2026-01-01T00:01:00Z'), at('2026-01-01T00:01:01Z')], [false, false, true]);
  assert.equal(isReplay(video()), false);
});

test('1년 넘게 쉰 채널을 찾는다', () => {
  assert.equal(isInactive([video({ snippet: { publishedAt: '2025-12-22T00:00:00Z' } })], NOW), false);
  assert.equal(isInactive([video({ snippet: { publishedAt: '2025-12-21T00:00:00Z' } })], NOW), true);
  assert.equal(isInactive([], NOW), true);
});

test('최근 주에 측정된 AI만 세고 같은 채널은 묶는다', () => {
  const r: Results = {
    question: { text: 'q', status: 'active' }, week_start: '2026-12-20',
    responses: [
      { model_id: 'a', week_start: '2026-12-20', status: 'ok', lengths: null, names: null },
      { model_id: 'b', week_start: '2026-12-20', status: 'empty', lengths: null, names: null },
      { model_id: 'c', week_start: '2026-12-20', status: 'failed', lengths: null, names: null },
      { model_id: 'old', week_start: '2026-12-13', status: 'ok', lengths: null, names: null },
    ],
    entities: [{ id: '1', name: '쯔양' }, { id: '2', name: '쯔양 (유튜브 채널)' }, { id: '3', name: '모름' }],
    cells_4w: { cells: [
      { entity_id: '1', model_id: 'a', mentions: 2 }, { entity_id: '2', model_id: 'a', mentions: 1 },
      { entity_id: '2', model_id: 'b', mentions: 1 }, { entity_id: '1', model_id: 'c', mentions: 1 },
      { entity_id: '1', model_id: 'old', mentions: 4 }, { entity_id: '3', model_id: 'a', mentions: 1 },
    ] },
  };
  const ch = [{ id: 'UC1', genrankNames: ['쯔양', '쯔양 (유튜브 채널)'] }, { id: 'UC2', genrankNames: ['없음'] }];
  assert.deepEqual(countAi(r, ch), { total: 2, channels: { UC1: 2 } });
});

test('답에 적힌 영상 길이만 찾는다', () => {
  for (const [text, want] of [
    ['점심엔 10분 정도가 좋아요', ['10분']], ['보통 10~20분이에요', ['10~20분']], ['1 ~ 3분짜리 짧은 영상', ['1 ~ 3분']],
    ['10분-15분 길이', ['10분-15분']], ['최신 편은 **12분 51초**예요', ['12분 51초']], ['길면 1시간 30분까지', ['1시간 30분']],
    ['10분과 30분 중에 골라요', ['10분', '30분']], ['20분, 또 20분', ['20분']], ['15 분 안팎', ['15 분']], ['10분 전후로 짧아요', ['10분']],
    ['세 가지 분야를 분석해요', []], ['3분야로 나눠요', []], ['2분기 실적', []], ['3분할 화면', []], ['4분의 1', []],
    ['3분 요리 채널', []], ['3분요리', []], ['저녁 7시 30분에 올라와요', []], ['10분 전에 올라온 영상', []], ['2인분 먹방', []],
    ['이 3분을 추천해요', []], ['몇 분인지 몰라요', []], ['구독자 120만', []], ['', []],
  ] as [string, string[]][]) assert.deepEqual(lengthsIn(text), want, text);
});

test('최근 주의 정상 답만 세고 답변 원문은 남기지 않는다', () => {
  const at = (model_id: string, status: string, response_text?: string | null, week_start = '2026-12-20') => ({ model_id, week_start, status, response_text });
  const r = keep({
    question: { text: 'q', status: 'active' }, week_start: '2026-12-20', entities: [], cells_4w: { cells: [] },
    responses: [at('a', 'ok', '지어낸 답이고 15분쯤 걸려요'), at('b', 'ok', '지어낸 답이고 길이는 없어요'), at('c', 'empty', '지어낸 20분 답'),
      at('d', 'failed', '지어낸 30분'), at('e', 'ok', null), at('old', 'ok', '지어낸 40분', '2026-12-13')],
  } as ApiResults);
  assert.deepEqual(countLengths(r), { answers: 3, timed: 2 });
  assert.ok(!JSON.stringify(r).includes('지어낸'));
  assert.ok(isCurrent(r));
  // 길이나 이름을 저장하기 전의 데이터는 다시 받아야 한다
  for (const old of [{}, { lengths: [] }, { names: [] }]) {
    assert.ok(!isCurrent({ ...r, responses: [{ model_id: 'a', week_start: '2026-12-20', status: 'ok', ...old }] } as unknown as Results));
  }
});

test('최근 주에 답한 AI가 모두 꼽은 채널을 세고, 같은 채널의 다른 이름은 묶는다', () => {
  const at = (model_id: string, names: string[], over = {}) =>
    ({ model_id, week_start: '2026-12-20', status: 'ok', response_text: '지어낸 답', entities: names.map((name) => ({ name, id: 'x', role: 'answer' })), ...over });
  const count = (responses: unknown[]) => countAgree(keep({
    question: { text: 'q', status: 'active' }, week_start: '2026-12-20', entities: [], cells_4w: { cells: [] }, responses,
  } as unknown as ApiResults), [{ id: 'UC1', name: '하나', genrankNames: ['하나', '하나 (유튜브 채널)'] }, { id: 'UC2', name: '둘', genrankNames: ['둘'] }]);
  const base = [at('a', ['하나', '하나 (유튜브 채널)', '모름', '둘']), at('b', ['하나 (유튜브 채널)', '모름', '모름 (작가)'])];
  assert.deepEqual(count(base), { total: 2, places: 4, all: ['모름', '하나'] });
  // 실패한 답, 빈 답, 지난주 답은 세지 않고 분모에도 넣지 않는다
  assert.deepEqual(count([...base, at('c', ['셋'], { status: 'failed' }), at('d', [], { response_text: '' }), at('e', ['넷'], { week_start: '2026-12-13' })]),
    { total: 2, places: 4, all: ['모름', '하나'] });
  // 답은 했지만 이름을 하나도 대지 않은 AI는 분모에 들어간다
  assert.deepEqual(count([...base, at('c', [], { entities: null })]), { total: 3, places: 4, all: [] });
});

test('영상 20개, 채널 5개부터 고를 수 있다', () => {
  const make = (n: number, ch: number) => Array.from({ length: n }, (_, i) => ({ channel: String(i % ch) }));
  assert.equal(closedReason(make(20, 5)), null);
  assert.equal(closedReason(make(19, 5)), '영상이 적어요');
  assert.equal(closedReason(make(40, 4)), '채널이 적어요');
});

test('폴더는 한 번에 바뀌고 실패하면 이전 것이 남는다', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'sikgi-')), 'videos');
  replaceDir(dir, { 'a.json': 1, 'gone.json': 1 });
  replaceDir(dir, { 'a.json': 2 });
  assert.deepEqual(readdirSync(dir), ['a.json']);
  assert.throws(() => replaceDir(dir, { 'a.json': 3, 'b.json': 1n }));
  assert.equal(readFileSync(join(dir, 'a.json'), 'utf8'), '2');
  replaceDir(`${dir}2.old`, { 'a.json': 9 });
  recoverDir(`${dir}2`);
  assert.ok(existsSync(join(`${dir}2`, 'a.json')));
});

test('429와 503은 기다렸다 다시 시도하고 횟수를 제한한다', async () => {
  assert.equal(retryAfter('7'), 7);
  assert.equal(retryAfter(new Date(NOW + 9000).toUTCString(), NOW), 9);
  let hits = 0;
  const server = createServer((req, res) => {
    hits++;
    const always = req.url === '/always';
    if (always || hits === 1) res.writeHead(always ? 503 : 429, { 'retry-after': '0' }).end();
    else if (req.url?.startsWith('/long')) res.writeHead(429, { 'retry-after': '9999' }).end();
    else if (req.url === '/bad') res.writeHead(403).end();
    else res.end('{"ok":true}');
  }).listen(0);
  const base = `http://localhost:${(server.address() as { port: number }).port}`;
  try {
    assert.deepEqual(await getJson(`${base}/x`, {}), { ok: true });
    assert.equal(hits, 2);
    await assert.rejects(getJson(`${base}/always`, {}), /503/);
    assert.equal(hits, 6);
    await assert.rejects(getJson(`${base}/long?secret=1`, {}), (e: Error) => !e.message.includes('secret'));
    await assert.rejects(getJson(`${base}/bad`, {}), /403/);
    assert.equal(hits, 8);
  } finally { server.close(); }
});

test('GenRank 확인에 성공한 때만 시각을 남기고, 유튜브 결과와 섞지 않는다', () => {
  // 수집기를 임시 폴더에 옮겨 가짜 응답으로 실제로 돌린다. 유튜브 응답이 없어서 유튜브는 늘 실패한다
  const dir = mkdtempSync(join(tmpdir(), 'sikgi-'));
  for (const x of ['collector', 'src/lib', 'genres.json', 'channels.json', 'package.json']) cpSync(x, join(dir, x), { recursive: true });
  const channels = JSON.parse(readFileSync('channels.json', 'utf8')) as Channel[];
  const WEEK = '2026-12-20';
  const results = Object.fromEntries((JSON.parse(readFileSync('genres.json', 'utf8')) as Genre[]).map((g) => {
    const name = channels.find((c) => c.genre === g.slug && !c.excluded)!.genrankNames[0];
    const r: Results = {
      question: { text: g.question, status: 'active' }, week_start: WEEK, entities: [{ id: '1', name }],
      responses: ['a', 'b'].map((model_id) => ({ model_id, week_start: WEEK, status: 'ok', lengths: [], names: [name] })),
      cells_4w: { cells: [{ entity_id: '1', model_id: 'a', mentions: 1 }] },
    };
    return [g.slug, r];
  }));
  const file = join(dir, 'data/genrank.json');
  const old = '2026-12-21T00:00:00.000Z';
  mkdirSync(join(dir, 'data/raw'), { recursive: true });
  writeFileSync(join(dir, 'data/raw/genrank.json'), JSON.stringify({ week: WEEK, results }));
  writeFileSync(file, JSON.stringify({ week: WEEK, checkedAt: old, genres: {} }));
  writeFileSync(join(dir, 'fake.mjs'), `globalThis.fetch = async (url) => String(url).includes('/runs') && process.env.RUNS_WEEK
    ? Response.json({ runs: [{ week_start: process.env.RUNS_WEEK, status: 'completed' }] }) : new Response('', { status: 403 });`);
  const run = (week: string, option: string) => {
    const r = spawnSync(process.execPath, ['--import', './fake.mjs', 'collector/main.ts', option],
      { cwd: dir, encoding: 'utf8', env: { ...process.env, GENRANK_API_KEY: 'fake', YOUTUBE_API_KEY: 'fake', RUNS_WEEK: week } });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /유튜브 갱신 실패/);
    return { log: r.stderr, at: (JSON.parse(readFileSync(file, 'utf8')) as Genrank).checkedAt };
  };
  const failed = run('', '--cached-youtube');
  assert.match(failed.log, /GenRank 갱신 실패/);
  assert.equal(failed.at, old);
  assert.equal(run('2026-12-27', '--cached-youtube').at, old, '새 주는 찾았지만 답을 받지 못했다');
  const cached = run('', '--cached');
  assert.doesNotMatch(cached.log, /GenRank 갱신 실패/);
  assert.equal(cached.at, old, '저장해 둔 응답만 쓴 것은 확인이 아니다');
  const before = Date.now();
  const same = run(WEEK, '--cached-youtube');
  assert.doesNotMatch(same.log, /GenRank 갱신 실패/);
  assert.ok(Date.parse(same.at!) >= before, '새 주가 없어도 확인했으면 갱신한다');
});
