import { describe, expect, it } from 'vitest';

import { detectContexts } from '../src/context.js';

/**
 * Enough to answer "only in Safari 17", which is the question that gets asked.
 *
 * Order is the whole difficulty: every Chromium browser claims to be Safari and
 * Edge claims to be Chrome, so a naive check reports the wrong name for most of
 * the web.
 */
describe('detectContexts', () => {
    it.each([
        [
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
            { browser: 'Safari', version: '17.4', os: 'macOS' },
        ],
        [
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            { browser: 'Chrome', version: '128.0', os: 'Windows' },
        ],
        [
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 Edg/128.0.0.0',
            { browser: 'Edge', version: '128.0', os: 'Windows' },
        ],
        [
            'Mozilla/5.0 (X11; Linux x86_64; rv:129.0) Gecko/20100101 Firefox/129.0',
            { browser: 'Firefox', version: '129.0', os: 'Linux' },
        ],
        [
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
            { browser: 'Safari', version: '17.4', os: 'iOS' },
        ],
    ])('reads %s', (userAgent, expected) => {
        const contexts = detectContexts(userAgent);

        expect(contexts.browser?.name).toBe(expected.browser);
        expect(contexts.browser?.version).toBe(expected.version);
        expect(contexts.os?.name).toBe(expected.os);
    });

    it('reports nothing rather than guessing at an unknown agent', () => {
        expect(detectContexts('curl/8.4.0')).toEqual({});
        expect(detectContexts(undefined)).toEqual({});
    });
});
