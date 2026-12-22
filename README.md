# 식기전에

밥 먹는 시간에 맞는 유튜브 영상을 하나만 골라주는 사이트예요. 볼 영상을 고르다 밥이 식는 문제를 풀려고 만들었어요. GenRank.com 개발·영상 공모전 2027 출품작이에요.

- 식사 시간(10분, 20분, 30분, 40분 이상)과 기분(아무거나, 웃긴 거, 먹방, 여행, 동물, 영화 리뷰, IT, 재테크)을 고르면 바로 영상 하나가 나와요.
- 여러 AI가 추천한 채널에서만 고르고, 몇 곳이 추천했는지 근거를 보여줘요.
- 한 번 나온 영상은 다시 나오지 않아요. 기록은 브라우저에만 최근 500개까지 남아요.

배포 주소는 `https://dddiwbsy.com/sikgi/`로 정했고 모든 경로가 `/sikgi/` 아래에서 동작해요.

## 실행 방법

Node.js 22.18 이상이 필요해요.

```bash
npm install
```

저장소 폴더에 `.env`를 만들고 키 두 개를 넣어요. 키는 수집기에서만 읽어요.

```
GENRANK_API_KEY=
YOUTUBE_API_KEY=
```

```bash
npm run collect     # 데이터 받기. 유튜브 약 1,260단위(하루 한도 10,000)
npm run build       # dist/ 만들기
npm run preview     # http://localhost:4321/sikgi/
```

| 명령 | 하는 일 |
|---|---|
| `npm run refilter` | 받아 둔 응답으로 영상 목록만 다시 만들기. 네트워크를 쓰지 않아요 |
| `npm run dev` | 개발 서버 |
| `npm test` | 거르기, 시간 구분, AI 수, 고르기, 안 겹치기 테스트 |
| `npm run test:browser` | 빌드한 화면을 Chrome으로 확인. Chrome이 설치되어 있어야 해요 |
| `npm run check` | 타입 검사 |

매일 `npm run collect && npm run build`를 돌려요. 수집에 실패하면 종료 코드가 1이고 이전 데이터가 그대로 남아요. 유튜브 데이터는 30일이 되면 지워요. 이때도 빌드하면 안내 화면이 나와요.

## 구조

| 경로 | 내용 |
|---|---|
| `channels.json` | 사람이 확인한 채널 표. GenRank 이름과 유튜브 채널 ID를 연결해요 |
| `genres.json` | 장르와 GenRank 질문 |
| `collector/` | 수집기 |
| `src/lib/` | 시간 구분, 고르기, 기록. 수집기와 화면이 함께 써요 |
| `src/scripts/` | 브라우저 동작과 유튜브 플레이어 |
| `data/` | 받은 데이터. 저장소에 올리지 않아요 |

## 사용한 GenRank API 경로

기본 주소는 `https://www.genrank.com/api/v2`예요.

| 경로 | 쓰는 곳 |
|---|---|
| `GET /runs?language=ko` | 새로 완료된 주가 있는지 확인. 수집할 때마다 1번 |
| `GET /questions/{slug}/results?language=ko&week={주}` | 질문 7개의 최근 4주 결과(`cells_4w`). 새 주가 있을 때만 7번 |

추천한 AI 수는 최근 4주에 그 채널을 한 번이라도 언급한 AI를 세요. 가장 최근 주에 실제로 측정된 AI만 세고, 분모도 그 수예요. 이름이 여러 개인 채널은 유튜브 채널 ID로 묶어요. 답변 원문은 저장하거나 보여주지 않아요. 추천한 AI 수는 품질 순위가 아니에요.

출처: [GenRank.com](https://www.genrank.com/)

유튜브는 Data API v3의 `playlistItems.list`와 `videos.list`, 재생에는 IFrame Player API를 써요.

## AI 도구 사용 범위

- Claude: 시장조사, 기획안, 화면 시안과 문구 초안 작성, 개발 결과 검토
- Claude Code: 채널 조사 스크립트, 수집기, 화면, 테스트 코드와 문서 작성
- 사람: 주제와 방향 선택, 기획안과 디자인 검토 및 확정

사이트가 돌아가는 동안에는 AI를 부르지 않아요. 고르기는 정해진 규칙과 무작위로 해요.

## 글꼴

Do Hyeon과 IBM Plex Sans KR을 써요. 둘 다 SIL Open Font License예요.
