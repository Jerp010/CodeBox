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
const artifacts = path.resolve(__dirname, '../artifacts/altc4/shared-lobby');
let browser, hostServer;
const contexts = [];
const errors = [];
async function page(viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  const p = await context.newPage();
  p.framesReceived = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
    try { p.framesReceived.push(JSON.parse(payload.toString())); } catch {}
  }));
  return p;
}
async function join(p, code, name) {
  await p.goto('http://localhost:3000');
  await expect(p.locator('#join-button')).toBeEnabled();
  await p.locator('#player-nickname').fill(name);
  await p.locator('#room-code').fill(code);
  await p.locator('#join-button').click();
}
async function main() {
  fs.mkdirSync(artifacts, { recursive: true });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(3000, resolve); });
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
  await host.locator('#altc4-configure').click();
  await host.locator('#altc4-duration').fill('5');
  await host.locator('#altc4-panels').fill('3');
  await host.locator('input[name="language"][value="java"]').check();
  const beforeApply = host.framesReceived.length;
  await host.locator('.altc4-settings-apply').click();
  await expect(host.locator('#altc4-settings-dialog')).not.toBeVisible();
  const applied = host.framesReceived.slice(beforeApply).find(m => m.type === 'lobby_state' && m.payload.requestId).payload;
  assert.equal(applied.config.durationSec, 300);
  assert.equal(applied.config.panelCount, 3);
  assert.equal(applied.phase, 'lobby');
  await a.locator('#altc4-player-ready').click();
  await expect(host.locator('#altc4-host-status')).toContainText('1/2 Ready');
  await expect(host.locator('#altc4-start')).toBeDisabled();
  for (const p of [host, a, b]) await expect(p.locator('#altc4-shared-round')).toBeHidden();
  await b.locator('#altc4-player-ready').click();
  await expect(host.locator('#altc4-start')).toBeEnabled();
  await host.screenshot({ path: path.join(artifacts, 'lobby.png') });
  await host.locator('#altc4-start').click();
  await expect(host.getByTestId('host-round-view')).toBeVisible();
  getRoom(code).creatorConnection.close();
  await expect.poll(() => host.framesReceived.some(m => m.type === 'resumed')).toBe(true);
  await expect(host.getByTestId('host-round-view')).toBeVisible();
  const programmer = (await a.locator('#altc4-assigned-role').textContent()) === 'Programmer' ? a : b;
  const spec = programmer === a ? b : a;
  await expect(programmer.getByTestId('programmer-round-view')).toBeVisible();
  await expect(spec.getByTestId('spec-holder-round-view')).toBeVisible();
  for (const p of [host, programmer, spec]) {
    await expect(p.locator('#altc4-shared-round .altc4-topbar')).toBeVisible();
    await expect(p.locator('#altc4-shared-round .altc4-live-banner')).toBeVisible();
    await expect(p.locator('#altc4-shared-round .altc4-lobby-shell')).toBeVisible();
  }
  for (const [p, testId, left] of [[host, 'host-round-view', '24px'], [programmer, 'programmer-round-view', '12px'], [spec, 'spec-holder-round-view', '12px']]) {
    await expect(p.getByTestId(testId)).toHaveCSS('padding-left', left);
    await expect(p.getByTestId(testId)).toHaveCSS('padding-top', '16px');
  }
  const started = programmer.framesReceived.find(m => (m.payload?.lobbyState?.phase || m.payload?.phase) === 'inRound');
  assert.equal((started.payload.lobbyState || started.payload).config.durationSec, 300);
  assert.equal(started.payload.roleView.panels.length, 3);
  await Promise.all([host.screenshot({ path: path.join(artifacts, 'host-round.png') }), programmer.screenshot({ path: path.join(artifacts, 'programmer-round.png') }), spec.screenshot({ path: path.join(artifacts, 'spec-round.png') })]);
  for (const [p, name] of [[programmer, 'programmer'], [spec, 'spec']]) {
    await p.setViewportSize({ width: 1280, height: 800 });
    await expect(p.getByTestId(name === 'programmer' ? 'programmer-round-view' : 'spec-holder-round-view')).toHaveCSS('padding-left', '24px');
    await p.screenshot({ path: path.join(artifacts, `${name}-desktop.png`) });
    await p.setViewportSize({ width: 412, height: 917 });
  }
  for (const panel of started.payload.roleView.panels) {
    const definition = puzzles.find(p => p.panelId === panel.panelId);
    await programmer.getByTestId(`workshop-panel-${panel.manualId}`).click();
    for (const [slot, value] of Object.entries(definition.referenceEdits)) await programmer.getByTestId(`slot-input-${slot}`).fill(value);
    await expect(programmer.getByTestId('slot-input-edit')).toHaveCSS('padding-left', '8px');
    await programmer.getByTestId('editor-submit-check').click();
    if (started.payload.roleView.panels.indexOf(panel) < 2) {
      await expect(programmer.getByTestId('programmer-progress')).toContainText(`${started.payload.roleView.panels.indexOf(panel) + 1} / 3`);
      await programmer.getByTestId('editor-back-button').click();
    }
  }
  for (const p of [host, a, b]) await expect(p.getByTestId('round-results-view')).toBeVisible();
  await host.screenshot({ path: path.join(artifacts, 'results.png') });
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
  await host.evaluate(roomCode => document.dispatchEvent(new CustomEvent('codebox:end-room-request', { detail: { roomCode } })), code);
  await expect(host.locator('#main-menu')).toBeVisible();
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
  fs.writeFileSync(path.join(artifacts, 'result.json'), JSON.stringify({ passed: true, code, config: applied.config, checks: ['real menu', 'two isolated player contexts', 'one Ready blocks Start', 'three Java puzzles checked', 'all Results', 'same code and Ready reset', 'other mode shared entries'], pageErrors: errors }, null, 2));
  console.log('PASS: shared menu -> same-code lobby -> Java/3/300s -> Ready gate -> round -> Results -> same-code lobby; other mode entries load.');
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  for (const context of contexts) await context.close();
  await browser?.close();
  for (const ws of wss.clients) ws.terminate();
  await new Promise(resolve => server.close(resolve));
  if (hostServer) await new Promise(resolve => hostServer.close(resolve));
});
