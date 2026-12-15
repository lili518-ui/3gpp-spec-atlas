// Synthesizes the film's soundtrack: an original score in D minor at 120 BPM
// (one bar = 2 s) and the sound effects, placed on the cues the composition
// exports (render.mjs --events). Writes 48 kHz stereo PCM.
//
// Usage: node video/score.mjs
// Input: <workDir>/tmp/video/events.json   Output: <workDir>/tmp/video/score.wav

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { loadConfig } from '../scripts/config.mjs';

const { workDir } = loadConfig();
const tmp = path.join(workDir, 'tmp/video');
const EV = JSON.parse(fs.readFileSync(path.join(tmp, 'events.json'), 'utf8'));

const SR = 48000, DUR = 120, N = SR * DUR;
const BEAT = 0.5, BAR = 2;
// Buses: dry mix, the part of the music the kick ducks, and the reverb and delay sends.
const bus = () => [new Float32Array(N), new Float32Array(N)];
const dry = bus(), duck = bus(), rev = bus(), dly = bus();

let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const noise = () => rnd() * 2 - 1;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

// Adds a mono signal to a bus with equal-power panning (-1 left … 1 right).
function put(b, i, v, pan = 0) {
  if (i < 0 || i >= N) return;
  const a = (pan + 1) * Math.PI / 4;
  b[0][i] += v * Math.cos(a);
  b[1][i] += v * Math.sin(a);
}
// Topology-preserving state-variable filter; returns [low, band, high].
function svf() {
  let ic1 = 0, ic2 = 0;
  return (x, fc, q = 0.7) => {
    const g = Math.tan(Math.PI * clamp(fc, 20, SR * 0.45) / SR), k = 1 / q;
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    const v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1;
    ic2 = 2 * v2 - ic2;
    return [v2, v1, x - k * v1 - v2];
  };
}
const blep = (t, dt) => (t < dt ? ((t /= dt), t + t - t * t - 1) : t > 1 - dt ? ((t = (t - 1) / dt), t * t + t + t + 1) : 0);

// ---------------------------------------------------------------- instruments

