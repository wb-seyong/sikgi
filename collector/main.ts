// npm run collect   새로 받아서 만든다
// npm run refilter  저장해 둔 응답으로 다시 만든다. 네트워크를 쓰지 않는다
// --cached-youtube  유튜브만 저장해 둔 응답을 쓴다
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DAY, PURGE_DAYS, SLOTS, slotOf } from '../src/lib/rules.ts';
import type { Channel, Genrank, Genre, VideoFile } from '../src/lib/types.ts';
import { isInactive, seconds, whyOut, type YtVideo } from './filter.ts';
import { countAgree, countAi, countLengths, isCurrent, keep, type ApiResults, type Results } from './genrank.ts';
import { getJson, HttpError } from './http.ts';
import { readJson, recoverDir, replaceDir, writeJson } from './store.ts';

interface RawGenrank { week: string; results: Record<string, Results> }
interface RawYoutube { fetchedAt: string; channels: Record<string, YtVideo[]> }

const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const VIDEOS = root('data/videos');
const GENRANK = root('data/genrank.json');
const RAW_GENRANK = root('data/raw/genrank.json');
const RAW_YOUTUBE = root('data/raw/youtube.json');

const genres = readJson<Genre[]>(root('genres.json'))!;
const known = readJson<Channel[]>(root('channels.json'))!;
const channels = known.filter((c) => !c.excluded);
const inGenre = (slug: string) => channels.filter((c) => c.genre === slug);

function key(name: string): string {
  try { process.loadEnvFile(root('.env')); } catch { /* 환경 변수로 받을 수도 있다 */ }
  const v = process.env[name];
  if (!v) throw new Error(`${name}가 .env에 없어요`);
  return v;
}

async function fetchGenrank(have: RawGenrank | null): Promise<RawGenrank> {
  const headers = { Authorization: `Bearer ${key('GENRANK_API_KEY')}` };
  const get = <T>(path: string) => getJson<T>(`https://www.genrank.com/api/v2${path}`, headers);
  const { runs } = await get<{ runs: { week_start: string; status: string }[] }>('/runs?language=ko');
  const week = runs.filter((r) => r.status === 'completed').map((r) => r.week_start).sort().at(-1);
  if (!week) throw new Error('GenRank: 완료된 주가 없어요');
  if (have && have.week >= week && genres.every((g) => have.results[g.slug] && isCurrent(have.results[g.slug]))) {
    console.log(`GenRank: 새로 완료된 주가 없어요 (${have.week})`);
    return have;
  }
  const results: RawGenrank['results'] = {};
  for (const g of genres) {
    const r: ApiResults = await get<ApiResults>(`/questions/${g.questionSlug}/results?language=ko&week=${week}`);
    if (r.week_start !== week) throw new Error(`GenRank: ${g.slug}의 주가 달라요 (${r.week_start})`);
    results[g.slug] = keep(r);
  }
  console.log(`GenRank: ${week} 주의 질문 ${genres.length}개를 받았어요`);
  return { week, results };
}

function buildGenrank(raw: RawGenrank, checkedAt?: string): Genrank {
  const out: Genrank = { week: raw.week, checkedAt, genres: {} };
  for (const g of genres) {
    const r = raw.results[g.slug];
    if (!r) throw new Error(`GenRank: ${g.slug} 결과가 없어요`);
    if (r.question.text !== g.question || r.question.status !== 'active')
      console.warn(`확인 필요: ${g.slug} 질문이 바뀌었어요 → ${r.question.text} (${r.question.status})`);
    const counted = countAi(r, inGenre(g.slug));
    if (!counted.total || !Object.keys(counted.channels).length) throw new Error(`GenRank: ${g.slug}에 셀 수 있는 답이 없어요`);
    if (!isCurrent(r)) throw new Error('GenRank: 저장된 응답이 예전 형식이에요. --cached 없이 다시 받아야 해요');
    const lengths = countLengths(r);
    if (!lengths.answers) throw new Error(`GenRank: ${g.slug}에 최근 주의 답이 없어요`);
    // 고르지 않는 채널도 같은 채널의 다른 이름은 묶어야 해서, 표 전체를 쓴다
    const agree = countAgree(r, known);
    if (agree.total < 2 || !agree.places) throw new Error(`GenRank: ${g.slug}은 최근 주에 답한 AI가 ${agree.total}곳뿐이라 비교할 수 없어요`);
    out.genres[g.slug] = { ...counted, ...lengths, agree };
  }
  console.log('길이를 적은 답:', genres.map((g) => `${g.name} ${out.genres[g.slug].timed}/${out.genres[g.slug].answers}`).join(', '));
  console.log('나온 곳/모두 꼽은 채널:', genres.map((g) => { const a = out.genres[g.slug].agree; return `${g.name} ${a.places}/${a.all.length}`; }).join(', '));
  return out;
}

