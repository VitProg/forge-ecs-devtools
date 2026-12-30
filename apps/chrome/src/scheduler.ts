/** Single flight remains occupied until eval actually completes, even after a timeout. */
export class Scheduler {
    private busy = false;
    private pending = false;
    private visible = true;
    private revision = 0;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private interval = 1000;
    constructor(
        private run: (current: () => boolean) => Promise<void>,
        private slow: () => void = () => {},
    ) {}
    invalidate() {
        this.revision++;
        this.pending = false;
    }
    setVisible(v: boolean) {
        this.visible = v;
        if (!v) {
            this.invalidate();
            clearTimeout(this.timer);
        } else this.refresh();
    }
    setInterval(ms: number) {
        this.interval = ms;
        clearTimeout(this.timer);
        if (this.visible && !this.busy) this.schedule();
    }
    private schedule() {
        if (this.visible && this.interval > 0) this.timer = setTimeout(() => this.refresh(), this.interval);
    }
    refresh() {
        clearTimeout(this.timer);
        if (!this.visible) return;
        if (this.busy) {
            this.pending = true;
            return;
        }
        this.busy = true;
        const rev = this.revision;
        const timeout = setTimeout(() => {
            if (this.visible && rev === this.revision) this.slow();
        }, 5000);
        void this.run(() => this.visible && rev === this.revision)
            .catch(() => {})
            .finally(() => {
                clearTimeout(timeout);
                this.busy = false;
                if (this.pending && this.visible) {
                    this.pending = false;
                    this.refresh();
                } else this.schedule();
            });
    }
    dispose() {
        this.visible = false;
        this.invalidate();
        clearTimeout(this.timer);
    }
}
