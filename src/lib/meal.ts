// 한 끼에 걸린 시간: 재는 규칙, 이름, 비교 숫자. 화면, 카드 그림, 배포 전 검사가 함께 쓴다
import { SLOTS, type Time } from './rules.ts';
import { Saved } from './saved.ts';

export const MINUTE = 60_000;
export const AWAY = 60 * MINUTE; // 화면을 떠난 지 이보다 오래되면 버린다
export const LONGEST = 120 * MINUTE; // 시작한 지 이보다 오래되면 버린다
export const EARLY = 3 * MINUTE; // 이보다 짧으면 다 먹었는지 묻고, 다음 끼니에 쓰지 않는다
export const OVER = 61; // "60분 넘게"

/**
 * people은 Kim MK 외, Korean J Fam Med 2015;36(6):300-304 표 1의 두 집단 인원을 더한 값.
 * 한 병원의 건강검진에서 본인이 답한 시간이다. 유튜브 데이터와 섞지 않는다
 */
export const KINDS = [
  { under: 5, name: '후루룩 한 끼', range: '5분 미만', who: '5분 안에', people: 865 },
  { under: 10, name: '뚝딱 한 끼', range: '5분 이상 10분 미만', who: '5~10분에', people: 4383 },
  { under: 15, name: '냠냠 한 끼', range: '10분 이상 15분 미만', who: '10~15분에', people: 3507 },
  { under: Infinity, name: '느긋한 한 끼', range: '15분 이상', who: '15분 넘게', people: 1036 },
];
export type Kind = (typeof KINDS)[number];
export const PEOPLE = KINDS.reduce((n, k) => n + k.people, 0);
export const PAPER = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4666865/';
export const SOURCE = `비교 기준: 고려대 안암병원 건강검진 ${PEOPLE.toLocaleString('ko-KR')}명의 답(2007~2009년)`;

/** 화면에 보이는 분. 반올림하고 최소 1분, 60분이 넘으면 OVER */
export const minuteOf = (ms: number) => Math.min(OVER, Math.max(1, Math.round(ms / MINUTE)));
export const isMinute = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= OVER;
export const kindOf = (min: number): Kind => KINDS.find((k) => min < k.under)!;

export const outOf100 = (k: Kind) => `100명 중 ${Math.round((k.people / PEOPLE) * 100)}명쯤`;
export const compareText = (k: Kind): [string, string] => [`${k.who} 먹는 사람은`, `${outOf100(k)}이에요`];
/** 그릇에 넣는 숫자와 단위 */
export const bigText = (min: number): [string, string] => (min === OVER ? ['60', '분 넘게'] : [String(min), '분']);
/** 테두리의 빨간 길이. 30분이면 한 바퀴다 */
const RING = 2 * Math.PI * 100;
export const mealDash = (min: number) => `${(RING * Math.min(1, min / 30)).toFixed(1)} ${(RING + 1).toFixed(1)}`;
export const minuteText = (min: number) => bigText(min).join('');
export const shareText = (min: number) => `내 한 끼는 ${minuteText(min)}, ${kindOf(min).name}예요. 너는 몇 분?`;

/** 공유 주소와 그림 이름에 들어가는 값. 몇 분인지만 담는다 */
export const mealSlug = (min: number) => (min === OVER ? '60-plus' : String(min));
export const MINUTES = Array.from({ length: OVER }, (_, i) => i + 1);

/** 그 시간이 들어가는 칸 */
export const slotFor = (min: number): Time => SLOTS.find((s) => min < s.to)?.time ?? 40;

/** shown은 영상이 처음 나온 때, played는 처음 재생한 때, seen은 마지막으로 화면을 본 때, done은 결과를 냈는지 */
export interface Meal { shown: number; played: number | null; seen: number; done: boolean }

/** 값이 깨졌거나, 떠난 지 1시간 또는 시작한 지 2시간이 넘었으면 null */
export function readMeal(x: unknown, now = Date.now()): Meal | null {
  const v = x as Meal | null;
  if (!v || typeof v !== 'object' || typeof v.done !== 'boolean') return null;
  if (!Number.isFinite(v.shown) || !Number.isFinite(v.seen) || !(v.played === null || Number.isFinite(v.played))) return null;
  // 기기 시계가 조금 맞춰지는 것은 넘기고, 앞날이면 버린다
  if (Math.max(v.shown, v.seen, v.played ?? 0) > now + MINUTE) return null;
  return now - v.seen <= AWAY && now - (v.played ?? v.shown) <= LONGEST ? v : null;
}

/** 다음 끼니에 쓸 지난 한 끼의 분 */
export const readLastMeal = (x: unknown): number | null => (isMinute(x) && x * MINUTE >= EARLY ? x : null);

/** 한 끼의 시작을 기억한다. 저장이 막히면 이 방문 동안만 잰다 */
export class MealTimer {
  private saved: Saved<Meal>;
  constructor(storage?: () => Storage) { this.saved = new Saved('sikgi:meal', readMeal, storage); }

  /** 영상이 화면에 나왔다. picked는 새로 고른 영상일 때. 결과를 낸 뒤 새로 골랐으면 새 끼니다 */
  show(picked = false) {
    const m = this.saved.get();
    if (m && !(picked && m.done)) return this.touch();
    const now = Date.now();
    this.saved.set({ shown: now, played: null, seen: now, done: false });
  }

  play() {
    this.show();
    const m = this.saved.get();
    if (m && m.played === null && !m.done) this.saved.set({ ...m, played: Date.now() });
  }

  /** 화면을 보고 있다 */
  touch() {
    const m = this.saved.get();
    if (m) this.saved.set({ ...m, seen: Date.now() });
  }

  /** 지금까지 걸린 시간. 재던 것이 없으면 null */
  elapsed(): number | null {
    const m = this.saved.get();
    return m && Math.max(0, Date.now() - (m.played ?? m.shown));
  }

  /** 결과를 냈다. 뒤로 돌아가면 이어서 잴 수 있게 시작한 때는 남긴다 */
  finish() {
    const m = this.saved.get();
    if (m) this.saved.set({ ...m, done: true });
  }
}
