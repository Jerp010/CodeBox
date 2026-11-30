'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium, expect } = require('@playwright/test');
const { createServer } = require('../server/index.js');
const { puzzles } = require('../dist-server/games/altc4/data/puzzles.js');

const repositoryRoot = path.resolve(__dirname, '..');
const artifactDir = path.join(repositoryRoot, 'artifacts', 'altc4');
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const viteCli = path.join(repositoryRoot, 'node_modules', 'vite', 'bin', 'vite.js');

const refEditByManualAndLang = new Map();
for (const p of puzzles) {
  const manualId = `${p.conceptId}-${p.variant}`;
  refEditByManualAndLang.set(`${p.language}:${manualId}`, p.referenceEdits.edit);
}

let hostServer;
let browser;
const activeServers = [];
const contexts = [];

function makeClock(start = 10_000) {
  let now = start;
  return {
    now: () => now,
    advance(ms) {
      now += ms;
    },
  };
}

async function startBackend(options = {}) {
  const server = createServer(options);
  activeServers.push(server);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

async function startHostVite() {
  hostServer = spawn(process.execPath, [viteCli, 'apps/host', '--host', '127.0.0.1', '--port', '0'], {
    cwd: repositoryRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let rejectReady;
  const ready = new Promise((resolve, reject) => {
    rejectReady = reject;
    const parseOutput = (chunk) => {
      output += chunk.toString();
      const match = output.match(/Local:\s+http:\/\/[^:\s]+:(\d+)\//);
      if (match) resolve(`http://127.0.0.1:${match[1]}/`);
    };
    hostServer.stdout.on('data', parseOutput);
    hostServer.stderr.on('data', parseOutput);
    hostServer.once('error', reject);
    hostServer.once('exit', (code) => reject(new Error(`Host Vite exited before ready (${code}): ${output}`)));
  });
  const timeout = setTimeout(() => rejectReady(new Error(`Host Vite did not start: ${output}`)), 20_000);
  try {
    return await ready;
  } finally {
    clearTimeout(timeout);
  }
}

async function closeProcess(child) {
  if (!child || child.exitCode !== null) return;
  const exited = once(child, 'exit').catch(() => undefined);
  child.kill('SIGTERM');
  await Promise.race([exited, delay(2500)]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function setupRoom(backendUrl, hostUrl, hostViewport = { width: 1280, height: 720 }, playerViewport = { width: 390, height: 844 }) {
  const hostContext = await browser.newContext({ viewport: hostViewport });
  const p1Context = await browser.newContext({ viewport: playerViewport });
  const p2Context = await browser.newContext({ viewport: playerViewport });
  contexts.push(hostContext, p1Context, p2Context);

  const hostPage = await hostContext.newPage();
  await hostPage.goto(hostUrl, { waitUntil: 'domcontentloaded' });
  await hostPage.getByRole('button', { name: 'Open Alt+C4 host lobby' }).click();
  await hostPage.getByLabel('Backend address').fill(backendUrl);
  await hostPage.getByRole('button', { name: 'Create room' }).click();
  const joinCode = (await hostPage.getByTestId('join-code').innerText()).trim();

  const p1Page = await p1Context.newPage();
  await p1Page.goto(`${backendUrl}/?code=${joinCode}`, { waitUntil: 'domcontentloaded' });
  await p1Page.getByLabel('Your display name').fill('Mika');
  await p1Page.getByLabel('Room code').fill(joinCode);
  await p1Page.getByRole('button', { name: 'Join room' }).click();
  await expect(p1Page.getByTestId('lobby-room')).toBeVisible();

  const p2Page = await p2Context.newPage();
  await p2Page.goto(`${backendUrl}/?code=${joinCode}`, { waitUntil: 'domcontentloaded' });
  await p2Page.getByLabel('Your display name').fill('Kai');
  await p2Page.getByLabel('Room code').fill(joinCode);
  await p2Page.getByRole('button', { name: 'Join room' }).click();
  await expect(p2Page.getByTestId('lobby-room')).toBeVisible();

  return { hostPage, p1Page, p2Page, hostContext, p1Context, p2Context };
}

async function configureAndStart(hostPage, p1Page, p2Page, language, panelCount) {
  const panelSlider = hostPage.getByRole('slider').nth(1);
  await panelSlider.fill(String(panelCount));
  await hostPage.getByLabel('Language').selectOption(language);
  await hostPage.getByRole('button', { name: 'Apply settings' }).click();

  await expect(p1Page.getByText(`${panelCount} panels ·`)).toBeVisible();
  await expect(p2Page.getByText(`${panelCount} panels ·`)).toBeVisible();

  const p1Ready = p1Page.getByLabel("I'm ready");
  const p2Ready = p2Page.getByLabel("I'm ready");
  if (!(await p1Ready.isChecked())) await p1Ready.click();
  if (!(await p2Ready.isChecked())) await p2Ready.click();

  await expect(hostPage.getByRole('button', { name: 'Start round' })).toBeEnabled();
  await hostPage.getByRole('button', { name: 'Start round' }).click();
  await expect(hostPage.getByTestId('host-round-view')).toBeVisible();

  const p1IsProg = (await p1Page.getByTestId('programmer-round-view').count()) > 0;
  return {
    progPage: p1IsProg ? p1Page : p2Page,
    specPage: p1IsProg ? p2Page : p1Page,
  };
}

async function assertBoardGeometry(page, panelCount) {
  const board = page.getByTestId('bomb-board');
  await expect(board).toHaveAttribute('data-panel-count', String(panelCount));
  const boardBox = await board.boundingBox();
  expect(boardBox).not.toBeNull();
  for (let i = 0; i < panelCount; i++) {
    const slotBox = await page.getByTestId(`bomb-slot-${i}`).boundingBox();
    expect(slotBox).not.toBeNull();
    expect(slotBox.x).toBeGreaterThanOrEqual(boardBox.x - 1);
    expect(slotBox.y).toBeGreaterThanOrEqual(boardBox.y - 1);
    expect(slotBox.x + slotBox.width).toBeLessThanOrEqual(boardBox.x + boardBox.width + 1);
    expect(slotBox.y + slotBox.height).toBeLessThanOrEqual(boardBox.y + boardBox.height + 1);
  }
}

function checkBuiltBundlesForSecrets() {
  for (const app of ['host', 'player']) {
    const assetsDir = path.join(repositoryRoot, 'apps', app, 'dist', 'assets');
    const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
    for (const file of jsFiles) {
      const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
      expect(content.includes('referenceEdits')).toBe(false);
      expect(content.includes('originalBugExplanation')).toBe(false);
    }
  }
  console.log('Bundle privacy check passed: no referenceEdits or originalBugExplanation in host/player JS bundles.');
}

async function main() {
  fs.mkdirSync(artifactDir, { recursive: true });
  checkBuiltBundlesForSecrets();

  const hostUrl = await startHostVite();
  const launchOptions = { headless: true, args: ['--no-sandbox'] };
  if (executablePath) launchOptions.executablePath = executablePath;
  browser = await chromium.launch(launchOptions);

  // 1. Test all 9 (language x panelCount) combinations + full E2E Defused -> Return to Lobby
  const backendUrl = await startBackend();
  const room = await setupRoom(backendUrl, hostUrl);

  const languages = ['java', 'cpp', 'python'];
  const panelCounts = [3, 4, 5];

  for (const language of languages) {
    for (const panelCount of panelCounts) {
      const { progPage, specPage } = await configureAndStart(room.hostPage, room.p1Page, room.p2Page, language, panelCount);
      await assertBoardGeometry(room.hostPage, panelCount);

      // Verify Spec Holder has all 40 entries for the language and exact A/B lookup
      await expect(specPage.getByTestId('manual-match-count')).toContainText('40 of 40');
      await specPage.getByTestId('manual-search-input').fill('P01-B');
      await expect(specPage.getByTestId('manual-item-P01-B')).toBeVisible();
      await specPage.getByTestId('manual-item-P01-B').click();
      await expect(specPage.getByTestId('manual-detail-id')).toHaveText('P01-B');
      await specPage.getByTestId('manual-search-input').fill('');

      // Capture gameplay screenshots for 3-panel Java
      if (language === 'java' && panelCount === 3) {
        await room.hostPage.screenshot({ path: path.join(artifactDir, 'qa-host-gameplay-desktop.png') });
        await specPage.screenshot({ path: path.join(artifactDir, 'qa-spec-manual-mobile.png') });
        await progPage.screenshot({ path: path.join(artifactDir, 'qa-programmer-workshop-mobile.png') });
      }

      // Exercise full gameplay round on java x 3: wrong check -> heart lost -> solve all -> Defused -> Back to lobby
      const panelButtons = progPage.locator('[data-testid^="workshop-panel-"]');
      const count = await panelButtons.count();
      expect(count).toBe(panelCount);

      if (language === 'java' && panelCount === 3) {
        // Open first panel and submit an intentionally wrong (but supported) edit
        const firstBtn = panelButtons.nth(0);
        const firstManualId = (await firstBtn.getAttribute('data-testid')).replace('workshop-panel-', '');
        await firstBtn.click();
        await expect(progPage.getByTestId('programmer-zoomed-editor')).toBeVisible();
        await expect(progPage.getByTestId('editor-manual-id')).toHaveText(firstManualId);
        await progPage.screenshot({ path: path.join(artifactDir, 'qa-programmer-editor-mobile.png') });

        // Submit initialEdit (which is always the starting bug -> incorrect)
        await progPage.getByTestId('editor-submit-check').click();
        await expect(progPage.getByTestId('programmer-feedback')).toContainText('Incorrect (-1 heart)');
        await expect(room.hostPage.getByTestId('shared-hearts')).toHaveAttribute('data-chances-left', '2');
        // Host must not reveal attempted panel
        expect(await room.hostPage.getByTestId('host-round-view').innerText()).not.toContain(firstManualId);

        // Now solve all 3 panels
        await progPage.getByTestId('editor-back-button').click();
        await delay(200);
        for (let i = 0; i < count; i++) {
          const btn = progPage.locator('[data-testid^="workshop-panel-"]').nth(i);
          const manualId = (await btn.getAttribute('data-testid')).replace('workshop-panel-', '');
          const refEdit = refEditByManualAndLang.get(`${language}:${manualId}`);
          await btn.click();
          await expect(progPage.getByTestId('editor-manual-id')).toHaveText(manualId);
          await progPage.getByTestId('slot-input-edit').fill(refEdit, { timeout: 5000 });
          await delay(200);
          await progPage.getByTestId('editor-submit-check').click();
          if (i < count - 1) {
            await expect(progPage.getByTestId('programmer-feedback')).toContainText('Panel solved');
            await expect(room.hostPage.getByTestId(`bomb-slot-${i}`)).toHaveAttribute('data-solved', 'true');
            await progPage.getByTestId('editor-back-button').click();
            await delay(200);
          }
        }

        await expect(room.hostPage.getByTestId('results-heading')).toHaveText('Defused');
        await expect(progPage.getByTestId('results-heading')).toHaveText('Defused');
        await expect(specPage.getByTestId('results-heading')).toHaveText('Defused');
        await expect(progPage.getByTestId('waiting-for-host-return')).toBeVisible();
        await room.hostPage.screenshot({ path: path.join(artifactDir, 'qa-results-defused-host.png') });
        await progPage.screenshot({ path: path.join(artifactDir, 'qa-results-defused-player-mobile.png') });

        await room.hostPage.getByTestId('back-to-lobby-button').click();
        await expect(room.hostPage.getByTestId('lobby-room')).toBeVisible();
        await expect(progPage.getByTestId('lobby-room')).toBeVisible();
        await expect(specPage.getByTestId('lobby-room')).toBeVisible();
      } else {
        // For the remaining 8 combinations, solve all panels cleanly and return to lobby
        for (let i = 0; i < count; i++) {
          const btn = progPage.locator('[data-testid^="workshop-panel-"]').nth(i);
          const manualId = (await btn.getAttribute('data-testid')).replace('workshop-panel-', '');
          const refEdit = refEditByManualAndLang.get(`${language}:${manualId}`);
          await btn.click();
          await expect(progPage.getByTestId('editor-manual-id')).toHaveText(manualId);
          await progPage.getByTestId('slot-input-edit').fill(refEdit, { timeout: 5000 });
          await delay(200);
          await progPage.getByTestId('editor-submit-check').click();
          if (i < count - 1) {
            await expect(progPage.getByTestId('programmer-feedback')).toContainText('Panel solved', { timeout: 5000 });
            await progPage.getByTestId('editor-back-button').click();
            await delay(200);
          }
        }
        await expect(room.hostPage.getByTestId('results-heading')).toHaveText('Defused');
        await room.hostPage.getByTestId('back-to-lobby-button').click();
        await expect(room.hostPage.getByTestId('lobby-room')).toBeVisible();
      }
      console.log(`Verified ${language} x ${panelCount} panels live.`);
    }
  }

  // 2. Test Detonated: No lives remaining (3 wrong checks)
  {
    const { progPage } = await configureAndStart(room.hostPage, room.p1Page, room.p2Page, 'python', 3);
    const firstBtn = progPage.locator('[data-testid^="workshop-panel-"]').nth(0);
    await firstBtn.click();
    for (let attempt = 0; attempt < 3; attempt++) {
      await delay(200);
      await progPage.getByTestId('editor-submit-check').click();
      if (attempt < 2) {
        await expect(room.hostPage.getByTestId('shared-hearts')).toHaveAttribute('data-chances-left', String(2 - attempt));
      }
    }
    await expect(room.hostPage.getByTestId('results-heading')).toHaveText('Detonated: No lives remaining');
    await expect(progPage.getByTestId('results-heading')).toHaveText('Detonated: No lives remaining');
    await room.hostPage.screenshot({ path: path.join(artifactDir, 'qa-results-nolives-host.png') });
    await progPage.screenshot({ path: path.join(artifactDir, 'qa-results-nolives-player-mobile.png') });
    await room.hostPage.getByTestId('back-to-lobby-button').click();
    await expect(room.hostPage.getByTestId('lobby-room')).toBeVisible();
    console.log('Verified Detonated: No lives remaining.');
  }

  // 3. Test Detonated: Time expired (using controllable clock)
  {
    const clock = makeClock(10_000);
    const timedBackend = await startBackend({ clock: clock.now, tickMs: 40 });
    const timedRoom = await setupRoom(timedBackend, hostUrl);
    await configureAndStart(timedRoom.hostPage, timedRoom.p1Page, timedRoom.p2Page, 'cpp', 3);
    clock.advance(301_000);
    await expect(timedRoom.hostPage.getByTestId('results-heading')).toHaveText('Detonated: Time expired');
    await expect(timedRoom.p1Page.getByTestId('results-heading')).toHaveText('Detonated: Time expired');
    await timedRoom.hostPage.screenshot({ path: path.join(artifactDir, 'qa-results-timeout-host.png') });
    await timedRoom.p1Page.screenshot({ path: path.join(artifactDir, 'qa-results-timeout-player-mobile.png') });
    console.log('Verified Detonated: Time expired.');
  }

  // 4. Test Round Abandoned: Player disconnected (short recovery window)
  {
    const abandonBackend = await startBackend({ recoveryMs: 400, tickMs: 40 });
    const abandonRoom = await setupRoom(abandonBackend, hostUrl);
    await configureAndStart(abandonRoom.hostPage, abandonRoom.p1Page, abandonRoom.p2Page, 'java', 3);
    await abandonRoom.p2Context.close();
    await expect(abandonRoom.hostPage.getByTestId('results-heading')).toHaveText('Round Abandoned: Player disconnected');
    await expect(abandonRoom.p1Page.getByTestId('results-heading')).toHaveText('Round Abandoned: Player disconnected');
    await abandonRoom.hostPage.screenshot({ path: path.join(artifactDir, 'qa-results-abandoned-host.png') });
    await abandonRoom.p1Page.screenshot({ path: path.join(artifactDir, 'qa-results-abandoned-player-mobile.png') });
    console.log('Verified Round Abandoned: Player disconnected.');
  }

  console.log('ALL FULL UI QA CHECKS PASSED.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const ctx of contexts) await ctx.close().catch(() => undefined);
    if (browser) await browser.close().catch(() => undefined);
    await closeProcess(hostServer);
    for (const srv of activeServers) {
      if (srv?.listening) await new Promise((resolve) => srv.close(resolve));
    }
  });
