import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ChromeTransport,
    expressionFor,
    validateResponse,
    isBoundedJson,
    type EvalApi,
} from '../src/transport';
import type { Request } from '@forge-ecs/devtools/protocol';
const req: Request = {
    v: 1,
    id: '1',
    op: 'inspectEntity',
    worldId: 'a',
    args: { text: '";</script><img src=x>' },
};
test('fixed expression embeds hostile strings as JSON', () => {
    const expression = expressionFor(req);
    assert.ok(expression.startsWith('(function(){var b=globalThis['));
    assert.ok(!expression.includes('</script>'));
    assert.ok(expression.includes('\\u003c'));
    assert.throws(() => expressionFor({ ...req, op: 'evil' as Request['op'] }));
});
test('rejects malformed, oversized, cyclic and accessor responses', () => {
    const ok = { v: 1, id: '1', sessionId: 's', ok: true, capturedAt: 1, data: { a: 0 } };
    assert.equal(validateResponse(ok, '1').ok, true);
    for (const bad of [
        { ...ok, id: '2' },
        { ...ok, v: 2 },
        { ...ok, data: 'x'.repeat(140000) },
        { ...ok, ok: false, error: { message: 'x' } },
        { ...ok, data: undefined },
    ]) {
        assert.throws(() => validateResponse(bad, '1'));
    }
    const c: Record<string, unknown> = {};
    c.self = c;
    assert.equal(isBoundedJson(c), false);
    assert.equal(
        isBoundedJson(
            Object.defineProperty({}, 'x', {
                get() {
                    throw Error();
                },
            }),
        ),
        false,
    );
    assert.throws(() => validateResponse(null, '1'), /adapter/);
});
test('known frames require unique direct frame and never silently fall back', async () => {
    const calls: string[] = [];
    const api: EvalApi = {
        eval(expression, options, cb) {
            calls.push(options.frameURL ?? 'main');
            if (expression.includes('querySelectorAll')) cb(2);
            else cb(null);
        },
    };
    await assert.rejects(
        new ChromeTransport(api).request('handshake', undefined, undefined, {
            frameURL: 'https://example.test/',
            verified: true,
        }),
        /Ambiguous/,
    );
    assert.deepEqual(calls, ['main']);
    await assert.rejects(
        new ChromeTransport(api).request('handshake', undefined, undefined, {
            frameURL: 'https://example.test/',
        }),
        /uniqueness/,
    );
});
test('eval exceptions and missing bridge are distinguished', async () => {
    const api: EvalApi = {
        eval(_e, _o, cb) {
            cb(null, { isException: true, description: 'navigation' });
        },
    };
    await assert.rejects(new ChromeTransport(api).request('handshake'), /navigation/);
    const missing: EvalApi = {
        eval(_e, _o, cb) {
            cb(null);
        },
    };
    await assert.rejects(new ChromeTransport(missing).request('handshake'), /adapter/);
});
