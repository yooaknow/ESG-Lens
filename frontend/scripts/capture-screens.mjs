// 증빙 진단(공급망 대응 K-ESG 기초 25개)과 문안 검사 화면을 실제로 조작하면서 단계별 화면을 캡처한다.
// 진단 결과의 상태 개수와 서버 저장까지 확인하므로 흐름 점검용으로도 쓴다.
// 사용법: 프론트엔드 개발 서버와 API 서버를 켠 뒤 `npm run capture -- [화면 주소] [API 주소]`
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const BASE_URL = process.argv[2] ?? 'http://localhost:5190';
const API_URL = process.argv[3] ?? 'http://localhost:8000';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT_DIR = resolve(ROOT, 'docs/screenshots');

/**
 * 가상의 자동차 부품 2차 협력사(상시 30~49인) 응답. 묻는 문항 24개 순서대로 적는다.
 * expect는 판정 기준표 규칙으로 나와야 하는 상태다.
 */
const SCENARIO = [
  { id: 'E-1-3', choice: '말로만 있어요', expect: '부분확인' },
  { id: 'E-1-4', choice: '없어요', facts: ['모두 없어요'], expect: '비적용' },
  { id: 'E-2-2', choice: '금액만 있어요', expect: '부분확인' },
  {
    id: 'E-3-2',
    choice: '기록해요',
    checks: ['작년 12개월분', '같은 기간 생산량'],
    numbers: { years: '3' },
    expect: '확인됨',
    shot: '02-survey-environment.png',
  },
  { id: 'E-4-1', choice: '있어요', checks: ['시험성적서'], expect: '부분확인' },
  { id: 'E-4-2', choice: '써요', checks: ['화학물질 관리대장', 'MSDS'], expect: '확인됨' },
  { id: 'E-4-3', choice: '있어요', checks: ['위탁처리 계약서'], expect: '부분확인' },
  { id: 'E-5-1', choice: '대기 배출시설은 없어요', checks: ['작업환경측정 결과(소음)'], expect: '확인됨' },
  { id: 'E-6-1', choice: '공정 폐수는 없어요', checks: ['수도요금 고지서'], expect: '부분확인' },
  { id: 'S-1-3', choice: '둘 다 없어요', expect: '미구축' },
  { id: 'S-2-2', choice: '모두 써요', checks: ['전 직원 근로계약서', '강제근로 금지', '원본을 회사가'], expect: '확인됨' },
  { id: 'S-2-3', choice: '신분증으로 확인해요', checks: ['근로자명부'], expect: '부분확인' },
  {
    id: 'S-2-4',
    choice: '기록해요',
    extra: '없어요',
    checks: ['근태 기록', '근로시간이 정해진'],
    note: '생산 성수기(3~4월)에는 연장근로 동의서를 따로 받고 있습니다.',
    expect: '확인됨',
    shot: '03-survey-social.png',
  },
  { id: 'S-2-5', choice: '명세서를 줘요', checks: ['임금대장', '산출 내역'], expect: '확인됨' },
  { id: 'S-4-3', choice: '있어요', checks: ['일부 설비만'], expect: '부분확인' },
  { id: 'S-5-1', choice: '측정을 받아요', checks: ['결과보고서'], expect: '확인됨' },
  { id: 'S-5-2', choice: '일부 설비만 있어요', expect: '부분확인' },
  {
    id: 'S-5-4',
    choice: '없었어요',
    checks: ['무재해 확인 자료', '연평균 근로자 수 자료'],
    numbers: { injured: '0', workers: '42' },
    expect: '확인됨',
  },
  { id: 'S-6-1', choice: '훈련만 해요', expect: '부분확인' },
  { id: 'S-6-2', choice: '받아요', checks: ['완공검사필증', '자체점검 결과보고서'], expect: '확인됨' },
  { id: 'G-1-1', choice: '원청사 규범에 서명만 했어요', expect: '부분확인' },
  { id: 'G-1-2', choice: '없어요', expect: '미구축' },
  { id: 'G-1-3', choice: '잘 모르겠어요', expect: '확인필요' },
  { id: 'G-1-4', choice: '건의함만 있어요', expect: '부분확인' },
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

await page.locator('#profile-name').fill('그린스텝테크');
for (const label of ['자동차 부품 제조', '30~49인', '비상장', '국내 완성차 계열']) {
  await page.getByText(label, { exact: true }).click();
}
await shoot('01-company-info.png');
await page.getByRole('button', { name: /진단 문항 시작/ }).click();

const mismatches = [];
for (const step of SCENARIO) {
  // 1차 답은 '답변 선택'의 선택지에서, 확인 질문과 증빙은 그 아래 칸에서 고른다.
  await page.locator('[aria-labelledby="reply-label"]').getByText(step.choice, { exact: true }).click();
  for (const fact of step.facts ?? []) {
    await page.locator('.composer-extra').getByText(fact, { exact: true }).click();
  }
  if (step.extra) {
    await page.locator('[aria-labelledby^="extra-"]').getByText(step.extra, { exact: true }).click();
  }
  for (const check of step.checks ?? []) {
    await page.locator('.composer-extra label', { hasText: check }).first().click();
  }
  for (const [key, value] of Object.entries(step.numbers ?? {})) {
    await page.locator(`#num-${step.id}-${key}`).fill(value);
  }
  if (step.note) {
    await page.getByRole('button', { name: /추가 설명 남기기/ }).click();
    await page.locator('.note__input').fill(step.note);
  }
  const verdict = await page.locator('.chat-row--user .chat-meta').last().innerText();
  if (!verdict.includes(step.expect)) mismatches.push(`${step.id}: 기대 ${step.expect}, 화면 ${verdict.trim()}`);
  if (step.shot) await shoot(step.shot);
  await page.getByRole('button', { name: /다음 질문|진단 결과 보기/ }).click();
}

await page.waitForSelector('#summary-title');
// 서버 자동 저장이 끝나 응답 번호가 보일 때까지 기다린다.
await page.waitForSelector('.sync-note:has-text("응답 번호")', { timeout: 10_000 });
await shoot('04-summary.png');
const kpi = await page.locator('.kpi-row').innerText();
console.log(`진단 결과: ${kpi.replace(/\s+/g, ' ')}`);
if (mismatches.length) console.log(`판정 불일치 ${mismatches.length}건\n${mismatches.join('\n')}`);
else console.log(`판정 일치: ${SCENARIO.length}개 문항 모두 기대 상태와 같음`);

// 원청 제출 문안 검사 (진단에서 고른 기업 기본정보가 기업 등록에 함께 쓰인다)
await page.evaluate(() => {
  localStorage.removeItem('esg-lens:company');
  localStorage.removeItem('esg-lens:last-job');
});
await page.goto(`${BASE_URL}/#/report`);
await page.getByLabel('기업명').fill('그린스텝테크');
await page.getByRole('button', { name: '예시 문안 넣어 보기' }).click();
await shoot('05-report-upload.png');

await page.getByRole('button', { name: /검사 요청/ }).click();
await page.waitForSelector('#result-title', { timeout: 60_000 });
await shoot('06-analysis-result.png', false);
await shoot('06-analysis-result-full.png');

// API 서버가 제공하는 문서 화면
await page.goto(`${API_URL}/docs`);
await page.waitForSelector('.opblock', { timeout: 30_000 });
await shoot('07-api-docs.png', false);

await browser.close();
console.log(`캡처 완료: ${OUT_DIR}`);
if (mismatches.length) process.exitCode = 1;
