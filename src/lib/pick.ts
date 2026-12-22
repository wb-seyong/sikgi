import type { Video } from './rules.ts';

type Random = () => number;
const one = <T>(list: T[], random: Random): T => list[Math.floor(random() * list.length)];

/** 추천한 AI가 많으면 조금 더 자주. 모두가 추천한 채널도 두 배를 넘지 않는다 */
export const weight = (ai: number, total: number) => 1 + ai / total;

/** 안 나온 영상 중에서 채널을 먼저 뽑고 그 채널에서 하나를 뽑는다. 남은 게 없으면 null */
export function pickVideo(
  videos: Video[], seen: ReadonlySet<string>, aiOf: (channel: string) => number, aiTotal: number, random: Random = Math.random,
): Video | null {
  const byChannel = new Map<string, Video[]>();
  for (const v of videos) {
    if (seen.has(v.id)) continue;
    const list = byChannel.get(v.channel);
    if (list) list.push(v);
    else byChannel.set(v.channel, [v]);
  }
  if (!byChannel.size) return null;
  const entries = [...byChannel].map(([id, list]) => ({ list, w: weight(aiOf(id), aiTotal) }));
  let r = random() * entries.reduce((sum, e) => sum + e.w, 0);
  const chosen = entries.find((e) => (r -= e.w) < 0) ?? entries.at(-1)!;
  return one(chosen.list, random);
}

/** "아무거나"가 장르를 시도할 순서 */
export function shuffle<T>(list: T[], random: Random = Math.random): T[] {
  const rest = [...list];
  const out: T[] = [];
  while (rest.length) out.push(rest.splice(Math.floor(random() * rest.length), 1)[0]);
  return out;
}

/** 길이 막대 아래 문구 */
export function endsText(sec: number, time: number): string {
  if (time === 40) return '느긋하게 드세요';
  const gap = Math.round((time * 60 - sec) / 60);
  if (gap > 0) return `식사 끝나기 ${gap}분쯤 전에 끝나요`;
  if (gap < 0) return `식사보다 ${-gap}분쯤 길어요`;
  return '식사와 거의 같이 끝나요';
}

export const lengthText = (sec: number) =>
  `${Math.floor(sec / 60)}분${sec % 60 ? ` ${sec % 60}초` : ''}`;
