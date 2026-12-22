import { DAY, slotOf } from '../src/lib/rules.ts';

/** videos.list 응답 중 쓰는 부분 */
export interface YtVideo {
  id: string;
  snippet: { title: string; publishedAt: string; liveBroadcastContent: string };
  contentDetails: {
    duration?: string;
    contentRating?: { ytRating?: string };
    regionRestriction?: { allowed?: string[]; blocked?: string[] };
  };
  status: { privacyStatus: string; embeddable?: boolean; madeForKids?: boolean };
  liveStreamingDetails?: { actualStartTime?: string; actualEndTime?: string };
}

export function seconds(iso = ''): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((x) => Number(x ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

/** API에 구분 값이 없어 시각으로 가른다. 프리미어는 시작과 동시에, 다시보기는 방송이 끝난 뒤 게시된다 */
export function isReplay(v: YtVideo): boolean {
  const live = v.liveStreamingDetails;
  if (!live?.actualEndTime || !live.actualStartTime) return false;
  return Date.parse(v.snippet.publishedAt) - Date.parse(live.actualStartTime) > 60_000;
}

function blockedInKorea(v: YtVideo): boolean {
  const r = v.contentDetails.regionRestriction;
  return Boolean(r?.blocked?.includes('KR') || (r?.allowed && !r.allowed.includes('KR')));
}

/** 뺄 이유. 쓸 수 있으면 null */
export function whyOut(v: YtVideo, now: number, maxAgeDays: number | null): string | null {
  if (v.snippet.liveBroadcastContent !== 'none') return '라이브·예정';
  if (v.status.privacyStatus !== 'public') return '비공개';
  if (v.status.madeForKids !== false) return '아동용'; // 값이 없으면 확인되지 않은 것이라 뺀다
  if (!v.status.embeddable) return '외부 재생 불가';
  if (blockedInKorea(v)) return '한국에서 막힘';
  if (v.contentDetails.contentRating?.ytRating === 'ytAgeRestricted') return '연령 제한';
  if (isReplay(v)) return '라이브 다시보기';
  if (!slotOf(seconds(v.contentDetails.duration))) return '길이';
  if (maxAgeDays && now - Date.parse(v.snippet.publishedAt) > maxAgeDays * DAY) return '오래됨';
  return null;
}

/** 마지막 업로드가 1년을 넘었는지 */
export function isInactive(videos: YtVideo[], now: number): boolean {
  return !videos.some((v) => now - Date.parse(v.snippet.publishedAt) <= 365 * DAY);
}
