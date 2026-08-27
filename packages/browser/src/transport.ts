import type { Transport } from '@bugtail/core';

/**
 * Two ways to send, chosen by whether the page is still alive.
 *
 * While it is, fetch with keepalive, so a failure is at least visible in the
 * network panel. At pagehide nothing can be awaited any more, so sendBeacon is
 * the only thing the browser promises to finish. It also cannot set headers,
 * which is why the ingest key travels in the URL rather than in one.
 */
export class BrowserTransport implements Transport {
    send(url: string, body: string, unloading: boolean): boolean {
        if (unloading && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
            // text/plain keeps it a simple request, so no preflight is needed at
            // the one moment there is no time for a second round trip.
            return navigator.sendBeacon(url, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
        }

        if (typeof fetch !== 'function') {
            return false;
        }

        void fetch(url, {
            method: 'POST',
            body,
            keepalive: true,
            // Same reason: a simple content type never triggers a preflight, and
            // the server reads the raw body rather than trusting the header.
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            mode: 'cors',
            credentials: 'omit',
        }).catch(() => {
            // Telemetry that fails to send must never become an error of its
            // own: that is how one broken endpoint turns into an error loop.
        });

        return true;
    }
}
