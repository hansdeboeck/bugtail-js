import {
    Client,
    decide,
    eventId,
    isInApp,
    nowSeconds,
    parseStack,
    type BugtailEvent,
    type CoreOptions,
    type ExceptionValue,
    type Level,
    type StackFrame,
} from '@bugtail/core';

import { currentUrl, detectContexts } from './context.js';
import { BrowserTransport } from './transport.js';

const SDK = { name: 'bugtail.browser', version: '0.1.0' };

export type BrowserOptions = CoreOptions;

let client: Client | null = null;
let installed = false;

/**
 * Start reporting.
 *
 *   init({
 *     dsn: 'https://<key>@ingest.bugtail.test/1',
 *     ownScripts: ['app.example.com', '*.cdn.example.com'],
 *   })
 *
 * With ownScripts set, an error whose stack names none of those hosts is never
 * sent: no request, no quota, no row on the server counting it. Leave it off and
 * everything is sent, and the collector decides.
 */
export function init(options: BrowserOptions): void {
    client = new Client(options, new BrowserTransport(), SDK);

    if (!installed) {
        installHandlers();
        installed = true;
    }
}

export function captureException(error: unknown, level: Level = 'error'): void {
    if (!client) {
        return;
    }

    const { exception, frames } = describe(error);
    const verdict = decide(frames, client.ownScripts, true);

    if (!verdict.send) {
        client.warn(`dropped an error from ${verdict.host}`);

        return;
    }

    client.addEvent(baseEvent(level, { exception: { values: [exception] } }));
}

export function captureMessage(message: string, level: Level = 'info'): void {
    // Never filtered: you called this from your own code by definition, which is
    // the same reason the server keeps an exception-less event.
    client?.addEvent(baseEvent(level, { message }));
}

/** Send whatever is buffered now rather than waiting for the timer. */
export function flush(): void {
    client?.flush();
}

/** For tests, and for a page that wants to stop reporting. */
export function close(): void {
    client?.flush();
    client = null;
}

function baseEvent(level: Level, extra: Partial<BugtailEvent>): BugtailEvent {
    const contexts = detectContexts(typeof navigator === 'undefined' ? undefined : navigator.userAgent);
    const url = currentUrl();

    return {
        event_id: eventId(),
        timestamp: nowSeconds(),
        level,
        platform: 'javascript',
        ...(client?.options.environment ? { environment: client.options.environment } : {}),
        ...(client?.options.release ? { release: client.options.release } : {}),
        ...(url ? { request: { url } } : {}),
        ...(contexts.browser || contexts.os ? { contexts } : {}),
        ...extra,
    };
}

function describe(error: unknown): { exception: ExceptionValue; frames: StackFrame[] } {
    if (error instanceof Error) {
        const frames = parseStack(error.stack).map((frame) => ({
            ...frame,
            // Sent rather than left to the server to guess. A bundle on a CDN
            // looks nothing like a vendor path, which is all the server has.
            in_app: isInApp(frame, client?.ownScripts ?? []),
        }));

        return {
            exception: {
                type: error.name || 'Error',
                value: error.message,
                ...(frames.length ? { stacktrace: { frames } } : {}),
            },
            frames,
        };
    }

    // A thrown string, or a rejection carrying anything at all.
    return {
        exception: { type: 'Error', value: typeof error === 'string' ? error : safeStringify(error) },
        frames: [],
    };
}

function safeStringify(value: unknown): string {
    try {
        return JSON.stringify(value) ?? String(value);
    } catch {
        return String(value);
    }
}

function installHandlers(): void {
    if (typeof window === 'undefined') {
        return;
    }

    window.addEventListener('error', (event: ErrorEvent) => {
        if (event.error instanceof Error) {
            captureException(event.error);

            return;
        }

        // No error object: this is the cross-origin "Script error." the browser
        // reports when a script it will not name throws. There is nothing to
        // attribute it to, so it is dropped exactly as the server would.
        if (!client || client.ownScripts.length > 0) {
            client?.warn('dropped a Script error. with nothing to attribute it to');

            return;
        }

        client.addEvent(baseEvent('error', {
            exception: { values: [{ type: 'Error', value: event.message }] },
        }));
    });

    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
        captureException(event.reason);
    });

    // The last chance to send anything. visibilitychange fires on mobile where
    // pagehide sometimes does not, so both are listened for and flush() on an
    // empty buffer costs nothing.
    const sendFinal = (): void => {
        client?.flush(true);
    };

    window.addEventListener('pagehide', sendFinal);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            sendFinal();
        }
    });
}
