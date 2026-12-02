// Dustline GP — main.ts: the hand-in program (Node 22, standard library only).
// It copies game/ and screenshots/ beside this file into the output directory
// and writes /output/dossier.json with buildDossier from the kit's vendored
// library, exactly as the scorer re-derives it. Outside the grader's
// container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps for this bounty: 4 screenshots at most, each at most
// 256 KiB; game/ at most 993 files and 48 MiB; the dossier text at most 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function handIn(): void {
  for (const dir of ['game', 'screenshots']) {
    const src = join(here, dir);
    if (!existsSync(src)) throw new Error(`main.ts: ${dir}/ is missing from the repository`);
  }
  // The dossier refuses an empty screenshots/ folder; fail here with the
  // reason instead of letting buildDossier stop at its first refusal.
  const shots = readdirSync(join(here, 'screenshots')).filter((n) => !n.startsWith('.'));
  if (shots.length === 0) throw new Error('main.ts: screenshots/ holds no image (the first by name is the cover)');
  if (shots.length > 4) throw new Error(`main.ts: screenshots/ holds ${shots.length} images (max 4)`);
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  const dossierBytes = statSync(join(out, 'dossier.json')).size;
  console.log(`main.ts: handed in ${shots.length} screenshots, dossier.json ${dossierBytes} bytes -> ${out}`);
}

try {
  handIn();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
  } else {
    console.error(`main.ts: failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  process.exitCode = 1;
}
