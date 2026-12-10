// Turn voice (F23). Inject speechSynthesis etc. via setup().
import { emit } from './bus.js';
let E = { synth: globalThis.speechSynthesis, Utt: globalThis.SpeechSynthesisUtterance, store: globalThis.localStorage };
let muted = false;
const seen = new WeakMap(), NOW = 25, MAN = { left: 'turn left', right: 'turn right', slight_left: 'bear left', slight_right: 'bear right',
  sharp_left: 'turn sharp left', sharp_right: 'turn sharp right', uturn: 'make a U-turn', straight: 'continue straight',
  merge: 'merge', fork_left: 'keep left', fork_right: 'keep right', roundabout: 'enter the roundabout',
  ramp_left: 'take the ramp on the left', ramp_right: 'take the ramp on the right', depart: 'head out', arrive: 'arrive' };

export function setup(d) { E = { ...E, ...d }; muted = E.store?.getItem('mm.mute') === 'true'; }
const speak = (text, vol) => {
  const u = new E.Utt(text);
  u.volume = vol;
  const vs = E.synth.getVoices?.() || [];
  u.voice = vs.find((v) => v.lang === 'en-CA') || vs.find((v) => v.lang === 'en-US') || null;
  E.synth.speak(u);
};
export const prime = () => E.synth && speak('', 0); // silent, inside START tap
export function say(text) {
  if (muted || !E.synth) return;
  E.synth.cancel();
  speak(text, 1);
}
export function setMute(b) {
  muted = !!b; E.store?.setItem('mm.mute', String(muted));
  if (muted) E.synth?.cancel();
  emit('voice:mute', { on: muted });
}
export function phrase(step, distM) {
  if (step.man === 'arrive') return 'You have arrived';
  const act = (MAN[step.man] || 'continue') + (step.road ? ` onto ${step.road}` : '');
  if (distM <= NOW) return act[0].toUpperCase() + act.slice(1);
  const d = distM >= 1000 ? `${+(distM / 1000).toFixed(1)} kilometre${distM >= 1500 ? 's' : ''}` : `${Math.round(distM)} metres`;
  return `In ${d}, ${act}`;
}
// Call per nav:step. Speaks tightest newly crossed threshold, once per step.
export function announce(step, distM, speed = 0) {
  const th = speed >= 22 ? [NOW, 400, 1000] : [NOW, 100, 300];
  const k = th.find((t) => distM <= t);
  if (k === undefined) return;
  const s = seen.get(step) || seen.set(step, new Set()).get(step);
  if (s.has(k)) return;
  th.filter((t) => t >= k).forEach((t) => s.add(t));
  say(phrase(step, k));
}
