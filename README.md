# AI가 아는 우리 동네

> 강남구 치과 수백 곳 중 AI가 추천하는 곳은 몇 곳일까요?

**https://ai-dongne.0jin.app**

AI 6종(Claude, ChatGPT, Gemini, 네이버 AI 브리핑·AI 모드, 구글 AI 개요)이 “○○ 치과 추천해 줘” 같은 지역 질문에 답하며 이름을 댄 업소를, 행정안전부 인허가 데이터의 **실제 영업 중인 업소**와 겹쳐 봅니다. 그러면 두 데이터를 겹쳐야만 보이는 것들이 나옵니다.

- **AI 인지율**: 동네 업소 중 AI가 이름을 대는 곳의 비율
- **AI가 모르는 동네**: 동(洞)별로 AI가 한 곳도 말하지 않는 곳
- **AI가 아직 말하는 폐업 업소**: 인허가상 폐업했는데 AI 답변에 계속 나오는 곳
- **내 가게 찾기**: 사장님이 내 가게가 AI 답에 나오는지, 이 동네 AI는 어디서 정보를 가져가는지 확인

GenRank 개발·영상 공모전(개발 부문) 출품작입니다.

## 데이터

| 데이터 | 쓰는 곳 | 비고 |
| --- | --- | --- |
| [GenRank API v2](https://www.genrank.com/api/v2/docs.md) `/questions/results`, `/regions`, `/runs`, `/categories/{key}/citations` | AI가 이름 댄 업소, 인용 출처 | 출처: GenRank.com |
| 행정안전부 지방행정 인허가 데이터: 의원·휴게음식점·미용업 조회서비스 (공공데이터포털) | 실제 업소 수, 동, 좌표, 폐업 기록 | 전화번호는 저장하지 않음 |

GenRank 원본 응답은 약관(지수를 데이터베이스로 재배포 금지)에 따라 **이 저장소에 넣지 않습니다**. 빌드 때 받아 GitHub Actions 캐시에만 두고, 사이트에는 계산 결과(지역별 숫자, 업소 이름, 출처 도메인)만 싣습니다.

## 계산 방법

1. 지역×업종마다 최근 4주(`cells_4w`) AI 6종 중 한 번이라도 언급된 업소를 모읍니다.
2. GenRank 업소에는 주소가 없어서 같은 지역 안에서 이름으로 맞춥니다([`scripts/lib/normalize.mjs`](scripts/lib/normalize.mjs)). 띄어쓰기·괄호·업종 꼬리말(치과의원, 한의원, 카페, 헤어 등)과 지점명을 정리해 같으면 확정, Jaro-Winkler 0.92 이상이고 후보가 하나면 추정입니다.
3. 같은 이름이 여러 곳(체인)이면 어느 매장인지 알 수 없어 숫자에서 빼고 따로 보여 줍니다.
4. AI 인지율 = 짝이 맞은 업소 ÷ 그 지역 영업 중인 업소.

GenRank 지역 67개를 행정구역(인허가 개방자치단체코드)으로 바꾼 표는 [`data/region-map.json`](data/region-map.json)에 있습니다. 일산·분당·동탄·서면·송도·상무·둔산처럼 생활권 단위인 지역을 어떻게 셌는지도 적어 두었습니다. 다른 프로젝트에서 그대로 가져다 써도 됩니다.

## 구조

```
scripts/
  fetch-genrank.mjs   GenRank 최신 측정 주 결과 받기 (빌드 때, 키 필요)
  sync-public.mjs     인허가 데이터 지역별 동기화 (매일, 호출 한도 안에서 이어 받기)
  build-data.mjs      매칭과 계산 → src/generated/
  discover.mjs        키 등록 후 API 응답 모양 점검
  make-sample.mjs     키 없이 화면 개발용 가짜 데이터
src/pages/            Astro 정적 페이지 (홈, 업종, 지역×업종, 업소, 질문, 방법)
.github/workflows/    빌드·배포(매주 월 04:00 KST), 공공데이터 동기화(매일)
```

모든 페이지는 빌드 때 HTML로 구워집니다. 브라우저는 API를 부르지 않으므로 키가 노출될 일이 없습니다.

## 직접 실행

```bash
npm ci
npm run sample        # 가짜 데이터 만들기 (키 없이)
npm run build:data
npm run dev
```

실제 데이터로 돌리려면 `GENRANK_API_KEY`, `DATA_GO_KR_KEY` 환경 변수를 넣고 `npm run sync:public && npm run fetch:genrank && npm run build:data && npm run build` 순서로 실행합니다.

## 갱신 주기

GenRank는 매주 측정합니다. 개발 트랙 API 한도는 일요일(KST)에 기본 한도로 내려가서, 측정이 끝난 뒤인 **월요일 04:00 KST**에 다시 빌드합니다. 한 번 빌드에 GenRank 호출은 약 400회(질문 수 + 출처 6회)입니다.

## 한계

- 이름만으로 맞추므로 틀리게 맞추거나 놓치는 곳이 있습니다. 애매하면 버립니다.
- AI가 이름을 댄다는 것은 품질이나 인기를 뜻하지 않습니다.
- 이 비율은 이 사이트의 계산이며 GenRank.com의 공식 지표가 아닙니다.

## 라이선스

코드 MIT. 데이터는 각 출처의 이용 조건을 따릅니다. 출처: GenRank.com, 행정안전부.
