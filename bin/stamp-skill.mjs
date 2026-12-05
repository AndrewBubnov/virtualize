// Stamps `Package version: {{VERSION}}` in the packaged copy of the skill so
// agents see which release the skill describes, even though the repository
// copy stays version-agnostic. Runs as npm `prepack`; `--restore` (npm
// `postpack`) puts the placeholder back so the working tree stays clean.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkgRoot = dirname(require.resolve('../package.json'));
const file = join(pkgRoot, 'skills', 'getting-started', 'SKILL.md');
const version = JSON.parse(readFileSync(join(pkgRoot, 'package.json'), 'utf8')).version;
const placeholder = 'Package version: {{VERSION}}';
const stamped = `Package version: ${version}`;

let text = readFileSync(file, 'utf8');
if (process.argv.includes('--restore')) {
	text = text.replaceAll(stamped, placeholder);
} else {
	text = text.replaceAll(placeholder, stamped);
}
writeFileSync(file, text);
