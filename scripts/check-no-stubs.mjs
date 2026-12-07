// Fails when apps/ or libs/ still contain a TODO, a stub or "not implemented".
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['apps', 'libs'];
const SKIP = new Set(['node_modules', 'dist', 'dev-dist', '.turbo', 'coverage']);
const EXT = /\.(ts|tsx|js|mjs|cjs|md|sql|json|prisma)$/;
const PATTERN = /\bTODO\b|\bstub\b|not implemented/i;

const hits = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (EXT.test(name) && !name.endsWith('.tsbuildinfo')) {
      readFileSync(path, 'utf8')
        .split('\n')
        .forEach((line, i) => PATTERN.test(line) && hits.push(`${path}:${i + 1}: ${line.trim()}`));
    }
  }
};
ROOTS.forEach(walk);
if (hits.length) {
  console.error(`No TODO / stub / "not implemented" allowed in apps/ or libs/:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log('no-stubs check: clean');
