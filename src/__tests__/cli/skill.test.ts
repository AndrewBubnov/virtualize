/**
 * @vitest-environment node
 */
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const bin = resolve(root, 'bin/clear-virtualizer.mjs');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

const run = (...args: string[]) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });

describe('skill CLI', () => {
	it('prints the skill stamped with the package version', () => {
		const result = run('skill');
		expect(result.status).toBe(0);
		expect(result.stdout).toContain('useVirtualizer');
		expect(result.stdout).toContain(`Package version: ${version}`);
		expect(result.stdout).not.toContain('{{VERSION}}');
	});

	it('installs the skill into the --to directory', () => {
		const dir = mkdtempSync(join(tmpdir(), 'clear-virtualizer-skill-'));
		try {
			const result = run('skill', 'install', '--to', dir);
			expect(result.status).toBe(0);
			expect(result.stdout).toContain('Skill written to');

			const file = join(dir, 'clear-virtualizer', 'SKILL.md');
			expect(existsSync(file)).toBe(true);
			expect(readFileSync(file, 'utf8')).toContain(`Package version: ${version}`);
			// The whole skill directory is copied, reference files included.
			expect(existsSync(join(dir, 'clear-virtualizer', 'references', 'testing.md'))).toBe(true);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('fails with usage on an unknown command', () => {
		const result = run('nonsense');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('Usage:');
	});

	it('--help exits 0 with usage', () => {
		const result = run('--help');
		expect(result.status).toBe(0);
		expect(result.stderr).toContain('Usage:');
	});
});
