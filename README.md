# ESG-Lens

원청사 공급망 ESG 요구 대응을 위한 중소 제조기업 ESG 증빙 진단 서비스입니다.
원청으로부터 ESG 서면진단이나 자료 요청을 받는 자동차 부품 2차 협력사가, 회사에 이미 있는 활동과 증빙을 찾아 근거 있는 답을 준비하도록 돕습니다.

팀: 지구수호대 ESGood (참빛설계학기 2026-2학기)

## 무엇을 하나요

1. **증빙 진단**: 산업부의 공급망 대응 K-ESG 가이드라인(중소, 중견 협력사용) 기초 진단항목 25개를 쉬운 질문과 선택지로 묻고, 갖고 있는 서류를 체크받아 항목별 상태를 규칙으로 정합니다.
2. **진단 결과**: 충족률과 진행률, 항목별 필요한 증빙과 보강 과제, 담당자 확인할 일, 법 위반 위험 표시를 보여 줍니다.
3. **문안 검사**: 원청에 낼 ESG 답변이나 회사 소개 문구를 붙여넣으면 근거 없이 과장되거나 모호한 표현을 찾아 수정 방향을 안내합니다.

## 현재 구현 범위

### 1. 증빙 진단 (`frontend`)

- 진단 기준은 공급망 대응 K-ESG 기초 25개 항목입니다(환경 10, 사회 11, 지배구조 4). 항목별 질문, 선택지, 필수 증빙, 비적용 조건, 보강 과제는 팀의 판정 기준표 v1을 그대로 옮겼습니다(`frontend/src/data/criteria.ts`).
- 질문은 진단 도우미가 대화 형식으로 하나씩 묻고, 답은 선택지와 증빙 체크로만 받습니다. 자유 입력은 담당자 확인용 메모로만 저장하고 판정에는 쓰지 않습니다. 이렇게 정한 이유는 [진단 입력 방식 결정](docs/survey-method-decision.md)에 정리했습니다.
- 상태는 5종입니다: 확인됨, 부분확인, 미구축, 비적용, 확인필요. 판정은 규칙으로만 하고 AI는 쓰지 않습니다(`frontend/src/utils/judge.ts`).
  - 필수 증빙을 모두 체크하면 확인됨, 일부만 있으면 부분확인, 하나도 없으면 항목별로 정한 상태입니다.
  - ‘말로만 있어요’, ‘서명만 했어요’처럼 흔한 중간 상태는 고르면 바로 부분확인입니다.
  - ‘해당 없음’ 버튼은 두지 않습니다. 비적용은 설비, 물질, 작업을 묻는 확인 질문에서 모두 해당 없을 때만 정하고 사유를 남깁니다.
  - 대기와 소음(E-5-1), 용수와 폐수(E-6-1)는 하위 항목을 따로 판정해 합칩니다. E-3-3 온실가스 배출량은 따로 묻지 않고 E-3-2 에너지 사용량 답으로 판정합니다.
  - 주 52시간 초과, 임금명세서 미교부처럼 법 위반 가능성이 있는 답은 결과 화면에 위험으로 표시합니다. 상시 30인 이상이면 노사협의회 설치 의무도 함께 안내합니다.
- 진단 중에는 브라우저 한 화면 안에 대화, 선택지, 버튼, 진행 현황이 모두 보이고 대화 기록만 카드 안에서 스크롤됩니다.

### 2. 진단 결과와 응답 저장 (`frontend`, `backend`)

- 충족률 = 확인됨 ÷ (전체 − 비적용), 진행률 = (판정된 항목 − 확인필요) ÷ 전체로 계산합니다.
- 부분확인, 미구축 항목에는 필요한 증빙과 확인됨 기준을, 확인필요 항목에는 담당자 확인할 일을 모아 보여 줍니다.
- 응답은 브라우저에 임시저장되고, 답이 바뀌면 잠시 뒤 서버(`/api/survey-responses`)에도 저장됩니다. 로그인은 이번 범위에서 빼고, 추측하기 어려운 응답 id로 이어서 저장합니다. 서버가 꺼져 있어도 진단은 계속할 수 있습니다.
- 결과를 JSON으로 내보낼 수 있습니다.

### 3. 문안 검사 (`backend`, `frontend`)

2차 협력사는 지속가능경영보고서를 거의 내지 않으므로, 원청에 낼 답변과 ESG 소개 문구를 붙여넣는 방식을 기본으로 바꿨습니다. 보고서 PDF 업로드도 그대로 쓸 수 있습니다.

