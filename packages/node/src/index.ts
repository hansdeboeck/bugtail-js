import {
    Client,
    eventId,
    nowSeconds,
    parseStack,
    type BugtailEvent,
    type CoreOptions,
    type Level,
    type Transport,
} from '@bugtail/core';

const SDK = { name: 'bugtail.node', version: '0.1.0' };

/**
 * No ownScripts here. A server has no third-party scripts to speak of, and a
 * stack of file paths carries no host to match against anyway, which is exactly
 * why the server's filter leaves non-browser events alone.
 */
export type NodeOptions = Omit<CoreOptions, 'ownScripts'>;

class NodeTransport implements Transport {
    async send(url: string, body: string): Promise<boolean> {
        try {
            await fetch(url, {
                method: 'POST',
                body,
                headers: { 'Content-Type': 'application/json' },
            });

            return true;
        } catch {
            // Telemetry that fails to send must never become an error of its
            // own, or one unreachable endpoint becomes an error loop.
            return false;
        }
    }
}

let client: Client | null = null;

export function init(options: NodeOptions): void {
    client = new Client(options, new NodeTransport(), SDK);

    process.on('uncaughtException', (error) => {
        captureException(error, 'fatal');
        // Flushed synchronously-ish: the process is about to go, and an
        // uncaught exception that is never reported is the one that matters
        // most.
        client?.flush();
    });

    process.on('unhandledRejection', (reason) => {
        captureException(reason);
    });

    process.on('beforeExit', () => {
        client?.flush();
    });
}

export function captureException(error: unknown, level: Level = 'error'): void {
    if (!client) {
        return;
    }

    const isError = error instanceof Error;

    const frames = isError
        ? parseStack(error.stack).map((frame) => ({
            ...frame,
            // node_modules is a dependency; everything else is yours. The same
            // rule the server falls back to, applied where the paths are known.
            in_app: !/[\\/]node_modules[\\/]/.test(frame.filename ?? ''),
        }))
        : [];

    client.addEvent({
        ...base(level),
        exception: {
            values: [{
                type: isError ? error.name || 'Error' : 'Error',
                value: isError ? error.message : String(error),
                ...(frames.length ? { stacktrace: { frames } } : {}),
            }],
        },
    });
}

export function captureMessage(message: string, level: Level = 'info'): void {
    client?.addEvent({ ...base(level), message });
}

export function flush(): void {
    client?.flush();
}

export function close(): void {
    client?.flush();
    client = null;
}

function base(level: Level): BugtailEvent {
    return {
        event_id: eventId(),
        timestamp: nowSeconds(),
        level,
        platform: 'node',
        ...(client?.options.environment ? { environment: client.options.environment } : {}),
        ...(client?.options.release ? { release: client.options.release } : {}),
    };
}
