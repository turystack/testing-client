import path from 'node:path'

import { defineConfig } from 'vitest/config'

export default defineConfig({
	cacheDir: path.resolve(__dirname, 'node_modules/.vite'),
	test: {
		coverage: {
			exclude: [
				'**/*.test.*',
				'**/index.ts',
			],
			include: [
				'**/*.ts',
			],
			reportsDirectory: '../coverage',
			thresholds: {
				branches: 85,
				functions: 85,
				lines: 85,
				perFile: true,
				statements: 85,
			},
		},
		include: [
			'**/*.test.ts',
		],
		root: './src',
	},
})
