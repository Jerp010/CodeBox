'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { chromium, expect } = require('@playwright/test');
const { server, wss } = require('../server/networking/websocket');
const { getRoom } = require('../server/rooms/roomManager');
const { puzzles } = require('../dist-server/games/altc4/data/puzzles');
const artifacts = path.resolve(__dirname, '../artifacts/altc4/shared-lobby', `${process.env.ALTC4_QA_LANGUAGE || 'java'}-${process.env.ALTC4_QA_PANELS || 3}${process.env.ALTC4_QA_OUTCOME === 'loss' ? '-loss' : ''}`);
let browser, hostServer, backendUrl;
const contexts = [];
const language = process.env.ALTC4_QA_LANGUAGE || 'java';
const panelCount = Number(process.env.ALTC4_QA_PANELS || 3);
const errors = [];
async function page(viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  await context.addInitScript(port => {
    const NativeSocket = window.WebSocket;
    window.WebSocket = class extends NativeSocket {
      constructor(url, protocols) {
        super(String(url).replace('ws://localhost:3000', `ws://localhost:${port}`), protocols);
        window.__qaSocket = this;
      }
    };
  }, server.address().port);
  if (process.env.ALTC4_QA_AUDIO === '1') await context.addInitScript(() => {
    window.__audioEvents = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const record = { event: 'play', src: this.src, loop: this.loop, volume: this.volume, muted: localStorage.getItem('altc4.audio.muted') === 'true' };
      window.__audioEvents.push(record);
      if (this.loop) window.__musicMedia = this;
      const playing = play.call(this);
      playing.then(() => window.__audioEvents.push({ event: 'started', src: this.src })).catch(error => window.__audioEvents.push({ event: 'blocked', name: error.name, src: this.src }));
      return playing;
    };
    const pause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () { window.__audioEvents.push({ event: 'pause', src: this.src }); return pause.call(this); };
  });
  const p = await context.newPage();
  p.framesReceived = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
    try { p.framesReceived.push(JSON.parse(payload.toString())); } catch {}
  }));
  return p;
}
async function join(p, code, name) {
  await p.goto(backendUrl);
  await expect(p.locator('#join-button')).toBeEnabled();
  await p.locator('#player-nickname').fill(name);
  await p.locator('#room-code').fill(code);
  await p.locator('#join-button').click();
}
async function main() {
  fs.mkdirSync(artifacts, { recursive: true });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  backendUrl = `http://localhost:${server.address().port}`;
  const hostApp = express();
  hostApp.use(express.static(path.resolve(__dirname, '../apps/host/dist')));
  hostServer = http.createServer(hostApp);
  await new Promise(resolve => hostServer.listen(0, '127.0.0.1', resolve));
  const hostUrl = `http://localhost:${hostServer.address().port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const host = await page();
  await host.goto(hostUrl);
  await host.locator('.folder-trigger[data-mode="AltC4"]').click({ position: { x: 150, y: 20 } });
  await expect(host.locator('#lobby-altc4')).toBeVisible();
  const code = await host.locator('#altc4-room-code').textContent();
  assert.match(code, /^[A-Z2-9]{6}$/);
  const a = await page({ width: 412, height: 917 });
  const b = await page({ width: 412, height: 917 });
  await join(a, code, 'Alpha');
  await join(b, code, 'Beta');
  for (const p of [a, b]) await expect(p.locator('#altc4-player-ready')).toBeEnabled();
  for (const p of [a, b]) {
    const identity = await p.evaluate(() => JSON.parse(sessionStorage.getItem('altc4.session.v1')).participantId);
    const role = await p.locator('#altc4-assigned-role').textContent();
    await p.locator('#altc4-player-ready').click();
    await expect(p.locator('#altc4-player-ready')).toHaveText('Unready');
    await p.reload();
    await expect(p.locator('#browser-lobby')).toBeVisible();
    await expect(p.locator('#altc4-assigned-role')).toHaveText(role);
    await expect(p.locator('#altc4-player-ready')).toHaveText('Unready');
    assert.equal(await p.evaluate(() => JSON.parse(sessionStorage.getItem('altc4.session.v1')).participantId), identity);
    await p.locator('#altc4-player-ready').click();
  }

  await host.locator('#altc4-configure').click();
  await host.locator('#altc4-duration').fill('5');
  await host.locator('#altc4-panels').fill(String(panelCount));
  await host.locator(`input[name="language"][value="${language}"]`).check();
  const beforeApply = host.framesReceived.length;
  await host.locator('.altc4-settings-apply').click();
  await expect(host.locator('#altc4-settings-dialog')).not.toBeVisible();
  const applied = host.framesReceived.slice(beforeApply).find(m => m.type === 'lobby_state' && m.payload.requestId).payload;
  assert.equal(applied.config.durationSec, 300);
  assert.equal(applied.config.panelCount, panelCount);
  assert.equal(applied.config.language, language);
  assert.equal(applied.phase, 'lobby');
  await a.locator('#altc4-player-ready').click();
  await expect(host.locator('#altc4-host-status')).toContainText('1/2 Ready');
  await expect(host.locator('#altc4-start')).toBeDisabled();
  for (const p of [host, a, b]) await expect(p.locator('#altc4-shared-round')).toBeHidden();
  await b.locator('#altc4-player-ready').click();
  await expect(host.locator('#altc4-start')).toBeEnabled();
  await host.screenshot({ fullPage: true, path: path.join(artifacts, 'lobby.png') });
  if (process.env.ALTC4_QA_AUDIO === '1') for (const p of [host, a, b]) assert.deepEqual(await p.evaluate(() => window.__audioEvents), [], 'lobby must stay silent');
  await host.locator('#altc4-start').click();
  await expect(host.getByTestId('host-round-view')).toBeVisible();
  if (process.env.ALTC4_QA_AUDIO === '1') {
    await expect.poll(() => host.evaluate(() => !!window.__musicMedia && !window.__musicMedia.paused)).toBe(true);
    for (const p of [a, b]) assert.equal(await p.evaluate(() => window.__audioEvents.some(e => e.loop)), false, 'music is host-only');
  }
  getRoom(code).creatorConnection.close();
  await expect.poll(() => host.framesReceived.some(m => m.type === 'resumed')).toBe(true);
  await expect(host.getByTestId('host-round-view')).toBeVisible();
  const programmer = (await a.locator('#altc4-assigned-role').textContent()) === 'Programmer' ? a : b;
  const spec = programmer === a ? b : a;
  await expect(programmer.getByTestId('programmer-round-view')).toBeVisible();
  await expect(spec.getByTestId('spec-holder-round-view')).toBeVisible();
  for (const p of [host, programmer, spec]) {
    await expect(p.locator('#altc4-shared-round .altc4-topbar')).toBeVisible();
    await expect(p.locator('#altc4-shared-round .altc4-live-banner')).toHaveCount(0);
    await expect(p.locator('#altc4-shared-round .altc4-lobby-shell')).toBeVisible();
  }
  for (const [p, testId, left] of [[host, 'host-round-view', '24px'], [programmer, 'programmer-round-view', '12px'], [spec, 'spec-holder-round-view', '12px']]) {
    await expect(p.getByTestId(testId)).toHaveCSS('padding-left', left);
    await expect(p.getByTestId(testId)).toHaveCSS('padding-top', '32px');
  }
  const started = programmer.framesReceived.find(m => (m.payload?.lobbyState?.phase || m.payload?.phase) === 'inRound');
  assert.equal((started.payload.lobbyState || started.payload).config.durationSec, 300);
  assert.equal(started.payload.roleView.panels.length, panelCount);
  await Promise.all([host.screenshot({ fullPage: true, path: path.join(artifacts, 'host-round.png') }), programmer.screenshot({ fullPage: true, path: path.join(artifacts, 'programmer-round.png') }), spec.screenshot({ fullPage: true, path: path.join(artifacts, 'spec-round.png') })]);
  for (const [p, name] of [[programmer, 'programmer'], [spec, 'spec']]) {
    await p.setViewportSize({ width: 1280, height: 800 });
    await expect(p.getByTestId(name === 'programmer' ? 'programmer-round-view' : 'spec-holder-round-view')).toHaveCSS('padding-left', '24px');
    await p.screenshot({ fullPage: true, path: path.join(artifacts, `${name}-desktop.png`) });
    await p.setViewportSize({ width: 412, height: 917 });
  }
  const manual = puzzles.filter(p => p.language === language);
  await expect(spec.getByTestId('manual-match-count')).toHaveText(`Showing ${manual.length} of ${manual.length} sheets`);
  await spec.getByTestId('manual-search-input').fill('no-matching-sheet');
  await expect(spec.getByTestId('manual-no-match')).toBeVisible();
  await spec.getByRole('button', { name: 'Clear search' }).click();
  await spec.getByRole('group', { name: 'Filter by difficulty' }).getByRole('button', { name: 'moderate', exact: true }).click();
  await expect(spec.getByTestId('manual-match-count')).toHaveText(`Showing ${manual.filter(p => p.difficulty === 'moderate').length} of ${manual.length} sheets`);
  await spec.getByRole('group', { name: 'Filter by difficulty' }).getByRole('button', { name: 'all', exact: true }).click();
  if (process.env.ALTC4_QA_AUDIO === '1') {
    const roundState = started.payload.lobbyState || started.payload;
    for (const type of ['pause', 'resume_round']) {
      await host.evaluate(({ type, state }) => window.__qaSocket.send(JSON.stringify({ v: 1, id: `audio-${type}`, type, roomId: state.roomId, roundNo: state.round.roundNo, payload: {} })), { type, state: roundState });
      if (type === 'pause') await expect(host.getByTestId('round-paused-banner')).toBeVisible();
      else await expect(host.getByTestId('round-paused-banner')).toHaveCount(0);
    }

    for (const p of [host, programmer]) {
      await p.getByRole('button', { name: 'Mute Alt+C4 audio', exact: true }).click();
      await expect(p.getByRole('button', { name: 'Unmute Alt+C4 audio', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await p.getByRole('button', { name: 'Unmute Alt+C4 audio', exact: true }).click();
    }
  }
  const first = started.payload.roleView.panels[0];
  if (process.env.ALTC4_QA_AUDIO === '1') {
    await programmer.getByRole('button', { name: 'Mute Alt+C4 audio', exact: true }).click();
    const before = await programmer.evaluate(() => window.__audioEvents.filter(e => e.event === 'play').length);
    await programmer.getByTestId(`workshop-panel-${first.manualId}`).click();
    assert.equal(await programmer.evaluate(() => window.__audioEvents.filter(e => e.event === 'play').length), before, 'muted opening must stay silent');
    await programmer.getByTestId('editor-back-button').click();
    await programmer.getByRole('button', { name: 'Unmute Alt+C4 audio', exact: true }).click();
    await new Promise(resolve => setTimeout(resolve, 1100));
  }

  await programmer.getByTestId(`workshop-panel-${first.manualId}`).click();
  await programmer.getByTestId('editor-submit-check').click();
  await expect(host.getByTestId('shared-hearts')).toHaveAttribute('data-chances-left', '2');
  await expect(programmer.getByTestId('programmer-feedback')).toContainText('Incorrect');
  if (process.env.ALTC4_QA_AUDIO === '1') {
    const before = await programmer.evaluate(() => window.__audioEvents.filter(e => e.event === 'play').length);
    const resumes = programmer.framesReceived.filter(m => m.type === 'resumed').length;
    await programmer.evaluate(() => window.__qaSocket.close());
    await expect.poll(() => programmer.framesReceived.filter(m => m.type === 'resumed').length).toBe(resumes + 1);
    assert.equal(await programmer.evaluate(() => window.__audioEvents.filter(e => e.event === 'play').length), before, 'reconnect must not repeat the verdict cue');
  }

  await expect(host.getByTestId('host-round-view')).not.toContainText(first.manualId);
  await expect(host.getByTestId('host-round-view')).not.toContainText('Checking');
  await programmer.screenshot({ fullPage: true, path: path.join(artifacts, 'editor-mobile.png') });
  await programmer.setViewportSize({ width: 320, height: 720 });
  assert.equal(await programmer.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'editor must not overflow the page');
  await programmer.screenshot({ fullPage: true, path: path.join(artifacts, 'editor-narrow.png') });
  await programmer.setViewportSize({ width: 1280, height: 800 });
  await programmer.screenshot({ fullPage: true, path: path.join(artifacts, 'editor-desktop.png') });
  await programmer.setViewportSize({ width: 412, height: 917 });
  await programmer.getByTestId('editor-back-button').click();
  if (process.env.ALTC4_QA_OUTCOME === 'loss') {
    await programmer.getByTestId(`workshop-panel-${first.manualId}`).click();
    for (let remaining = 1; remaining >= 0; remaining--) {
      await new Promise(resolve => setTimeout(resolve, 1100));
      await programmer.getByTestId('editor-submit-check').click();
      if (remaining) await expect(host.getByTestId('shared-hearts')).toHaveAttribute('data-chances-left', String(remaining));
    }
  } else for (const panel of started.payload.roleView.panels) {
    const definition = puzzles.find(p => p.panelId === panel.panelId);
    // Pace automated edits below the existing server message limit.
    await new Promise(resolve => setTimeout(resolve, 1100));
    await programmer.getByTestId(`workshop-panel-${panel.manualId}`).click();
    for (const [slot, value] of Object.entries(definition.referenceEdits)) await programmer.getByTestId(`slot-input-${slot}`).fill(value);
    await expect(programmer.getByTestId('slot-input-edit')).toHaveCSS('padding-left', '8px');
    await programmer.getByTestId('editor-submit-check').click();
    await expect.poll(() => programmer.framesReceived.filter(m => m.type === 'check_result').length).toBe(started.payload.roleView.panels.indexOf(panel) + 2).catch(async e => { console.log('FAILED CHECK', panel.manualId, await programmer.locator('body').innerText(), programmer.framesReceived.slice(-5)); throw e; });

    if (started.payload.roleView.panels.indexOf(panel) < panelCount - 1) {
      await expect(programmer.getByTestId('programmer-progress')).toContainText(`${started.payload.roleView.panels.indexOf(panel) + 1} / ${panelCount}`);
      await expect(host.getByTestId(`bomb-slot-${started.payload.roleView.panels.indexOf(panel)}`)).toHaveAttribute('data-solved', 'true');
      await programmer.getByTestId('editor-back-button').click();
    }
  }
  for (const p of [host, a, b]) await expect(p.getByTestId('round-results-view')).toBeVisible();
  for (const p of [host, programmer, spec]) await expect(p.getByTestId('results-heading')).toHaveText(process.env.ALTC4_QA_OUTCOME === 'loss' ? 'Detonated: No lives remaining' : 'Defused');
  await expect(programmer.getByTestId('round-results-view')).toHaveAttribute('data-reason', process.env.ALTC4_QA_OUTCOME === 'loss' ? 'chances_exhausted' : 'all_solved');
  await programmer.evaluate(() => window.scrollTo(0, 0));
  await programmer.screenshot({ fullPage: true, path: path.join(artifacts, 'results-mobile.png') });
  await programmer.setViewportSize({ width: 1280, height: 800 });
  await programmer.evaluate(() => window.scrollTo(0, 0));
  await programmer.screenshot({ fullPage: true, path: path.join(artifacts, 'results-desktop.png') });
  await host.screenshot({ fullPage: true, path: path.join(artifacts, 'results.png') });
  if (process.env.ALTC4_QA_AUDIO === '1') {
    const sounds = await programmer.evaluate(() => window.__audioEvents.filter(e => e.event === 'play'));
    assert.equal(sounds.filter(e => e.src.includes('incorrect')).length, process.env.ALTC4_QA_OUTCOME === 'loss' ? 3 : 1);
    assert.equal(sounds.filter(e => e.src.includes('correct') && !e.src.includes('incorrect')).length, process.env.ALTC4_QA_OUTCOME === 'loss' ? 0 : panelCount);
    assert.ok(sounds.length > (process.env.ALTC4_QA_OUTCOME === 'loss' ? 3 : panelCount + 1), 'player buttons emit clicks alongside verdicts');
    assert.ok(sounds.every(e => !e.loop && !e.muted));
    await expect.poll(() => programmer.evaluate(() => window.__audioEvents.filter(e => e.event === 'started' && !e.src.startsWith('data:audio') && !e.src.includes('click')).length)).toBe(process.env.ALTC4_QA_OUTCOME === 'loss' ? 3 : panelCount + 1);

    const specSounds = await spec.evaluate(() => window.__audioEvents.filter(e => e.event === 'play'));
    assert.ok(specSounds.every(e => e.src.startsWith('data:audio') || e.src.includes('click')), 'Spec Holder hears only local button clicks');
    const hostSounds = await host.evaluate(() => window.__audioEvents.filter(e => e.event === 'play'));
    const endSounds = hostSounds.filter(e => !e.loop);
    assert.equal(endSounds.length, 1);
    assert.ok(endSounds[0].src.includes(process.env.ALTC4_QA_OUTCOME === 'loss' ? 'failure' : 'success'));
    assert.ok(hostSounds.some(e => e.loop && e.src.includes('sneak-and-seek-monster')), 'host played the bundled music');
    await expect.poll(() => host.evaluate(() => window.__musicMedia.paused)).toBe(true);
  }
  assert.equal(host.framesReceived.some(m => m.type === 'check_result'), false);
  assert.equal(spec.framesReceived.some(m => m.type === 'check_result'), false);
  await host.getByTestId('back-to-lobby-button').click();
  await expect(host.locator('#lobby-altc4')).toBeVisible();
  assert.equal(await host.locator('#altc4-room-code').textContent(), code);
  await expect(host.locator('#altc4-host-status')).toContainText('0/2 Ready');
  for (const p of [a, b]) {
    await expect(p.locator('#browser-lobby')).toBeVisible();
    await expect(p.locator('#altc4-player-room')).toContainText(code);
    await expect(p.locator('#altc4-player-ready')).toHaveText('Ready');
  }
  await b.locator('#altc4-player-leave').click();
  await expect(b.locator('#join-form')).toBeVisible();
  assert.equal(await b.evaluate(() => sessionStorage.getItem('altc4.session.v1')), null);
  await expect(host.locator('#altc4-host-status')).toContainText('0/2 Ready');
  await join(b, code, 'Beta returned');
  await expect(b.locator('#altc4-player-ready')).toBeEnabled();
  // The Host can cancel or confirm returning to the menu during a live round.
  await a.locator('#altc4-player-ready').click();
  await b.locator('#altc4-player-ready').click();
  await expect(host.locator('#altc4-start')).toBeEnabled();
  await host.locator('#altc4-start').click();
  await expect(host.getByTestId('host-round-view')).toBeVisible();
  for (const p of [a, b]) await expect(p.getByTestId('host-return-main-menu')).toHaveCount(0);
  await host.getByTestId('host-return-main-menu').click();
  await expect(host.locator('#tb-exit-modal')).toBeVisible();
  await host.locator('#tb-exit-resume-btn').click();
  await expect(host.locator('#tb-exit-modal')).toHaveCount(0);
  await expect(host.getByTestId('host-round-view')).toBeVisible();
  await host.getByTestId('host-return-main-menu').click();
  await expect(host.locator('#tb-exit-modal')).toBeVisible();
  await host.locator('#tb-exit-confirm-btn').click();
  await expect(host.locator('#altc4-shared-round')).toBeHidden();
  await expect(host.locator('#main-menu')).toBeVisible();
  // Lobby exit uses the shared room lifecycle and supports cancelling.
  await host.locator('.folder-trigger[data-mode="AltC4"]').click({ position: { x: 150, y: 20 } });
  await expect(host.locator('#lobby-altc4')).toBeVisible();
  await expect(host.locator('.altc4-loading-screen')).toBeHidden({ timeout: 5000 });
  await expect(host.locator('#altc4-room-code')).not.toHaveText('------');
  const exitCode = await host.locator('#altc4-room-code').textContent();
  const exitingPlayer = await page({ width: 412, height: 917 });
  await join(exitingPlayer, exitCode, 'Lobby exit');
  await expect(exitingPlayer.locator('#altc4-player-ready')).toBeEnabled();
  await host.locator('#altc4-return-menu').click();
  await expect(host.locator('#tb-exit-modal')).toBeVisible();
  await host.locator('#tb-exit-resume-btn').click();
  await expect(host.locator('#tb-exit-modal')).toHaveCount(0);
  await expect(host.locator('#lobby-altc4')).toBeVisible();
  assert.ok(getRoom(exitCode), 'cancel keeps the room open');
  await host.locator('#altc4-return-menu').click();
  await expect(host.locator('#tb-exit-modal')).toBeVisible();
  await host.locator('#tb-exit-confirm-btn').click();
  await expect(host.locator('#main-menu')).toBeVisible();
  await expect(host.locator('#lobby-altc4')).toBeHidden();
  await expect.poll(() => exitingPlayer.framesReceived.some(m => m.type === 'ROOM_CLOSED')).toBe(true);
  assert.equal(getRoom(exitCode), null, 'confirmed exit removes the room');
  for (const mode of ['CodeBlock', 'TypeByte']) {
    const h = mode === 'TypeByte' ? host : await page();
    if (mode !== 'TypeByte') await h.goto(hostUrl);
    // Dev stacks the folder artwork; keyboard activation also checks the shared menu entry.
    await h.locator(`.folder-trigger[data-mode="${mode}"]`).focus();
    await h.locator(`.folder-trigger[data-mode="${mode}"]`).press("Enter");
    const root = h.locator(mode === 'CodeBlock' ? '#lobby-cdblck' : '#lobby-typbyt');
    await expect(root).toBeVisible();
    await expect.poll(() => h.framesReceived.find(m => m.type === 'ROOM_CREATED' && m.gameMode === mode)?.roomCode).toBeTruthy();
    const roomCode = h.framesReceived.find(m => m.type === 'ROOM_CREATED' && m.gameMode === mode).roomCode;
    const p = await page({ width: 412, height: 917 });
    await join(p, roomCode, mode);
    await expect(p.locator(mode === 'CodeBlock' ? '#codeblock-player-root .cb-p-lobby-viewport' : '#waiting-typbyt')).toBeVisible();
  }
  assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(artifacts, 'result.json'), JSON.stringify({ passed: true, code, config: applied.config, checks: [...(process.env.ALTC4_QA_AUDIO === '1' ? ['local SFX playback, private verdict counts, mute, pause/resume, silent lobby, host music starts in round and stops at results'] : []), 'both player roles reload with same identity, role and readiness', 'Leave clears credential and permits rejoining', 'real menu', 'two isolated player contexts', 'one Ready blocks Start', `${panelCount} ${language} puzzles checked, wrong costs one heart, private verdicts`, 'all Results', 'same code and Ready reset', 'other mode shared entries'], pageErrors: errors }, null, 2));
  console.log(`PASS: ${language}/${panelCount}: shared lobby, wrong -1 heart, ${process.env.ALTC4_QA_OUTCOME === 'loss' ? 'chances_exhausted' : 'all_solved'}, same-code return; desktop/mobile screenshots.`);
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  for (const context of contexts) await context.close();
  await browser?.close();
  for (const ws of wss.clients) ws.terminate();
  await new Promise(resolve => server.close(resolve));
  if (hostServer) await new Promise(resolve => hostServer.close(resolve));
});
