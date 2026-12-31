import type { Json } from '@forge-ecs/devtools/protocol';
import { add, el } from './dom';

export type InspectorKind =
    | 'scalar' | 'text' | 'boolean' | 'vector2' | 'vector3' | 'quaternion'
    | 'matrix4' | 'pose' | 'bounds' | 'object' | 'array';

type Budget = { remaining: number };
type ValueRenderer = (value: Json, path: string, depth: number, budget: Budget) => HTMLElement;
type JsonObject = { [key: string]: Json };
const MAX_DEPTH = 5;
const MAX_ITEMS = 24;
const object = (v: Json): v is JsonObject => v !== null && typeof v === 'object' && !Array.isArray(v);
const empty = () => el('span', 'inspector-empty', 'Not provided');

/** Explicit Scene field types take precedence over structural inference. */
const fieldKinds: Record<string, InspectorKind> = {
    logical: 'pose', previous: 'pose', local: 'pose', mapped: 'vector3', previousMapped: 'vector3',
    position: 'vector3', scale: 'vector3', rotation: 'vector3', quaternion: 'quaternion',
    sceneWorldMatrix: 'matrix4', renderedWorldMatrix: 'matrix4', bounds: 'bounds',
};
const declaredKind = (key: string): InspectorKind | undefined =>
    Object.hasOwn(fieldKinds, key) ? fieldKinds[key] : undefined;

function numberValue(value: number) {
    const n = el('span', 'inspector-number', Number.isSafeInteger(value) ? String(value) : Number(value.toPrecision(6)).toString());
    n.title = String(value);
    return n;
}

function infer(value: Json, key: string): InspectorKind {
    if (typeof value === 'number') return 'scalar';
    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'string') return 'text';
    if (Array.isArray(value)) return declaredKind(key) === 'matrix4' ? 'matrix4' : 'array';
    if (object(value)) {
        const declared = declaredKind(key);
        if (declared) return declared;
        const only = (keys: string[]) => Object.keys(value).every(k => keys.includes(k));
        if (only(['x', 'y', 'z', 'w']) && ['x', 'y', 'z', 'w'].every(k => typeof value[k] === 'number')) return 'quaternion';
        if (only(['x', 'y', 'z']) && ['x', 'y', 'z'].every(k => typeof value[k] === 'number')) return 'vector3';
        if (only(['x', 'y']) && ['x', 'y'].every(k => typeof value[k] === 'number')) return 'vector2';
    }
    return 'object';
}

function vector(value: Json, keys: string[]) {
    if (!object(value)) return empty();
    const group = el('span', 'inspector-vector');
    for (const key of keys) {
        const v = value[key];
        if (typeof v !== 'number') continue;
        const axis = el('span', 'inspector-axis');
        axis.dataset.axis = key;
        add(axis, el('span', 'inspector-axis-label', key.toUpperCase()), numberValue(v));
        group.append(axis);
    }
    return group.childElementCount ? group : empty();
}

function labelFor(key: string) {
    return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
}

function field(key: string, value: Json, path: string, depth: number, kind?: InspectorKind, budget: Budget = { remaining: 256 }) {
    const row = el('div', 'inspector-field');
    const body = el('div', 'inspector-value');
    body.append(renderInspectorValue(value, path, depth, kind ?? infer(value, key), budget));
    add(row, el('span', 'inspector-label', labelFor(key)), body);
    return row;
}

function nested(value: JsonObject, path: string, depth: number, budget: Budget, keys = Object.keys(value)) {
    const rows = el('div', 'inspector-fields');
    for (const key of keys.filter(k => value[k] !== null && value[k] !== undefined).slice(0, MAX_ITEMS))
        rows.append(field(key, value[key]!, path + '/' + key, depth + 1, undefined, budget));
    if (keys.length > MAX_ITEMS) rows.append(el('span', 'inspector-empty', 'More fields in Raw data'));
    return rows;
}

function fold(path: string, summary: string, body: HTMLElement, open = false) {
    const d = el('details', 'inspector-object');
    d.dataset.foldKey = 'field:' + path;
    d.open = open;
    return add(d, el('summary', '', summary), body);
}

