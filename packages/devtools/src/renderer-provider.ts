import type {
    EntityHandle,
    RendererProviderInfo,
    RendererTarget,
    RendererView,
    RendererPage,
    RendererPick,
} from './protocol.js';

export interface RendererProvider {
    describe(): RendererProviderInfo;
    beginSession(owner: string): RendererProviderSession;
}
export interface RendererProviderSession {
    inspectViews(entity: EntityHandle): RendererView[];
    children(nodeId?: string, cursor?: string, limit?: number): RendererPage;
    search(query: string, cursor?: string, limit?: number): RendererPage;
    resolve(nodeId: string): RendererView | null;
    startPick(): void;
    pollPick(): RendererPick;
    stopPick(): void;
    highlight(target: RendererTarget): void;
    clearHighlight(): void;
    focus(target: RendererTarget): void;
    dispose(): void;
}
