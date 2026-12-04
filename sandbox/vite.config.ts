import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
	plugins: [react()],
	// Always run against the current library source, not a published copy.
	resolve: {
		alias: {
			'clear-virtualizer': resolve(__dirname, '../src/index.ts'),
		},
	},
});
