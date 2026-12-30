/** Bounded rolling history for single-use continuation tokens. */
export class PageHistory<T> {
    private pages: T[];
    private index = 0;
    private evicted = 0;
    constructor(
        first: T,
        private nextCursor: (page: T) => string | null,
        private version: string,
        private maxPages = 20,
    ) {
        if (maxPages < 2) throw Error('History requires at least two pages');
        this.pages = [first];
    }
    get current(): T {
        return this.pages[this.index]!;
    }
    get atStart() {
        return this.index === 0 && this.evicted === 0;
    }
    get dropped() {
        return this.evicted;
    }
    get canPrevious() {
        return this.index > 0;
    }
    get canNext() {
        return this.index + 1 < this.pages.length || !!this.nextCursor(this.current);
    }
    async move(
        delta: -1 | 1,
        read: (cursor: string) => Promise<T>,
        getVersion: () => Promise<string>,
    ): Promise<T> {
        const version = await getVersion();
        if (version !== this.version) throw Error('Section changed. Reload to continue.');
        const next = this.index + delta;
        if (next < 0) throw Error('Earlier pages were evicted.');
        if (next < this.pages.length) {
            this.index = next;
            return this.current;
        }
        const token = this.nextCursor(this.current);
        if (!token) throw Error('No next page');
        const page = await read(token);
        this.pages.push(page);
        this.index = next;
        if (this.pages.length > this.maxPages) {
            this.pages.shift();
            this.index--;
            this.evicted++;
        }
        return page;
    }
}
