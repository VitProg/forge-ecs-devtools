import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import type { DescriptorInfo } from '@forge-ecs/devtools/protocol';
import { descriptorChip, descriptorPicker } from '../src/descriptor-picker';

function setup() {
    const window = new Window();
    Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true });
    const descriptors: DescriptorInfo[] = Array.from({ length: 600 }, (_, i) => ({
        id: 'id-' + i,
        label: 'Descriptor ' + i,
        kind: (['component', 'numeric', 'multi', 'tag', 'relation'] as const)[i % 5]!,
    }));
    return { window, descriptors };
}

test('hundreds of descriptors stay bounded and search excludes selected values', () => {
    const { window, descriptors } = setup();
    const selected = ['id-0'];
    const added: string[] = [];
    const picker = descriptorPicker({ descriptors, selected: () => selected, onAdd: (id) => added.push(id) });
    window.document.body.append(picker as never);
    const buttons = [...picker.querySelectorAll('button')];
    assert.deepEqual(buttons.map((b) => b.textContent), ['Add component', 'Add tag', 'Add relation']);
    buttons[0]!.click();
    const input = picker.querySelector('input')!;
    assert.equal(window.document.activeElement, input as never);
    assert.equal(picker.querySelectorAll('.descriptor-picker-results button').length, 50);
    assert.match(picker.textContent ?? '', /Refine your search/);
    input.value = 'id-2';
    input.dispatchEvent(new window.Event('input') as never);
    const matches = [...picker.querySelectorAll('.descriptor-picker-results button')];
    assert.ok(matches.length <= 50);
    assert.ok(matches.every((b) => !b.textContent?.includes(' · id-0')));
    input.value = 'id-2 ';
    input.value = 'Descriptor 2';
    input.dispatchEvent(new window.Event('input') as never);
    const target = [...picker.querySelectorAll<HTMLButtonElement>('.descriptor-picker-results button')]
        .find((b) => b.textContent?.includes(' · id-2'));
    assert.ok(target);
    target.click();
    assert.deepEqual(added, ['id-2']);
    assert.equal(buttons[0]!.getAttribute('aria-expanded'), 'false');
    void window.happyDOM.close();
});

test('tag and relation scopes, Escape and focus restoration', () => {
    const { window, descriptors } = setup();
    const picker = descriptorPicker({ descriptors, selected: () => [], onAdd() {}, kinds: ['tag', 'relation'] });
    window.document.body.append(picker as never);
    const triggers = [...picker.querySelectorAll('button')];
    assert.deepEqual(triggers.map((b) => b.textContent), ['Add tag', 'Add relation']);
    triggers[1]!.click();
    const input = picker.querySelector('input')!;
    assert.ok([...picker.querySelectorAll('.descriptor-picker-results button')].every((b) =>
        b.textContent?.includes(' · relation · '),
    ));
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }) as never);
    assert.equal(window.document.activeElement, triggers[1] as never);
    assert.equal(triggers[1]!.getAttribute('aria-expanded'), 'false');
    void window.happyDOM.close();
});

test('unknown selected descriptors remain visible and removable', () => {
    const { window, descriptors } = setup();
    let removed = false;
    const chip = descriptorChip(descriptors, 'missing', () => { removed = true; }, 'all');
    assert.match(chip.textContent ?? '', /Unresolved · missing/);
    assert.match(chip.getAttribute('aria-label') ?? '', /Remove all/);
    chip.click();
    assert.equal(removed, true);
    void window.happyDOM.close();
});

