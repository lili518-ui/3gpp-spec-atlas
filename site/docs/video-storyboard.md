# Product video · storyboard

A two-minute product film for the 3GPP Spec Atlas v0.7.0. It has no narration: kinetic captions carry the story over an original soundtrack.

## Format

| Item | Value |
|---|---|
| Length | 2:00 |
| Picture | 1920 × 1080, 60 fps, H.264 |
| Sound | 48 kHz stereo, AAC, original synthesized score and effects |
| Tempo | 120 BPM, so one bar is 2 s; every scene starts on a bar |
| Look | the atlas dark theme: navy ground, blue accent, the map's domain colours |
| Type | Bahnschrift for headlines, Cascadia Mono for spec and clause numbers, Segoe UI Variable for small text |

All UI footage is the released `3gpp-atlas-v0.7.0.html`. It is driven in a separate headless Chrome and captured at 3840 × 2160, so the camera can zoom in twice without losing detail. The pointer and click marks are drawn in the composition.

## Scenes

| Time | Scene | Picture | Captions |
|---|---|---|---|
| 0:00–0:10 | Cold open | Spec numbers, clause numbers and page numbers stream past; counters run up | "Every mobile network runs on 3GPP." · "1,381 specifications · 5 releases · 502,014 clauses" · "One question, every day: where exactly is it defined?" |
| 0:10–0:18 | Title | The logo builds: the bus line, stubs and nodes; then the wordmark | "3GPP Spec Atlas" · "From architecture to the exact page." |
| 0:18–0:38 | Architecture | The atlas rises into view; the six maps; AMF is clicked and its reference points light up; reference-point view; the relations panel | "Six linked maps of the 3GPP system" · "Pick a function. Every reference point lights up." · "Service-based or reference-point view" · "Every relation, one click away" |
| 0:38–0:56 | Exact source | N4 is clicked: defined in TS 23.501 §4.2.7 p.59, protocol stack PFCP · TS 29.244; the page link opens the PDF page | "From a reference point to the clause that defines it" · "N4 · TS 23.501 §4.2.7 · p.59" · "Opens the ETSI PDF of your release, at the exact page" |
| 0:56–1:12 | Evolution | R15 → R19 on the 5G Core map: functions appear in their release; the Changes view | "Switch release. The network changes with it." · "See what each release added, down to the clause" |
| 1:12–1:26 | Interfaces | The matrix: AMF × SMF is N11; the 4G → 5G table: Gn → S5-C → N16 | "Which reference point joins any two functions" · "Trace every interface across generations" |
| 1:26–1:44 | Search | Ctrl K; "T3512" typed; the full-text hit in TS 24.501 §10.2 opens; "NSAC" expands | "Search clause titles and the full text" · "A timer, a parameter, an ASN.1 field" · "13–40 ms per keystroke" |
| 1:44–1:52 | Cross-references | TS 23.501: 126 references, referenced by 246; the stage chain | "Follow references both ways" · "Stage 1 → Stage 2 → Stage 3" |
| 1:52–2:00 | End | Figures count up; the logo and the line | "1,381 TS · 502,014 clauses · 2,489 ETSI PDFs · Rel-15 → Rel-19 · one offline file" · "From architecture to the exact page." |

## Sound

- **0:00–0:10:** a low drone with a data-like tick that speeds up. A short glitch hits on "where exactly is it defined?".
- **0:10:** an impact on the logo, then a rising pad.
- **From 0:18:** a four-on-the-floor pulse with a sub bass and a plucked arpeggio in D minor. It thins out under the search scene and swells for the end card.
- **Effects:** soft clicks on every click, a tick per typed character, and short whooshes on scene changes.

## How it is made

- **Capture:** the released page runs in a headless Chrome with its own profile and the sandbox on, driven over the DevTools protocol. Every state in the film is a real screenshot. The PDF page comes from the cached ETSI PDF, rendered with pdf.js.
- **Composition:** `comp.js` turns a time into a frame. It holds:
  - the camera boxes over each still, with crossfades between stills;
  - the spotlight, tags, captions and pointer;
  - the opening cloud of spec numbers, the logo build, the PDF viewer and the end figures.

  Given the same time, it always draws the same frame, so frames render in parallel.
- **Sound:** `score.mjs` synthesizes every sound from oscillators and noise:
  - instruments: pad, pluck, sub bass, lead, drums;
  - effects: riser, impact, whoosh, clicks, keys and bells;
  - mix: kick sidechain, ping-pong delay and a Freeverb-style reverb;
  - loudness: normalized to -14 LUFS.

  No sample or music track is downloaded.

## Files

- **Scripts:** `video/`
  - `cdp.mjs`: a minimal Chrome DevTools client
  - `capture.mjs`: drives the atlas and captures the stills
  - `comp.html` and `comp.js`: the composition
  - `render.mjs`: frames and encoding
  - `score.mjs`: the soundtrack
- **Footage and frames:** `<workDir>/tmp/video/`
- **Finished film:** `<workDir>/out/`
