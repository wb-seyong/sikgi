import type { Video } from './rules.ts';

export interface Channel { id: string; slug: string; name: string; genre: string; genrankNames: string[]; excluded?: string }
export interface Genre {
  slug: string; name: string; title: string; questionSlug: string; question: string; maxAgeDays: number | null;
  /** 오늘의 한 편으로 고를 장르인지 */
  today: boolean;
}
/** 최근 주에 답한 AI 수(total), 답에 나온 곳 수(places), 모든 AI가 꼽은 채널 이름(all) */
export interface Agree { total: number; places: number; all: string[] }
/** channels는 채널 ID → 최근 4주에 추천한 AI 수. answers는 최근 주의 답, timed는 그중 영상 길이를 적은 답 */
export interface Genrank {
  week: string;
  /** GenRank 확인에 마지막으로 성공한 때. 새 주가 없어도 확인했으면 바뀐다. 유튜브를 받은 때와는 상관없다 */
  checkedAt?: string;
  genres: Record<string, { total: number; channels: Record<string, number>; answers: number; timed: number; agree: Agree }>;
}
export interface VideoFile { collectedAt: string; videos: (Video & { at: string })[] }
