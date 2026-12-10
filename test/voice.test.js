import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, prime, say, setMute, phrase, announce } from '../js/voice.js';
const rig = (mm) => { const log = [], m = new Map(mm ? [['mm.mute', mm]] : []);
  setup({ Utt: class { constructor(t) { this.text = t; } }, store: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) },
    synth: { getVoices: () => [{ lang: 'en-US' }, { lang: 'en-CA' }], cancel: () => log.push('cancel'), speak: (u) => log.push(`${u.text}|${u.volume}|${u.voice.lang}`) } });
  return { log, m }; };
const L = { man: 'left', road: 'Yonge Street' }, R = { man: 'right' };
test('phrase, prime silent, en-CA, cancel first, thresholds once/step, mute', () => {
  const { log, m } = rig();
  assert.equal(phrase(L, 300), 'In 300 metres, turn left onto Yonge Street'); assert.equal(phrase({ man: 'arrive', road: 'X' }, 90), 'You have arrived');
  prime(); say('x'); assert.deepEqual(log, ['|0|en-CA', 'cancel', 'x|1|en-CA']); log.length = 0;
  for (const d of [900, 299, 250, 99, 10]) announce(L, d, 10);
  assert.deepEqual(log.filter((l) => l != 'cancel').map((l) => l.split('|')[0]), ['In 300 metres, turn left onto Yonge Street', 'In 100 metres, turn left onto Yonge Street', 'Turn left onto Yonge Street']);
  log.length = 0; announce(R, 999, 25); announce(R, 399, 25); assert.equal(log[1].split('|')[0], 'In 1 kilometre, turn right'); assert.equal(log[3].split('|')[0], 'In 400 metres, turn right');
  log.length = 0; setMute(true); say('x'); assert.deepEqual(log, ['cancel']); assert.equal(m.get('mm.mute'), 'true');
});
