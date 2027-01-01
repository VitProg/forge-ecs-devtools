import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { updateSnapshotStatus } from '../src/status';

test('auto snapshot label stays still while tooltip tracks the latest capture', () => {
    const win = new Window();
    const status = win.document.createElement('span') as unknown as HTMLElement;
    const capture = 1_700_000_000_000;
    const now = Date.now;
    try {
        Date.now = () => capture + 373;
        updateSnapshotStatus(status, capture, 1000);
        const text = status.firstChild;
        assert.equal(status.textContent, 'Live');
        assert.equal(status.title, 'Last snapshot: ' + new Date(capture).toISOString());
        Date.now = () => capture + 900;
        updateSnapshotStatus(status, capture, 1000);
        assert.equal(status.firstChild, text);
        updateSnapshotStatus(status, capture + 1000, 1000);
        assert.equal(status.firstChild, text);
        assert.equal(status.title, 'Last snapshot: ' + new Date(capture + 1000).toISOString());
        updateSnapshotStatus(status, capture + 1000, 0);
        assert.equal(status.textContent, 'Snapshot captured');
        updateSnapshotStatus(status, 0, 0);
        assert.equal(status.textContent, 'No snapshot');
        assert.equal(status.title, '');
    } finally { Date.now = now; }
});
