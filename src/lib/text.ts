// 느리거나 잘못됐을 때의 문구는 src/scripts/problems.ts에 있다
// 특정 상황에만 보이는 문구. 첫 HTML에 있으면 글만 읽는 도구가 지금 상태로 잘못 읽으므로, 그 상황이 됐을 때만 넣는다
export const EXPIRED = '영상 목록을 한동안 새로 받지 못해서 지금은 골라드릴 수 없어요. 나중에 다시 와주세요.';

/** 한국 날짜로 "12월 23일" */
export function dateText(at: number): string {
  const d = new Date(at + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}
export const listText = (at: number) => `영상 목록은 ${dateText(at)}에 받았어요.`;
/** 받은 지 48시간이 넘었을 때. 첫 HTML에는 넣지 않고 브라우저가 바꾼다 */
export const staleText = (at: number) => `새 목록을 받지 못해서 ${dateText(at)} 목록으로 골라드려요.`;
/** GenRank 확인에 48시간 넘게 성공하지 못했을 때. 이것도 브라우저만 넣는다 */
export const oldAnswersText = (weekLabel: string) => `GenRank.com의 새 답을 확인하지 못해서 ${weekLabel} 답으로 보여드려요.`;

/** data-text 자리에 넣을 문구 */
export const TEXT: Record<string, string> = {
  done: '다 보여드렸어요',
  daily: '새 영상은 매일 확인해요.',
  repick: '다른 기분 고르기',
  clear: '본 기록 지우고 처음부터',
  'clear-title': '본 기록을 지울까요?',
  'clear-body': '이 브라우저에 저장한 나온 영상 기록이 모두 지워지고, 봤던 영상이 다시 나올 수 있어요.',
  'clear-yes': '기록 지우기',
  'clear-no': '그대로 두기',
  later: '담아둔 영상',
  last: '지난번처럼',
  'swap-title': '담아둔 영상을 바꿀까요?',
  'swap-body': '하나만 담아둘 수 있어요.',
  'swap-old': '지금 담아둔 영상',
  'swap-new': '새로 담을 영상',
  'swap-yes': '새 영상으로 바꾸기',
  'swap-no': '그대로 두기',
  'early-title': '벌써 다 드셨어요?',
  'early-yes': '네, 다 먹었어요',
  'early-no': '아직 먹는 중이에요',
  'meal-title': '오늘 한 끼는',
  'meal-send': '내 한 끼 카드 보내기',
  'meal-save': '카드 이미지 저장',
  'meal-home': '처음으로',
  'meal-next': '다음 끼니엔 이 시간에 맞춰 골라드려요',
};
