// 시연 영상 녹화: 기본정보 → 증빙 진단 24문항 → 진단 결과 → 문안 검사(AI 검토)까지 실제로 조작하며 녹화한다.
// 사용법: 웹 화면과 API 서버를 켠 뒤 `npm run record-demo -- [화면 주소] [저장할 mp4 경로]`
// 설치된 Chrome과 ffmpeg(mp4 기록)를 사용한다. AI 검토 결과까지 보이려면 API 서버에 UPSTAGE_API_KEY가 있어야 한다.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const BASE_URL = process.argv[2] ?? 'http://localhost:5190';
const OUTPUT = process.argv[3] ?? join(homedir(), 'Desktop', 'ESG-Lens_시연영상.mp4');
const VIEWPORT = { width: 1440, height: 900 };
const FPS = 30;
const EVIDENCE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../backend/samples/evidence');

/** 가상의 자동차 부품 2차 협력사(상시 30~49인) 응답. 캡처 스크립트와 같은 시나리오다. */
const SCENARIO = [
  { choice: '말로만 있어요' },
  { choice: '없어요', facts: ['모두 없어요'] },
  { choice: '금액만 있어요' },
  {
    choice: '기록해요',
    checks: ['같은 기간 생산량'],
    // 3, 7, 11월분이 빠진 가상 고지서를 올려 AI 증빙 검토 결과를 반영한다.
    upload: { itemId: 'E-3-2', checkId: 'bills', file: 'electricity_bills_2025.pdf' },
    numbers: { 'E-3-2': { years: '3' } },
  },
  { choice: '있어요', checks: ['시험성적서'] },
  { choice: '써요', checks: ['화학물질 관리대장', 'MSDS'] },
  { choice: '있어요', checks: ['위탁처리 계약서'] },
  { choice: '대기 배출시설은 없어요', checks: ['작업환경측정 결과(소음)'] },
  { choice: '공정 폐수는 없어요', checks: ['수도요금 고지서'] },
  { choice: '둘 다 없어요' },
  { choice: '모두 써요', checks: ['전 직원 근로계약서', '강제근로 금지', '원본을 회사가'] },
  { choice: '신분증으로 확인해요', checks: ['근로자명부'] },
  {
    choice: '기록해요',
    extra: '없어요',
    checks: ['근태 기록', '근로시간이 정해진'],
    note: '생산 성수기(3~4월)에는 연장근로 동의서를 따로 받고 있습니다.',
  },
  { choice: '명세서를 줘요', checks: ['임금대장', '산출 내역'] },
  { choice: '있어요', checks: ['일부 설비만'] },
  { choice: '측정을 받아요', upload: { itemId: 'S-5-1', checkId: 'report', file: 'work_env_report_2025.pdf' } },
  { choice: '일부 설비만 있어요' },
  { choice: '없었어요', checks: ['무재해 확인 자료', '연평균 근로자 수 자료'], numbers: { 'S-5-4': { injured: '0', workers: '42' } } },
  { choice: '훈련만 해요' },
  { choice: '받아요', checks: ['완공검사필증', '자체점검 결과보고서'] },
  { choice: '원청사 규범에 서명만 했어요' },
  { choice: '없어요' },
  { choice: '잘 모르겠어요' },
  { choice: '건의함만 있어요' },
];

// 녹화 영상에는 실제 마우스가 찍히지 않으므로, 마우스 위치를 따라다니는 표시를 화면에 얹는다.
const CURSOR_SCRIPT = `
  window.addEventListener('DOMContentLoaded', () => {
    const dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;' +
      'background:rgba(20,20,20,.35);border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);pointer-events:none;' +
      'z-index:2147483647;transition:transform .12s ease;';
    document.body.appendChild(dot);
    window.addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
    window.addEventListener('mousedown', () => { dot.style.transform = 'scale(.7)'; dot.style.background = 'rgba(22,163,74,.55)'; }, true);
    window.addEventListener('mouseup', () => { dot.style.transform = ''; dot.style.background = 'rgba(20,20,20,.35)'; }, true);
  });
`;

const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ko-KR' });
await context.addInitScript(CURSOR_SCRIPT);
const page = await context.newPage();

// Chrome이 보내는 화면(screencast)을 받아 일정한 속도(30fps)로 ffmpeg에 넘겨 바로 mp4로 기록한다.
// 화면이 바뀔 때만 새 장면이 오므로, 그사이에는 마지막 장면을 반복해 넣어 실제 시간과 영상 길이를 맞춘다.
const encoder = spawn(
  'ffmpeg',
  ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-vf', `scale=${VIEWPORT.width}:${VIEWPORT.height}:flags=lanczos,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', OUTPUT],
  { stdio: ['pipe', 'inherit', 'inherit'] },
);
encoder.on('error', () => {
  console.error('ffmpeg를 실행하지 못했습니다. ffmpeg가 설치되어 있는지 확인해 주세요.');
  process.exit(1);
});
const cdp = await context.newCDPSession(page);
let latestFrame = null;
cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
  latestFrame = Buffer.from(data, 'base64');
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1 });
const startedAt = Date.now();
let framesWritten = 0;
const ticker = setInterval(() => {
  if (!latestFrame) return;
  const due = Math.floor(((Date.now() - startedAt) / 1000) * FPS);
  while (framesWritten < due) {
    encoder.stdin.write(latestFrame);
    framesWritten += 1;
  }
}, 1000 / FPS / 2);

