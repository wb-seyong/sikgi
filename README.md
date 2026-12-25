# 식기전에

밥은 이미 앞에 있는데 볼 영상을 못 골라 밥이 식고 있는 사람이, 첫술을 뜨기 전에 여는 서비스예요. 식사 시간(10분, 20분, 30분, 40분 이상)과 기분(아무거나, 웃긴 거, 먹방, 여행, 동물, 영화 리뷰, IT, 재테크)을 고르면 길이가 맞는 유튜브 영상을 하나만 골라줘요. 다 먹고 "잘 먹었습니다"를 누르면 한 끼가 몇 분 걸렸는지 알려주고, 카드로 친구에게 보낼 수 있어요.

- 주소: https://dddiwbsy.com/sikgi/ (GenRank.com 개발·영상 공모전 2027 출품작)
- 다음에 오면 지난 한 끼에 맞는 시간을 미리 골라둬요. 재는 규칙과 비교 숫자는 [docs/meal.md](docs/meal.md)에 있어요.
- 여러 AI가 추천한 채널에서만 고르고, AI 몇 곳이 추천했는지 보여줘요.
- 한 번 나온 영상은 다시 나오지 않아요. "이따 볼래요"로 하나를 담아두고, "지난번처럼"으로 바로 시작할 수 있어요. 기록은 브라우저에만 최근 500개까지 남고, 담아둔 영상은 30일이 지나면 지워요.
- 고르기도 귀찮으면 날마다 바뀌는 "오늘의 한 편"을 보면 돼요.

## 사용한 GenRank API 경로

기본 주소: `https://www.genrank.com/api/v2`

| 경로 | 쓰는 곳 |
|---|---|
| `GET /runs?language=ko` | 새로 완료된 주가 있는지 확인. 수집할 때마다 1번 |
| `GET /questions/{slug}/results?language=ko&week={주}` | 장르별 질문 7개의 답과 최근 4주 표(`cells_4w`). 새 주가 있을 때만 7번 |

