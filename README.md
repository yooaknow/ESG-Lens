# ESG-Lens

ESG 공시 의무화 대응을 위한 AI 기반 그린워싱 탐지 및 보고서 신뢰도 분석 시스템입니다.
중소기업이 ESG 보고서를 내기 전에 스스로 진단하고, 근거 없는 과장 표현을 미리 점검할 수 있도록 돕는 웹 서비스를 목표로 합니다.

팀: 지구수호대 ESGood (참빛설계학기 2026-2학기)

## 현재 구현 범위

### 1. 보고서 업로드부터 결과 조회까지 (`backend`, `frontend`)

기업 등록 → 보고서 업로드 → 분석 요청 → 진행 상태 확인 → 문장별 결과 조회의 핵심 흐름이 실제로 동작합니다.

- FastAPI, SQLAlchemy, SQLite 기반 API 서버
- PDF 형식 검사(확장자와 파일 시그니처), 용량 제한(20MB), 손상 및 암호화 PDF 차단
- 분석은 백그라운드 작업으로 실행하고, 대기, 처리 중, 완료, 실패 상태와 단계별 기록(JOB_EVENT)을 남깁니다.
- 같은 보고서를 다시 분석하면 새 작업으로 저장되어 이전 결과가 지워지지 않습니다.
- 텍스트가 없는 스캔 PDF는 실패 사유(NO_TEXT)와 함께 안내합니다.
- 규칙 기반 1차 탐지(`rule-v0.1`): 절대적 표현, 과장 및 최상급 표현, 상쇄 의존 주장, 불분명한 장기 약속, 모호한 표현의 5가지 유형을 찾고, 같은 문장에 수치나 인증 근거가 있으면 위험도를 한 단계 낮춥니다. 유형마다 수정 방향을 함께 안내합니다.
- Claude 2차 검토(선택): 규칙이 찾은 문장을 Claude(`claude-opus-5-5`)가 문맥을 보고 다시 판단해 그린워싱 가능성 높음, 근거 보완 필요, 표현 적절 중 하나로 분류하고, 원문에 없는 수치는 `[수치]` 같은 빈칸으로 남긴 수정 문안과 준비할 자료를 제안합니다. 구조화 출력(JSON 스키마)으로 받고, 안전 분류기 거절에 대비해 서버 측 대체 모델(fallbacks)을 켭니다. AI 검토가 꺼져 있거나 실패해도 규칙 기반 결과로 분석을 마칩니다.
- 결과 화면에서 위험도와 ESG 영역별로 거르고, 문장 속 의심 표현을 강조해 판단 이유, 수정 방향, AI 검토 결과와 함께 보여 줍니다.

### AI 검토 켜기

API 서버를 실행하는 터미널에 Anthropic API 키를 환경변수로 넣으면 자동으로 켜집니다. 키는 코드나 저장소에 넣지 마세요.

```bash
# PowerShell
$env:ANTHROPIC_API_KEY = "<발급받은 키>"
uvicorn app.main:app --port 8000
```

`ESG_LENS_AI_REVIEW` 값으로 동작을 바꿀 수 있습니다. `auto`(기본, 인증 정보가 있을 때만), `on`(항상 시도), `off`(끔)

### 2. 화면 디자인 (당근 SEED Design)

