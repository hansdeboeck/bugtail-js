import { parseDsn, type Dsn } from './dsn.js';
import type { BugtailBatch, BugtailEvent, BugtailLog, BugtailSession, BugtailTrace } from './protocol.js';

export interface Transport {
    /** Returns false when the payload could not be handed off at all. */
    send(url: string, body: string, unloading: boolean): boolean | Promise<boolean>;
}

export interface CoreOptions {
    dsn: string;
    release?: string;
    environment?: string;
    /**
     * Hosts serving your own scripts. Empty means send everything, which is also
     * what the server does with an empty allowlist.
     */
    ownScripts?: string[];
    /** Milliseconds to hold a batch before sending. */
    flushInterval?: number;
    maxBatchSize?: number;
    debug?: boolean;
}

/**
 * A beacon body much over this is refused by the browser without saying so, and
 * a silently dropped batch is the worst failure this SDK could have.
 */
export const MAX_BEACON_BYTES = 60_000;

/**
 * Buffers what happened and posts it as one batch.
 *
 * Why one batch rather than a request per event: a page that is closing gets one
 * chance to send, through sendBeacon, which cannot be awaited and reports no
 * error. Four requests at that moment is four chances to lose everything.
 */
export class Client {
    readonly dsn: Dsn;

    private readonly events: BugtailEvent[] = [];
    private readonly logs: BugtailLog[] = [];
    private readonly sessions: BugtailSession[] = [];
    private readonly traces: BugtailTrace[] = [];

    private timer: ReturnType<typeof setTimeout> | null = null;

    constructor(
        readonly options: CoreOptions,
        private readonly transport: Transport,
        private readonly sdk: { name: string; version: string },
    ) {
        this.dsn = parseDsn(options.dsn);
    }

    get ownScripts(): readonly string[] {
        return this.options.ownScripts ?? [];
    }

    addEvent(event: BugtailEvent): void {
        this.enqueue(this.events, event);
    }

    addLog(log: BugtailLog): void {
        this.enqueue(this.logs, log);
    }

    addSession(session: BugtailSession): void {
        this.enqueue(this.sessions, session);
    }

    addTrace(trace: BugtailTrace): void {
        this.enqueue(this.traces, trace);
    }

    /**
     * Hand everything buffered to the transport.
     *
     * `unloading` is passed through rather than detected here: only the browser
     * package knows what a pagehide looks like, and only it can tell the
     * transport that this is the last chance.
     */
    flush(unloading = false): boolean {
        const batch = this.take();

        if (!batch) {
            return true;
        }

        const body = JSON.stringify(batch);

        if (unloading && body.length > MAX_BEACON_BYTES) {
            // Too big for a beacon. Splitting is the honest fix and it is worth
            // saying out loud that this one did not fit.
            this.warn(`batch of ${body.length} bytes is over the beacon limit; sending events only`);

            const trimmed = JSON.stringify({ ...batch, logs: [], traces: [] } satisfies BugtailBatch);

            return Boolean(this.transport.send(this.dsn.batchUrl, trimmed, unloading));
        }

        return Boolean(this.transport.send(this.dsn.batchUrl, body, unloading));
    }

    /** Everything buffered, as one batch, leaving the buffers empty. */
    take(): BugtailBatch | null {
        if (!this.events.length && !this.logs.length && !this.sessions.length && !this.traces.length) {
            return null;
        }

        const batch: BugtailBatch = {
            sdk: this.sdk,
            sent_at: new Date().toISOString(),
        };

        if (this.events.length) batch.events = this.events.splice(0);
        if (this.logs.length) batch.logs = this.logs.splice(0);
        if (this.sessions.length) batch.sessions = this.sessions.splice(0);
        if (this.traces.length) batch.traces = this.traces.splice(0);

        this.clearTimer();

        return batch;
    }

    warn(message: string): void {
        if (this.options.debug) {
            // eslint-disable-next-line no-console
            console.warn(`[bugtail] ${message}`);
        }
    }

    private enqueue<T>(into: T[], item: T): void {
        const max = this.options.maxBatchSize ?? 100;

        if (into.length >= max) {
            // Drop the oldest rather than the newest: whatever is happening now
            // is more likely to be what someone is looking at.
            into.shift();
        }

        into.push(item);
        this.schedule();
    }

    private schedule(): void {
        if (this.timer !== null) {
            return;
        }

        const wait = this.options.flushInterval ?? 5000;

        this.timer = setTimeout(() => {
            this.timer = null;
            this.flush();
        }, wait);

        // Never hold a node process open for a pending flush.
        (this.timer as { unref?: () => void }).unref?.();
    }

    private clearTimer(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
}
