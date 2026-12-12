import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Self-contained smoke runner used by the pre-push hook (npm run test:e2e):
// builds the sandbox, serves dist/ on a free port, runs smoke-scroll.mjs
// against it, and always tears the server down. Cross-platform: binaries are
// spawned via node directly instead of npm shims.

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../..');
const sandboxDir = resolve(repoRoot, 'sandbox');

const run = (label, file, args, cwd, extraEnv) =>
	new Promise((resolvePromise, reject) => {
		console.log(`[e2e] ${label}`);
		const child = spawn(file, args, { cwd, stdio: 'inherit', env: { ...process.env, ...extraEnv } });
		child.on('error', err => reject(new Error(`${label} failed to start: ${err.message}`)));
		child.on('exit', code => {
			if (code === 0) resolvePromise();
			else reject(new Error(`${label} exited with code ${code}`));
		});
	});

const freePort = () =>
	new Promise((resolvePromise, reject) => {
		const srv = createServer();
		srv.on('error', reject);
		srv.listen(0, '127.0.0.1', () => {
			const { port } = srv.address();
			srv.close(() => resolvePromise(port));
		});
	});

const waitForServer = async (base, timeoutMs = 30000) => {
	const deadline = Date.now() + timeoutMs;
	for (;;) {
		try {
			const res = await fetch(base);
			if (res.ok) return;
		} catch {
			// not up yet
		}
		if (Date.now() > deadline) throw new Error(`preview server did not come up at ${base}`);
		await new Promise(r => setTimeout(r, 250));
	}
};

const tscBin = resolve(sandboxDir, 'node_modules/typescript/bin/tsc');
const viteBin = resolve(sandboxDir, 'node_modules/vite/bin/vite.js');
if (!existsSync(tscBin) || !existsSync(viteBin)) {
	console.error('[e2e] sandbox dependencies are missing. Run: npm install && npm install --prefix sandbox');
	process.exit(1);
}
if (!existsSync(resolve(repoRoot, 'node_modules/@playwright/test'))) {
	console.error('[e2e] root dependencies are missing (Playwright). Run: npm install');
	process.exit(1);
}

let preview = null;
try {
	// Mirror of sandbox/package.json "build": tsc && vite build.
	await run('typechecking sandbox (tsc)', process.execPath, [tscBin], sandboxDir);
	await run('building sandbox (vite build)', process.execPath, [viteBin, 'build'], sandboxDir);

	const port = await freePort();
	const base = `http://127.0.0.1:${port}/`;
	preview = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
		cwd: sandboxDir,
		stdio: 'ignore',
	});
	await waitForServer(base);

	await run('running smoke scenario', process.execPath, [resolve(here, 'smoke-scroll.mjs')], repoRoot, { BASE_URL: base });
	console.log('[e2e] smoke passed');
} catch (err) {
	console.error(`[e2e] FAIL: ${err instanceof Error ? err.message : String(err)}`);
	process.exitCode = 1;
} finally {
	if (preview && !preview.killed) preview.kill('SIGTERM');
}