- 붙여넣은 문안은 한 줄을 한 문단으로 보고 문장 단위로 나눕니다. 결과에는 문단 번호를 표시합니다. PDF는 쪽 번호를 표시합니다.
- 분석은 백그라운드 작업으로 실행하고, 대기, 처리 중, 완료, 실패 상태와 단계별 기록을 남깁니다.
- 규칙 기반 1차 탐지(`rule-v0.1`): 절대적 표현, 과장 및 최상급 표현, 상쇄 의존 주장, 불분명한 장기 약속, 모호한 표현의 5가지 유형을 찾고, 같은 문장에 수치나 인증 근거가 있으면 위험도를 한 단계 낮춥니다.
- LLM 2차 검토(선택): 업스테이지 Solar Pro 4(`solar-pro4`)가 규칙이 찾은 문장을 문맥으로 다시 판단해 그린워싱 가능성 높음, 근거 보완 필요, 표현 적절 중 하나로 나누고, 수정 문안과 준비할 증빙을 제안합니다. OpenAI 호환 API에 JSON 스키마 구조화 출력으로 요청하며, 원문에 없는 수치는 `[수치]` 같은 빈칸으로 남깁니다. AI 검토가 꺼져 있거나 실패해도 규칙 기반 결과로 검사를 마칩니다.

### AI 검토 켜기

업스테이지 API 키가 있으면 자동으로 켜집니다. 가입하면 무료 크레딧 $10을 주고, 크레딧을 다 쓰면 자동 결제 없이 요청이 멈춥니다.

