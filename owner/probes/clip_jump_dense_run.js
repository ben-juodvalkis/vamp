#!/usr/bin/env node
// Back-to-back tap-scrubs in a playing audio clip, recorded to the Arrangement.
//
//   node owner/probes/clip_jump_dense_run.js tracks/<P>/slots/<M>/clip tracks/<R> <out.json> [opts]
//
// opts is JSON: start (beat to record from), bars (per phase), phases (as PHASES
// below; `offs`, a phase's jump points in steps of the bar, replaces every step).
//
// Can Live take a new jump on every step? The clip is a warped one-bar
// metronome loop; every step of a phase jumps to the start of one of its
// beats, so a take of it has a click on every step (accented when beat 1 was
// asked for). Track R takes P's output as its input. Both tracks record into
// the Arrangement: P gives the clip pieces Live cut, R gives the sound.
// Records over whatever the Arrangement holds from `start` on. Read the take with clip_jump_dense_audio.py.
const fs = require('fs');
const osc = require(require('path').resolve(__dirname, '..', '..', 'node_modules', 'osc'));
const [clipPath, recTrack, outPath, optJson] = process.argv.slice(2);
const opts = JSON.parse(optJson || '{}');
if (!outPath) { console.error('usage: clip_jump_dense_run.js <clip> <recTrack> <out.json>'); process.exit(2); }
const SONG_Q = ['q_no_q', 'q_8_bars', 'q_4_bars', 'q_2_bars', 'q_bar', 'q_half', 'q_half_triplet',
  'q_quarter', 'q_quarter_triplet', 'q_eight', 'q_eight_triplet', 'q_sixtenth', 'q_sixtenth_triplet', 'q_thirtytwoth'];
const u = new osc.UDPPort({ localAddress: '0.0.0.0', localPort: 0, remoteAddress: '127.0.0.1', remotePort: 11020 });
let pending = null; const jumpReplies = [];
u.on('message', m => {
  const v = (m.args || [])[0]; let p;
  try { p = JSON.parse(v && typeof v === 'object' ? v.value : v); } catch (e) { p = { raw: v }; }
  if (m.address.endsWith('clip_jump_probe') && p.fire) { jumpReplies.push(p.fire); return; }
  if (pending && pending.address === m.address) { const q = pending; pending = null; clearTimeout(q.timer); q.resolve(p); }
});
const send = (address, args) => u.send({ address, args: args.map(v => typeof v === 'number'
  ? { type: Number.isInteger(v) ? 'i' : 'f', value: v } : { type: 's', value: String(v) }) });
