import type {
    EntityHandle,
    Json,
    Operation,
    DescriptorInfo,
    WorldInfo,
    Response,
} from '@forge-ecs/devtools/protocol';
export interface Settings {
    theme: 'system' | 'light' | 'dark';
    density: 'comfortable' | 'compact';
    interval: number;
    limit: number;
    precision: number;
    expand: boolean;
    diff: boolean;
    lease: number;
    frames: string[];
}
export interface Context {
    world?: WorldInfo;
    session: string;
    clientId: string;
    descriptors: DescriptorInfo[];
    settings: Settings;
    call(op: Operation, args?: Record<string, Json>): Promise<Json | undefined>;
    selectEntity(h: EntityHandle): void;
    openScene(h?: EntityHandle): void;
    selected?: EntityHandle;
    navigate(tab: string): void;
    save(): void;
    refresh(): void;
    setFilter(id: string): void;
    openState(id: string): void;
}
export interface View {
    element: HTMLElement;
    refresh(): Promise<void>;
    dispose?(): void;
}
export type Data = Record<string, unknown>;
export function record(v: unknown): Data {
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Data) : {};
}
export function asArray<T>(v: unknown): T[] {
    return Array.isArray(v) ? (v as T[]) : [];
}
export function errorText(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
}
