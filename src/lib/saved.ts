import { DAY, KEEP_DAYS, SLOTS, type Time } from './rules.ts';

/** 이따 볼 영상. channel은 채널을 정해 골랐을 때의 채널 ID */
export interface Later { id: string; title: string; name: string; sec: number; time: Time; genre: string; channel?: string; at: number }
/** 마지막에 고른 시간과 기분 */
export interface Last { time: Time; mood: string }

const isTime = (x: unknown): x is Time => SLOTS.some((s) => s.time === x);
const isText = (x: unknown): x is string => typeof x === 'string' && x !== '';

/** 값이 깨졌거나 30일이 지났으면 null */
export function readLater(x: unknown, now = Date.now()): Later | null {
  const v = x as Later | null;
  if (!v || typeof v !== 'object' || !isText(v.id) || !/^[\w-]{11}$/.test(v.id)) return null;
  if (!isText(v.title) || !isText(v.name) || !isText(v.genre) || !isTime(v.time)) return null;
  if (!Number.isFinite(v.sec) || v.sec <= 0 || !Number.isFinite(v.at)) return null;
  // 기기 시계가 바뀌어 담은 때가 앞날이면 30일을 셀 수 없다
  return now - v.at < KEEP_DAYS * DAY && v.at - now < DAY ? v : null;
}

export function readLast(x: unknown): Last | null {
  const v = x as Last | null;
  return v && typeof v === 'object' && isTime(v.time) && isText(v.mood) ? { time: v.time, mood: v.mood } : null;
}

/** 브라우저에 저장하는 값 하나. 저장이 막히면 이 방문 동안만 기억한다 */
export class Saved<T> {
  private memory: T | null = null;
  private blocked = false;
  private key: string;
  private read: (x: unknown) => T | null;
  private storage: () => Storage;

  constructor(key: string, read: (x: unknown) => T | null, storage: () => Storage = () => localStorage) {
    this.key = key;
    this.read = read;
    this.storage = storage;
    if (!this.get()) this.set(null); // 깨졌거나 기한이 지난 값을 지운다
  }

  get(): T | null {
    if (this.blocked) return this.read(this.memory);
    try { return this.read(JSON.parse(this.storage().getItem(this.key) ?? 'null')); } catch { return null; }
  }

  /** 저장했으면 true, 이 방문 동안만 기억하면 false */
  set(value: T | null): boolean {
    this.memory = value;
    try {
      if (value) this.storage().setItem(this.key, JSON.stringify(value));
      else this.storage().removeItem(this.key);
      this.blocked = false;
    } catch { this.blocked = true; }
    return !this.blocked;
  }
}
