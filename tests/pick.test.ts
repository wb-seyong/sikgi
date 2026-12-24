import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { endsText, lengthText, pickVideo, shuffle, weight } from '../src/lib/pick.ts';
import type { Video } from '../src/lib/rules.ts';
import type { Genre } from '../src/lib/types.ts';
import { agreeNames, agreeText, agreeTitle, leastAgreed, lengthTitle, sourceText, sum, totalText } from '../src/lib/answers.ts';
import { DAY, type Time } from '../src/lib/rules.ts';
import { readLast, readLater, Saved, type Later } from '../src/lib/saved.ts';
import { Seen } from '../src/lib/seen.ts';
import { dateText, listText, oldAnswersText, staleText } from '../src/lib/text.ts';
import { pickToday } from '../src/lib/today.ts';

const make = (channel: string, n: number): Video[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${channel}${i}`, title: '', channel, sec: 900 }));
const ai = (c: string) => (c === 'A' ? 6 : 1);

test('채널을 먼저 뽑아서 영상이 많은 채널이 독차지하지 않는다', () => {
  const list = [...make('A', 5), ...make('B', 500)];
  const n = 20_000;
  let a = 0;
  for (let i = 0; i < n; i++) if (pickVideo(list, new Set(), ai, 6)!.channel === 'A') a++;
  const expected = weight(6, 6) / (weight(6, 6) + weight(1, 6)); // 약 0.63
  assert.ok(Math.abs(a / n - expected) < 0.02, `${a / n}`);
  assert.ok(weight(6, 6) <= 2 * weight(1, 6));
});

test('나온 영상은 다시 나오지 않고 다 보면 null이다', () => {
  const list = [...make('A', 7), ...make('B', 3)];
  const seen = new Set<string>();
  for (let i = 0; i < 10; i++) {
    const v = pickVideo(list, seen, ai, 6)!;
    assert.ok(!seen.has(v.id));
    seen.add(v.id);
  }
  assert.equal(pickVideo(list, seen, ai, 6), null);
  assert.ok(pickVideo(list, new Set(), ai, 6, () => 0.999999999));
});

test('아무거나는 모든 장르를 한 번씩 시도한다', () => {
  assert.deepEqual(shuffle(['a', 'b', 'c']).sort(), ['a', 'b', 'c']);
  assert.deepEqual(shuffle([]), []);
});

const fake = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
};

test('기록은 최근 500개까지 남고 지울 수 있다', () => {
  const s = fake();
  const seen = new Seen(() => s);
  for (let i = 0; i < 501; i++) seen.add(String(i));
  const again = new Seen(() => s);
  assert.equal(again.all.size, 500);
  assert.ok(!again.all.has('0') && again.all.has('500'));
  again.clear();
  assert.equal(new Seen(() => s).all.size, 0);
});

test('저장이 막히거나 값이 깨져도 그 방문 동안은 기억한다', () => {
  const blocked = new Seen(() => { throw new Error('SecurityError'); });
  blocked.add('x');
  assert.ok(blocked.all.has('x'));
  blocked.clear();
  assert.equal(blocked.all.size, 0);
  const s = fake();
  for (const bad of ['{', '{}', 'null', '[1,"ok"]']) {
    s.setItem('sikgi:seen', bad);
    assert.equal(new Seen(() => s).all.size, bad.includes('ok') ? 1 : 0);
  }
});

const LATER: Later = { id: 'abcdefghijk', title: '제목', name: '채널', sec: 762, time: 20, genre: 'funny', at: Date.now() };

test('담아둔 영상은 하나만 남고, 빼거나 30일이 지나면 없어진다', () => {
  const s = fake();
  const later = () => new Saved('k', readLater, () => s);
  assert.equal(later().get(), null);
  assert.equal(later().set(LATER), true);
  later().set({ ...LATER, id: 'ABCDEFGHIJK' });
  assert.equal(later().get()!.id, 'ABCDEFGHIJK');
  later().set(null);
  assert.equal(s.getItem('k'), null);
  assert.ok(readLater({ ...LATER, at: 0 }, 30 * DAY - 1));
  assert.equal(readLater({ ...LATER, at: 0 }, 30 * DAY), null);
  assert.equal(readLater({ ...LATER, at: 5 * DAY }, 0), null);
  s.setItem('k', JSON.stringify({ ...LATER, at: Date.now() - 31 * DAY }));
  later();
  assert.equal(s.getItem('k'), null, '기한이 지난 값은 지운다');
});

test('담아둔 값이나 지난번 값이 깨졌거나 저장이 막혀도 동작한다', () => {
  const s = fake();
  for (const bad of ['{', '1', '"x"', '[]', '{}', JSON.stringify({ ...LATER, id: '<img>' }), JSON.stringify({ ...LATER, sec: 'x' }), JSON.stringify({ ...LATER, time: 99 }), JSON.stringify({ ...LATER, title: null })]) {
    s.setItem('k', bad);
    assert.equal(new Saved('k', readLater, () => s).get(), null, bad);
    s.setItem('k', bad);
    assert.equal(new Saved('k', readLast, () => s).get()?.mood, undefined, bad);
  }
  const blocked = new Saved('k', readLast, () => { throw new Error('SecurityError'); });
  assert.equal(blocked.set({ time: 30, mood: 'any' }), false);
  assert.deepEqual(blocked.get(), { time: 30, mood: 'any' });
  // 읽기는 되는데 쓰기만 막힌 브라우저
  const full = new Saved('k', readLast, () => ({ ...fake(), setItem() { throw new Error('QuotaExceededError'); } }) as unknown as Storage);
  assert.equal(full.set({ time: 10, mood: 'it' }), false);
  assert.equal(full.get()!.mood, 'it');
});

test('모두 꼽은 채널 수에 따라 제목과 문장이 바뀐다', () => {
  const g = (title: string, n: number) => ({ title, agree: { total: 6, places: 20, all: Array.from({ length: n }, (_, i) => `채널${i}`) } });
  const title = (...list: ReturnType<typeof g>[]) => agreeTitle(leastAgreed(list)).join(' ');
  assert.equal(title(g('웃긴 유튜브 채널', 0), g('먹방 유튜브 채널', 0)), 'AI 6곳이 모두 꼽은 웃긴 채널은 0곳이에요');
  assert.equal(title(g('웃긴 유튜브 채널', 1), g('먹방 유튜브 채널', 0)), 'AI 6곳이 모두 꼽은 먹방 채널은 0곳이에요');
  assert.equal(title(g('웃긴 유튜브 채널', 3), g('IT 유튜브 채널', 2)), 'AI 6곳이 모두 꼽은 IT 채널은 2곳이에요');
  assert.equal(agreeText(g('', 0).agree), '20곳이 나왔는데, 6곳이 모두 꼽은 채널은 하나도 없어요.');
  assert.equal(agreeText(g('', 2).agree), '20곳이 나왔는데, 6곳이 모두 꼽은 채널은 2곳이에요.');
  assert.equal(agreeNames(g('', 2).agree), '6곳이 모두 꼽은 채널: 채널0, 채널1');
});

const source = (slug: string, open = true, today = true) => ({
  slug, today, aiTotal: 6, closed: { 10: null, 20: open ? null : '영상이 적어요', 30: null, 40: null } as Record<Time, string | null>,
  videos: { 10: [], 20: open ? [...make(`${slug}A`, 30), ...make(`${slug}B`, 30)] : [], 30: [], 40: [] } as Record<Time, Video[]>,
  channels: ['A', 'B'].map((x) => ({ id: slug + x, name: x, ai: 3 })),
});

test('오늘의 한 편은 한국 날짜와 데이터가 같으면 같고, 장르는 날마다 바뀐다', () => {
  const g = source;
  const list = [g('a'), g('b'), g('c', false)];
  const at = (iso: string) => pickToday(list, Date.parse(iso))!;
  const day = at('2026-12-22T15:00:00Z'); // 한국 23일 0시
  assert.deepEqual(at('2026-12-23T14:59:59Z'), day);
  assert.notEqual(at('2026-12-22T14:59:59Z').genre.slug, day.genre.slug);
  assert.equal(day.channel.id, day.video.channel);
  const days = Array.from({ length: 60 }, (_, i) => pickToday(list, Date.parse('2026-12-23T00:00:00Z') + i * DAY)!);
  assert.deepEqual([...new Set(days.map((d) => d.genre.slug))].sort(), ['a', 'b']);
  assert.ok(new Set(days.map((d) => d.video.id)).size > 30);
  assert.equal(pickToday([g('a', false)], 0), null);
  assert.equal(pickToday([g('a', false), g('b', true, false)], 0), null, '쓰지 않는 장르만 열려 있으면 고르지 않는다');
});

test('재테크와 IT는 7일 연속 어느 날에도 오늘의 한 편에 나오지 않는다', () => {
  const list = (JSON.parse(readFileSync('genres.json', 'utf8')) as Genre[]).map((g) => source(g.slug, true, g.today));
  assert.equal(list.length, 7);
  for (let start = 0; start < 7; start++) {
    const week = Array.from({ length: 7 }, (_, i) => pickToday(list, Date.parse('2026-12-23T00:00:00Z') + (start + i) * DAY)!.genre.slug);
    assert.deepEqual([...new Set(week)].sort(), ['animal', 'funny', 'movie', 'mukbang', 'travel']);
  }
});

test('목록 날짜는 한국 날짜로 적는다', () => {
  assert.equal(dateText(Date.parse('2026-12-31T15:00:00Z')), '1월 1일');
  assert.equal(listText(Date.parse('2026-12-23T14:59:00Z')), '영상 목록은 12월 23일에 받았어요.');
  assert.equal(staleText(Date.parse('2026-12-20T00:00:00Z')), '새 목록을 받지 못해서 12월 20일 목록으로 골라드려요.');
  assert.equal(oldAnswersText('12월 20일 주'), 'GenRank.com의 새 답을 확인하지 못해서 12월 20일 주 답으로 보여드려요.');
});

test('답 편수에 따라 제목과 문장이 바뀐다', () => {
  assert.equal(lengthTitle({ answers: 42, timed: 0 }), '몇 분인지는 안 알려줘요');
  for (const timed of [1, 5, 20]) assert.equal(lengthTitle({ answers: 42, timed }), '몇 분인지도 잘 안 알려줘요');
  for (const timed of [21, 42]) assert.equal(lengthTitle({ answers: 42, timed }), '영상 길이를 적은 답도 세어봤어요');
  assert.deepEqual(sum([{ answers: 6, timed: 2 }, { answers: 8, timed: 0 }]), { answers: 14, timed: 2 });
  assert.equal(totalText({ answers: 14, timed: 2 }), '답 14편 중 영상 길이를 "몇 분"이라고 적은 답은 2편');
  assert.match(sourceText({ answers: 6, timed: 0 }), /적혀 있지 않아서/);
  assert.match(sourceText({ answers: 6, timed: 2 }), /6편 중 길이를 적은 건 2편이라/);
  assert.match(sourceText({ answers: 6, timed: 6 }), /6편이 모두/);
});

test('길이 문구', () => {
  assert.equal(lengthText(1152), '19분 12초');
  assert.equal(lengthText(720), '12분');
  assert.deepEqual([endsText(1080, 20), endsText(1200, 20), endsText(2090, 30), endsText(2400, 40)],
    ['식사 끝나기 2분쯤 전에 끝나요', '식사와 거의 같이 끝나요', '식사보다 5분쯤 길어요', '느긋하게 드세요']);
});