// Pad: five detuned saws per note, slow attack, low-pass, wide stereo.
function pad(t0, dur, notes, gain, cut = 1400, att = 0.9, rel = 1.4) {
  const i0 = Math.floor(t0 * SR), n = Math.floor((dur + rel) * SR);
  notes.forEach((m, ni) => {
    const det = [-0.12, -0.05, 0, 0.06, 0.13];
    det.forEach((d, vi) => {
      const f = mtof(m + d), dt = f / SR, pan = (vi / 2 - 1) * 0.7 * (ni % 2 ? -1 : 1);
      let ph = rnd();
      const flt = svf();
      for (let j = 0; j < n; j++) {
        const t = j / SR;
        const env = Math.min(1, t / att) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / rel));
        ph += dt; if (ph >= 1) ph -= 1;
        const s = 2 * ph - 1 - blep(ph, dt);
        const [lo] = flt(s, cut * (1 + 0.25 * Math.sin(2 * Math.PI * 0.11 * (t0 + t))), 0.8);
        const v = lo * env * gain / det.length;
        put(duck, i0 + j, v, pan);
        if (j % 1 === 0) put(rev, i0 + j, v * 0.5, -pan);
      }
    });
  });
}
// Pluck: saw and square through a fast closing filter, into the delay.
function pluck(t0, m, gain, pan = 0, bright = 1) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(0.6 * SR), f = mtof(m), dt = f / SR;
  let ph = 0, ph2 = 0.25;
  const flt = svf();
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    ph += dt; if (ph >= 1) ph -= 1;
    ph2 += dt * 1.003; if (ph2 >= 1) ph2 -= 1;
    const s = 0.6 * (2 * ph - 1 - blep(ph, dt)) + 0.4 * (ph2 < 0.5 ? 1 : -1);
    const [lo] = flt(s, (700 + 5600 * bright * Math.exp(-t / 0.09)), 1.2);
    const v = lo * Math.exp(-t / 0.16) * Math.min(1, t / 0.002) * gain;
    put(duck, i0 + j, v, pan);
    put(dly, i0 + j, v * 0.55, pan);
    put(rev, i0 + j, v * 0.35, pan);
  }
}
// Sub bass: sine plus a little saturated harmonic.
function bass(t0, dur, m, gain) {
  const i0 = Math.floor(t0 * SR), n = Math.floor((dur + 0.08) * SR), f = mtof(m);
  let ph = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    ph += f / SR;
    const env = Math.min(1, t / 0.006) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / 0.08));
    const s = Math.sin(2 * Math.PI * ph);
    put(duck, i0 + j, Math.tanh(s * 1.8) * 0.7 * env * gain, 0);
  }
}
// Lead: soft saw with vibrato and glide, into delay and reverb.
function lead(t0, dur, m, gain, from = m) {
  const i0 = Math.floor(t0 * SR), n = Math.floor((dur + 0.3) * SR);
  let ph = 0;
  const flt = svf();
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const mm = from + (m - from) * Math.min(1, t / 0.06);
    const f = mtof(mm) * (1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t / 0.3)), dt = f / SR;
    ph += dt; if (ph >= 1) ph -= 1;
    const [lo] = flt(2 * ph - 1 - blep(ph, dt), 2400, 0.9);
    const env = Math.min(1, t / 0.03) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / 0.3));
    const v = lo * env * gain;
    put(dry, i0 + j, v, 0.1);
    put(dly, i0 + j, v * 0.5, -0.3);
    put(rev, i0 + j, v * 0.45, 0);
  }
}
function kick(t0, gain) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(0.45 * SR);
  let ph = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    ph += (46 + 110 * Math.exp(-t / 0.035)) / SR;
    const v = Math.tanh(Math.sin(2 * Math.PI * ph) * 1.6) * Math.exp(-t / 0.22) + (t < 0.003 ? noise() * 0.5 * (1 - t / 0.003) : 0);
    put(dry, i0 + j, v * gain, 0);
  }
}
function clap(t0, gain) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(0.4 * SR), flt = svf();
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const env = [0, 0.011, 0.022].reduce((a, o) => a + (t >= o ? Math.exp(-(t - o) / (o < 0.02 ? 0.006 : 0.12)) : 0), 0);
    const [, bp] = flt(noise(), 1300, 1.4);
    put(dry, i0 + j, bp * env * gain * 1.6, 0.05);
    put(rev, i0 + j, bp * env * gain * 0.9, 0);
  }
}
function hat(t0, gain, open = false, pan = 0.25) {
  const i0 = Math.floor(t0 * SR), n = Math.floor((open ? 0.3 : 0.06) * SR), flt = svf();
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const [, , hp] = flt(noise(), 7500, 0.9);
    put(dry, i0 + j, hp * Math.exp(-t / (open ? 0.09 : 0.018)) * gain, pan);
  }
}
// A short bright blip for data ticks and counters.
function blip(t0, f, gain, len = 0.03, pan = 0) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(len * 4 * SR);
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const v = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / len) * gain;
    put(dry, i0 + j, v, pan);
    put(rev, i0 + j, v * 0.3, -pan);
  }
}
// Pointer click: two partials and a breath of noise.
function click(t0, gain = 0.22) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(0.06 * SR);
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const v = (Math.sin(2 * Math.PI * 1750 * t) * 0.6 + Math.sin(2 * Math.PI * 2900 * t) * 0.4) * Math.exp(-t / 0.012) + noise() * 0.25 * Math.exp(-t / 0.004);
    put(dry, i0 + j, v * gain, 0.1);
    put(rev, i0 + j, v * gain * 0.25, 0);
  }
}
// Key press: a tick and a soft low thock.
function key(t0, gain = 0.2) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(0.08 * SR), flt = svf();
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const [, , hp] = flt(noise(), 3000, 0.8);
    const v = hp * Math.exp(-t / 0.006) * 0.8 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t / 0.02) * 0.6;
    put(dry, i0 + j, v * gain, -0.1);
  }
}
// Soft bell for chips and tags popping in.
function bell(t0, m, gain = 0.12, pan = 0) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(1.2 * SR), f = mtof(m);
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const v = (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t / 0.15)) * Math.exp(-t / 0.35) * Math.min(1, t / 0.002) * gain;
    put(dry, i0 + j, v, pan);
    put(rev, i0 + j, v * 0.6, -pan);
    put(dly, i0 + j, v * 0.3, pan);
  }
}
// Noise sweep up and down, travelling across the stereo field.
function whoosh(t0, dur = 0.7, gain = 0.32, up = true) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(dur * SR), flt = svf();
  for (let j = 0; j < n; j++) {
    const k = j / n;
    const env = Math.sin(Math.PI * k) ** 2;
    const fc = up ? 300 + 5200 * Math.sin(Math.PI * k) : 5000 - 4000 * k;
    const [, bp] = flt(noise(), fc, 1.6);
    put(dry, i0 + j, bp * env * gain, -0.8 + 1.6 * k);
    put(rev, i0 + j, bp * env * gain * 0.5, 0.8 - 1.6 * k);
  }
}
// Riser: noise and a sine climbing to the downbeat.
function riser(t0, t1, gain = 0.25) {
  const i0 = Math.floor(t0 * SR), n = Math.floor((t1 - t0) * SR), flt = svf();
  let ph = 0;
  for (let j = 0; j < n; j++) {
    const k = j / n;
    const [, bp] = flt(noise(), 400 + 7000 * k * k, 2);
    ph += (200 + 900 * k * k) / SR;
    const v = (bp * 0.8 + Math.sin(2 * Math.PI * ph) * 0.18) * k ** 2.2 * gain;
    put(dry, i0 + j, v, Math.sin(k * 12) * 0.3);
    put(rev, i0 + j, v * 0.6, 0);
  }
}
// Impact: a deep boom with a noise burst and a long tail.
function impact(t0, gain = 0.9) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(2.6 * SR), flt = svf();
  let ph = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    ph += (30 + 50 * Math.exp(-t / 0.12)) / SR;
    const [lo] = flt(noise(), 900 * Math.exp(-t / 0.3) + 120, 0.7);
    const v = Math.tanh(Math.sin(2 * Math.PI * ph) * 2) * Math.exp(-t / 0.9) * 0.9 + lo * Math.exp(-t / 0.35) * 1.4;
    put(dry, i0 + j, v * gain, 0);
    put(rev, i0 + j, v * gain * 0.7, 0);
  }
}
// Digital stutter for the glitch on the question.
function glitch(t0, dur = 0.5, gain = 0.25) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  let hold = 0, val = 0;
  for (let j = 0; j < n; j++) {
    if (j % 400 === 0) hold = rnd() < 0.5 ? 0 : 20 + Math.floor(rnd() * 200);
    if (hold && j % hold === 0) val = noise();
    const gate = Math.floor(j / 1100) % 3 === 2 ? 0 : 1;
    put(dry, i0 + j, val * gain * gate * (1 - j / n), (Math.floor(j / 2200) % 2 ? 0.6 : -0.6));
  }
}
// Low drone with a slow swell, for the opening.
function drone(t0, t1, gain) {
  const i0 = Math.floor(t0 * SR), n = Math.floor((t1 - t0) * SR), flt = svf();
  let p1 = 0, p2 = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR, k = j / n;
    p1 += mtof(38) / SR;
    p2 += mtof(50.07) / SR;
    const [lo] = flt(noise(), 220 + 160 * Math.sin(t * 0.7), 1.5);
    const env = ss(0, 0.2, k) * (1 - ss(0.92, 1, k));
    const v = (Math.sin(2 * Math.PI * p1) * 0.6 + Math.sin(2 * Math.PI * p2) * 0.25 + lo * 0.5) * env * gain;
    put(duck, i0 + j, v, Math.sin(t * 0.4) * 0.3);
    put(rev, i0 + j, v * 0.4, 0);
  }
}

