import { describe, expect, it } from 'vitest';

import { decide, hostAllowed, isInApp, normaliseHost } from '../src/filter.js';
import type { StackFrame } from '../src/protocol.js';

/**
 * The client half of "only my own errors".
 *
 * These cases are deliberately the same ones the server's EventFilterTest
 * covers. Two filters that disagree would be worse than one, because an operator
 * would see events refused in one place and counted in another.
 */
const frame = (filename: string): StackFrame => ({ filename, lineno: 1, function: 'handler' });

describe('decide', () => {
    it('sends everything when no hosts are configured', () => {
        expect(decide([frame('chrome-extension://abc/content.js')], [], true)).toEqual({ send: true });
    });

    it('sends an error with a frame from a listed host', () => {
        const frames = [frame('https://googletagmanager.com/gtm.js'), frame('https://app.example.com/main.js')];

        expect(decide(frames, ['app.example.com'], true).send).toBe(true);
    });

    it('drops an all-extension stack and blames the scheme, not the id', () => {
        const verdict = decide([frame('chrome-extension://kkhfnlkeafjb/content.js')], ['app.example.com'], true);

        expect(verdict).toEqual({ send: false, host: 'chrome-extension://' });
    });

    it('blames the innermost frame that names a host', () => {
        // Frames are oldest first on the wire, so the one that threw is last.
        const frames = [frame('https://connect.facebook.net/sdk.js'), frame('https://googletagmanager.com/gtm.js')];

        expect(decide(frames, ['app.example.com'], true).host).toBe('googletagmanager.com');
    });

    it('drops an exception that names no file at all', () => {
        // The cross-origin "Script error.", and the largest single source of
        // browser noise there is.
        expect(decide([], ['app.example.com'], true)).toEqual({ send: false, host: '(none)' });
    });

    it('keeps a message that names no file, because you sent it yourself', () => {
        expect(decide([], ['app.example.com'], false)).toEqual({ send: true });
    });
});

describe('hostAllowed', () => {
    it('matches a subdomain and the apex through one wildcard', () => {
        expect(hostAllowed('cdn.example.com', ['*.example.com'])).toBe(true);
        expect(hostAllowed('example.com', ['*.example.com'])).toBe(true);
    });

    it('does not match a domain that merely ends the same way', () => {
        expect(hostAllowed('example.com.evil.test', ['*.example.com'])).toBe(false);
    });

    it('accepts a pasted URL and a port, which is what people type', () => {
        expect(normaliseHost('https://app.example.com:5173/')).toBe('app.example.com');
        expect(hostAllowed('app.example.com', ['https://app.example.com:5173/'])).toBe(true);
    });
});

describe('isInApp', () => {
    it('marks your own host in-app and everything else out', () => {
        expect(isInApp(frame('https://app.example.com/main.js'), ['app.example.com'])).toBe(true);
        expect(isInApp(frame('https://cdn.other.test/w.js'), ['app.example.com'])).toBe(false);
    });

    it('never marks an extension or a blob as your code', () => {
        expect(isInApp(frame('chrome-extension://abc/c.js'), [])).toBe(false);
        expect(isInApp(frame('blob:https://app.example.com/x'), [])).toBe(false);
    });

    it('treats a frame with no URL as not yours', () => {
        expect(isInApp({ filename: '<anonymous>' }, [])).toBe(false);
    });
});
