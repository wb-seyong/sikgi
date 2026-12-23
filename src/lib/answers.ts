// GenRank 답에서 센 숫자를 문장으로 만든다. 화면과 배포 전 검사가 함께 쓴다
import type { Agree } from './types.ts';

export interface Counted { answers: number; timed: number }

/** 제목에 쓸 장르. 모두 꼽은 채널이 가장 적은 곳이고, 같으면 앞에 있는 장르다. 웃긴 거가 맨 앞이라 0이면 웃긴 거가 된다 */
export const leastAgreed = <T extends { agree: Agree }>(genres: T[]): T =>
  genres.reduce((a, b) => (b.agree.all.length < a.agree.all.length ? b : a));

/** "웃긴 유튜브 채널" → "웃긴 채널" */
const short = (title: string) => title.replace(' 유튜브', '');

/** 제목. 두 줄로 나눈다 */
export const agreeTitle = ({ title, agree }: { title: string; agree: Agree }): [string, string] =>
  [`AI ${agree.total}곳이 모두 꼽은`, `${short(title)}은 ${agree.all.length}곳이에요`];

export const agreeText = ({ total, places, all }: Agree) =>
  `${places}곳이 나왔는데, ${total}곳이 모두 꼽은 채널은 ${all.length ? `${all.length}곳이에요` : '하나도 없어요'}.`;

export const agreeCount = ({ places, all }: Agree) => `${places}곳 중 ${all.length}곳`;

export const agreeNames = ({ total, all }: Agree) =>
  all.length ? `${total}곳이 모두 꼽은 채널: ${all.join(', ')}` : `${total}곳이 모두 꼽은 채널은 없어요`;

/** 길이 상자의 제목 */
export function lengthTitle({ answers, timed }: Counted): string {
  if (!timed) return '몇 분인지는 안 알려줘요';
  return timed * 2 < answers ? '몇 분인지도 잘 안 알려줘요' : '영상 길이를 적은 답도 세어봤어요';
}

export const totalText = ({ answers, timed }: Counted) => `답 ${answers}편 중 영상 길이를 "몇 분"이라고 적은 답은 ${timed}편`;

/** 영상 화면의 추천 근거에 붙이는 한 줄 */
export function sourceText({ answers, timed }: Counted): string {
  if (!timed) return `이 주의 답 ${answers}편에는 영상 길이가 적혀 있지 않아서, 길이는 식기전에가 확인했어요.`;
  if (timed === answers) return `이 주의 답 ${answers}편이 모두 길이를 적었고, 이 영상의 길이는 식기전에가 확인했어요.`;
  return `이 주의 답 ${answers}편 중 길이를 적은 건 ${timed}편이라, 길이는 식기전에가 확인했어요.`;
}

export const sum = (list: Counted[]): Counted =>
  list.reduce((a, b) => ({ answers: a.answers + b.answers, timed: a.timed + b.timed }), { answers: 0, timed: 0 });
