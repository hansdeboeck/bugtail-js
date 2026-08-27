import { describe, expect, it } from 'vitest';

import { parseDsn } from '../src/dsn.js';
import { frameOrigin, parseStack } from '../src/stack.js';

describe('parseStack', () => {
    it('reads a Chrome stack, oldest frame first', () => {
        const frames = parseStack([
            'TypeError: cart is undefined',
            '    at checkout (https://app.example.com/assets/main.js:42:7)',
            '    at handler (https://app.example.com/assets/main.js:88:3)',
        ].join('\n'));

        // Engines print innermost first; the wire format wants the reverse, so
        // the server can reverse it back and blame the frame that threw.
        expect(frames.map((f) => f.function)).toEqual(['handler', 'checkout']);
        expect(frames[1]).toMatchObject({
            filename: 'https://app.example.com/assets/main.js',
            lineno: 42,
            colno: 7,
        });
    });

    it('reads a Firefox stack', () => {
        const frames = parseStack([
            'checkout@https://app.example.com/assets/main.js:42:7',
            '@https://app.example.com/assets/main.js:9:1',
        ].join('\n'));

        expect(frames).toHaveLength(2);
        expect(frames[1]?.function).toBe('checkout');
    });

    it('reads a frame with no function name', () => {
        const frames = parseStack('Error: x\n    at https://app.example.com/main.js:3:1');

        expect(frames[0]).toMatchObject({ filename: 'https://app.example.com/main.js', lineno: 3 });
        expect(frames[0]?.function).toBeUndefined();
    });

    it('produces nothing rather than guessing when there is no stack', () => {
        expect(parseStack(undefined)).toEqual([]);
        expect(parseStack('TypeError: cart is undefined')).toEqual([]);
    });
});

describe('frameOrigin', () => {
    it.each([
        ['https://app.example.com:5173/main.js', 'app.example.com'],
        ['chrome-extension://kkhfnlkeafjb/c.js', 'chrome-extension://'],
        ['safari-web-extension://ABC/bg.js', 'safari-web-extension://'],
        ['blob:https://app.example.com/2f0a', 'blob:'],
    ])('reads %s as %s', (filename, expected) => {
        expect(frameOrigin(filename)).toBe(expected);
    });

    it('gives nothing for a plain path, which is a server frame', () => {
        expect(frameOrigin('/var/www/app/Jobs/Sync.php')).toBeNull();
        expect(frameOrigin('<anonymous>')).toBeNull();
        expect(frameOrigin(undefined)).toBeNull();
    });
});

describe('parseDsn', () => {
    it('builds the batch URL with the key in the path', () => {
        // sendBeacon cannot set headers, so the key cannot be one.
        expect(parseDsn('https://abc123@ingest.bugtail.test/7')).toMatchObject({
            key: 'abc123',
            projectId: '7',
            batchUrl: 'https://ingest.bugtail.test/ingest/abc123/batch',
        });
    });

    it('keeps a port, because a local installation runs on one', () => {
        expect(parseDsn('http://abc@ingest.bugtail.test:8000/1').batchUrl)
            .toBe('http://ingest.bugtail.test:8000/ingest/abc/batch');
    });

    it('refuses a DSN with no key or no project', () => {
        expect(() => parseDsn('https://ingest.bugtail.test/1')).toThrow();
        expect(() => parseDsn('https://abc@ingest.bugtail.test')).toThrow();
    });
});