const req = (address, args) => new Promise((resolve, reject) => {
  pending = { address, resolve, timer: setTimeout(() => { pending = null; reject(new Error('timeout ' + address)); }, 4000) };
  send(address, args);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function read(path, attrs) {
  const r = await req('/looping/probe/lom_introspect', [path, attrs.join(','), '']);
  if (r.resolve_error) throw new Error(path + ': ' + r.resolve_error);
  const out = {};
  for (const a of r.attrs) {
    if (a.error) throw new Error(`${path}.${a.name}: ${a.error}`);
    const v = a.value_repr;
    out[a.name] = v === 'True' ? true : v === 'False' ? false : isNaN(parseFloat(v)) ? v : parseFloat(v);
  }
  return out;
}
async function set(path, sets) {
  const r = await req('/looping/probe/lom_set', [path, JSON.stringify(sets), 0]);
  for (const w of r.writes || []) if (w.error) throw new Error(`${path}.${w.chain}: ${w.error}`);
}
const setQ = q => send('/looping/probe/lom_set', ['song', JSON.stringify([['clip_trigger_quantization', q]]), 0]);
const invoke = (p, m) => req('/looping/probe/lom_invoke', [p, m, '', '']);
const jump = (...a) => send('/looping/probe/clip_jump_probe', a);

// step: beats; lead: ms from the call to the step's line; method; flip: the
// fine quantization set only around each call, as the real engine would.
const PHASES = opts.phases || [
  { name: '1/4', step: 1, q: 7, lead: 280 },
  { name: '1/8', step: 0.5, q: 9, lead: 280 },
  { name: '1/16', step: 0.25, q: 11, lead: 280 },
  { name: '1/16 late', step: 0.25, q: 11, lead: 230 },
  { name: '1/16 flip', step: 0.25, q: 11, lead: 280, flip: true },
  { name: '1/32', step: 0.125, q: 13, lead: 245 },
  { name: '1/16 move', step: 0.25, q: 11, lead: 205, method: 'move' },
];
const BEATS = [0, 2, 1, 0, 3, 0, 0, 1, 2, 0, 3, 3, 0, 1, 0, 2];
const START = opts.start || 0, PHASE_BARS = opts.bars || 2, REST_BARS = 1;

async function main() {
  const song = await read('song', ['tempo', 'clip_trigger_quantization', 'is_playing']);
  if (song.is_playing) throw new Error('Live is playing; stop it first');
  const clip = await read(clipPath, ['loop_start', 'loop_end']);
  const baseQ = SONG_Q.indexOf(String(song.clip_trigger_quantization).split('.').pop());
  if (baseQ < 0) throw new Error('unknown quantization');
  const spb = 60000 / song.tempo, loop = clip.loop_end - clip.loop_start;
  const run = { start: START, tempo: song.tempo, loop_len: loop, loop_start: clip.loop_start, phases: [], steps: [] };
  let anchor = -Infinity; // song beats minus wall beats, from the least-delayed read
  const clock = async () => {
    const st = (await read('song', ['current_song_time'])).current_song_time;
    anchor = Math.max(anchor, st - performance.now() / spb); return st;
  };
  const untilBeat = async b => {
    for (;;) { const ms = (b - anchor) * spb - performance.now(); if (ms <= 0) return; await sleep(ms > 30 ? ms - 15 : 1); }
  };
  try {
    await set('song', [['current_song_time', START]]);
    await set('song', [['record_mode', true]]);
    await invoke(clipPath, 'fire');
    for (let i = 0; i < 200 && !(await read(clipPath, ['is_playing'])).is_playing; i++) await sleep(20);
    await sleep(400);
    for (let i = 0; i < 15; i++) await clock();
    const st = await clock();
    const pos = (await read(clipPath, ['playing_position'])).playing_position;
    run.origin = Math.round((st - (pos - clip.loop_start)) / loop) * loop;
    run.record_mode = (await read('song', ['record_mode'])).record_mode;
    if (!run.record_mode) throw new Error('arrangement record is off');
    jump('start', clipPath);
    const natural = b => (((b - run.origin) % loop) + loop) % loop;
    let t = Math.ceil(st / loop) * loop + loop;
    for (const ph of PHASES) {
      const lines = [];
      for (let b = 0; b < PHASE_BARS; b++) {
        const offs = ph.offs || Array.from({ length: loop / ph.step }, (_, i) => i);
        for (const o of offs) lines.push(t + b * loop + o * ph.step);
      }
      lines.push(t + PHASE_BARS * loop);
      const n = lines.length - 1;
      run.phases.push({ ...ph, start: t, end: t + PHASE_BARS * loop });
      const events = [];
      let prevBeat = null, prevLine = null;
      for (let i = 0; i <= n; i++) {
        const line = lines[i], beat = i === n ? natural(line) : BEATS[i % BEATS.length];
        const playing = prevBeat === null ? natural(line) : (prevBeat + line - prevLine) % loop;
        events.push({ phase: ph.name, line, beat, restore: i === n, delta: beat - playing });
        prevBeat = beat; prevLine = line;
      }
      if (!ph.flip) { await untilBeat(t - 2); setQ(ph.q); }
      for (const e of events) {
        await untilBeat(e.line - ph.lead / spb);
        e.sent = performance.now() / spb + anchor;
        if (ph.method === 'move') { if (Math.abs(e.delta) > 1e-6) jump('jump', 'move', e.delta); }
        else {
          if (ph.flip) setQ(ph.q);
          jump('jump', 'scrub', clip.loop_start + e.beat);
          jump('stop_scrub');
          if (ph.flip) setQ(baseQ);
        }
        run.steps.push(e);
      }
      t += (PHASE_BARS + REST_BARS) * loop;
      await sleep(spb);
      setQ(baseQ);
      await sleep(60);
      for (let i = 0; i < 5; i++) await clock();
    }
    await untilBeat(t);
  } finally {
    await set('song', [['record_mode', false]]).catch(e => console.error(e.message));
    await invoke('song', 'stop_playing').catch(e => console.error(e.message));
    setQ(baseQ); jump('stop'); await sleep(200);
    run.fires = jumpReplies;
    fs.writeFileSync(outPath, JSON.stringify(run, null, 1));
    const s = await read('song', ['clip_trigger_quantization', 'is_playing', 'record_mode']);
    console.log(JSON.stringify(s), 'origin', run.origin, 'steps', run.steps.length, 'replies', jumpReplies.length,
      'errors', jumpReplies.filter(f => f.error).length);
  }
}
u.on('ready', () => main().then(() => process.exit(0), e => { console.error(e.stack); process.exit(1); }));
u.open();
