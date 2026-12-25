import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { AWAY, KINDS, LONGEST, MINUTE, MINUTES, MealTimer, OVER, PEOPLE, bigText, compareText, isMinute, kindOf, mealSlug, minuteOf, minuteText, outOf100, readLastMeal, readMeal, shareText, slotFor } from '../src/lib/meal.ts';

const at = (min: number, sec = 0) => minuteOf((min * 60 + sec) * 1000);
const name = (min: number) => kindOf(min).name;

test('분은 반올림하고 최소 1분, 60분이 넘으면 한 가지로 묶는다', () => {
  assert.deepEqual([at(0), at(0, 40), at(1, 29), at(1, 30), at(12, 29), at(12, 30), at(60, 29), at(60, 30), at(119)], [1, 1, 1, 2, 12, 13, 60, OVER, OVER]);
  assert.deepEqual([minuteText(13), minuteText(60), minuteText(OVER)], ['13분', '60분', '60분 넘게']);
  assert.deepEqual(bigText(OVER), ['60', '분 넘게']);
});

test('이름은 화면에 보이는 분으로 정한다', () => {
  assert.deepEqual([1, 4, 5, 9, 10, 14, 15, 60, OVER].map(name),
    ['후루룩 한 끼', '후루룩 한 끼', '뚝딱 한 끼', '뚝딱 한 끼', '냠냠 한 끼', '냠냠 한 끼', '느긋한 한 끼', '느긋한 한 끼', '느긋한 한 끼']);
  // 4분 29초는 4분, 4분 30초는 5분으로 보이므로 이름도 거기서 갈린다
  for (const [m, before, after] of [[4, '후루룩 한 끼', '뚝딱 한 끼'], [9, '뚝딱 한 끼', '냠냠 한 끼'], [14, '냠냠 한 끼', '느긋한 한 끼']] as const)
    assert.deepEqual([name(at(m, 29)), name(at(m, 30))], [before, after]);
});

test('비교 숫자는 표의 인원에서 계산한다', () => {
  assert.equal(PEOPLE, 9791);
  assert.deepEqual(KINDS.map((k) => compareText(k).join(' ')), ['5분 안에 먹는 사람은 100명 중 9명쯤이에요', '5~10분에 먹는 사람은 100명 중 45명쯤이에요',
    '10~15분에 먹는 사람은 100명 중 36명쯤이에요', '15분 이상 먹는 사람은 100명 중 11명쯤이에요']);
  assert.equal(outOf100(KINDS[0]), '100명 중 9명쯤');
});

test('공유 주소에는 몇 분인지만 들어간다', () => {
  assert.equal(MINUTES.length, 61);
  assert.deepEqual([mealSlug(1), mealSlug(60), mealSlug(OVER)], ['1', '60', '60-plus']);
  assert.equal(new Set(MINUTES.map(mealSlug)).size, 61);
  assert.equal(shareText(13), '내 한 끼는 13분, 냠냠 한 끼예요. 너는 몇 분?');
});

test('다음 끼니에는 그 시간이 들어가는 칸을 고른다', () => {
  assert.deepEqual([3, 11, 12, 20, 21, 34, 35, 60, OVER].map(slotFor), [10, 10, 20, 20, 30, 30, 40, 40, 40]);
  for (const bad of [null, 0, 2, 62, 13.5, '13', NaN, {}]) assert.equal(readLastMeal(bad), null);
  assert.deepEqual([readLastMeal(3), readLastMeal(OVER)], [3, OVER]);
  assert.deepEqual([isMinute(1), isMinute(0), isMinute(62), isMinute('5')], [true, false, false, false]);
});

test('떠난 지 1시간, 시작한 지 2시간까지만 이어서 잰다', () => {
  const now = 1e12;
  const m = (over = {}) => ({ shown: now - 10 * MINUTE, played: null, seen: now, done: false, ...over });
  const ok = (over = {}) => readMeal(m(over), now) !== null;
  assert.ok(ok());
  assert.deepEqual([ok({ shown: now - 90 * MINUTE, seen: now - AWAY }), ok({ shown: now - 90 * MINUTE, seen: now - AWAY - 1 })], [true, false]);
  assert.deepEqual([ok({ shown: now - LONGEST }), ok({ shown: now - LONGEST - 1 })], [true, false]);
  // 재생했으면 처음 재생한 때가 시작이다
  assert.deepEqual([ok({ shown: now - 2 * LONGEST, played: now - LONGEST }), ok({ played: now - LONGEST - 1 })], [true, false]);
  assert.deepEqual([ok({ seen: now + MINUTE }), ok({ seen: now + MINUTE + 1 })], [true, false], '앞날');
  for (const bad of [null, 7, '{', [], {}, m({ shown: 'x' }), m({ played: undefined }), m({ seen: null }), m({ done: 1 })]) assert.equal(readMeal(bad, now), null);
});

function memory(broken = false): Storage {
  const map = new Map<string, string>();
  const stop = () => { if (broken) throw new Error('막힘'); };
  return { getItem: (k: string) => { stop(); return map.get(k) ?? null; }, setItem: (k: string, v: string) => { stop(); map.set(k, v); }, removeItem: (k: string) => { stop(); map.delete(k); } } as unknown as Storage;
}

test('한 끼를 이어서 재고, 결과를 낸 뒤 새 영상을 고르면 새로 잰다', () => {
  mock.timers.enable({ apis: ['Date'], now: 1e12 });
  try {
    for (const broken of [false, true]) {
      const storage = memory(broken);
      const t = new MealTimer(() => storage);
      const wait = (min: number) => mock.timers.tick(min * MINUTE);
      const passed = () => { const ms = t.elapsed(); return ms === null ? null : ms / MINUTE; };
      assert.equal(passed(), null);
      t.show(true);
      wait(4);
      assert.equal(passed(), 4, '재생하지 않았으면 영상이 나온 때부터');
      t.play();
      wait(5);
      t.show(true); // 다른 거
      t.play();
      wait(3);
      assert.equal(passed(), 8, '처음 재생한 때부터');
      t.finish();
      t.show(); // 뒤로 돌아왔다
      t.play();
      wait(1);
      assert.equal(passed(), 9, '잘못 눌렀으면 이어서');
      t.show(true);
      assert.equal(passed(), 0, '새 끼니');
      wait(50); t.touch(); wait(50); t.touch();
      assert.equal(passed(), 100);
      wait(21);
      assert.equal(passed(), null, '시작한 지 2시간이 넘었다');
      t.show();
      wait(61);
      t.touch();
      assert.equal(passed(), null, '떠난 지 1시간이 넘었다');
      t.show();
      assert.equal(passed(), 0);
      // 다시 들어왔을 때. 저장이 막혔으면 이 방문 동안만 기억한다
      wait(2);
      const next = new MealTimer(() => storage).elapsed();
      assert.equal(next, broken ? null : 2 * MINUTE);
    }
  } finally { mock.timers.reset(); }
});
