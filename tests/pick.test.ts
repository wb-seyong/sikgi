import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endsText, lengthText, pickVideo, shuffle, weight } from '../src/lib/pick.ts';
import type { Video } from '../src/lib/rules.ts';
import { findTitle, rowText, sourceText, sum, totalText } from '../src/lib/answers.ts';
import { DAY } from '../src/lib/rules.ts';
import { readLast, readLater, Saved, type Later } from '../src/lib/saved.ts';
import { Seen } from '../src/lib/seen.ts';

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

test('답 편수에 따라 제목과 문장이 바뀐다', () => {
  const title = (answers: number, timed: number) => findTitle({ answers, timed }).join(' ');
  assert.equal(title(42, 0), 'AI는 뭘 볼지만 말하고, 몇 분인지는 안 알려줘요');
  for (const n of [1, 5, 20]) assert.equal(title(42, n), 'AI는 뭘 볼지는 말해도, 몇 분인지는 잘 안 알려줘요');
  for (const n of [21, 42]) assert.equal(title(42, n), '이번 주 AI 답, 영상 길이를 얼마나 적었을까요?');
  assert.deepEqual(sum([{ answers: 6, timed: 2 }, { answers: 8, timed: 0 }]), { answers: 14, timed: 2 });
  assert.equal(totalText({ answers: 14, timed: 2 }), '답 14편 중 영상 길이를 "몇 분"이라고 적은 답은 2편');
  assert.equal(rowText({ answers: 8, timed: 0 }), '답 8편 중 길이를 적은 답은 0편이에요');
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