호출하는 코드는 `collector/main.ts`의 `fetchGenrank`예요. 답변 원문은 저장하지 않고, 답에 나온 이름과 영상 길이 표기만 남겨요. 저장하는 것과 세는 법은 [docs/genrank.md](docs/genrank.md)에 있어요. 출처: [GenRank.com](https://www.genrank.com/)

## 실행 방법

Node.js 22.23.4 이상이 필요해요. 저장소 폴더의 `.env`에 `GENRANK_API_KEY=`와 `YOUTUBE_API_KEY=`를 넣어요. 키는 수집기에서만 읽어요.

```bash
npm install
npm run collect     # 데이터 받기. 유튜브 약 1,260단위(하루 한도 10,000)
npm run build       # dist/ 만들기
npm run preview     # http://localhost:4321/sikgi/
```

| 명령 | 하는 일 |
|---|---|
| `npm test` | 수집, 세기, 고르기, 배포 검사 테스트 |
| `npm run test:browser` | 빌드한 화면을 Chrome으로 확인 |
| `npm run check` | 타입 검사 |
| `npm run refilter` | 받아 둔 응답으로 다시 만들기. 네트워크를 쓰지 않아요 |
| `npm run dev` | 개발 서버 |

## 이번 주에 찾은 사실

2026년 12월 20일 주에 GenRank가 AI 6곳에 물은 답을 셌어요.

- **AI 6곳이 모두 꼽은 웃긴 채널은 28곳 중 0곳이에요.** 그래서 여러 AI의 답을 모아요.
- 답 42편 중 영상 길이를 "몇 분"이라고 적은 답은 5편이에요. 그래서 길이는 식기전에가 확인해요.

모두 꼽았다고 더 좋은 채널이라는 뜻은 아니에요.

## 문제가 생겼을 때 화면

느리거나 잘못됐을 때의 문구와 띄우는 함수는 [`src/scripts/problems.ts`](src/scripts/problems.ts)에 모았어요.

| 상황 | 화면 | 코드 |
|---|---|---|
| 5초 넘게 걸림 | `조금 오래 걸리고 있어요` | `problems.ts`의 `showWaiting` |
| 목록이나 플레이어를 15초 안에 못 받음 | 이유와 `다시 시도` 버튼 | `problems.ts`의 `showProblem` |
| 영상이 재생되지 않음 | 알리고 다른 영상으로 바꿔요. 연달아 3개면 멈춰요 | `app.ts`의 `onPlayerError` |
| 담아두거나 공유받은 영상이 목록에 없음 | 알리고 같은 조건으로 다시 골라요 | `app.ts`의 `choose` |
| 카드 이미지를 못 받음, 주소 복사 실패 | 이유와 할 일 | `app.ts`의 `saveCard`, `send` |
| 고를 영상이 부족한 칸 | 버튼을 막고 `영상이 적어요`나 `채널이 적어요` | `rules.ts`의 `closedReason` |
| 유튜브 목록이나 GenRank 확인이 48시간 넘게 밀림 | 언제 받은 목록과 답인지 각각 알려요 | `text.ts`의 `staleText`, `oldAnswersText` |
| 유튜브 데이터를 29일 동안 못 받음 | 목록을 지우고 기분 버튼을 막아요 | `text.ts`의 `EXPIRED` |

```ts
// src/scripts/problems.ts
export const SLOW_AFTER = 5_000; // 이만큼 기다리면 오래 걸린다고 알린다
export const WAIT_LIMIT = 15_000; // 이만큼 기다려도 안 오면 실패로 본다

  slowTimer = window.setTimeout(() => { wait.textContent = SLOW; }, SLOW_AFTER);

  say(FAILED[what][1], true);

  button.textContent = retry ? '다시 시도' : '';
// src/scripts/app.ts
  const res = await fetch(`${base}videos/${name}.json`, { signal: AbortSignal.timeout(WAIT_LIMIT) });
```

전체 문구는 [docs/problems.md](docs/problems.md)에 있어요.

## 화면 설계

밥상 앞에서 한 손으로 쓰는 화면이라 휴대폰을 먼저 만들었어요. 스타일은 모두 `src/styles/global.css`에 있어요.

| 정한 것 | 값 | 이유 | 코드 위치 |
|---|---|---|---|
| 바탕색 | `#ffc43d` | 계란밥의 노란색 | `--bg` |
| 글자색 | `#2e1709` | 바탕과 대비 10.6:1 | `--ink` |
| 강조색 | `#d42a17` | 주요 버튼, 시간과 길이 표시, 추천한 AI 수에만 써요 | `--accent` |
| 글꼴 | 제목 Do Hyeon, 본문 IBM Plex Sans KR | 간판 글씨 느낌, 작은 글씨도 읽힘 | `--title`, `body` |
| 주요 버튼 높이 | 60px, "잘 먹었습니다"는 64px | 한 손으로 누름 | `.main`, `.info > .main` |
| 누르는 곳 | 높이 44px 이상(문장 속 링크 제외) | 잘못 누르지 않게 | `tests/browser.ts` |
| 첫 화면 | 390×844에서 스크롤 없이 기분 버튼까지 | 밥이 식기 전에 고름 | `.pick-time`, `.mood` |
| 너비별 배치 | 600px부터 일부 두 칸, 900px부터 왼쪽 시간·오른쪽 기분 | 넓은 화면의 빈 곳을 줄임 | `@media` |

| 고르기 | 오늘의 한 편과 한 끼 시간 | 담아두기 확인창 |
|---|---|---|
| <img src="docs/screens/pick-390.png" width="240" alt="그릇 그림과 시간 버튼 4개, 기분 버튼 8개가 한 화면에 있는 휴대폰 화면"> | <img src="docs/screens/today-390.png" width="240" alt="오늘의 한 편, 물음표가 적힌 빈 그릇과 한 끼 이름 네 가지, 장르별 밥알이 이어지는 휴대폰 화면"> | <img src="docs/screens/swap-390.png" width="240" alt="담아둔 영상과 새 영상을 보여주고 바꿀지 묻는 창"> |

| 다 먹었을 때 | 저장하는 카드 |
|---|---|
| <img src="docs/screens/meal-390.png" width="240" alt="오늘 한 끼는 13분 걸렸어요, 빈 그릇과 카드 보내기 버튼이 있는 휴대폰 화면"> | <img src="docs/screens/card-13.png" width="240" alt="냠냠 한 끼, 13분, 너는 몇 분?이라고 적힌 세로 카드"> |

<img src="docs/screens/home-1280.png" width="720" alt="PC 첫 화면. 왼쪽에 그릇과 시간, 오른쪽에 기분 버튼이 있다">

캡처의 영상 제목과 채널은 예시예요. 유튜브 정보는 오래 보관하지 않아서 넣지 않았어요. 구역별 배치는 [docs/design.md](docs/design.md)에 있어요.

## 페이지별 제목·설명·공유 그림

페이지마다 다른 값을 `Base.astro`에 넘기고, 빌드할 때 `<head>`에 넣어요. 공유 그림(1200×630)은 `src/pages/og/[name].png.ts`에서 만들어요.

| 페이지 | 제목 | 공유 그림 | 실제 주소 |
|---|---|---|---|
| 첫 화면 | 식기전에 \| 밥 먹는 시간에 맞는 유튜브 영상 하나 | `default` | 맨 위에 있어요 |
| 장르 7개 | 밥 먹으면서 볼 {장르} \| 식기전에 | `genre-{장르}` | https://dddiwbsy.com/sikgi/genre/travel/ |
| 채널마다 | {채널}, 밥 먹으면서 볼 영상 하나 \| 식기전에 | `channel-{채널}` | https://dddiwbsy.com/sikgi/channel/psickuniv/ |
| 한 끼 61개 | 친구의 한 끼는 {분}, 나는 몇 분일까요? | `meal-{분}` | https://dddiwbsy.com/sikgi/meal/13/ |

```astro
// src/pages/genre/[slug].astro
<Base
  title={`밥 먹으면서 볼 ${g.title} | 식기전에`}
  description={`AI ${g.aiTotal}곳에 "${g.question}"라고 물어 추천받은 채널 ${g.channels.length}곳이에요. 밥 먹는 시간에 맞는 영상을 하나만 골라드려요.`}
  path={`genre/${g.slug}/`}
  og={`genre-${g.slug}`}
// src/layouts/Base.astro
const image = new URL(link(`og/${og}.png`), Astro.site).href;

    <meta property="og:image" content={image} />
```

## 매일 갱신

`npm run daily`가 수집하고, 새 폴더에 빌드하고, 검사를 통과하면 `site/current` 링크를 새 버전으로 바꿔요.

- 검사(`scripts/release.ts`의 `inspect`): 페이지와 그림이 모두 있는지, 첫 HTML의 숫자가 데이터와 같은지, 고장으로 읽힐 문구나 API 키가 없는지 봐요.
- 이전 버전은 `site/releases/`에 1개만 남겨요.
- 유튜브 데이터는 29일 동안 새로 받지 못하면 지워요. 이전 버전의 목록도 함께 지워요.

종료 코드: 0 정상, 1 수집이 일부 실패해 남은 데이터로 만듦, 2 빌드나 검사에 실패해 지금 버전 유지, 75 이미 돌고 있음.

## 구조

| 경로 | 내용 |
|---|---|
| `channels.json`, `genres.json` | 사람이 확인한 채널 표, 장르와 GenRank 질문, 오늘의 한 편에 쓰는 장르인지 |
| `collector/`, `scripts/` | 수집기, 매일 갱신과 배포 검사 |
| `src/lib/`, `src/scripts/` | 고르기 규칙, 브라우저 동작과 오류 안내 |
| `data/`, `site/` | 받은 데이터와 만든 버전. 저장소에 올리지 않아요 |

유튜브는 Data API v3의 `playlistItems.list`와 `videos.list`, 재생에는 IFrame Player API를 써요.

## AI 도구 사용 범위

- Claude: 시장조사, 기획안, 화면 시안과 문구 초안 작성, 개발 결과 검토
- Claude Code: 채널 조사 스크립트, 수집기, 화면, 테스트 코드와 문서 작성
- 사람: 주제와 방향 선택, 기획안과 디자인 검토 및 확정

사이트가 돌아가는 동안에는 AI를 부르지 않아요. 고르기는 정해진 규칙과 무작위로 해요.

글꼴 두 가지는 모두 SIL Open Font License예요.
