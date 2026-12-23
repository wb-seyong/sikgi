// 오늘의 한 편. 한국 날짜로 장르를 돌리고 영상을 뽑는다. 날짜와 데이터가 같으면 결과도 같다
import { pickVideo } from './pick.ts';
import { DAY, type Time, type Video } from './rules.ts';

export const TODAY_TIME = 20;
const KST = 9 * 3_600_000;

/** 1970년 1월 1일부터 센 한국 날짜 */
const kstDay = (now: number) => Math.floor((now + KST) / DAY);

/** 씨앗이 같으면 같은 순서로 나오는 0 이상 1 미만의 수 (mulberry32) */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface Source { today: boolean; aiTotal: number; closed: Record<Time, string | null>; videos: Record<Time, Video[]>; channels: { id: string; name: string; ai: number }[] }

/** genres.json에서 today가 true인 장르만 쓴다. 그중 20분 칸이 열린 장르가 없으면 null */
export function pickToday<G extends Source>(genres: G[], now: number) {
  const open = genres.filter((g) => g.today && !g.closed[TODAY_TIME]);
  if (!open.length) return null;
  const day = kstDay(now);
  const genre = open[day % open.length];
  const channelOf = (id: string) => genre.channels.find((c) => c.id === id)!;
  const video = pickVideo(genre.videos[TODAY_TIME], new Set(), (id) => channelOf(id).ai, genre.aiTotal, seeded(day));
  return video && { genre, video, channel: channelOf(video.channel) };
}
