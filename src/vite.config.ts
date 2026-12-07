import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Absolute paths anchored at this file, so the lib build works
// regardless of the working directory it is started from.
const __dirname = dirname(fileURLToPath(import.meta.url));

// One entry per build run (`--mode core` builds the framework-free engine).
// Single-entry builds never emit shared chunks, so every output file is
// self-contained and stable — no content-hash chunk names to map in `exports`.
export default defineConfig(({ mode }) => {
	const isCore = mode === 'core';
	const entryName = isCore ? 'core' : 'index';

	return {
		plugins: [react()],
		root: resolve(__dirname, '..'),

		build: {
			target: 'es2020',
			outDir: 'lib',
			emptyOutDir: false,

			lib: {
				entry: {
					[entryName]: resolve(__dirname, isCore ? 'core/index.ts' : 'index.ts'),
				},
				formats: ['es', 'cjs'],
				fileName: (format, name) => (format === 'es' ? `${name}.js` : `${name}.cjs`),
			},
			rollupOptions: {
				external: ['react', 'react-dom'],
			},

			minify: false,
			sourcemap: false,
		},

		define: {
			'process.env.NODE_ENV': '"production"',
		},
		optimizeDeps: {
			exclude: ['react', 'react-dom'],
		},
		ssr: {
			noExternal: ['react', 'react-dom'],
		},
	};
});
