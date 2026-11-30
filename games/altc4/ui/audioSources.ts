import click from './assets/audio/click.wav';
import correct from './assets/audio/correct.wav';
import incorrect from './assets/audio/incorrect.wav';
import success from './assets/audio/success.wav';
import failure from './assets/audio/failure.wav';
import type { AudioSources } from './roundAudio';

// Deliberately empty until the cleared, exact track is supplied. No fallback song or remote URL.
const tracks = import.meta.glob<string>('./assets/audio/sneak-and-seek-monster.{mp3,ogg,wav}', { eager: true, query: '?url', import: 'default' });
export const audioSources: AudioSources = { music: Object.values(tracks)[0], click, correct, incorrect, success, failure };
