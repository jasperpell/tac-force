import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const sha = process.env.SOURCE_SHA;
if (!sha) {
  console.error('SOURCE_SHA is required.');
  process.exit(1);
}

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const packages = lock.packages ?? {};
const prod = [];
const seen = new Set();

function walk(name) {
  const key = name ? `node_modules/${name}` : '';
  const pkg = packages[key];
  if (!pkg) {
    throw new Error(`Missing package-lock entry for ${name || 'the root package'}`);
  }
  for (const dep of Object.keys(pkg.dependencies ?? {})) {
    if (seen.has(dep)) continue;
    seen.add(dep);
    prod.push(dep);
    walk(dep);
  }
}

walk('');
prod.sort((a, b) => a.localeCompare(b));

function licenseText(name) {
  const dir = join('node_modules', name);
  if (!existsSync(dir)) {
    throw new Error(`Missing node_modules/${name}. Run npm ci before writing notices.`);
  }
  const files = readdirSync(dir)
    .filter((file) => /^licen[cs]e(\.|$)/i.test(file))
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  if (files.length === 0) {
    throw new Error(`No license file for ${name}`);
  }
  return readFileSync(join(dir, files[0]), 'utf8').trim();
}

const sections = prod.map((name) => {
  const pkg = JSON.parse(readFileSync(join('node_modules', name, 'package.json'), 'utf8'));
  const license = pkg.license ?? 'UNKNOWN';
  return `${name} ${pkg.version} (${license})\n\n${licenseText(name)}`;
});

const outPath = process.env.NOTICES_PATH ?? 'dist/third-party-notices.txt';
const body = `Tac Force static snapshot
Source: https://github.com/jasperpell/tac-force
Commit: ${sha}
Built with base /tac-force/.

The game's public/ directory does not include this file. Publishing writes it
from the production dependency licenses so /tac-force/third-party-notices.txt
stays with the build. Weapon-model credits are on the Attributions page.

Dependency license notices (production dependency tree):

------------------------------------------------------------------------

${sections.join('\n\n------------------------------------------------------------------------\n\n')}
`;

writeFileSync(outPath, body.endsWith('\n') ? body : `${body}\n`);
const written = readFileSync(outPath);
if (written.length === 0) {
  throw new Error('third-party-notices.txt was empty.');
}
