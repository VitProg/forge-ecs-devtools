export interface PointerFeatures { click: boolean; move: boolean; globalMove: boolean }

// Allocated only while an inspector owns a canvas or renderer.
let owners: WeakSet<object> | undefined;

/** Suspends public Pixi pointer dispatch, including earlier window capture handlers. */
export function acquirePointerShield(canvas: HTMLCanvasElement, features?: PointerFeatures): () => void {
    owners ??= new WeakSet();
    if (owners.has(canvas) || (features && owners.has(features)))
        throw new Error('Canvas pointer input is already inspected');
    owners.add(canvas);
    if (features) owners.add(features);
    const previous = features ? { click: features.click, move: features.move, globalMove: features.globalMove } : undefined;
    if (features) features.click = features.move = features.globalMove = false;
    let released = false;
    return () => {
        if (released) return;
        released = true;
        // Leave any subsequent application change intact.
        if (features && previous) {
            for (const key of ['click', 'move', 'globalMove'] as const)
                if (features[key] === false) features[key] = previous[key];
            owners?.delete(features);
        }
        owners?.delete(canvas);
    };
}
