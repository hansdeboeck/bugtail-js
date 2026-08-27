/**
 * The bugtail batch protocol, as documented in docs/INGEST.md of the server.
 *
 * This file is the contract. A change here without a matching change there is a
 * broken client in the field, so it is deliberately the only place these shapes
 * are written down.
 */

export type Level = 'debug' | 'info' | 'warning' | 'error' | 'fatal';

export interface StackFrame {
    filename?: string;
    lineno?: number;
    colno?: number;
    function?: string;
    /**
     * Whether the frame is the user's own code.
     *
     * Always sent. The server can guess it from the shape of a path, which is
     * right often enough for a server stack and much less so for a bundle served
     * off a CDN. Guessing is what owning the client lets us stop doing.
     */
    in_app?: boolean;
}

export interface ExceptionValue {
    type: string;
    value?: string;
    stacktrace?: { frames: StackFrame[] };
}

export interface Breadcrumb {
    timestamp: number;
    category: string;
    message?: string;
    level?: Level;
    data?: Record<string, unknown>;
}

export interface BugtailEvent {
    event_id: string;
    /** Unix seconds, with a fraction. Whole seconds round a page load to zero. */
    timestamp: number;
    level: Level;
    platform: string;
    message?: string;
    exception?: { values: ExceptionValue[] };
    request?: { url?: string };
    contexts?: {
        browser?: { name: string; version?: string };
        os?: { name: string; version?: string };
    };
    environment?: string;
    release?: string;
    user?: { id?: string | number; email?: string; username?: string };
    tags?: Record<string, string>;
    breadcrumbs?: Breadcrumb[];
    fingerprint?: string[];
}

export interface BugtailLog {
    timestamp: number;
    level: Level;
    message: string;
    source?: string;
    environment?: string;
    release?: string;
    attributes?: Record<string, unknown>;
    trace_id?: string;
}

export type SessionStatus = 'ok' | 'exited' | 'crashed' | 'abnormal';

export interface BugtailSession {
    started: string;
    release?: string;
    environment?: string;
    status: SessionStatus;
    /** True exactly once per session: the report that says it began. */
    init?: boolean;
    errors?: number;
}

export interface BugtailSpan {
    span_id: string;
    /** Null marks the root. Unlike Sentry, the root is not a special case. */
    parent_span_id: string | null;
    name: string;
    op: string;
    start: number;
    duration_ms: number;
    failed?: boolean;
    data?: Record<string, unknown>;
}

export interface BugtailTrace {
    trace_id: string;
    name: string;
    op: string;
    start: number;
    duration_ms: number;
    failed?: boolean;
    environment?: string;
    release?: string;
    spans: BugtailSpan[];
}

export interface BugtailBatch {
    sdk: { name: string; version: string };
    sent_at: string;
    events?: BugtailEvent[];
    logs?: BugtailLog[];
    sessions?: BugtailSession[];
    traces?: BugtailTrace[];
}
