import { BRIDGE_KEY, OPERATIONS, type Request, type Response } from '@forge-ecs/devtools/protocol';

export interface Target {
    frameURL?: string;
    verified?: boolean;
}
export interface EvalApi {
    eval(
        expression: string,
        options: { frameURL?: string },
        callback: (
            result: unknown,
            exception?: { isException?: boolean; isError?: boolean; description?: string },
        ) => void,
    ): void;
}
export class TransportError extends Error {
    constructor(
        public code: string,
        message: string,
    ) {
        super(message);
    }
}
// Validate data received from the inspected page before rendering or retaining it.
export function isBoundedJson(value: unknown, maxBytes = 131072): boolean {
    let nodes = 0,
        chars = 0;
    const seen = new Set<object>();
    function visit(v: unknown, depth: number): boolean {
        if (++nodes > 20000 || depth > 32) return false;
        if (v === null || typeof v === 'boolean') return true;
        if (typeof v === 'number') return Number.isFinite(v);
        if (typeof v === 'string') {
            chars += v.length;
            return chars <= maxBytes;
        }
        if (typeof v !== 'object' || seen.has(v)) return false;
        const proto = Object.getPrototypeOf(v);
        if (proto !== null && proto !== Object.prototype && proto !== Array.prototype) return false;
        seen.add(v);
        for (const k of Reflect.ownKeys(v)) {
            if (Array.isArray(v) && k === 'length') continue;
            if (typeof k !== 'string') return false;
            chars += k.length;
            if (chars > maxBytes) return false;
            const d = Object.getOwnPropertyDescriptor(v, k);
            if (!d || !('value' in d) || !visit(d.value, depth + 1)) return false;
        }
        seen.delete(v);
        return true;
    }
    try {
        return visit(value, 0) && new TextEncoder().encode(JSON.stringify(value)).length <= maxBytes;
    } catch {
        return false;
    }
}
export function expressionFor(request: Request): string {
    if (
        request.v !== 1 ||
        !OPERATIONS.includes(request.op) ||
        typeof request.id !== 'string' ||
        !isBoundedJson(request, 65536)
    )
        throw new TransportError('invalid', 'Invalid request');
    const json = JSON.stringify(request)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
    return `(function(){var b=globalThis[${JSON.stringify(BRIDGE_KEY)}];return b&&typeof b.request==='function'?b.request(${json}):null;})()`;
}
export function validateResponse(value: unknown, id: string): Response {
    if (value === null)
        throw new TransportError('no-bridge', 'Connect the development adapter and register a world.');
    if (!value || typeof value !== 'object') throw new TransportError('protocol', 'Invalid bridge response');
    if (!isBoundedJson(value)) throw new TransportError('protocol', 'Response exceeds JSON limits');
    const r = value as Response;
    if (
        r.v !== 1 ||
        r.id !== id ||
        typeof r.sessionId !== 'string' ||
        r.sessionId.length > 128 ||
        typeof r.ok !== 'boolean' ||
        !Number.isFinite(r.capturedAt)
    )
        throw new TransportError('protocol', 'Incompatible or invalid bridge response');
    if (
        (r.ok && !('data' in r)) ||
        (!r.ok && (!r.error || typeof r.error.message !== 'string' || typeof r.error.code !== 'string'))
    )
        throw new TransportError('protocol', 'Invalid error response');
    return r;
}
export class ChromeTransport {
    private sequence = 0;
    constructor(private api: EvalApi) {}
    request(
        op: Request['op'],
        worldId?: string,
        args?: Request['args'],
        target: Target = {},
    ): Promise<Response> {
        if (target.frameURL && !target.verified)
            return Promise.reject(
                new TransportError('ambiguous', 'Frame URL uniqueness has not been confirmed'),
            );
        if (target.frameURL) {
            const url = target.frameURL;
            // Only direct frame elements can be counted in the main document.
            const probe =
                "(function(){return Array.from(document.querySelectorAll('iframe,frame')).filter(function(f){return f.src===" +
                JSON.stringify(url) +
                ';}).length;})()';
            return new Promise<number>((resolve, reject) => {
                try {
                    this.api.eval(probe, {}, (count, error) => {
                        if (error?.isException || error?.isError || typeof count !== 'number')
                            reject(new TransportError('ambiguous', 'Frame uniqueness could not be verified'));
                        else resolve(count);
                    });
                } catch (e) {
                    reject(e);
                }
            }).then((count) => {
                if (count !== 1)
                    throw new TransportError(
                        'ambiguous',
                        count > 1 ? 'Ambiguous frame URL' : 'Frame URL not found in the main document',
                    );
                return this.requestAtTarget(op, worldId, args, target);
            });
        }
        return this.requestAtTarget(op, worldId, args, target);
    }
    private requestAtTarget(
        op: Request['op'],
        worldId: string | undefined,
        args: Request['args'],
        target: Target,
    ): Promise<Response> {
        const req: Request = {
            v: 1,
            id: String(++this.sequence),
            op,
            ...(worldId ? { worldId } : {}),
            ...(args ? { args } : {}),
        };
        return new Promise((resolve, reject) => {
            try {
                this.api.eval(
                    expressionFor(req),
                    target.frameURL ? { frameURL: target.frameURL } : {},
                    (result, exception) => {
                        try {
                            if (exception?.isException || exception?.isError)
                                throw new TransportError(
                                    'disconnected',
                                    exception.description || 'Inspection failed',
                                );
                            resolve(validateResponse(result, req.id));
                        } catch (e) {
                            reject(e);
                        }
                    },
                );
            } catch (e) {
                reject(e);
            }
        });
    }
}
