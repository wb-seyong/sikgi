// 빌드 때 data/를 읽어 화면에 쓸 모양으로 만든다
import { existsSync, readFileSync } from 'node:fs';
import { DAY, KEEP_DAYS, SLOTS, closedReason, type Time, type Video } from './rules.ts';
import { sourceText } from './answers.ts';
import { pickToday } from './today.ts';
import type { Channel, Genrank, Genre, VideoFile } from './types.ts';

const read = <T>(path: string): T | null => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null);

const genrank = read<Genrank>('data/genrank.json');
if (!genrank) throw new Error('data/genrank.json이 없어요. 먼저 npm run collect를 실행하세요');
const allChannels = read<Channel[]>('channels.json')!.filter((c) => !c.excluded);

export const week = genrank.week;
export const weekLabel = `${Number(week.slice(5, 7))}월 ${Number(week.slice(8))}일 주`;

let collected: string | null = null;

export const genres = read<Genre[]>('genres.json')!.map((g) => {
  const ai = genrank.genres[g.slug];
  if (!ai?.answers || !ai.agree) throw new Error(`data/genrank.json에 ${g.slug}의 답 수나 나온 곳 수가 없어요. npm run collect -- --cached-youtube를 실행하세요`);
  const videos = {} as Record<Time, Video[]>;
  for (const { time } of SLOTS) {
    const file = read<VideoFile>(`data/videos/${g.slug}-${time}.json`);
    const usable = file && Date.now() - Date.parse(file.collectedAt) < KEEP_DAYS * DAY;
    if (usable) collected = file.collectedAt;
    // 이번 주 측정에서 추천한 AI가 없는 채널은 추천 근거를 댈 수 없어 뺀다
    videos[time] = usable
      ? file.videos.filter((v) => ai.channels[v.channel]).map(({ id, title, channel, sec }) => ({ id, title, channel, sec }))
      : [];
  }
  const closed = Object.fromEntries(SLOTS.map((s) => [s.time, closedReason(videos[s.time])])) as Record<Time, string | null>;
  const channels = allChannels
    .filter((c) => c.genre === g.slug && ai.channels[c.id])
    .map((c) => ({
      ...c,
      ai: ai.channels[c.id],
      // 이 채널에서 고를 수 있는 시간
      times: SLOTS.filter((s) => !closed[s.time] && videos[s.time].some((v) => v.channel === c.id)).map((s) => s.time),
    }))
    .filter((c) => c.times.length)
    .sort((a, b) => b.ai - a.ai);
  const genrankUrl = `https://www.genrank.com/ko-kr/q/${g.questionSlug}`;
  return { ...g, genrankUrl, aiTotal: ai.total, answers: ai.answers, timed: ai.timed, agree: ai.agree, videos, closed, channels, times: SLOTS.filter((s) => !closed[s.time]).map((s) => s.time) };
});

/** 유튜브 데이터를 받은 때. 쓸 수 있는 데이터가 없으면 null */
export const collectedAt: string | null = collected;

/** GenRank 확인에 마지막으로 성공한 때. 기록이 없으면 null */
export const checkedAt: string | null = genrank.checkedAt ?? null;

export const builtAt = Date.now();
/** 오늘의 한 편. 고를 영상이 없으면 null */
export const today = pickToday(genres, builtAt);

/** 고르기 버튼에 쓸 시간. 20분이 되면 20분, 아니면 되는 것 중 첫째 */
export const bestTime = (times: Time[]): Time | undefined => (times.includes(20) ? 20 : times[0]);

/** 브라우저에 넘기는 값. 영상 목록은 고를 때 따로 받는다 */
export const client = {
  collectedAt,
  checkedAt,
  weekLabel,
  genres: genres.map(({ slug, name, question, genrankUrl, aiTotal, closed, answers, timed }) => ({
    slug, name, question, genrankUrl, aiTotal, closed, lengths: sourceText({ answers, timed }),
  })),
  channels: Object.fromEntries(genres.flatMap((g) => g.channels.map((c) => [c.id, { slug: c.slug, name: c.name, ai: c.ai }]))),
};
export type ClientData = typeof client;
