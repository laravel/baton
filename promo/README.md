# nib promo

A Motion Canvas video built from real nib output. The kitchen-sink example is run in a pty, and its
screens are replayed through a headless xterm into `src/clips/*.json`, so the terminal footage is what
nib actually draws.

- `npm start` opens the editor at http://localhost:9000.
- `node tools/render.mjs video` renders `output/project.mp4` (with the editor's dev server on port 9123).
- `node tools/render.mjs frames 2` renders review PNGs into `output/project/`.

Timing lives in `src/timing.ts`, in beats. To fit a song, set `BPM` and `OFFSET` and add the file as
`audio` in `src/project.ts`.

To re-record a clip, run from the repo root: `python3 promo/capture/drive.py promo/capture/create.json
promo/capture/create.rec.json`, then `node capture/snapshot.mjs capture/create.rec.json src/clips/create.json`
from `promo/`.
