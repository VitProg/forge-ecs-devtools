import type { CaptureInfo, StreamPage, StreamRecord, ValueNode } from './protocol.js';
import { LIMITS, fail } from './validate.js';
import { snapshot, utf8Bytes } from './value.js';

type Stream = 'events' | 'state' | 'systems';
/** Ограниченный журнал независим от очередей игрового мира. */
export class Journal {
    private records: StreamRecord[] = [];
    private sizes: number[] = [];
    private sequence = 0;
    private dropped = 0;
    private bytes = 0;
    private owner: string | undefined;
    private expires = 0;
    constructor(
        readonly stream: Stream,
        private readonly clock: () => number,
    ) {}
    info(): CaptureInfo {
        if (this.owner && this.clock() >= this.expires) {
            this.owner = undefined;
            this.expires = 0;
        }
        return {
            stream: this.stream,
            enabled: !!this.owner,
            ...(this.owner ? { owner: this.owner, expiresAt: this.expires } : {}),
            ...(this.records.length ? { oldest: this.records[0]!.sequence } : {}),
            newest: this.sequence,
            dropped: this.dropped,
            count: this.records.length,
            bytes: this.bytes,
        };
    }
    set(owner: string, enabled: boolean): CaptureInfo {
        this.info();
        if (!owner || owner.length > 128) fail('INVALID_REQUEST', 'Invalid capture owner');
        if (this.owner && this.owner !== owner) fail('BUSY', 'Capture owned by another client');
        this.owner = enabled ? owner : undefined;
        this.expires = enabled ? this.clock() + LIMITS.leaseMs : 0;
        return this.info();
    }
    append(
        kind: string,
        id: string,
        value: unknown,
        metadata?: import('./protocol.js').Json,
        project?: (value: any) => unknown,
    ): void {
        if (!this.info().enabled) return;
        let node: ValueNode;
        try {
            node = snapshot(project ? project(value) : value, {
                depth: 4,
                nodes: 80,
                bytes: 1024,
                entries: 30,
                string: 512,
            });
        } catch {
            node = { kind: 'error', reason: 'capture failed' };
        }
        const record: StreamRecord = {
            sequence: ++this.sequence,
            kind,
            id,
            capturedAt: this.clock(),
            value: node,
            ...(metadata ? { metadata } : {}),
        };
        const size = utf8Bytes(JSON.stringify(record));
        if (size > 2048) {
            record.value = { kind: 'truncated', reason: 'record bytes' };
        }
        const actual = utf8Bytes(JSON.stringify(record));
        while (
            this.records.length &&
            (this.records.length >= LIMITS.streamRecords || this.bytes + actual > LIMITS.streamBytes)
        ) {
            this.records.shift();
            this.bytes -= this.sizes.shift()!;
            this.dropped++;
        }
        this.records.push(record);
        this.sizes.push(actual);
        this.bytes += actual;
    }
    read(after: number, limit: number, id?: string): StreamPage {
        const oldest = this.records[0]?.sequence ?? this.sequence + 1;
        const records: StreamRecord[] = [];
        let next = after;
        for (const r of this.records) {
            if (r.sequence <= after) continue;
            next = r.sequence;
            if (!id || r.id === id) records.push(r);
            if (records.length >= limit) break;
        }
        return {
            records,
            nextSequence: next,
            oldestAvailable: oldest,
            newest: this.sequence,
            gap: after < oldest - 1,
            capture: this.info(),
        };
    }
    dispose(): void {
        this.records = [];
        this.sizes = [];
        this.bytes = 0;
        this.owner = undefined;
    }
}