- 당근의 공개 디자인 시스템 [SEED Design](https://github.com/daangn/seed-design)(Apache-2.0)의 토큰과 React 컴포넌트를 사용합니다. 버튼, 칩, 선택 상자, 입력창, 배지, 안내 상자는 공식 스니펫(`frontend/src/seed-design/ui`)을 그대로 가져왔습니다.
- 브랜드 색만 당근 주황 대신 ESGOOD 초록(SEED green 팔레트)으로 바꿨습니다.

### 3. K-ESG 기반 선택지형 대화 진단 (`frontend`)

- 질문은 진단 도우미가 대화 형식으로 하나씩 묻고, 답은 아래 '답변 선택'의 선택지를 눌러서만 고릅니다. 자유 입력창은 두지 않습니다.
- 고른 답 아래에 미리 정해 둔 대응 수준이 바로 표시되고, 지난 답은 대화 기록에서 '답 바꾸기'로 다시 고를 수 있습니다.
- 진단 중에는 페이지가 스크롤되지 않고 브라우저 한 화면 안에 대화, 선택지, 버튼, 진행 현황이 모두 보입니다. 대화 기록만 카드 안에서 스크롤됩니다.
- 자유 입력 대화형과 선택지 방식을 비교해 이 방식으로 정한 이유는 [진단 입력 방식 결정](docs/survey-method-decision.md)에 정리했습니다.
- 업종, 상장 여부, 상시 근로자 수, 대기업 협력사 여부에 따라 문항이 달라집니다.
- 문항마다 K-ESG 진단항목을 연결하고, 선택지별 대응 수준(준비됨, 보완 필요, 미대응, 확인 필요)을 정해 두었습니다.
- 응답은 브라우저에 임시저장되고, 응답 요약 화면에서 JSON으로 내보낼 수 있습니다.
- 설문에서 고른 기업 기본정보는 보고서 분석 시 기업 등록 정보로 함께 쓰입니다.

## 폴더 구조

```
ESG-Lens/
├─ backend/                 FastAPI 서버
│  ├─ app/models.py         기업, 보고서, 분석 작업, 탐지 문장, 작업 기록
│  ├─ app/routers/          기업 및 보고서, 분석 작업 API
│  ├─ app/services/         PDF 문장 추출, 탐지 규칙, Claude 검토, 분석 실행
│  ├─ samples/              기능 검증용 가상 보고서 PDF
│  ├─ scripts/              샘플 보고서 생성 스크립트
│  └─ tests/                탐지 규칙, AI 검토, API 흐름 테스트
├─ frontend/                React + Vite + TypeScript 웹 화면
│  ├─ src/pages/            진단 설문, 보고서 분석 화면
│  ├─ src/components/       화면 구성 요소
│  ├─ src/seed-design/      SEED Design 공식 스니펫
│  ├─ src/api/              API 요청 모듈
│  └─ scripts/              실행 화면 캡처 스크립트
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

화면 캡처는 두 서버를 켠 상태에서 `npm run capture -- http://localhost:5173 http://localhost:8000` 으로 실행합니다. 설치된 Chrome을 사용합니다.

## API

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| POST | `/api/companies` | 기업 등록 |
| GET | `/api/companies/{id}` | 기업 조회 |
| GET | `/api/companies/{id}/reports` | 기업별 보고서 이력 |
| POST | `/api/companies/{id}/reports` | 보고서 업로드 (multipart) |
| POST | `/api/reports/{id}/analysis-jobs` | 분석 요청 (202, 진행 중인 작업이 있으면 그 작업 반환) |
| GET | `/api/analysis-jobs/{id}` | 분석 진행 상태와 단계별 기록 |
| GET | `/api/analysis-jobs/{id}/findings` | 문장별 탐지 결과 (`severity`, `category`로 필터) |

오류는 `{"error": {"code": "...", "message": "..."}}` 형식으로 응답합니다.

## 실행 화면

| 보고서 업로드 | 분석 결과 |
| --- | --- |
| ![보고서 업로드](docs/screenshots/05-report-upload.png) | ![분석 결과](docs/screenshots/06-analysis-result.png) |

| API 문서 | 대화형 진단 설문 |
| --- | --- |
| ![API 문서](docs/screenshots/07-api-docs.png) | ![대화형 진단 설문](docs/screenshots/02-survey-environment.png) |

## 다음 작업

- 탐지 문장을 기업 공시(DART), 뉴스, 공정위 제재 이력과 교차 검증하는 단계 연결
- 규칙 기반 탐지와 Claude 검토 결과를 전문 평가기관 결과와 비교해 정확도 측정
- 실제 기업 보고서로 탐지 결과를 점검하고 규칙 보완
- 로그인과 기업 소유권 확인, 설문 응답 저장 API