// ---------------------------------------------------------------- arrangement

// Dm · Bb · F · C, one chord per bar.
const CHORDS = [
  { pad: [50, 53, 57, 62], root: 38, arp: [62, 65, 69, 74, 69, 65] },
  { pad: [46, 50, 53, 58], root: 34, arp: [58, 62, 65, 70, 65, 62] },
  { pad: [48, 53, 57, 60], root: 41, arp: [60, 65, 69, 72, 69, 65] },
  { pad: [48, 52, 55, 60], root: 36, arp: [60, 64, 67, 72, 67, 64] },
];
const chordAt = (bar) => CHORDS[((bar % 4) + 4) % 4];
// Energy per bar: 0 silent … 1 full. Sections follow the storyboard.
const section = (t) => (t < 10 ? 'intro' : t < 18 ? 'title' : t < 86 ? 'groove' : t < 104 ? 'search' : t < 112 ? 'groove2' : 'end');
const kicks = [];

// Opening (0–10 s): drone, data ticks that thicken, counter ticks, riser, glitch.
drone(0, 10.2, 0.28);
for (let t = 0.4; t < 9.6; t += 0.125) {
  const dens = 0.15 + 0.75 * (t / 9.6);
  if (rnd() < dens) blip(t + rnd() * 0.02, 2200 + rnd() * 2600, 0.035 + 0.04 * (t / 9.6), 0.012, rnd() * 1.6 - 0.8);
}
for (let b = 1.5; b < 9.5; b += 0.5) bass(b, 0.12, 38, 0.18 * ss(1, 6, b));
for (const c0 of EV.counters) for (let k = 0; k < 14; k++) blip(c0 + k * 0.1 * (1 - k / 30), 1200 + k * 90, 0.05, 0.01, 0.3);
for (let k = 0; k < 24; k++) key(EV.typing[0][0] + k * (EV.typing[0][1] - EV.typing[0][0]) / 24, 0.09);
riser(6.6, 9.75, 0.32);
glitch(EV.glitch[0], 0.5, 0.22);

