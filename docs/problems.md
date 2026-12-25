# 문제가 생겼을 때 화면과 코드 위치

느리거나 잘못됐을 때의 문구, 기다리는 시간(`SLOW_AFTER` 5초, `WAIT_LIMIT` 15초), 안내를 띄우는 함수는 `src/scripts/problems.ts`에 모여 있어요. 언제 띄울지는 `src/scripts/app.ts`가 정해요.

| 상황 | 화면에 나오는 것 | 코드 위치 |
|---|---|---|
| 고를 영상이 부족한 시간·기분 칸 | 버튼을 누를 수 없고 이유가 함께 보여요. 영상이 20개보다 적으면 `영상이 적어요`, 채널이 5곳보다 적으면 `채널이 적어요`라고 나와요 | `src/lib/rules.ts`의 `closedReason`, `src/scripts/app.ts`의 `drawControls` |
| 영상 목록이나 플레이어가 5초 넘게 걸릴 때 | 플레이어 자리의 `고르는 중이에요`가 `조금 오래 걸리고 있어요`로 바뀌어요. 목록과 플레이어를 따로 재고, 다른 영상을 고르거나 다시 시도하면 처음부터 다시 재요. 받거나 다른 화면으로 가면 사라져요 | `src/scripts/problems.ts`의 `showWaiting`, `stopWaiting` |
| 영상 목록을 받지 못했거나 15초 안에 응답이 없을 때 | `영상을 고르지 못했어요`, `영상 목록을 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.`와 `다시 시도` 버튼이 나와요 | `src/scripts/problems.ts`의 `showProblem`, `src/scripts/app.ts`의 `load`, `choose` |
| 유튜브 플레이어를 불러오지 못했거나 15초 안에 응답이 없을 때 | `플레이어를 불러오지 못했어요`, `유튜브 플레이어를 불러오지 못했어요. 다시 시도하거나 유튜브에서 열어주세요.`와 `다시 시도` 버튼이 나와요. `유튜브에서 열기` 링크도 그대로 쓸 수 있어요 | `src/scripts/problems.ts`의 `showProblem`, `src/scripts/player.ts`의 `loadApi`, `src/scripts/app.ts`의 `play` |
| 고른 영상이 재생되지 않을 때 | `이 영상은 여기서 못 틀어요. 다른 걸로 바꿀게요.`가 나오고, 2.5초 뒤 같은 조건으로 다시 골라 `다른 영상으로 바꿨어요.`라고 알려요 | `src/scripts/problems.ts`의 `CANNOT_PLAY`, `SWITCHED`, `src/scripts/app.ts`의 `onPlayerError` |
| 연달아 3개가 재생되지 않을 때 | 자동으로 바꾸는 것을 멈추고 `영상 3개를 이어서 틀지 못해서 멈췄어요. 잠시 뒤에 "다른 거"를 눌러주세요.`가 나와요 | `src/scripts/problems.ts`의 `STOPPED`, `src/scripts/app.ts`의 `onPlayerError` |
| 담아둔 영상이나 공유받은 영상이 지금 목록에 없을 때 | 같은 조건으로 다른 영상을 고르고 `담아둔 영상이 지금 목록에 없어서, 같은 조건으로 다른 영상을 골랐어요.`라고 알려요. 그 시간·기분 칸을 고를 수 없으면 첫 화면에 `담아둔 영상이 지금 목록에 없어요. 시간과 기분을 골라주세요.`가 나와요. 공유받은 영상이면 `담아둔` 대신 `보내준`이라고 나와요 | `src/scripts/problems.ts`의 `goneSwitched`, `gone`, `src/scripts/app.ts`의 `choose`, `openLater`, 맨 아래 주소 처리 |
| 한 끼 카드 이미지를 받지 못했거나 15초 안에 응답이 없을 때 | `카드 이미지를 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.`가 버튼 아래에 나와요 | `src/scripts/problems.ts`의 `CARD_FAILED`, `src/scripts/app.ts`의 `getCard`, `saveCard` |
| 공유 창이 없고 주소 복사도 막혔을 때 | `주소를 복사하지 못했어요. 이 주소를 직접 복사해 주세요:` 뒤에 주소가 나와요 | `src/scripts/problems.ts`의 `copyFailed`, `src/scripts/app.ts`의 `send` |
| 유튜브 API 수집이 실패해 목록이 오래됐을 때 | 이전에 받은 목록으로 계속 고를 수 있어요. 평소에는 `영상 목록은 12월 23일에 받았어요.`처럼 받은 날짜를 보여주고, 48시간이 넘으면 `새 목록을 받지 못해서 12월 20일 목록으로 골라드려요.`로 바꿔요. 오늘의 한 편과 영상 화면의 출처 아래에 나와요 | `src/lib/text.ts`의 `listText`, `staleText`, `src/scripts/app.ts`의 `drawControls` |
| GenRank 확인이 실패했을 때 | 이전에 받은 답을 그대로 쓰고, 화면에는 그 답을 측정한 주가 나와요. 마지막으로 확인에 성공한 지 48시간이 넘으면 첫 화면의 사실 구역과 영상 화면의 추천 근거 아래에 `GenRank.com의 새 답을 확인하지 못해서 12월 20일 주 답으로 보여드려요.`가 나와요. 새로 완료된 주가 없는 것은 실패가 아니라서 알리지 않아요 | `collector/main.ts`의 `checkedAt`, `src/lib/text.ts`의 `oldAnswersText`, `src/scripts/app.ts`의 `drawControls` |
| 유튜브 데이터를 29일 동안 새로 받지 못했을 때 | 영상 목록을 지우고 기분 버튼을 모두 막아요. `영상 목록을 한동안 새로 받지 못해서 지금은 골라드릴 수 없어요. 나중에 다시 와주세요.`가 나와요. 서버에서 목록만 지워졌으면 고르려고 누를 때, 매일 갱신 자체가 멈췄으면 30일째부터 브라우저가 같은 안내를 보여줘요 | `collector/main.ts`의 `purge`, `src/lib/text.ts`의 `EXPIRED`, `scripts/release.ts`의 `expire`, `src/scripts/app.ts`의 `expired`, `choose` |

- GenRank와 유튜브 모두 연결 실패와 429, 503 응답은 최대 3번 다시 시도해요(`collector/http.ts`의 `getJson`). 그래도 안 되면 갱신 기록과 종료 코드 1로 남겨요(`collector/main.ts`의 `step`, `scripts/daily.ts`).
- 5초 안내, 48시간 안내, 만료 안내는 브라우저가 그때 넣어요. 정상일 때 첫 HTML에 있으면 배포 전 검사에서 막아요(`scripts/release.ts`의 `BROKEN`).
