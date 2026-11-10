// 대화형 진단 설문과 보고서 분석 화면을 실제로 조작하면서 단계별 화면을 캡처한다.
// 사용법: 프론트엔드 개발 서버와 API 서버를 켠 뒤 `npm run capture -- [화면 주소] [API 주소]`
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const BASE_URL = process.argv[2] ?? 'http://localhost:5190';
const API_URL = process.argv[3] ?? 'http://localhost:8000';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT_DIR = resolve(ROOT, 'docs/screenshots');
const SAMPLE_PDF = resolve(ROOT, 'backend/samples/sample_esg_report_2025.pdf');

const file = (name, type) => ({ name, mimeType: type, buffer: Buffer.from('sample') });

/** 문항 id 순서대로 고를 선택지와 후속 입력값 */
const SCENARIO = [
  { label: '목표와 이행 계획을 문서로 수립함', file: file('환경경영방침_2026.pdf', 'application/pdf') },
  {
    label: '내부에서 측정하고 기록만 함',
    numbers: { amount: '1240' },
    file: file('2025_온실가스_배출량_산정자료.xlsx', 'application/vnd.ms-excel'),
    shot: '02-survey-environment.png',
  },
  { label: '고지서로 사용량만 확인함' },
  { label: '배출량과 재활용량을 모두 기록함', numbers: { ratio: '62' } },
  { label: '위반 이력 없음' },
  { label: '담당자 지정, 정기 점검, 교육을 모두 운영함', file: file('2026_안전보건_점검표.pdf', 'application/pdf') },
  { label: '건수만 집계함', numbers: { count: '1' } },
  { label: '필요할 때만 실시함' },
  {
    label: '요청받은 자료만 제출함',
    note: '2026년 상반기 원청사 ESG 자가진단 설문에 응답했고, 평가 결과는 아직 받지 못했습니다.',
    shot: '03-survey-supply-chain.png',
  },
  { label: '잘 모르겠음' },
  { label: '규범만 있고 운영 기록은 없음' },
  { label: '없음' },
];

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, locale: 'ko-KR' });

await mkdir(OUT_DIR, { recursive: true });
const shoot = async (name, fullPage = true) => {
  // 대화형 진단 화면은 대화 기록이 맨 아래(지금 질문)까지 내려간 뒤에 찍는다.
  await page.waitForFunction(() => {
    const log = document.querySelector('.chat');
    return !log || log.scrollTop + log.clientHeight >= log.scrollHeight - 2;
  });
  // 입력칸으로 스크롤이 내려간 상태에서 전체 화면을 찍으면 고정 헤더가 밀리므로 맨 위로 올린다.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(0, 0); // 마지막으로 누른 요소의 마우스 올림 효과가 찍히지 않게 한다.
  await page.waitForTimeout(400); // 진행 막대 같은 전환 효과가 끝난 뒤 찍는다.
  await page.screenshot({ path: resolve(OUT_DIR, name), fullPage });
};

await page.goto(BASE_URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.evaluate(() => document.fonts.ready);

for (const label of ['제조업', '비상장', '50~299인', '협력사임']) {
  await page.getByText(label, { exact: true }).click();
}
await shoot('01-company-info.png');
await page.getByRole('button', { name: /진단 문항 시작/ }).click();

for (const step of SCENARIO) {
  // 답은 대화 아래 '답변 선택'의 선택지로만 고른다. 고른 답은 대화 기록에도 같은 글자로 쌓이므로 선택지 영역 안에서 찾는다.
  await page.locator('.reply-chips').getByText(step.label, { exact: true }).click();
  for (const [key, value] of Object.entries(step.numbers ?? {})) {
    await page.locator(`input[id^="fu-"][id$="-${key}"]:visible`).fill(value);
  }
  // 고른 답에 딸린 증빙 첨부 칸에 파일을 넣는다.
  if (step.file) await page.locator('.composer-extra input[type=file]').setInputFiles(step.file);
  if (step.note) {
    await page.getByRole('button', { name: /추가 설명 남기기/ }).click();
    await page.locator('.note__input').fill(step.note);
  }
  if (step.shot) await shoot(step.shot);
  await page.getByRole('button', { name: /다음 질문|응답 요약 보기/ }).click();
}

await page.waitForSelector('#summary-title');
await shoot('04-summary.png');

// 보고서 업로드부터 분석 결과 조회까지 (설문에서 고른 기업 기본정보가 기업 등록에 함께 쓰인다)
await page.evaluate(() => {
  localStorage.removeItem('esg-lens:company');
  localStorage.removeItem('esg-lens:last-job');
});
await page.goto(`${BASE_URL}/#/report`);
await page.getByLabel('기업명').fill('그린스텝테크');
await page.getByLabel('보고서 연도').selectOption('2025');
await page.locator('input[type=file]').setInputFiles(SAMPLE_PDF);
await page.getByLabel('보고서 제목').fill('그린스텝테크 2025 지속가능경영보고서');
await shoot('05-report-upload.png');

await page.getByRole('button', { name: /분석 요청/ }).click();
await page.waitForSelector('#result-title', { timeout: 30_000 });
await shoot('06-analysis-result.png', false);
await shoot('06-analysis-result-full.png');

// API 서버가 제공하는 문서 화면
await page.goto(`${API_URL}/docs`);
await page.waitForSelector('.opblock', { timeout: 30_000 });
await shoot('07-api-docs.png', false);

await browser.close();
console.log(`캡처 완료: ${OUT_DIR}`);
