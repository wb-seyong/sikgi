/** /questions/{slug}/results 응답 중 쓰는 부분. 답변 원문은 저장하지 않는다 */
export interface Results {
  question: { text: string; status: string };
  week_start: string;
  responses: { model_id: string; week_start: string; status: string }[];
  cells_4w: { cells: { entity_id: string; model_id: string; mentions: number }[] };
  entities: { id: string; name: string }[];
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