// Title (10–18 s): impact, chords swell, arpeggio enters, light hats.
for (const t of EV.impacts) impact(t, 0.8);
for (let bar = 5; bar < 9; bar++) {
  const ch = chordAt(bar), t = bar * BAR;
  pad(t, BAR, ch.pad, 0.16 + 0.03 * (bar - 5), 900 + 300 * (bar - 5));
  bass(t, BAR - 0.1, ch.root, 0.22);
  if (bar >= 6) for (let s = 0; s < 8; s++) pluck(t + s * 0.25, ch.arp[s % ch.arp.length], 0.07 + 0.015 * (bar - 6), s % 2 ? 0.4 : -0.4, 0.5 + 0.2 * (bar - 6));
  if (bar >= 7) for (let s = 0; s < 16; s++) hat(t + s * 0.125, s % 2 ? 0.05 : 0.08, false, s % 2 ? 0.3 : -0.2);
}
riser(16.0, 18.0, 0.28);

// The groove (18–86 s and 104–116 s) and the lighter search section (86–104 s).
for (let bar = 9; bar < 58; bar++) {
  const t = bar * BAR, ch = chordAt(bar), sec = section(t + 0.01);
  if (sec === 'end' && t >= 116) break;
  const lift = sec === 'groove' && t >= 56 && t < 72 ? 1 : sec === 'groove2' ? 1 : 0;
  const search = sec === 'search';
  pad(t, BAR, ch.pad, search ? 0.13 : 0.17, search ? 1400 : 2600 + 900 * lift);
  for (let b = 0; b < 4; b++) {
    const tb = t + b * BEAT;
    if (!search) { kick(tb, 0.72); kicks.push(tb); }
    else if (b === 0) { kick(tb, 0.45); kicks.push(tb); }
    if (!search && (b === 1 || b === 3)) clap(tb, 0.46);
    if (search && b === 2) clap(tb, 0.12);
    hat(tb + 0.25, search ? 0.05 : 0.09, !search, 0.25);
    // Bass in eighths on the root, an octave jump on the last.
    for (let e = 0; e < 2; e++) bass(tb + e * 0.25, search ? 0.45 : 0.2, ch.root + (b === 3 && e === 1 ? 12 : 0), search ? 0.12 : 0.19);
  }
  for (let s = 0; s < 16; s++) {
    hat(t + s * 0.125, (s % 2 ? 0.05 : 0.075) * (search ? 0.7 : 1), false, s % 2 ? 0.35 : -0.25);
    if (s % 2 === 0 || lift) pluck(t + s * 0.125, ch.arp[s % ch.arp.length] + (s >= 8 && lift ? 12 : 0), search ? 0.075 : 0.11, s % 4 < 2 ? 0.45 : -0.45, search ? 0.35 : 0.75 + 0.25 * lift);
  }
  // A lead line over the evolution and cross-reference sections.
  if (lift) {
    const mel = [[74, 0.5], [77, 0.5], [76, 0.5], [72, 0.5]];
    const motif = [[[74, 0.75], [77, 0.25], [76, 0.5], [74, 0.5]], [[70, 0.75], [74, 0.25], [72, 1.0]], [[72, 0.75], [77, 0.25], [76, 0.5], [72, 0.5]], [[72, 0.5], [74, 0.5], [76, 1.0]]][bar % 4] || mel;
    let tt = t, prev = motif[0][0];
    for (const [m, d] of motif) { lead(tt, d * 0.92, m, 0.05, prev); prev = m; tt += d; }
  }
}
riser(101.6, 104.0, 0.3);
riser(54.0, 56.0, 0.18);