const wait = (ms) => page.waitForTimeout(ms);

/** 사람이 누르는 것처럼 커서를 대상까지 옮긴 뒤 누른다. */
async function press(locator, pause = 500) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 16 });
  await wait(120);
  await locator.click();
  await wait(pause);
}

/** 화면이나 대화 기록을 천천히 스크롤한다. */
async function glide(selector, distance, duration) {
  await page.evaluate(
    ({ selector, distance, duration }) =>
      new Promise((done) => {
        const el = selector ? document.querySelector(selector) : null;
        const getY = () => (el ? el.scrollTop : window.scrollY);
        const setY = (y) => (el ? (el.scrollTop = y) : window.scrollTo(0, y));
        const start = getY();
        const t0 = performance.now();
        const step = (now) => {
          const p = Math.min(1, (now - t0) / duration);
          const eased = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
          setY(start + distance * eased);
          if (p < 1) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      }),
    { selector, distance, duration },
  );
}

await page.goto(`${BASE_URL}/#/survey`);
await page.evaluate(() => document.fonts.ready);
await wait(1500);

// 1. 기업 기본정보
const nameInput = page.locator('#profile-name');
await press(nameInput, 200);
await nameInput.pressSequentially('그린스텝테크', { delay: 110 });
await wait(400);
for (const label of ['자동차 부품 제조', '30~49인', '비상장', '국내 완성차 계열']) {
  await press(page.getByText(label, { exact: true }), 450);
}
await wait(600);
await press(page.getByRole('button', { name: /진단 문항 시작/ }), 1200);

// 2. 증빙 진단 24문항. 앞의 몇 문항은 천천히, 나머지는 빠르게 진행한다.
for (const [i, step] of SCENARIO.entries()) {
  const slow = i < 4 || step.extra || step.note || step.upload;
  const pause = slow ? 700 : 280;
  await press(page.locator('[aria-labelledby="reply-label"]').getByText(step.choice, { exact: true }), pause);
  for (const fact of step.facts ?? []) {
    await press(page.locator('.composer-extra').getByText(fact, { exact: true }), pause);
  }
  if (step.extra) await press(page.locator('[aria-labelledby^="extra-"]').getByText(step.extra, { exact: true }), pause);
  for (const check of step.checks ?? []) {
    await press(page.locator('.composer-extra label', { hasText: check }).first(), pause);
  }
  if (step.upload) {
    const { itemId, checkId, file } = step.upload;
    const card = page.locator('.evidence-review').filter({ has: page.locator(`#evidence-${itemId}-${checkId}`) });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press(card.locator('.file-button'), 300)]);
    await chooser.setFiles(join(EVIDENCE_DIR, file));
    await page.waitForSelector('.evidence-review__status', { timeout: 15_000 }).catch(() => {});
    await page.waitForSelector('.evidence-review__actions', { timeout: 120_000 });
    await page.locator('.evidence-review').first().scrollIntoViewIfNeeded();
    await wait(4000); // AI가 요건별로 읽은 결과를 볼 시간
    await press(page.getByRole('button', { name: '판정에 반영' }), 2200);
  }
  for (const [itemId, values] of Object.entries(step.numbers ?? {})) {
    for (const [key, value] of Object.entries(values)) {
      const input = page.locator(`#num-${itemId}-${key}`);
      await press(input, 150);
      await input.pressSequentially(value, { delay: 120 });
      await wait(slow ? 500 : 250);
    }
  }
  if (step.note) {
    await press(page.getByRole('button', { name: /추가 설명 남기기/ }), 400);
    await page.locator('.note__input').pressSequentially(step.note, { delay: 35 });
    await wait(500);
  }
  await wait(slow ? 1100 : 450); // 판정 배지와 이유를 읽을 시간
  await press(page.getByRole('button', { name: /다음 질문|진단 결과 보기/ }), slow ? 900 : 450);
}

// 3. 진단 결과: 서버 저장을 기다린 뒤 천천히 훑어본다.
await page.waitForSelector('#summary-title');
await page.waitForSelector('.sync-note:has-text("응답 번호")', { timeout: 15_000 });
await wait(2500);
await glide(null, 1400, 6000);
await wait(1500);
await glide(null, 1800, 6000);
await wait(1200);
await glide(null, -3200, 2500);
await wait(800);

// 4. 문안 검사: 원청에 낼 문안을 붙여넣고 규칙 탐지와 Solar 검토 결과를 확인한다.
await press(page.getByRole('link', { name: '문안 검사' }), 1200);
const companyInput = page.getByLabel('기업명');
await press(companyInput, 200);
await companyInput.pressSequentially('그린스텝테크', { delay: 110 });
await wait(400);
await press(page.getByRole('button', { name: '예시 문안 넣어 보기' }), 1500);
await press(page.getByRole('button', { name: /검사 요청/ }), 300);
await page.waitForSelector('#result-title', { timeout: 120_000 });
await wait(2500);
await glide(null, 700, 4000);
await wait(2500);
await glide(null, 900, 5000);
await wait(2500);
await glide(null, 900, 5000);
await wait(2000);

clearInterval(ticker);
await cdp.send('Page.stopScreencast');
await browser.close();
encoder.stdin.end();
const [code] = await once(encoder, 'close');
if (code !== 0) {
  console.error('mp4 기록에 실패했습니다.');
  process.exit(1);
}
console.log(`시연 영상 저장: ${OUTPUT} (${(framesWritten / FPS).toFixed(0)}초)`);
