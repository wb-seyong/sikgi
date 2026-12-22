import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endsText, lengthText, pickVideo, shuffle, weight } from '../src/lib/pick.ts';
import type { Video } from '../src/lib/rules.ts';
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

test('길이 문구', () => {
  assert.equal(lengthText(1152), '19분 12초');
  assert.equal(lengthText(720), '12분');
  assert.deepEqual([endsText(1080, 20), endsText(1200, 20), endsText(2090, 30), endsText(2400, 40)],
    ['식사 끝나기 2분쯤 전에 끝나요', '식사와 거의 같이 끝나요', '식사보다 5분쯤 길어요', '느긋하게 드세요']);
});
