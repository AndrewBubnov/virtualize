#!/usr/bin/env node
// Prints or installs the agent skill shipped with clear-virtualizer.
//
//   clear-virtualizer skill            print SKILL.md (stamped with the package version)
//   clear-virtualizer skill install    copy it to .claude/skills/clear-virtualizer/
//   clear-virtualizer skill install --to <dir>   copy it to <dir>/clear-virtualizer/

import { cpSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const pkgRoot = dirname(require.resolve('../package.json'));

const USAGE = `Usage:
  clear-virtualizer skill              print SKILL.md (stamped with the package version)
  clear-virtualizer skill install      copy it to .claude/skills/clear-virtualizer/ (--to <dir> for other agents)`;

async function readSkill() {
	const [pkg, raw] = await Promise.all([
		readFile(join(pkgRoot, 'package.json'), 'utf8').then(JSON.parse),
		readFile(join(pkgRoot, 'skills', 'getting-started', 'SKILL.md'), 'utf8'),
	]);
	return { version: pkg.version, skill: raw.replaceAll('{{VERSION}}', pkg.version) };
}

async function main() {
	const [, , command, subcommand, ...rest] = process.argv;

	if (command !== 'skill' || (subcommand && subcommand !== 'install')) {
		console.error(USAGE);
		process.exit(command === '--help' || command === '-h' ? 0 : 1);
	}

	const { skill } = await readSkill();

	if (!subcommand) {
		console.log(skill);
		return;
	}

	const toFlag = rest.indexOf('--to');
	let targetRoot = resolve('.claude', 'skills');
	if (toFlag !== -1) {
		const dir = rest[toFlag + 1];
		if (!dir) {
			console.error('--to requires a directory argument');
			console.error(USAGE);
			process.exit(1);
		}
		targetRoot = resolve(dir);
	}

	const targetDir = join(targetRoot, 'clear-virtualizer');
	await mkdir(targetDir, { recursive: true });
	// Copy the whole skill directory (SKILL.md + references/), then overwrite
	// SKILL.md with the version-stamped copy.
	cpSync(join(pkgRoot, 'skills', 'getting-started'), targetDir, { recursive: true });
	await writeFile(join(targetDir, 'SKILL.md'), skill);
	console.log(`Skill written to ${join(targetDir, 'SKILL.md')}`);
}

main().catch(error => {
	console.error(error?.message ?? error);
	process.exit(1);
});