1. [업스테이지 콘솔](https://console.upstage.ai)에 가입하고 API 키를 발급합니다.
2. `backend/.env.example`을 같은 폴더에 `.env`로 복사하고 `UPSTAGE_API_KEY=` 뒤에 키를 붙여넣습니다. `.env`는 저장소에 올라가지 않습니다.
3. `backend` 폴더에서 `python scripts/check_llm.py`를 실행하면 예시 문장 두 개를 실제로 보내 연결을 확인합니다.
4. API 서버를 다시 켜면 문안 검사에 AI 검토 결과가 붙습니다.

추론을 끄고 temperature 0으로 둔 기본 설정에서 의심 문장 세 개를 검토하는 데 6~8초가 걸렸고, 같은 문장을 세 번 보내도 판정이 같았습니다. 추론을 medium으로 켜면 40초 안팎이 걸리고 같은 문장의 판정이 실행마다 바뀌었습니다(2026-11-11 측정).

터미널에서 `$env:UPSTAGE_API_KEY = "<발급받은 키>"`처럼 환경변수로 넣어도 되며, 이 값이 `.env`보다 먼저 쓰입니다.

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `UPSTAGE_API_KEY` | 없음 | 업스테이지 API 키 (`ESG_LENS_LLM_API_KEY`가 있으면 그 값을 먼저 씀) |
| `ESG_LENS_AI_REVIEW` | `auto` | `auto`(키가 있을 때만), `on`(항상 시도), `off`(끔) |
| `ESG_LENS_LLM_BASE_URL` | `https://api.upstage.ai/v1` | OpenAI 호환 API 주소 |
| `ESG_LENS_LLM_MODEL` | `solar-pro4` | 모델명. 더 싸게 쓰려면 `solar-mini4` |
| `ESG_LENS_LLM_REASONING_EFFORT` | 끔 | 추론 강도(`low`, `medium`, `high`). 켜면 느려지고 판정이 실행마다 달라질 수 있음 |
| `ESG_LENS_LLM_TEMPERATURE` | `0` | 응답 무작위성. 같은 문장에 같은 판정이 나오도록 0을 기본으로 둠. 빈 값이면 보내지 않음 |

### 4. 화면 디자인 (당근 SEED Design)

- 당근의 공개 디자인 시스템 [SEED Design](https://github.com/daangn/seed-design)(Apache-2.0)의 토큰과 React 컴포넌트를 사용합니다. 버튼, 칩, 선택 상자, 입력창, 배지, 안내 상자는 공식 스니펫(`frontend/src/seed-design/ui`)을 그대로 가져왔습니다.
- 브랜드 색만 당근 주황 대신 ESGOOD 초록(SEED green 팔레트)으로 바꿨습니다.

## 폴더 구조

```
ESG-Lens/
├─ backend/                 FastAPI 서버
│  ├─ app/models.py         기업, 문서(보고서 또는 붙여넣은 문안), 분석 작업, 탐지 문장, 진단 응답
│  ├─ app/routers/          기업 및 문서, 분석 작업, 진단 응답 API
│  ├─ app/services/         문장 나누기, 탐지 규칙, LLM 검토, 분석 실행, 진단 응답 집계
│  ├─ samples/              기능 검증용 가상 보고서 PDF
│  ├─ scripts/              샘플 보고서 생성 스크립트
│  └─ tests/                탐지 규칙, LLM 검토, 문안 검사, 진단 응답 API 테스트
├─ frontend/                React + Vite + TypeScript 웹 화면
│  ├─ src/data/criteria.ts  판정 기준표 v1 (공급망 대응 K-ESG 기초 25개)
│  ├─ src/utils/judge.ts    상태 판정 규칙
│  ├─ src/pages/            증빙 진단, 문안 검사 화면
│  ├─ src/components/       화면 구성 요소
│  ├─ src/seed-design/      SEED Design 공식 스니펫
│  ├─ src/api/              API 요청 모듈
│  └─ scripts/              실행 화면 캡처 및 흐름 점검 스크립트
├─ docs/survey-method-decision.md  진단 입력 방식 결정 이유
└─ docs/screenshots/        실행 화면 캡처
```

## 실행 방법

```bash
# API 서버 (http://localhost:8000, 문서는 /docs)
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --port 8000

# 테스트
pytest
```

```bash
# 웹 화면 (/api 요청은 8000번 포트로 전달)
cd frontend
npm install
npm run dev
```

예전 데이터베이스 파일을 그대로 써도 서버가 시작할 때 새로 필요한 표와 열을 추가합니다.

화면 캡처는 두 서버를 켠 상태에서 `npm run capture -- http://localhost:5173 http://localhost:8000` 으로 실행합니다. 설치된 Chrome을 사용합니다. 가상 협력사 응답 24개로 진단을 끝까지 진행하면서 화면의 판정이 기대 상태와 같은지도 함께 확인합니다.

## API

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| POST | `/api/companies` | 기업 등록 |
| GET | `/api/companies/{id}` | 기업 조회 |
| GET | `/api/companies/{id}/reports` | 기업별 검사 문서 이력 |
| POST | `/api/companies/{id}/text-submissions` | 문안 붙여넣기 (`title`, `text`) |
| POST | `/api/companies/{id}/reports` | 보고서 PDF 업로드 (multipart) |
| POST | `/api/reports/{id}/analysis-jobs` | 검사 요청 (202, 진행 중인 작업이 있으면 그 작업 반환) |
| GET | `/api/analysis-jobs/{id}` | 검사 진행 상태와 단계별 기록 |
| GET | `/api/analysis-jobs/{id}/findings` | 문장별 탐지 결과 (`severity`, `category`로 필터) |
| POST | `/api/survey-responses` | 진단 응답 저장 (충족률, 진행률을 서버에서 다시 계산) |
| GET | `/api/survey-responses/{id}` | 진단 응답 조회 |
| PUT | `/api/survey-responses/{id}` | 진단 응답 수정 |

오류는 `{"error": {"code": "...", "message": "..."}}` 형식으로 응답합니다.

## 실행 화면

| 증빙 진단 (증빙 체크와 보유 연수) | 증빙 진단 (추가 질문과 메모) |
| --- | --- |
| ![증빙 진단 환경](docs/screenshots/02-survey-environment.png) | ![증빙 진단 사회](docs/screenshots/03-survey-social.png) |

| 문안 붙여넣기 | 문안 검사 결과 |
| --- | --- |
| ![문안 붙여넣기](docs/screenshots/05-report-upload.png) | ![문안 검사 결과](docs/screenshots/06-analysis-result.png) |

진단 결과 전체 화면은 [04-summary.png](docs/screenshots/04-summary.png)에 있습니다.

## 다음 작업

- AI 증빙 검토: 첨부 서류를 문서 인식으로 읽고 판정 기준표의 확인됨 조건과 대조 (MVP 서류 5종: 전기 및 가스 고지서, 작업환경측정 결과보고서, 소방 점검표, 취업규칙, 윤리규범)
- 판정 규칙 검증: 가상 기업 테스트 시나리오 30개에서 기대 상태와 100% 일치
- 문안 검사 검증: 라벨을 단 테스트 문장 100개로 Solar Pro 4 위험 분류 일치율 70% 이상 확인
- 확인됨 항목의 원청 제출용 답변 문안 생성, 문안이 검토된 증빙 범위를 넘으면 경고
- 실무자 또는 대리 사용자 5명 사용성 테스트
