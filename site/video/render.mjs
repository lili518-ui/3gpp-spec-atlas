// Renders the film. Puts the composition (comp.html, comp.js and the capture
// metadata) next to the footage, renders frames in headless Chrome and encodes
// them with the soundtrack.
//
// Usage:
//   node video/render.mjs --stills 3.5,12,26.8     single frames as PNG, for review
//   node video/render.mjs --events                 write the sound cues (events.json)
//   node video/render.mjs --frames [--from 0] [--to 120] [--fps 60] [--workers 6]
//   node video/render.mjs --encode name [--from 0] [--to 120] [--fps 60]
// Output: <workDir>/tmp/video/{comp,stills,frames} and <workDir>/out/<name>.mp4

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { pathToFileURL } from 'url';
import { loadConfig, projectDir } from '../scripts/config.mjs';
import { launch } from './cdp.mjs';

const { workDir } = loadConfig();
const tmp = path.join(workDir, 'tmp/video');
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const has = (name) => process.argv.includes(name);
const fps = Number(arg('--fps', 60));
const from = Number(arg('--from', 0)), to = Number(arg('--to', 120));

// The composition reads the footage from ../capture/.
const compDir = path.join(tmp, 'comp');
fs.mkdirSync(compDir, { recursive: true });
fs.copyFileSync(path.join(projectDir, 'video/comp.html'), path.join(compDir, 'index.html'));
fs.copyFileSync(path.join(projectDir, 'video/comp.js'), path.join(compDir, 'comp.js'));
fs.writeFileSync(path.join(compDir, 'meta.js'), `window.META = ${fs.readFileSync(path.join(tmp, 'capture/meta.json'), 'utf8')};`);
const compUrl = pathToFileURL(path.join(compDir, 'index.html')).href;

async function open(n) {
  const page = await launch({ profileDir: path.join(tmp, `render-profile-${n}`), width: 1920, height: 1080 });
  await page.goto(compUrl);
  await page.until('window.compReady === true', 60000);
  return page;
}

if (has('--stills')) {
  const dir = path.join(tmp, 'stills');
  fs.mkdirSync(dir, { recursive: true });
  const page = await open('still');
  for (const t of arg('--stills').split(',').map(Number)) {
    await page.eval(`renderAt(${t})`);
    const f = path.join(dir, `s_${t.toFixed(2).padStart(6, '0')}.png`);
    await page.shot(f);
    console.log('still', f);
  }
  await page.close();
}

if (has('--events')) {
  const page = await open('still');
  const ev = await page.eval('window.EVENTS');
  fs.writeFileSync(path.join(tmp, 'events.json'), JSON.stringify(ev, null, 1));
  console.log('wrote events.json');
  await page.close();
}

if (has('--frames')) {
  const dir = path.join(tmp, 'frames');
  fs.mkdirSync(dir, { recursive: true });
  const first = Math.round(from * fps), last = Math.round(to * fps);
  const workers = Number(arg('--workers', 6));
  const per = Math.ceil((last - first) / workers);
  const t0 = Date.now();
  let done = 0;
  await Promise.all([...Array(workers)].map(async (_, w) => {
    const a = first + w * per, b = Math.min(last, a + per);
    if (a >= b) return;
    const page = await open(w);
    for (let f = a; f < b; f++) {
      await page.eval(`renderAt(${f / fps})`);
      await page.shot(path.join(dir, `f_${String(f).padStart(6, '0')}.jpg`), { format: 'jpeg', quality: 95 });
      if (++done % 300 === 0) console.log(`${done} / ${last - first} frames, ${((Date.now() - t0) / done).toFixed(0)} ms per frame`);
    }
    await page.close();
  }));
  console.log(`rendered ${last - first} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

if (has('--encode')) {
  // Every frame of the range must be there; ffmpeg would otherwise stop quietly at the first gap.
  const missing = [];
  for (let f = Math.round(from * fps); f < Math.round(to * fps); f++) if (!fs.existsSync(path.join(tmp, 'frames', `f_${String(f).padStart(6, '0')}.jpg`))) missing.push(f);
  if (missing.length) {
    console.error(`${missing.length} frames missing, from frame ${missing[0]} (${(missing[0] / fps).toFixed(2)} s); render them with --frames first.`);
    process.exit(1);
  }
  const outDir = path.join(workDir, 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `${arg('--encode')}.mp4`);
  const wav = path.join(tmp, 'score.wav');
  const args = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-start_number', String(Math.round(from * fps)), '-i', path.join(tmp, 'frames/f_%06d.jpg')];
  if (fs.existsSync(wav)) args.push('-ss', String(from), '-t', String(to - from), '-i', wav);
  args.push('-frames:v', String(Math.round((to - from) * fps)), '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709');
  if (fs.existsSync(wav)) args.push('-c:a', 'aac', '-b:a', '256k', '-ar', '48000');
  args.push('-movflags', '+faststart', out);
  const r = spawnSync('ffmpeg', args, { stdio: 'inherit' });
  if (r.status) process.exit(r.status);
  console.log(`wrote ${out}`);
}