// End (112–120 s): the groove runs out at 116, then one long chord.
pad(116, 3.4, [50, 57, 62, 64, 69], 0.2, 1800, 0.05, 2.6);
bass(116, 3.0, 38, 0.22);
for (let s = 0; s < 6; s++) bell(116.4 + s * 0.18, [74, 76, 81, 77, 81, 86][s], 0.07, s % 2 ? 0.5 : -0.5);

// Effects on the composition's cues.
for (const t of EV.clicks) click(t, 0.26);
for (const t of EV.keys) key(t, 0.32);
for (const t of EV.wipes) whoosh(t - 0.1, 0.8, 0.3);
for (const t of EV.whooshes) whoosh(t - 0.15, 0.9, 0.26);
for (const t of EV.chips) bell(t, 81, 0.06, 0.3);
for (const t of EV.releases) bell(t, 86, 0.05, 0.4);
for (const t of EV.rows) bell(t, 79 + 2 * EV.rows.indexOf(t), 0.04, -0.3);
for (const t of EV.stats) blip(t, 1500 + 120 * EV.stats.indexOf(t), 0.05, 0.03, 0.2);
for (const t of EV.pdfOpen) { whoosh(t - 0.25, 0.6, 0.22); bell(t + 0.15, 84, 0.07); }
for (const t of EV.flashes) if (t > 30 && t < 60) impact(t, 0.35);

// ---------------------------------------------------------------- mix

// Sidechain: the kick ducks the pad, bass and arpeggio.
const gainAt = new Float32Array(N).fill(1);
for (const tk of kicks) {
  const i0 = Math.floor(tk * SR);
  for (let j = 0; j < 0.32 * SR && i0 + j < N; j++) gainAt[i0 + j] = Math.min(gainAt[i0 + j], 1 - 0.6 * Math.exp(-j / SR / 0.09));
}
for (let i = 0; i < N; i++) { dry[0][i] += duck[0][i] * gainAt[i]; dry[1][i] += duck[1][i] * gainAt[i]; }

