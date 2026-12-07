import type { LobbyView } from './lobbyProtocol';

export interface AudioSources {
  music?: string;
  click: string;
  correct: string;
  incorrect: string;
  success: string;
  failure: string;
}
type Media = Pick<HTMLAudioElement, 'play' | 'pause' | 'volume' | 'currentTime' | 'loop' | 'onended'>;

/** One station, one current round. Autoplay retries always consult current server state. */
export class RoundAudio {
  private view: LobbyView | null = null;
  private key = '';
  private exitedKey: string | null = null;
  private observedActive = false;
  private ended = false;
  private seen = new Set<string>();
  private music: Media | null = null;
  private playing = false;
  private starting = false;
  private fadeTimer: ReturnType<typeof setInterval> | undefined;
  private effects = new Set<Media>();
  private listeners = new Set<() => void>();
  private loading = false;
  private lobbyMusic = false;
  private terminal = false;
  private lobbyMusicEnabled = false;
  muted = false;
  blocked = false;
  get trackPending() { return !this.sources.music; }

  constructor(private sources: AudioSources, private create: (url: string) => Media = url => new Audio(url)) {}
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private notify() { for (const listener of this.listeners) listener(); }
  private wantsMusic() {
    return !this.muted && (((this.loading || (this.lobbyMusic && (!this.view || (this.view.status === 'connected' && this.view.roleView?.role === 'host' && this.view.state?.phase === 'lobby')))) && !!this.sources.music) ||
      (this.view?.status === 'connected' && this.view.roleView?.role === 'host' &&
      this.view.state?.phase === 'inRound' && !!this.view.state.round && !this.view.state.round.paused && !this.view.state.round?.outcome));
  }
  update(view: LobbyView) {
    if (this.terminal) return;
    const round = view.state?.round;
    const key = round ? `${view.state?.roomId}/${round.roundNo}` : '';
    if (key && key === this.exitedKey) return;
    if (key !== this.key) {
      const keepLobbyMusic = this.lobbyMusicEnabled;
      this.exitedKey = null;
      this.stop(); this.key = key; this.seen.clear(); this.observedActive = false; this.ended = false;
      this.lobbyMusicEnabled = keepLobbyMusic;
      this.lobbyMusic = keepLobbyMusic && (!view.state || view.state.phase === 'lobby');
    }
    this.view = view;
    if (round && view.state?.phase === 'inRound' && view.status === 'connected' && view.roleView?.role === 'host') {
      this.lobbyMusicEnabled = true;
    }
    if (round && view.state?.phase === 'inRound') this.observedActive = true;
    const terminal = view.state?.phase === 'results' || !!round?.outcome;
    if (terminal && !this.ended) {
      this.ended = true;
      if (this.observedActive && view.roleView?.role === 'host') this.effect(round?.outcome === 'defused' ? 'success' : 'failure');
      if (this.playing) this.fade(0, () => this.haltMusic()); else this.haltMusic();
    } else if (!terminal) {
      if (this.wantsMusic()) this.startMusic(); else this.haltMusic();
    }
    const result = view.lastCheckResult;
    if (result && round && (result.checkRoundNo === undefined || result.checkRoundNo === round.roundNo)) {
      const id = `${key}/${result.checkId}`;
      if (!this.seen.has(id)) {
        this.seen.add(id);
        if (this.observedActive && view.roleView?.role === 'programmer' && (result.category === 'correct' || result.category === 'incorrect')) this.effect(result.category);
      }
    }
  }
  buttonClicked() {
    const role = this.view?.roleView?.role;
    const phase = this.view?.state?.phase;
    if (this.loading || ((role === 'programmer' || role === 'specHolder') && (phase === 'inRound' || phase === 'results') && this.view?.status === 'connected')) this.effect('click');
  }
  startLoading() {
    this.terminal = false;
    this.loading = true;
    this.lobbyMusic = false;
    this.lobbyMusicEnabled = false;
    this.startMusic();
  }
  finishLoading() {
    this.loading = false;
    this.lobbyMusicEnabled = true;
    this.lobbyMusic = !this.view?.state || this.view.state.phase === 'lobby';
    if (this.wantsMusic()) this.startMusic(); else this.haltMusic();
  }
  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) { this.haltMusic(); this.stopEffects(); }
    else if (this.wantsMusic()) this.startMusic();
    this.notify();
  }
/** Called only from a real user gesture; it never queues effects or expired music. */
  unlock() { if (this.wantsMusic()) { this.blocked = false; this.startMusic(); } }

  /** Non-terminal suspend: stops current audio but preserves loading/lobbyMusic/view/terminal. */
  suspend() { this.haltMusic(); this.stopEffects(); }

  private startMusic() {
    if (!this.sources.music || this.blocked || this.playing || this.starting || !this.wantsMusic()) return;
    let media: Media;
    try { media = this.music ??= this.create(this.sources.music); } catch { return; }
    media.loop = true; media.volume = 0;
    this.starting = true;
    try {
      void Promise.resolve(media.play()).then(() => {
        if (this.music !== media) { media.pause(); return; }
        this.starting = false;
        if (!this.wantsMusic()) { media.pause(); return; }
        this.playing = true; this.blocked = false; this.fade(.12); this.notify();
      }).catch(() => {
        if (this.music !== media) return;
        this.starting = false; this.blocked = !!this.wantsMusic(); this.notify();
      });
    } catch { this.starting = false; this.blocked = !!this.wantsMusic(); this.notify(); }
  }
  private fade(target: number, done?: () => void) {
    clearInterval(this.fadeTimer);
    const media = this.music;
    if (!media) return;
    const initial = media.volume;
    let elapsed = 0;
    this.fadeTimer = setInterval(() => {
      elapsed += 25;
      media.volume = initial + (target - initial) * Math.min(1, elapsed / 400);
      if (elapsed >= 400) { clearInterval(this.fadeTimer); this.fadeTimer = undefined; done?.(); }
    }, 25);
  }
  private haltMusic() {
    clearInterval(this.fadeTimer); this.fadeTimer = undefined;
    this.music?.pause(); this.playing = false; this.blocked = false;
  }
  private effect(name: Exclude<keyof AudioSources, 'music'>) {
    if (this.muted) return;
    try {
      const media = this.create(this.sources[name]);
      media.volume = .3; this.effects.add(media);
      media.onended = () => { this.effects.delete(media); };
      void Promise.resolve(media.play()).then(() => { if (!this.effects.has(media) || this.muted) media.pause(); }).catch(() => { this.effects.delete(media); });
    } catch { /* Missing audio or autoplay restrictions must never interrupt gameplay. */ }
  }
  private stopEffects() { for (const media of this.effects) media.pause(); this.effects.clear(); }
  exit() { this.terminal = true; this.exitedKey = this.key; this.stop(); }
  stop() {
    this.loading = false;
    this.lobbyMusic = false;
    this.lobbyMusicEnabled = false;
    this.haltMusic();
    if (this.music) this.music.currentTime = 0;
    this.music = null; this.starting = false; this.stopEffects(); this.view = null;
  }
}
