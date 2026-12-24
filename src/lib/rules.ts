// 수집기, 빌드, 브라우저가 함께 쓰는 규칙

export const SLOTS = [
  { time: 10, from: 6, to: 12, label: '10분', short: '10분' },
  { time: 20, from: 12, to: 21, label: '20분', short: '20분' },
  { time: 30, from: 21, to: 35, label: '30분', short: '30분' },
  { time: 40, from: 35, to: 70, label: '40분 이상', short: '40분+' },
] as const;
export type Time = (typeof SLOTS)[number]['time'];

export const DAY = 86_400_000;
export const KEEP_DAYS = 30; // 유튜브 데이터 보관 한도
export const PURGE_DAYS = KEEP_DAYS - 1; // 하루 한 번 도므로 하루 일찍 지워야 한도를 넘지 않는다
export const STALE_HOURS = 48; // 영상 목록이나 GenRank 확인이 이보다 오래되면 화면에서 알린다
export const MIN_VIDEOS = 20;
export const MIN_CHANNELS = 5;

export interface Video { id: string; title: string; channel: string; sec: number }

/** 이상~미만. 6분 미만과 70분 이상은 null */
export function slotOf(sec: number): Time | null {
  return SLOTS.find((s) => sec >= s.from * 60 && sec < s.to * 60)?.time ?? null;
}

/** 못 누르게 할 이유. 고를 수 있으면 null */
export function closedReason(videos: Pick<Video, 'channel'>[]): string | null {
  if (videos.length < MIN_VIDEOS) return '영상이 적어요';
  if (new Set(videos.map((v) => v.channel)).size < MIN_CHANNELS) return '채널이 적어요';
  return null;
}
