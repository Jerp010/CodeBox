import { useEffect, useReducer } from 'react';
import type { RoundAudio } from './roundAudio';

export function AudioControls({ audio, host }: { audio: RoundAudio; host: boolean }) {
  const [, redraw] = useReducer(n => n + 1, 0);
  useEffect(() => audio.subscribe(redraw), [audio]);
  return <div className="altc4-audio-controls">
    <button type="button" className="altc4-button altc4-return-menu" aria-pressed={audio.muted}
      aria-label={audio.muted ? 'Unmute Alt+C4 audio' : 'Mute Alt+C4 audio'}
      onClick={() => {
        audio.setMuted(!audio.muted);
        try { localStorage.setItem('altc4.audio.muted', String(audio.muted)); } catch { /* Storage is optional. */ }
      }}>{audio.muted ? 'Unmute' : 'Mute'}</button>
    {host && audio.blocked && !audio.muted && <button type="button" className="altc4-button altc4-return-menu" onClick={() => audio.unlock()}>Enable music</button>}
  </div>;
}
