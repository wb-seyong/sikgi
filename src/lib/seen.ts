const KEY = 'sikgi:seen';
const LIMIT = 500;

/** 나온 영상 기록. 저장이 막힌 브라우저에서는 이 방문 동안만 기억한다 */
export class Seen {
  private ids: string[] = [];
  private storage: () => Storage;

  constructor(storage: () => Storage = () => localStorage) {
    this.storage = storage;
    try {
      const saved: unknown = JSON.parse(storage().getItem(KEY) ?? '[]');
      if (Array.isArray(saved)) this.ids = saved.filter((x) => typeof x === 'string').slice(-LIMIT);
    } catch { /* 저장이 막혔거나 값이 깨졌으면 빈 기록으로 시작한다 */ }
  }

  get all(): ReadonlySet<string> { return new Set(this.ids); }

  add(id: string) {
    this.ids = [...this.ids.filter((x) => x !== id), id].slice(-LIMIT);
    try { this.storage().setItem(KEY, JSON.stringify(this.ids)); } catch { /* 이 방문 동안만 기억 */ }
  }

  clear() {
    this.ids = [];
    try { this.storage().removeItem(KEY); } catch { /* 지울 것도 없다 */ }
  }
}
