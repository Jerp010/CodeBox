'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const QRCode = require('qrcode');
const { chromium, expect } = require('@playwright/test');
const { server, wss, setPublicPlayerUrl } = require('../server/networking/websocket');
const { getRoom } = require('../server/rooms/roomManager');
const { puzzles } = require('../dist-server/games/altc4/data/puzzles');
const artifacts = path.resolve(__dirname, '../artifacts/pr25-ui-audio');
let browser, hostServer, hostUrl, backendUrl;
const contexts = [], errors = [], checks = [];
async function page(options = {}) {
  const context = await browser.newContext({ viewport: options.viewport || { width: 1440, height: 1024 } });
  contexts.push(context);
  await context.addInitScript(({ port, fakeState }) => {
    window.__media = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!window.__media.includes(this)) window.__media.push(this);
      return play.call(this);
    };
    const NativeSocket = window.WebSocket;
    if (fakeState !== undefined) {
      window.WebSocket = class extends EventTarget {
        static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
        readyState = fakeState; sent = [];
        constructor(url) { super(); this.url = String(url); window.__socket = this; }
        send(raw) { this.sent.push(JSON.parse(raw)); }
        close() { this.readyState = 3; this.dispatchEvent(new Event('close')); }
        open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
        reply(payload) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(payload) })); }
      };
    } else window.WebSocket = class extends NativeSocket {
      constructor(url, protocols) { super(String(url).replace('ws://localhost:3000', `ws://localhost:${port}`), protocols); window.__socket = this; }
    };
  }, { port: server.address().port, fakeState: options.fakeState });
  const p = await context.newPage(); p.setDefaultTimeout(12000); p.frames = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('websocket', socket => socket.on('framereceived', frame => { try { p.frames.push(JSON.parse(frame.payload.toString())); } catch {} }));
  return p;
}
async function choose(p, mode) {
  const folder = p.locator(`.folder-trigger[data-mode="${mode}"]`);
  await folder.focus(); await folder.press('Enter');
}
const created = mode => ({ type: 'ROOM_CREATED', gameMode: mode, roomCode: 'ABC234', roomId: 'fake-room', maxPlayers: mode === 'AltC4' ? 2 : 8, playerUrl: 'https://join.example' });
async function fakeChecks() {
  for (const mode of ['AltC4', 'TypeByte']) {
    const p = await page({ fakeState: 3 }); await p.goto(hostUrl); await choose(p, mode);
    await expect(p.locator('#main-menu')).toBeVisible(); await expect(p.locator('#room-creation-status')).toContainText('refresh'); await p.close();
    const queued = await page({ fakeState: 0 }); await queued.goto(hostUrl); await choose(queued, mode);
    await queued.getByRole('button', { name: 'Back to menu', exact: true }).click();
    await queued.evaluate(() => window.__socket.open());
    assert.equal(await queued.evaluate(() => window.__socket.sent.filter(m => m.type === 'CREATE_ROOM').length), 0);
    await expect(queued.locator('#main-menu')).toBeVisible(); await queued.close();
    const delayed = await page({ fakeState: 1 }); await delayed.goto(hostUrl); await choose(delayed, mode);
    await delayed.evaluate(payload => window.__socket.reply(payload), created(mode));
    await delayed.keyboard.press('Escape'); await expect(delayed.locator('#main-menu')).toBeVisible();
    await expect(delayed.locator('#tb-exit-modal')).toHaveCount(0);
    await delayed.waitForTimeout(2300); await expect(delayed.locator(mode === 'AltC4' ? '#lobby-altc4' : '#lobby-typbyt')).toBeHidden();
    assert.equal(await delayed.evaluate(() => window.__socket.sent.filter(m => m.type === 'END_ROOM').length), 1); await delayed.close();
  }
  const late = await page({ fakeState: 1 }); await late.goto(hostUrl); await late.clock.install(); await choose(late, 'AltC4');
  await late.clock.fastForward(10001); await expect(late.locator('#main-menu')).toBeVisible();
  await late.evaluate(payload => window.__socket.reply(payload), created('AltC4'));
  assert.equal(await late.evaluate(() => window.__socket.sent.at(-1).type), 'END_ROOM');
  await expect(late.locator('#lobby-altc4')).toBeHidden(); await late.close();
  for (const viewport of [{ width: 1440, height: 1024 }, { width: 1280, height: 720 }]) {
    const p = await page({ fakeState: 1, viewport }); await p.goto(hostUrl); await choose(p, 'TypeByte');
    const dimensions = () => p.locator('.typebyte-loading-screen').evaluate(el => ({ font: getComputedStyle(document.documentElement).fontSize, height: el.getBoundingClientRect().height, width: el.getBoundingClientRect().width }));
    const before = await dimensions(); await p.evaluate(payload => window.__socket.reply(payload), created('TypeByte'));
    await p.waitForTimeout(200); assert.deepEqual(await dimensions(), before); await expect(p.locator('#typebyte-lobby')).toHaveCount(0);
    await p.screenshot({ path: path.join(artifacts, `typebyte-loading-${viewport.width}.png`) });
    await expect(p.locator('#typebyte-lobby')).toBeVisible(); await p.close();
  }
  console.log('PASS: simulated recovery and loading-size checks');
  checks.push('offline/connecting/cancel/late-room/timeout recovery; no Escape modal during loading; stable TypeByte loading dimensions at two sizes');
}
async function qrJoin(host, mode, name) {
  const root = host.locator({ AltC4: '#lobby-altc4', TypeByte: '#lobby-typbyt', CodeBlock: '#lobby-cdblck' }[mode]);
  await expect(root.locator('.player-qr')).toBeVisible();
  const code = await host.evaluate(() => window.codeboxRoom.roomCode);
  const joinUrl = `${backendUrl}/?roomCode=${code}`;
  const encoded = await QRCode.toDataURL(joinUrl, { errorCorrectionLevel: 'H', margin: 2, width: 240, color: { dark: '#000000', light: '#ffffff' } });
  const actual = await root.locator('.player-qr img').getAttribute('src');
  const samePixels = await host.evaluate(async ({ actual, expected }) => {
    const pixels = async src => {
      const image = new Image(); image.src = src; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      return Array.from(ctx.getImageData(0, 0, image.width, image.height).data);
    };
    const a = await pixels(actual), b = await pixels(expected);
    return a.length === b.length && a.every((value, i) => value === b[i]);
  }, { actual, expected: encoded });
  assert.equal(samePixels, true, 'QR pixels encode the expected room-specific player URL');
  const p = await page({ viewport: { width: 412, height: 917 } }); await p.goto(joinUrl);
  await expect(p.locator('#room-code')).toHaveValue(code); await p.locator('#player-nickname').fill(name); await p.locator('#join-button').click();
  return p;
}
async function music(p, track, playing) {
  await expect.poll(() => p.evaluate(({ track }) => window.__media.some(m => m.src.includes(track) && !m.paused), { track })).toBe(playing);
}
async function realChecks() {
  // Cancel after the shared adapter has admitted a room, then close its socket.
  const cancel = await page(); await cancel.goto(hostUrl); await choose(cancel, 'AltC4');
  await cancel.waitForFunction(() => !!window.codeboxRoom?.roomCode);
  await cancel.waitForTimeout(100);
  await cancel.getByRole('button', { name: 'Back to menu', exact: true }).click();
  await cancel.evaluate(() => window.__socket.close()); await cancel.waitForTimeout(6500);
  await expect(cancel.locator('#main-menu')).toBeVisible(); await expect(cancel.locator('#lobby-altc4')).toBeHidden(); await cancel.close();
  console.log('PASS: admitted room cancellation');
  checks.push('admitted Alt+C4 cancellation followed by socket close does not resurrect the lobby');

  const h = await page(); await h.goto(hostUrl); await choose(h, 'AltC4');
  const a = await qrJoin(h, 'AltC4', 'Alpha'), b = await qrJoin(h, 'AltC4', 'Beta');
  await h.locator('#altc4-return-menu').click(); await expect(h.locator('#tb-exit-modal')).toBeVisible(); await h.locator('#tb-exit-resume-btn').click();
  await music(h, 'sneak-and-seek-monster', true);
  await a.locator('#altc4-player-ready').click(); await b.locator('#altc4-player-ready').click(); await h.locator('#altc4-start').click();
  await expect(h.getByTestId('host-round-view')).toBeVisible();
  await h.getByRole('button', { name: 'Mute Alt+C4 audio', exact: true }).click();
  await music(h, 'sneak-and-seek-monster', false);
  await h.getByRole('button', { name: 'Unmute Alt+C4 audio', exact: true }).click();
  await music(h, 'sneak-and-seek-monster', true);
  await h.keyboard.press('Escape'); await expect(h.locator('#tb-exit-modal')).toBeVisible(); await h.keyboard.press('Escape'); await expect(h.locator('#tb-exit-modal')).toHaveCount(0);
  await h.getByTestId('host-return-main-menu').click(); await h.locator('#tb-exit-resume-btn').click();
  const programmer = (await a.locator('#altc4-assigned-role').textContent()).includes('Programmer') ? a : b;
  const start = programmer.frames.find(m => (m.payload?.lobbyState?.phase || m.payload?.phase) === 'inRound' && m.payload?.roleView?.panels?.length);
  assert(start, 'server supplied nonempty in-round programmer panels');
  for (const panel of start.payload.roleView.panels) {
    const definition = puzzles.find(p => p.panelId === panel.panelId);
    await programmer.waitForTimeout(1100);
    await programmer.getByTestId(`workshop-panel-${panel.manualId}`).click();
    for (const [slot, value] of Object.entries(definition.referenceEdits)) await programmer.getByTestId(`slot-input-${slot}`).fill(value);
    await programmer.getByTestId('editor-submit-check').click();
    if (start.payload.roleView.panels.indexOf(panel) < start.payload.roleView.panels.length - 1) await expect(h.getByTestId(`bomb-slot-${start.payload.roleView.panels.indexOf(panel)}`)).toHaveAttribute('data-solved', 'true');
    if (start.payload.roleView.panels.indexOf(panel) < start.payload.roleView.panels.length - 1) await programmer.getByTestId('editor-back-button').click();
  }
  await expect(h.getByTestId('round-results-view')).toBeVisible();
  await music(h, 'sneak-and-seek-monster', false);
  await h.getByTestId('host-return-main-menu').click(); await h.locator('#tb-exit-resume-btn').click();
  await h.getByTestId('back-to-lobby-button').click(); await expect(h.locator('#lobby-altc4')).toBeVisible();
  await music(h, 'sneak-and-seek-monster', true);
  await h.locator('#altc4-return-menu').click(); await h.locator('#tb-exit-confirm-btn').click();
  await expect(h.locator('#main-menu')).toBeVisible(); await music(h, 'sneak-and-seek-monster', false);
  checks.push('Alt+C4 QR join, lobby/round/results modal Resume and Escape, real defuse, mute/unmute, Results silence and Results-to-lobby music, and confirmed exit');

  for (const mode of ['TypeByte', 'CodeBlock']) {
    await choose(h, mode); const p = await qrJoin(h, mode, mode);
    await expect(p.locator(mode === 'TypeByte' ? '#waiting-typbyt' : '#codeblock-player-root .cb-p-lobby-viewport')).toBeVisible();
    const code = await h.evaluate(() => window.codeboxRoom.roomCode);
    await h.keyboard.press('Escape'); await expect(h.locator('#tb-exit-modal')).toBeVisible(); await h.locator('#tb-exit-confirm-btn').click();
    await expect(h.locator('#main-menu')).toBeVisible(); await expect.poll(() => getRoom(code)).toBeNull();
    await p.close();
  }
  checks.push('QR content and joining preserved for TypeByte and CodeBlock; exit modal returns to menu');
  await h.screenshot({ path: path.join(artifacts, 'menu-after-exits.png') });
}
async function main() {
  fs.mkdirSync(artifacts, { recursive: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); backendUrl = `http://localhost:${server.address().port}`; setPublicPlayerUrl(backendUrl);
  const app = express(); app.use(express.static(path.resolve(__dirname, '../apps/host/dist'))); hostServer = http.createServer(app);
  await new Promise(resolve => hostServer.listen(0, '127.0.0.1', resolve)); hostUrl = `http://localhost:${hostServer.address().port}`;
  browser = await chromium.launch({ headless: process.env.PR25_HEADED !== '1', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  await fakeChecks(); await realChecks(); assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(artifacts, 'result.json'), JSON.stringify({ passed: true, checks, pageErrors: errors }, null, 2));
  console.log('PASS', checks.join('\n'));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  for (const context of contexts) await context.close(); await browser?.close();
  for (const socket of wss.clients) socket.terminate();
  await new Promise(resolve => server.close(resolve)); if (hostServer) await new Promise(resolve => hostServer.close(resolve));
});
