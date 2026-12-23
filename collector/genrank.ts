/** /questions/{slug}/results 응답 중 쓰는 부분을 저장하는 모양. 답변 원문은 저장하지 않는다 */
export interface Results {
  question: { text: string; status: string };
  week_start: string;
  /** lengths는 답에 적힌 영상 길이 표기. 답이 없으면 null */
  responses: { model_id: string; week_start: string; status: string; lengths: string[] | null }[];
  cells_4w: { cells: { entity_id: string; model_id: string; mentions: number }[] };
  entities: { id: string; name: string }[];
}

/** API가 보내는 모양 */
export type ApiResults = Omit<Results, 'responses'> & {
  responses: { model_id: string; week_start: string; status: string; response_text?: string | null }[];
};

// "10분", "10~20분", "1 ~ 3분짜리", "12분 51초", "1시간 30분"을 찾는다
// 뺀다: "7시 30분"(시각), "10분 전에"(때), "3분 요리"(음식), "3분을 추천"(사람), "2분기", "3분야" 같은 다른 낱말
const NUMBER = String.raw`\d+(?:\.\d+)?`;
const LENGTH = new RegExp(
  String.raw`(?<![\d.,:])(?<!\d\s?시\s?)(?:\d+\s?시간\s?)?(?:${NUMBER}\s?분?\s?[~～〜∼–-]\s?)?${NUMBER}\s?분` +
  String.raw`(?!야|석|기|할|류|위|법|의|단|배|열|파|점|\s?(?:요리|카레|짜장)|\s?(?:전(?!후)|뒤|후|만에)|을\s?(?:추천|소개|꼽))(?:\s?\d+초)?`, 'g');

/** 답에 적힌 영상 길이 표기. 굵은 글씨 표시(*)는 빼고 본다 */
export const lengthsIn = (text: string): string[] => [...new Set(text.replaceAll('*', '').match(LENGTH) ?? [])];

/** 저장할 것만 남긴다. 답변 원문은 여기서 버린다 */
export const keep = (r: ApiResults): Results => ({
  question: { text: r.question.text, status: r.question.status },
  week_start: r.week_start,
  responses: r.responses.map(({ model_id, week_start, status, response_text }) => ({
    model_id, week_start, status, lengths: status !== 'failed' && response_text?.trim() ? lengthsIn(response_text) : null,
  })),
  cells_4w: { cells: r.cells_4w.cells.map(({ entity_id, model_id, mentions }) => ({ entity_id, model_id, mentions })) },
  entities: r.entities.map(({ id, name }) => ({ id, name })),
});

/** 길이를 세기 전에 저장한 데이터인지 */
export const hasLengths = (r: Results) => r.responses.every((x) => x.lengths !== undefined);

/** 가장 최근 주의 답이 몇 편이고, 그중 길이를 적은 답이 몇 편인지 */
export function countLengths(r: Results) {
  const answers = r.responses.filter((x) => x.week_start === r.week_start && x.lengths);
  return { answers: answers.length, timed: answers.filter((x) => x.lengths!.length).length };
}

/**
 * 채널마다 최근 4주에 한 번이라도 추천한 AI 수.
 * 가장 최근 주에 실제로 측정된 AI만 세고, 분모(total)도 그 수다.
 * 이름이 나뉜 채널은 유튜브 채널 ID로 묶어 같은 AI를 한 번만 센다.
 */
export function countAi(r: Results, channels: { id: string; genrankNames: string[] }[]) {
  const measured = new Set(
    r.responses.filter((x) => x.week_start === r.week_start && x.status !== 'failed').map((x) => x.model_id),
  );
  const channelOf = new Map(channels.flatMap((c) => c.genrankNames.map((n) => [n, c.id] as const)));
  const nameOf = new Map(r.entities.map((e) => [e.id, e.name]));
  const ai = new Map<string, Set<string>>();
  for (const c of r.cells_4w.cells) {
    const id = channelOf.get(nameOf.get(c.entity_id) ?? '');
    if (!id || !c.mentions || !measured.has(c.model_id)) continue;
    ai.set(id, (ai.get(id) ?? new Set()).add(c.model_id));
  }
  return { total: measured.size, channels: Object.fromEntries([...ai].map(([id, s]) => [id, s.size])) };
}
