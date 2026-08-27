import { describe, expect, it } from 'vitest';

import { Client, MAX_BEACON_BYTES, type Transport } from '../src/client.js';
import type { BugtailBatch, BugtailEvent } from '../src/protocol.js';

class Recorder implements Transport {
    readonly sent: Array<{ url: string; body: string; unloading: boolean }> = [];

    send(url: string, body: string, unloading: boolean): boolean {
        this.sent.push({ url, body, unloading });

        return true;
    }

    get batches(): BugtailBatch[] {
        return this.sent.map((s) => JSON.parse(s.body) as BugtailBatch);
    }
}

const SDK = { name: 'bugtail.test', version: '0.0.0' };

function aClient(transport: Recorder, options: Partial<ConstructorParameters<typeof Client>[0]> = {}) {
    return new Client(
        { dsn: 'https://abc@ingest.bugtail.test/1', flushInterval: 60_000, ...options },
        transport,
        SDK,
    );
}

function anEvent(message: string): BugtailEvent {
    return { event_id: 'a'.repeat(32), timestamp: 1756296000.5, level: 'error', platform: 'javascript', message };
}

describe('Client', () => {
    it('puts everything buffered into one body', () => {
        // The whole reason the batch endpoint exists: a closing page gets one
        // beacon, not four.
        const transport = new Recorder();
        const client = aClient(transport);

        client.addEvent(anEvent('boom'));
        client.addLog({ timestamp: 1756296000.5, level: 'info', message: 'opened' });
        client.addSession({ started: '2026-08-27T12:00:00Z', status: 'ok', init: true });
        client.flush(true);

        expect(transport.sent).toHaveLength(1);
        expect(transport.sent[0]?.unloading).toBe(true);
        expect(transport.sent[0]?.url).toBe('https://ingest.bugtail.test/ingest/abc/batch');

        const batch = transport.batches[0]!;

        expect(batch.events).toHaveLength(1);
        expect(batch.logs).toHaveLength(1);
        expect(batch.sessions).toHaveLength(1);
        expect(batch.sdk).toEqual(SDK);
    });

    it('leaves out the arrays it has nothing for', () => {
        const transport = new Recorder();
        const client = aClient(transport);

        client.addEvent(anEvent('boom'));
        client.flush();

        const batch = transport.batches[0]!;

        expect(batch.events).toHaveLength(1);
        expect(batch.logs).toBeUndefined();
        expect(batch.traces).toBeUndefined();
    });

    it('sends nothing at all when nothing happened', () => {
        const transport = new Recorder();

        aClient(transport).flush(true);

        expect(transport.sent).toEqual([]);
    });

    it('empties the buffer, so a second flush does not send it twice', () => {
        const transport = new Recorder();
        const client = aClient(transport);

        client.addEvent(anEvent('boom'));
        client.flush();
        client.flush();

        expect(transport.sent).toHaveLength(1);
    });

    it('drops the oldest when the buffer is full', () => {
        // Whatever is happening now is likelier to be what someone is looking at.
        const transport = new Recorder();
        const client = aClient(transport, { maxBatchSize: 2 });

        client.addEvent(anEvent('first'));
        client.addEvent(anEvent('second'));
        client.addEvent(anEvent('third'));
        client.flush();

        expect(transport.batches[0]?.events?.map((e) => e.message)).toEqual(['second', 'third']);
    });

    it('keeps the errors when a closing page has more than a beacon can carry', () => {
        // A beacon over the limit is refused without saying so, and a silently
        // dropped batch is the worst failure this SDK could have.
        const transport = new Recorder();
        const client = aClient(transport);

        client.addEvent(anEvent('boom'));
        client.addLog({
            timestamp: 1756296000.5,
            level: 'info',
            message: 'x'.repeat(MAX_BEACON_BYTES + 1),
        });
        client.flush(true);

        const batch = transport.batches[0]!;

        expect(batch.events).toHaveLength(1);
        expect(batch.logs).toEqual([]);
    });
});
