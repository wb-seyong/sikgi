import type { Video } from './rules.ts';

export interface Channel { id: string; slug: string; name: string; genre: string; genrankNames: string[]; excluded?: string }
export interface Genre {
  slug: string; name: string; title: string; questionSlug: string; question: string; genrankUrl: string; maxAgeDays: number | null;
}
/** channels는 채널 ID → 추천한 AI 수 */
export interface Genrank { week: string; genres: Record<string, { total: number; channels: Record<string, number> }> }
export interface VideoFile { collectedAt: string; videos: (Video & { at: string })[] }
