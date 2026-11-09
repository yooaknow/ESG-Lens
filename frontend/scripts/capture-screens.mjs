// 진단 설문 화면을 실제로 조작하면서 단계별 화면을 캡처한다.
// 사용법: 개발 서버를 켠 뒤 `npm run capture -- [기본 주소]`
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const BASE_URL = process.argv[2] ?? 'http://localhost:5190';
const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/screenshots');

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
const shoot = (name) => page.screenshot({ path: resolve(OUT_DIR, name), fullPage: true });

await page.goto(BASE_URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.evaluate(() => document.fonts.ready);

for (const label of ['제조업', '비상장', '50~299인', '협력사임']) {
  await page.getByRole('radio', { name: label, exact: true }).click();
}
await shoot('01-company-info.png');
await page.getByRole('button', { name: /진단 문항 시작/ }).click();

for (const step of SCENARIO) {
  await page.locator('.choice__row', { hasText: step.label }).first().click();
  for (const [key, value] of Object.entries(step.numbers ?? {})) {
    await page.locator(`#fu-${key}`).fill(value);
  }
  if (step.file) await page.locator('input[type=file]').first().setInputFiles(step.file);
  if (step.note) {
    await page.locator('.note summary').click();
    await page.locator('.note__input').fill(step.note);
  }
  if (step.shot) await shoot(step.shot);
  await page.getByRole('button', { name: /다음 문항|응답 요약 보기/ }).click();
}

await page.waitForSelector('#summary-title');
await shoot('04-summary.png');

await browser.close();
console.log(`캡처 완료: ${OUT_DIR}`);
