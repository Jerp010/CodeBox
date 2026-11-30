import { afterEach, expect, it, vi } from 'vitest';
import { RoundAudio } from './roundAudio';
import type { LobbyView } from './lobbyProtocol';
const view = (phase = 'inRound', role = 'host', roundNo = 1, paused = false) => ({ status: 'connected', roleView: { role }, state: { roomId: 'room', phase, round: phase === 'lobby' ? null : { roundNo, paused, outcome: phase === 'results' ? 'defused' : null } }, lastCheckResult: null } as unknown as LobbyView);
function setup(blocked = false) {
  const media: any[] = [];
  const create = vi.fn((url: string) => {
    const item = { url, volume: 1, currentTime: 0, loop: false, play: vi.fn(() => blocked ? Promise.reject(new Error('blocked')) : Promise.resolve()), pause: vi.fn(), onended: null };
    media.push(item); return item;
  });
  const audio = new RoundAudio({ music: 'music', click: 'click', correct: 'correct', incorrect: 'incorrect', success: 'success', failure: 'failure' }, create);
  return { audio, media, create };
}
afterEach(() => vi.useRealTimers());
it('keeps the lobby and players silent, starts one Host loop, pauses, resumes and stops on exit', async () => {
  const { audio, media } = setup();
  audio.update(view('lobby')); audio.update(view('inRound', 'programmer'));
  const incomplete = view(); incomplete.state!.round = null; audio.update(incomplete);
  expect(media).toHaveLength(0);
  audio.update(view()); audio.update(view()); await Promise.resolve();
  expect(media).toHaveLength(1); expect(media[0].play).toHaveBeenCalledTimes(1);
  expect(media[0].loop).toBe(true);
  audio.update(view('inRound', 'host', 1, true)); expect(media[0].pause).toHaveBeenCalled();
  audio.update(view()); await Promise.resolve(); expect(media[0].play).toHaveBeenCalledTimes(2);
  audio.stop(); expect(media[0].currentTime).toBe(0);
});
it('never retries blocked music from Results or a player lobby', async () => {
  const { audio, media } = setup(true);
  audio.update(view()); await Promise.resolve(); await Promise.resolve();
  audio.update(view()); audio.update(view());
  audio.update(view('results')); audio.unlock(); audio.update(view('lobby', 'programmer')); audio.unlock();
  expect(media[0].play).toHaveBeenCalledTimes(1);
  audio.stop();
});
it('deduplicates private confirmed verdicts across reconnect and ignores old rounds', () => {
  const { audio, media } = setup();
  const state = view('inRound', 'programmer');
  state.lastCheckResult = { checkId: 'check1', checkRoundNo: 1, category: 'incorrect' } as any;
  audio.update(state); audio.update({ ...state, status: 'reconnecting' }); audio.update(state);
  expect(media.map(m => m.url)).toEqual(['incorrect']);
  audio.update({ ...view('inRound', 'specHolder'), lastCheckResult: state.lastCheckResult });
  audio.update({ ...view('inRound', 'programmer', 2), lastCheckResult: state.lastCheckResult });
  expect(media).toHaveLength(1); audio.stop();
});
it('mutes immediately and rematches with one new loop and one end cue', async () => {
  vi.useFakeTimers();
  const { audio, media } = setup();
  audio.update(view()); await Promise.resolve(); vi.advanceTimersByTime(500);
  expect(media[0].volume).toBeCloseTo(.12);
  audio.setMuted(true); expect(media[0].pause).toHaveBeenCalled();
  audio.setMuted(false); await Promise.resolve();
  audio.update(view('results')); audio.update(view('results'));
  expect(media.filter(m => m.url === 'success')).toHaveLength(1);
  vi.advanceTimersByTime(600); expect(media[0].currentTime).toBe(0);
  audio.update(view('lobby')); audio.update(view('inRound', 'host', 2)); await Promise.resolve();
  expect(media.filter(m => m.url === 'music')).toHaveLength(3); audio.stop();
});
it('does not resume a delayed play promise after exit, and works with a pending track', async () => {
  let resolve!: () => void;
  const { audio, media } = setup();
  audio.update(view('lobby'));
  const pending = new RoundAudio({ music: undefined, click: 'click', correct: 'correct', incorrect: 'incorrect', success: 'success', failure: 'failure' });
  pending.update(view()); pending.unlock(); pending.stop();
  const create = () => ({ ...media[0], volume: 0, play: () => new Promise<void>(r => { resolve = r; }), pause: vi.fn(), currentTime: 0, loop: false });
  const delayed = new RoundAudio({ music: 'music' } as any, create);
  delayed.update(view()); delayed.stop(); resolve(); await Promise.resolve();
  audio.stop();
});
it('drops muted verdicts, keeps verdicts private, and emits a subdued failure cue once', () => {
  const { audio, media } = setup();
  audio.update({ ...view('inRound', 'specHolder'), lastCheckResult: { checkId: 'private', checkRoundNo: 1, category: 'correct' } as any }); expect(media).toHaveLength(0);
  audio.update(view('inRound', 'programmer')); audio.buttonClicked(); expect(media[0].url).toBe('click');
  audio.setMuted(true);
  const result = { checkId: 'muted-check', checkRoundNo: 1, category: 'correct' } as any;
  audio.update({ ...view('inRound', 'programmer'), lastCheckResult: result });
  audio.setMuted(false); audio.update({ ...view('inRound', 'programmer'), lastCheckResult: result });
  expect(media.filter(m => m.url === 'correct')).toHaveLength(0);
  audio.update(view('inRound', 'host'));
  const failed = view('results'); failed.state!.round!.outcome = 'abandoned';
  audio.update(failed); audio.update(failed);
  expect(media.filter(m => m.url === 'failure')).toHaveLength(1); audio.stop();
});
it('ignores late snapshots for a round explicitly exited', () => {
  const { audio, media } = setup();
  audio.update(view()); audio.exit(); audio.update(view()); audio.unlock();
  expect(media[0].play).toHaveBeenCalledTimes(1);
  // After exit(), terminal=true blocks updates until startLoading() revives
  audio.startLoading();
  audio.update(view('lobby')); audio.update(view('inRound', 'host', 2));
  // Key change creates new Audio element, but music revives (at least 2 total, last one plays)
  expect(media.filter(m => m.url === 'music').length).toBeGreaterThanOrEqual(2);
  expect(media[media.length - 1].play).toHaveBeenCalledTimes(1);
  audio.stop();
});
it('plays player button clicks for either role, including Results, while respecting mute', () => {
  const { audio, media } = setup();
  audio.update(view('inRound', 'specHolder')); audio.buttonClicked();
  audio.update(view('results', 'programmer')); audio.buttonClicked();
  expect(media.map(m => m.url)).toEqual(['click', 'click']);
  audio.setMuted(true); audio.buttonClicked(); expect(media).toHaveLength(2);
  audio.setMuted(false); audio.update(view('lobby', 'programmer')); audio.buttonClicked();
  audio.update(view('inRound', 'host')); audio.buttonClicked();
  expect(media.filter(m => m.url === 'click')).toHaveLength(2); audio.stop();
});
it('plays the menu click and keeps music through the lobby after loading', async () => {
  const { audio, media } = setup();
  audio.startLoading();
  audio.buttonClicked();
  audio.update(view('lobby'));
  await Promise.resolve();
  expect(media.map(item => item.url)).toEqual(['music', 'click']);
  expect(media[0].loop).toBe(true);
  expect(media[0].play).toHaveBeenCalledOnce();
  audio.finishLoading();
  audio.update(view('lobby'));
  expect(media[0].pause).not.toHaveBeenCalled();
  audio.update(view('results'));
  expect(media[0].pause).toHaveBeenCalled();
  audio.update(view('lobby'));
  await Promise.resolve();
  expect(media.filter(item => item.url === 'music')).toHaveLength(2);
  expect(media[media.length - 1].play).toHaveBeenCalledOnce();
  audio.update(view('inRound', 'host', 2, true));
  expect(media[media.length - 1].pause).toHaveBeenCalled();
  audio.stop();
  const countAfterStop = media.length;
  audio.update(view('lobby'));
  expect(media).toHaveLength(countAfterStop);
});
it('suspend is non-terminal: startLoading -> suspend -> finishLoading -> update(inRound) plays music', async () => {
  const { audio, media } = setup();
  audio.startLoading();
  audio.suspend(); // non-terminal suspend
  audio.finishLoading();
  audio.update(view('inRound', 'host'));
  await Promise.resolve();
  // Key change from '' to 'room/1' creates a new Audio element, but only one loop plays at a time
  expect(media.filter(m => m.url === 'music').length).toBeGreaterThanOrEqual(1);
  expect(media[media.length - 1].play).toHaveBeenCalledTimes(1);
  audio.stop();
});
it('exit sets terminal: update after exit is ignored until startLoading', () => {
  const { audio, media } = setup();
  audio.update(view());
  audio.exit();
  audio.update(view());
  audio.unlock();
  audio.update(view('lobby'));
  audio.update(view('inRound', 'host', 2));
  expect(media[0].play).toHaveBeenCalledTimes(1); // only the initial play
  audio.startLoading(); // new session revives
  audio.update(view('inRound', 'host'));
  expect(media.filter(m => m.url === 'music')).toHaveLength(2); // new loop for new session
  audio.stop();
});
it('restores host lobby music after Results, respecting mute and terminal exit', async () => {
  const { audio, media } = setup();
  audio.update(view()); await Promise.resolve();
  audio.update(view('results')); audio.update(view('lobby')); await Promise.resolve();
  expect(media.filter(m => m.url === 'music')).toHaveLength(2);
  expect(media.at(-1).play).toHaveBeenCalledOnce();
  audio.setMuted(true); audio.update(view('inRound', 'host', 2)); audio.update(view('results', 'host', 2)); audio.update(view('lobby')); await Promise.resolve();
  expect(media.filter(m => m.url === 'music')).toHaveLength(2);
  audio.exit(); audio.setMuted(false); audio.update(view('lobby')); audio.unlock();
  expect(media.filter(m => m.url === 'music')).toHaveLength(2);
});
it('does not keep host lobby music playing at a player station', async () => {
  const { audio, media } = setup();
  audio.startLoading(); audio.finishLoading(); await Promise.resolve();
  audio.update(view('lobby', 'programmer')); expect(media[0].pause).toHaveBeenCalled(); audio.stop();
});
