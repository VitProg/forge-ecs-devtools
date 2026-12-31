import type { Geometry3D, Matrix4, Ray, TriangleBvh } from '@pixi/3d';
import type { SceneNode } from './common.js';

export interface HitCandidate {
    node: SceneNode;
    geometry: Geometry3D;
    world: Matrix4;
}

/** Tests actual triangles in local space and compares hit distances in world space. */
export class ExactPicker {
    private cache: WeakMap<Geometry3D, TriangleBvh | null> | undefined;
    private budget = 0;
    pending = false;
    begin(): void { this.cache = new WeakMap(); this.pending = false; }
    frame(): void { this.budget = 1; }
    end(): void { this.cache = undefined; this.pending = false; this.budget = 0; }
    hit(ray: Ray, candidates: Iterable<HitCandidate>): SceneNode | null {
        this.pending = false;
        if (!this.cache) return null;
        let best: SceneNode | null = null, distance = Infinity;
        for (const { node, geometry, world } of candidates) {
            if (!Number.isFinite(world.determinant()) || Math.abs(world.determinant()) < 1e-12) continue;
            const inverse = world.clone().getInverse(world, true);
            const local = ray.clone().applyMatrix4(inverse);
            if (!local.intersectsBox(geometry.bounds3D)) continue;
            let bvh = this.cache.get(geometry);
            if (bvh === undefined) {
                // Build at most one hierarchy per frame. Cancellation occurs between builds.
                if (!this.budget) { this.pending = true; continue; }
                this.budget--;
                bvh = geometry.bvh;
                this.cache.set(geometry, bvh);
            }
            // The public getter refits a hierarchy when the geometry reports changes.
            else bvh = geometry.bvh;
            if (!bvh) continue;
            const t = bvh.raycast(local);
            if (t < 0) continue;
            const hit = local.at(t).applyAffineMatrix4(world);
            const dx = hit.x - ray.origin.x, dy = hit.y - ray.origin.y, dz = hit.z - ray.origin.z;
            const d = dx * dx + dy * dy + dz * dz;
            if (d < distance) { distance = d; best = node; }
        }
        return best;
    }
}
