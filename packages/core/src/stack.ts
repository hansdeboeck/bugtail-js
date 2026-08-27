import type { StackFrame } from './protocol.js';

/**
 * Turning an Error into frames the server can group on.
 *
 * Every engine prints a stack differently and none of them promise to keep
 * doing it the same way, so this is deliberately forgiving: a line that does not
 * match any pattern is skipped rather than guessed at, and a stack that yields
 * nothing produces no frames rather than a made-up one.
 */

// Chrome, Edge, Node:  "    at checkout (https://app.example.com/main.js:42:7)"
//                      "    at https://app.example.com/main.js:42:7"
const CHROME = /^\s*at (?:(.+?)\s+\()?(?:(.+?):(\d+):(\d+))\)?\s*$/;

// Firefox, Safari:     "checkout@https://app.example.com/main.js:42:7"
//                      "@https://app.example.com/main.js:42:7"
const GECKO = /^\s*(?:(.*?)@)?(.+?):(\d+):(\d+)\s*$/;

/**
 * Parsed innermost first, which is the order the server expects to reverse.
 */
export function parseStack(stack: string | undefined): StackFrame[] {
    if (!stack) {
        return [];
    }

    const frames: StackFrame[] = [];

    for (const line of stack.split('\n')) {
        if (!line.trim() || /^[A-Za-z_$][\w$]*(Error|Exception)?:/.test(line)) {
            // The first line is the message, not a frame.
            continue;
        }

        const match = CHROME.exec(line) ?? GECKO.exec(line);

        if (!match) {
            continue;
        }

        const [, fn, filename, lineno, colno] = match;

        if (!filename) {
            continue;
        }

        const frame: StackFrame = { filename };

        if (fn && fn !== '<anonymous>') {
            frame.function = fn;
        }

        if (lineno) {
            frame.lineno = Number(lineno);
        }

        if (colno) {
            frame.colno = Number(colno);
        }

        frames.push(frame);
    }

    // Engines print innermost first; the wire format wants oldest first, which
    // is what the server reverses back.
    return frames.reverse();
}

/** The scheme part of a frame that is not a plain path, lowercased. */
export function frameOrigin(filename: string | undefined): string | null {
    if (!filename) {
        return null;
    }

    const extension = /^([a-z][a-z-]*)-extension:\/\//i.exec(filename);

    if (extension && extension[1]) {
        return `${extension[1].toLowerCase()}-extension://`;
    }

    if (/^blob:/i.test(filename)) {
        return 'blob:';
    }

    if (!/^https?:\/\//i.test(filename)) {
        return null;
    }

    try {
        return new URL(filename).hostname.toLowerCase();
    } catch {
        return null;
    }
}