async function fetchYoutube(): Promise<RawYoutube> {
  const headers = { 'X-goog-api-key': key('YOUTUBE_API_KEY') };
  let units = 0;
  const get = <T>(kind: string, q: Record<string, string>) => {
    units++;
    return getJson<T>(`https://www.googleapis.com/youtube/v3/${kind}?${new URLSearchParams(q)}`, headers);
  };

  async function uploads(id: string): Promise<YtVideo[]> {
    const ids: string[] = [];
    let pageToken = '';
    do {
      const page = await get<{ nextPageToken?: string; items: { contentDetails: { videoId: string } }[] }>('playlistItems', {
        part: 'contentDetails', playlistId: `UU${id.slice(2)}`, maxResults: '50',
        fields: 'nextPageToken,items/contentDetails/videoId', ...(pageToken && { pageToken }),
      });
      ids.push(...page.items.map((x) => x.contentDetails.videoId));
      pageToken = page.nextPageToken ?? '';
    } while (pageToken && ids.length < 500);

    const videos: YtVideo[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const page = await get<{ items: YtVideo[] }>('videos', {
        part: 'snippet,contentDetails,status,liveStreamingDetails', id: ids.slice(i, i + 50).join(','), maxResults: '50',
        fields: 'items(id,snippet(title,publishedAt,liveBroadcastContent),contentDetails(duration,contentRating/ytRating,regionRestriction),status(privacyStatus,embeddable,madeForKids),liveStreamingDetails(actualStartTime,actualEndTime))',
      });
      videos.push(...page.items);
    }
    return videos;
  }

  const out: RawYoutube = { fetchedAt: new Date().toISOString(), channels: {} };
  const queue = [...channels];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      try {
        out.channels[c.id] = await uploads(c.id);
      } catch (e) {
        // 없어진 채널 하나 때문에 전체 갱신이 멈추지 않게 한다. 그 밖의 오류는 전체 실패로 본다
        if (!(e instanceof HttpError) || e.status !== 404) { queue.length = 0; throw e; }
        console.warn(`확인 필요: ${c.name} 채널의 업로드 목록이 없어요`);
      }
    }
  }));
  console.log(`유튜브: 채널 ${Object.keys(out.channels).length}개, 약 ${units}단위를 썼어요`);
  return out;
}

function buildVideos(raw: RawYoutube): Record<string, VideoFile> {
  const now = Date.parse(raw.fetchedAt);
  const files: Record<string, VideoFile> = {};
  const why: Record<string, number> = {};
  for (const g of genres) {
    for (const s of SLOTS) files[`${g.slug}-${s.time}.json`] = { collectedAt: raw.fetchedAt, videos: [] };
    for (const c of inGenre(g.slug)) {
      const all = raw.channels[c.id] ?? [];
      if (isInactive(all, now)) { console.warn(`제외: ${c.name}, 1년 안에 올린 영상이 없어요`); continue; }
      for (const v of all) {
        const out = whyOut(v, now, g.maxAgeDays);
        if (out) { why[out] = (why[out] ?? 0) + 1; continue; }
        const sec = seconds(v.contentDetails.duration);
        files[`${g.slug}-${slotOf(sec)}.json`].videos.push({ id: v.id, title: v.snippet.title, channel: c.id, sec, at: v.snippet.publishedAt });
      }
    }
    if (!SLOTS.some((s) => files[`${g.slug}-${s.time}.json`].videos.length)) throw new Error(`${g.slug}에 쓸 수 있는 영상이 없어요`);
  }
  console.log('뺀 영상:', why);
  console.table(Object.fromEntries(genres.map((g) => [g.name,
    Object.fromEntries(SLOTS.map((s) => [s.label, files[`${g.slug}-${s.time}.json`].videos.length]))])));
  return files;
}

/** 보관 한도(30일)를 넘기기 전에 유튜브 데이터를 지운다 */
function purge() {
  const old = (at?: string) => at && Date.now() - Date.parse(at) >= PURGE_DAYS * DAY;
  if (old(readJson<RawYoutube>(RAW_YOUTUBE)?.fetchedAt)) rmSync(RAW_YOUTUBE);
  if (old(readJson<VideoFile>(`${VIDEOS}/${genres[0].slug}-10.json`)?.collectedAt)) {
    rmSync(VIDEOS, { recursive: true });
    console.warn(`영상 데이터를 ${PURGE_DAYS}일 동안 새로 받지 못해 지웠어요`);
  }
}

const cached = process.argv.includes('--cached');
const cachedYoutube = cached || process.argv.includes('--cached-youtube');
recoverDir(VIDEOS);
purge();

let failed = false;
const step = async (name: string, run: () => Promise<void>) => {
  try { await run(); } catch (e) {
    failed = true;
    console.error(`${name} 갱신 실패, 이전 데이터를 유지해요: ${(e as Error).message}`);
  }
};

await step('GenRank', async () => {
  const have = readJson<RawGenrank>(RAW_GENRANK);
  const raw = cached ? have : await fetchGenrank(have);
  if (!raw) throw new Error('저장된 응답이 없어요');
  // 저장해 둔 응답만 썼으면 확인한 것이 아니라서 시각을 그대로 둔다. 새 답을 받다가 실패하면 여기까지 오지 않는다
  const built = buildGenrank(raw, cached ? readJson<Genrank>(GENRANK)?.checkedAt : new Date().toISOString());
  if (raw !== have) writeJson(RAW_GENRANK, raw);
  writeJson(GENRANK, built);
});

await step('유튜브', async () => {
  const raw = cachedYoutube ? readJson<RawYoutube>(RAW_YOUTUBE) : await fetchYoutube();
  if (!raw) throw new Error('저장된 응답이 없어요');
  if (!cachedYoutube) writeJson(RAW_YOUTUBE, raw);
  replaceDir(VIDEOS, buildVideos(raw));
});

process.exitCode = failed ? 1 : 0;
