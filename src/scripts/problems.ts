// 느리거나 잘못됐을 때 화면에 보여주는 문구와, 그것을 띄우는 함수
//
// 기다리는 중                       플레이어 자리에 "고르는 중이에요"               showWaiting
// 목록이나 플레이어가 5초 넘게 걸림  플레이어 자리에 "조금 오래 걸리고 있어요"       showWaiting
// 15초 안에 못 받거나 연결이 끊김    이유와 "다시 시도" 버튼                         showProblem
// 영상이 재생되지 않음              알리고 다른 영상으로 바꾼다. 연달아 3개면 멈춘다  app.ts의 onPlayerError
// 담아둔(보내준) 영상이 목록에 없음  알리고 다시 고르거나, 고르기 화면에서 알린다      app.ts의 choose, openLater
// 카드 이미지를 못 받음             버튼 아래에 이유                                app.ts의 saveCard
// 주소를 복사하지 못함              버튼 아래에 직접 복사할 주소                     app.ts의 send
//
// 48시간 넘게 오래된 목록과 답(staleText, oldAnswersText), 29일 만료(EXPIRED)는 src/lib/text.ts에 있다

export const SLOW_AFTER = 5_000; // 이만큼 기다리면 오래 걸린다고 알린다
export const WAIT_LIMIT = 15_000; // 이만큼 기다려도 안 오면 실패로 본다

const CHOOSING = '고르는 중이에요';
const SLOW = '조금 오래 걸리고 있어요';

/** 받지 못한 것. [플레이어 자리의 문구, 아래 안내] */
const FAILED = {
  list: ['영상을 고르지 못했어요', '영상 목록을 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'],
  player: ['플레이어를 불러오지 못했어요', '유튜브 플레이어를 불러오지 못했어요. 다시 시도하거나 유튜브에서 열어주세요.'],
};

export const CANNOT_PLAY = '이 영상은 여기서 못 틀어요. 다른 걸로 바꿀게요.';
export const SWITCHED = '다른 영상으로 바꿨어요.';
export const STOPPED = '영상 3개를 이어서 틀지 못해서 멈췄어요. 잠시 뒤에 "다른 거"를 눌러주세요.';
export const CARD_FAILED = '카드 이미지를 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.';
export const copyFailed = (url: string) => `주소를 복사하지 못했어요. 이 주소를 직접 복사해 주세요: ${url}`;

type Whose = '담아둔' | '보내준';
export const goneSwitched = (whose: Whose) => `${whose} 영상이 지금 목록에 없어서, 같은 조건으로 다른 영상을 골랐어요.`;
export const gone = (whose: Whose) => `${whose} 영상이 지금 목록에 없어요. 시간과 기분을 골라주세요.`;

const wait = document.querySelector<HTMLElement>('[data-wait]')!;
let slowTimer = 0;

/** 기다리기 시작했다. 5초가 지나면 문구만 바꾸고, 이미 나온 안내(say)는 건드리지 않는다 */
export function showWaiting() {
  stopWaiting();
  wait.hidden = false;
  wait.textContent = CHOOSING;
  slowTimer = window.setTimeout(() => { wait.textContent = SLOW; }, SLOW_AFTER);
}

/** 받았거나 다른 화면으로 갔다 */
export function stopWaiting() {
  clearTimeout(slowTimer);
  wait.hidden = true;
}

/** 목록이나 플레이어를 받지 못했다 */
export function showProblem(what: keyof typeof FAILED) {
  clearTimeout(slowTimer);
  wait.textContent = FAILED[what][0];
  say(FAILED[what][1], true);
}

/** 영상 아래에 안내를 띄운다. retry면 "다시 시도" 버튼도 보여준다 */
export function say(text: string, retry = false) {
  document.querySelector('[data-message]')!.textContent = text;
  const button = document.querySelector<HTMLElement>('[data-act="retry"]')!;
  button.textContent = retry ? '다시 시도' : '';
  button.hidden = !retry;
}
