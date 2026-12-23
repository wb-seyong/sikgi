// AI 답 중 영상 길이를 "몇 분"이라고 적은 답의 편수를 문장으로 만든다. 화면과 배포 전 검사가 함께 쓴다
export interface Counted { answers: number; timed: number }

/** 제목. 쉼표 뒤에서 줄을 바꾼다 */
export function findTitle({ answers, timed }: Counted): [string, string] {
  if (!timed) return ['AI는 뭘 볼지만 말하고,', '몇 분인지는 안 알려줘요'];
  if (timed * 2 < answers) return ['AI는 뭘 볼지는 말해도,', '몇 분인지는 잘 안 알려줘요'];
  return ['이번 주 AI 답,', '영상 길이를 얼마나 적었을까요?'];
}

export const totalText = ({ answers, timed }: Counted) => `답 ${answers}편 중 영상 길이를 "몇 분"이라고 적은 답은 ${timed}편`;

export const rowText = ({ answers, timed }: Counted) =>
  timed ? `답 ${answers}편 중 ${timed}편이 길이를 적었어요` : `답 ${answers}편 중 길이를 적은 답은 0편이에요`;

/** 영상 화면의 추천 근거에 붙이는 한 줄 */
export function sourceText({ answers, timed }: Counted): string {
  if (!timed) return `이 주의 답 ${answers}편에는 영상 길이가 적혀 있지 않아서, 길이는 식기전에가 확인했어요.`;
  if (timed === answers) return `이 주의 답 ${answers}편이 모두 길이를 적었고, 이 영상의 길이는 식기전에가 확인했어요.`;
  return `이 주의 답 ${answers}편 중 길이를 적은 건 ${timed}편이라, 길이는 식기전에가 확인했어요.`;
}

export const sum = (list: Counted[]): Counted =>
  list.reduce((a, b) => ({ answers: a.answers + b.answers, timed: a.timed + b.timed }), { answers: 0, timed: 0 });