const renderers: Record<InspectorKind, ValueRenderer> = {
    scalar: v => typeof v === 'number' ? numberValue(v) : empty(),
    text: v => el('span', 'inspector-text', String(v)),
    boolean: v => el('span', 'inspector-boolean', v ? 'True' : 'False'),
    vector2: v => vector(v, ['x', 'y']),
    vector3: v => vector(v, object(v) && !('z' in v) ? ['x', 'y', 'height'] : ['x', 'y', 'z']),
    quaternion: v => vector(v, ['x', 'y', 'z', 'w']),
    matrix4: v => {
        if (!Array.isArray(v) || v.length !== 16 || !v.every(n => typeof n === 'number')) return empty();
        const table = el('table', 'inspector-matrix');
        // Pixi matrices are column-major. Display mathematical rows.
        for (let r = 0; r < 4; r++) {
            const tr = el('tr');
            for (let c = 0; c < 4; c++) tr.append(add(el('td'), numberValue(v[c * 4 + r] as number)));
            table.append(tr);
        }
        return table;
    },
    pose: (v, path, depth, budget) => {
        if (!object(v)) return empty();
        const pose = el('div', 'inspector-pose inspector-fields');
        if (v.position != null) pose.append(field('position', v.position, path + '/position', depth + 1, 'vector3', budget));
        else if (typeof v.x === 'number' || typeof v.y === 'number')
            pose.append(field('position', v, path + '/position', depth + 1, 'vector3', budget));
        const rotation: JsonObject = {};
        for (const k of ['yaw', 'pitch', 'roll']) if (typeof v[k] === 'number') rotation[k] = v[k]!;
        if (Object.keys(rotation).length) {
            const row = el('div', 'inspector-field');
            add(row, el('span', 'inspector-label', 'Rotation (rad)'),
                add(el('div', 'inspector-value'), vector(rotation, ['yaw', 'pitch', 'roll'])));
            pose.append(row);
        }
        if (v.rotation != null) pose.append(field('rotation (rad)', v.rotation, path + '/rotation', depth + 1, undefined, budget));
        if (v.scale != null) pose.append(field('scale', v.scale, path + '/scale', depth + 1, undefined, budget));
        if (typeof v.scaleX === 'number' || typeof v.scaleY === 'number') {
            const scale = { x: v.scaleX ?? null, y: v.scaleY ?? null };
            const row = el('div', 'inspector-field');
            add(row, el('span', 'inspector-label', 'Scale'), add(el('div', 'inspector-value'), vector(scale, ['x', 'y'])));
            pose.append(row);
        }
        if (v.quaternion != null) pose.append(field('quaternion', v.quaternion, path + '/quaternion', depth + 1, undefined, budget));
        return pose.childElementCount ? pose : nested(v, path, depth, budget);
    },
    bounds: (v, path, depth, budget) => object(v) ? nested(v, path, depth, budget) : empty(),
    object: (v, path, depth, budget) => {
        if (!object(v)) return empty();
        const keys = Object.keys(v);
        return fold(path, 'Properties · ' + keys.length, nested(v, path, depth, budget), depth === 0);
    },
    array: (v, path, depth, budget) => {
        if (!Array.isArray(v)) return empty();
        const rows = el('div', 'inspector-fields inspector-array');
        v.slice(0, MAX_ITEMS).forEach((item, i) => rows.append(field(String(i), item, path + '/' + i, depth + 1, undefined, budget)));
        if (v.length > MAX_ITEMS) rows.append(el('span', 'inspector-empty', 'More items in Raw data'));
        return fold(path, 'Items · ' + v.length, rows);
    },
};

/** Render inert JSON values with bounded expansion and stable property paths. */
export function renderInspectorValue(value: Json, path: string, depth = 0, kind?: InspectorKind, budget: Budget = { remaining: 256 }): HTMLElement {
    if (--budget.remaining < 0) return el('span', 'inspector-empty', 'Field limit · see Raw data');
    if (value === null) return empty();
    if (depth >= MAX_DEPTH) return el('span', 'inspector-empty', 'Depth limit · see Raw data');
    const key = path.split('/').pop() ?? '';
    const selected = kind ?? infer(value, key);
    const renderer = Object.hasOwn(renderers, selected) ? renderers[selected] : renderers.object;
    return renderer(value, path, depth, budget);
}

export function inspectorFields(details: JsonObject, keys: string[]) {
    const rows = el('div', 'inspector-fields');
    for (const key of keys) {
        if (!(key in details)) continue;
        rows.append(field(key, details[key]!, key, 0));
    }
    return rows;
}

/** Render metadata at the root of an inspector with stable, namespaced fold keys. */
export function inspectorMetadata(value: Json, path = 'metadata'): HTMLElement {
    if (!object(value)) return renderInspectorValue(value, path);
    const rows = el('div', 'inspector-fields');
    const keys = Object.keys(value);
    const budget = { remaining: 256 };
    for (const key of keys.slice(0, MAX_ITEMS))
        rows.append(field(key, value[key]!, path + '/' + key, 0, undefined, budget));
    if (keys.length > MAX_ITEMS) rows.append(el('span', 'inspector-empty', 'More fields in Raw data'));
    return rows;
}
