// Resolves the work directory that holds caches and build output.
// It comes from the ATLAS_WORK_DIR environment variable or from the
// untracked local.config.json in the project root.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadConfig() {
  let workDir = process.env.ATLAS_WORK_DIR;
  const local = path.join(projectDir, 'local.config.json');
  if (!workDir && fs.existsSync(local)) workDir = JSON.parse(fs.readFileSync(local, 'utf8')).workDir;
  if (!workDir) throw new Error('Set ATLAS_WORK_DIR or create local.config.json (see local.config.example.json).');
  return { workDir: path.resolve(workDir) };
}
