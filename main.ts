// Lantern Court — build entrypoint.
//
// The grader runs this file with Node 22 from an arbitrary working
// directory and expects a dossier plus the game and screenshots copied
// into MAKEFUN_OUTPUT_DIR (default /output). Everything is resolved
// relative to this file, never the cwd, so the run is location-proof.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Competition caps for best-card-game-20261218-0000, exactly as published.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function main(): void {
  // Build the dossier first: if the entry breaks a cap we refuse loudly
  // and write nothing, rather than emitting a half-valid output tree.
  let dossier: Uint8Array;
  try {
    dossier = buildDossier(here, CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`dossier refused: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }

  mkdirSync(outDir, { recursive: true });
  // The output directory may be a mounted volume: empty its contents,
  // never remove the directory itself.
  for (const entry of readdirSync(outDir)) {
    rmSync(join(outDir, entry), { recursive: true, force: true });
  }

  for (const part of ['game', 'screenshots']) {
    const src = join(here, part);
    if (!existsSync(src)) {
      console.error(`missing required directory: ${part}/`);
      process.exit(1);
    }
    cpSync(src, join(outDir, part), { recursive: true });
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  const shots = readdirSync(join(outDir, 'screenshots')).filter(f => f.endsWith('.jpg'));
  if (shots.length > CAPS.screenshots.max) {
    console.error(`too many screenshots: ${shots.length} > ${CAPS.screenshots.max}`);
    process.exit(1);
  }
  console.log(`Lantern Court dossier written to ${join(outDir, 'dossier.json')} (${dossier.length} bytes, ${shots.length} screenshots)`);
}

main();
