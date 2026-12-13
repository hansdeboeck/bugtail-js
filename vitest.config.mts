import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        alias: {
            // Tests run against the source, so a failing test never means
            // "you forgot to build".
            '@bugtail/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)),
        },
    },
    test: {
        include: ['packages/*/test/**/*.test.ts'],
        environment: 'node',
    },
});
