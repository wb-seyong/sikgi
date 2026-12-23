import type { Video } from './rules.ts';

export interface Channel { id: string; slug: string; name: string; genre: string; genrankNames: string[]; excluded?: string }
export interface Genre {
  slug: string; name: string; title: string; questionSlug: string; question: string; maxAgeDays: number | null;
}
/** channels는 채널 ID → 추천한 AI 수. answers는 최근 주의 답, timed는 그중 영상 길이를 적은 답 */
export interface Genrank { week: string; genres: Record<string, { total: number; channels: Record<string, number>; answers: number; timed: number }> }
export interface VideoFile { collectedAt: string; videos: (Video & { at: string })[] }
