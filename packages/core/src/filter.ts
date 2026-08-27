import type { StackFrame } from './protocol.js';
import { frameOrigin } from './stack.js';

/**
 * The client half of "only my own errors".
 *
 * Deliberately the same rules as App\Ingest\EventFilter on the server, because
 * two filters that disagree are worse than one: an operator would see events
 * refused in one place and counted in another and have no way to tell which was
 * right.
 *
 * This one only saves traffic. The collector's own allowlist is the boundary,
 * since anything holding the key can post whatever it likes.
 */

/** Whether one host is covered by the configured list. */
export function hostAllowed(host: string, ownScripts: readonly string[]): boolean {
    for (const raw of ownScripts) {
        const entry = normaliseHost(raw);

        if (!entry) {
            continue;
        }

        if (entry === host) {
            return true;
        }

        if (entry.startsWith('*.')) {
            const domain = entry.slice(2);

            // The wildcard covers the apex too. An operator writing it means
            // "this domain and everything under it", and making them list the
            // apex separately drops events silently.
            if (domain && (host === domain || host.endsWith(`.${domain}`))) {
                return true;
            }
        }
    }

    return false;
}

/**
 * What an operator naturally types: a pasted URL, a trailing slash, a port.
 * Refusing any of those would only teach them the filter is broken.
 */
export function normaliseHost(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .replace(/^[a-z]+:\/\//, '')
        .replace(/[/:].*$/, '');
}

export interface FilterDecision {
    send: boolean;
    /** The host it was blamed on, for a warning nobody has to guess at. */
    host?: string;
}

/**
 * Four rules, in the same order the server applies them.
 *
 * 1. No list means no filtering.
 * 2. At least one frame from a listed host keeps the event.
 * 3. No frame naming any host, and an exception: this is the "Script error." a
 *    cross-origin script produces when served without CORS headers. Dropped.
 * 4. No frames and no exception: a captureMessage you wrote yourself. Kept.
 */
export function decide(
    frames: readonly StackFrame[],
    ownScripts: readonly string[],
    hasException: boolean,
): FilterDecision {
    if (ownScripts.length === 0) {
        return { send: true };
    }

    // Innermost first, so the blame lands on the frame that actually threw.
    const hosts: string[] = [];

    for (let i = frames.length - 1; i >= 0; i--) {
        const host = frameOrigin(frames[i]?.filename);

        if (host && !hosts.includes(host)) {
            hosts.push(host);
        }
    }

    if (hosts.length === 0) {
        return hasException ? { send: false, host: '(none)' } : { send: true };
    }

    for (const host of hosts) {
        if (hostAllowed(host, ownScripts)) {
            return { send: true };
        }
    }

    return { send: false, host: hosts[0] as string };
}

/** Whether a frame is the page's own code, for the in_app flag we send. */
export function isInApp(frame: StackFrame, ownScripts: readonly string[]): boolean {
    const host = frameOrigin(frame.filename);

    if (host === null) {
        // A frame with no URL at all: an eval, or something the browser would
        // not name. Never the page's own source.
        return false;
    }

    if (host.includes('://') || host.endsWith(':')) {
        // An extension or a blob.
        return false;
    }

    return ownScripts.length === 0 ? true : hostAllowed(host, ownScripts);
}