// Ping-pong delay, dotted eighth, darkened feedback.
{
  const d = Math.floor(0.375 * SR), bl = new Float32Array(N), br = new Float32Array(N);
  let fl = 0, fr = 0;
  for (let i = 0; i < N; i++) {
    const il = i >= d ? br[i - d] : 0, ir = i >= d ? bl[i - d] : 0;
    fl += 0.35 * (il - fl);
    fr += 0.35 * (ir - fr);
    bl[i] = dly[0][i] + fl * 0.42;
    br[i] = dly[1][i] + fr * 0.42;
    dry[0][i] += il * 0.5;
    dry[1][i] += ir * 0.5;
    rev[0][i] += il * 0.2;
    rev[1][i] += ir * 0.2;
  }
}

// Reverb: a Freeverb-style network of damped combs and allpasses per channel.
function reverb(input, spread) {
  const out = new Float32Array(N), sc = SR / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((l) => ({ b: new Float32Array(Math.floor((l + spread) * sc)), i: 0, f: 0 }));
  const aps = [556, 441, 341, 225].map((l) => ({ b: new Float32Array(Math.floor((l + spread) * sc)), i: 0 }));
  const fb = 0.86, damp = 0.32;
  for (let n = 0; n < N; n++) {
    const x = input[n] * 0.015;
    let s = 0;
    for (const c of combs) {
      const y = c.b[c.i];
      c.f = y * (1 - damp) + c.f * damp;
      c.b[c.i] = x + c.f * fb;
      if (++c.i >= c.b.length) c.i = 0;
      s += y;
    }
    for (const a of aps) {
      const y = a.b[a.i];
      a.b[a.i] = s + y * 0.5;
      if (++a.i >= a.b.length) a.i = 0;
      s = y - s;
    }
    out[n] = s;
  }
  return out;
}
const rl = reverb(rev[0], 0), rr = reverb(rev[1], 23);
for (let i = 0; i < N; i++) { dry[0][i] += rl[i] * 0.9; dry[1][i] += rr[i] * 0.9; }

// Master: gentle saturation, fades, then normalized to -1 dBFS.
let peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR, fade = Math.min(1, t / 0.05) * (t > 119.2 ? Math.max(0, (120 - t) / 0.8) : 1);
  for (const ch of dry) { ch[i] = Math.tanh(ch[i] * 1.1) * fade; peak = Math.max(peak, Math.abs(ch[i])); }
}
const norm = 0.89 / peak;
const pcm = Buffer.alloc(44 + N * 4);
pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + N * 4, 4); pcm.write('WAVE', 8); pcm.write('fmt ', 12);
pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22); pcm.writeUInt32LE(SR, 24); pcm.writeUInt32LE(SR * 4, 28);
pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  pcm.writeInt16LE(Math.round(clamp(dry[0][i] * norm, -1, 1) * 32767), 44 + i * 4);
  pcm.writeInt16LE(Math.round(clamp(dry[1][i] * norm, -1, 1) * 32767), 46 + i * 4);
}
const raw = path.join(tmp, 'score-raw.wav');
fs.writeFileSync(raw, pcm);
console.log(`wrote ${raw} (peak ${peak.toFixed(2)} before normalizing)`);

// Loudness: two-pass EBU R128 normalization to -14 LUFS, true peak -1.5 dB.
const target = 'I=-14:TP=-1.5:LRA=11';
// A gentle tilt towards presence, so the mix also reads on laptop speakers.
const eq = 'highpass=f=28,bass=g=-2:f=90:w=0.8,treble=g=6:f=3200:w=0.7';
const pass1 = spawnSync('ffmpeg', ['-hide_banner', '-i', raw, '-af', `${eq},loudnorm=${target}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
const m = JSON.parse(pass1.stderr.match(/\{[^{}]*\}/g).pop());
const out = path.join(tmp, 'score.wav');
const pass2 = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af',
  `${eq},loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
  '-ar', '48000', out], { stdio: 'inherit' });
if (pass2.status) process.exit(pass2.status);
console.log(`wrote ${out} (input ${m.input_i} LUFS, ${m.input_tp} dBTP)`);
