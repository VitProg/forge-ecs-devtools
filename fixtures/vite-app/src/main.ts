/// <reference types="vite/client" />
import {
    all,
    component,
    createWorld,
    event,
    F32,
    multiComponent,
    numericComponent,
    relation,
    resource,
    state,
    tag,
    type Entity,
    type SystemFunction,
    type World,
} from '@forge-ecs/core';

const Position = numericComponent({ x: F32, y: F32 }, { name: 'Position', stableId: 'fixture.position' });
const Velocity = component(() => ({ x: 25, y: 12 }), { name: 'Velocity', stableId: 'fixture.velocity' });
const nameDisplay = { name: 'Name', stableId: 'fixture.name', toString: (value: { value: string }) => value.value };
const Name = component(() => ({ value: '' }), nameDisplay);
const Active = tag({ name: 'Active', stableId: 'fixture.active' });
const Cargo = multiComponent(() => ({ kind: 'ore', amount: 1 }), {
    name: 'Cargo',
    stableId: 'fixture.cargo',
});
const Connected = relation({ name: 'Connected', many: true, stableId: 'fixture.connected' });
const Pedestrian = tag({ name: 'Pedestrian', stableId: 'fixture.pedestrian' });
const Bus = tag({ name: 'Bus', stableId: 'fixture.bus' });
const Wait = component(() => ({ seconds: 0, boarded: false }), { name: 'Wait', stableId: 'fixture.wait' });
const Queue = multiComponent(() => ({ passenger: '', stop: '' }), {
    name: 'Bus queue',
    stableId: 'fixture.queue',
});
const Boarded = event<{ passenger: string; bus: string }>({ name: 'Passenger boarded' });
const Pulse = event<{ count: number }>({ name: 'Pulse' });
const Unreceived = event<number>({ name: 'Unreceived' });
const Settings = resource<{ speed: number }>({ name: 'Settings' });
const Simulation = state({
    name: 'Simulation',
    stableId: 'fixture.simulation',
    sections: { clock: 1, stats: 2 },
    createData: () => ({ time: 0, pulses: 0, boarded: 0 }),
});

type Connection = ReturnType<typeof import('@forge-ecs/devtools').attachDevtools>;

/** Создаёт независимый мир и его систему движения. */
export function createSimulation(label: string, count: number, city = false) {
    const world = createWorld();
    let measuredMove: SystemFunction | undefined;
    let measuredPulse: SystemFunction | undefined;
    let serial = 0;
    world.types
        .component(Position)
        .component(Velocity)
        .component(Name)
        .tag(Active)
        .tag(Pedestrian)
        .tag(Bus)
        .component(Wait)
        .multi(Queue)
        .multi(Cargo)
        .relation(Connected);
    world.setResource(Settings, { speed: 1 });
    const simulation = world.state.register(Simulation);
    const move: SystemFunction = (dt, w) => {
        const speed = w.getResource(Settings).speed;
        w.query(all(Position, Velocity, Active)).forEachStableEntityComponents((_entity, p, v) => {
            p.x = (p.x + v.x * dt * speed + 440) % 440;
            p.y = (p.y + v.y * dt * speed + 360) % 360;
        });
        simulation.set('time', simulation.read().time + dt, ['clock']);
    };
    const pulse: SystemFunction = (_dt, w) => {
        const n = simulation.read().pulses + 1;
        simulation.set('pulses', n, ['stats']);
        w.sendEvent(Pulse, { count: n });
        w.sendEvent(Unreceived, n);
    };
    world.systems.addUpdate((dt, w) => (measuredMove ?? move)(dt, w));
    world.systems.addRateLimitedUpdate(2, (dt, w) => (measuredPulse ?? pulse)(dt, w));
    world.systems.addEventReceiver(Pulse, () => {
        /* Получатель демонстрирует доставку. */
    });
    world.initialize();

    function spawn(): Entity {
        const n = serial++;
        const entity = world
            .newEntity()
            .set(Position, { x: (n * 67 + 30) % 440, y: (n * 43 + 30) % 360 })
            .set(Velocity, { x: 15 + (n % 8) * 4, y: 8 + (n % 5) * 3 })
            .set(Name, { value: label + ' ' + n })
            .setTag(Active);
        entity.multi(Cargo).add({ kind: 'ore', amount: n + 1 });
        if (n % 2 === 0) entity.multi(Cargo).add({ kind: 'fuel', amount: 2 });
        return entity;
    }

    let pedestrian: Entity | undefined;
    let bus: Entity | undefined;
    let checkpoint: string | undefined;
    let slowMs = 0;
    function makePedestrian() {
        const entity = world
            .newEntity()
            .set(Name, { value: 'Ada · pedestrian' })
            .set(Position, { x: 90, y: 130 })
            .set(Wait, { seconds: 0, boarded: false })
            .setTag(Pedestrian);
        if (bus?.isAlive) entity.link(Connected, bus);
        return entity;
    }
    function seed() {
        if (city) {
            bus = world
                .newEntity()
                .set(Name, { value: 'Bus 42 · Central stop' })
                .set(Position, { x: 270, y: 130 })
                .setTag(Bus);
            pedestrian = makePedestrian();
            return;
        }
        const entities = Array.from({ length: count }, spawn);
        for (let i = 0; i < entities.length; i++) {
            entities[i]!.link(Connected, entities[(i + 1) % entities.length]!);
        }
    }
    seed();
    if (city) checkpoint = world.save();
    return {
        world,
        label,
        spawn,
        setSlow(enabled: boolean) {
            slowMs = enabled ? 30 : 0;
        },
        cityStep() {
            if (!city || !pedestrian?.isAlive || !bus?.isAlive) return;
            const wait = pedestrian.ref(Wait);
            if (wait.boarded) return;
            wait.seconds++;
            if (wait.seconds < 3) return;
            wait.boarded = true;
            const passenger = pedestrian.read(Name).value;
            bus.multi(Queue).add({ passenger, stop: 'Central' });
            simulation.set('boarded', simulation.read().boarded + 1, ['stats']);
            world.sendEvent(Boarded, { passenger, bus: bus.read(Name).value });
        },
        deleteReuse() {
            if (!city || !pedestrian?.isAlive) return;
            pedestrian.destroy();
            pedestrian = makePedestrian();
        },
        loadCheckpoint() {
            if (!city || !checkpoint) return;
            world.load(checkpoint);
            pedestrian = undefined;
            bus = undefined;
            world.query(all(Pedestrian)).forEach((e) => {
                pedestrian = e;
            });
            world.query(all(Bus)).forEach((e) => {
                bus = e;
            });
        },
        reset() {
            world.reset();
            serial = 0;
            seed();
        },
        instrument(connection: Connection) {
            const id = connection.worldId(world);
            if (!id) return;
            measuredMove = connection.instrumentSystem(id, 'move', move);
            measuredPulse = connection.instrumentSystem(id, 'pulse', pulse);
        },
        definition() {
            return {
                world,
                label,
                observeCore: true,
                descriptors: [
                    { id: 'position', definition: Position },
                    { id: 'velocity', definition: Velocity },
                    { id: 'name', definition: Name },
                    { id: 'active', definition: Active },
                    { id: 'cargo', definition: Cargo },
                    { id: 'connected', definition: Connected },
                    { id: 'pedestrian', definition: Pedestrian },
                    { id: 'bus', definition: Bus },
                    { id: 'wait', definition: Wait },
                    { id: 'queue', definition: Queue },
                ],
                states: [{ id: 'simulation', definition: Simulation }],
                resources: [
                    { id: 'settings', definition: Settings },
                    { id: 'simulation', definition: Simulation.resource, stateId: 'simulation' },
                ],
                events: [
                    { id: 'pulse', definition: Pulse },
                    { id: 'unreceived', definition: Unreceived },
                    { id: 'boarded', definition: Boarded },
                ],
                ...(label === 'Beta'
                    ? {
                          source: {
                              name: 'Public query fixture',
                              costWarning: 'Public query materializes all entities before paging.',
                              scan(
                                  cursor: import('@forge-ecs/devtools').Json | undefined,
                                  maxVisited: number,
                              ) {
                                  if (slowMs) {
                                      const until = performance.now() + slowMs;
                                      while (performance.now() < until) {
                                          /* Ограниченная задержка тестового источника. */
                                      }
                                  }
                                  const allEntities = world.query().toArray();
                                  const offset = typeof cursor === 'number' ? cursor : 0;
                                  const end = Math.min(allEntities.length, offset + maxVisited);
                                  return {
                                      entities: allEntities.slice(offset, end),
                                      nextCursor: end < allEntities.length ? end : null,
                                      visited: end - offset,
                                      revision: String(world.structuralVersion),
                                  };
                              },
                          },
                      }
                    : {}),
                systems: [
                    { id: 'move', label: 'Движение', phase: 'update' },
                    { id: 'pulse', label: 'Импульс', phase: 'update', group: '2 Hz' },
                ],
            };
        },
    };
}

/** Запускает UI только в браузере и освобождает его при HMR. */
function boot() {
    const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
    const ctx = canvas.getContext('2d')!;
    const status = document.querySelector<HTMLElement>('#status')!;
    const pause = document.querySelector<HTMLButtonElement>('#pause')!;
    const controller = new AbortController();
    let simulations: ReturnType<typeof createSimulation>[] = [];
    let connection: Connection | undefined;
    let generation = 0;
    let paused = false;
    let stopped = false;
    let frame = 0;
    let last = 0;

    function recreate() {
        const current = ++generation;
        connection?.dispose();
        connection = undefined;
        for (const simulation of simulations) simulation.world.dispose();
        simulations = [
            createSimulation('Alpha', 12),
            createSimulation('Beta', 7),
            createSimulation('City', 0, true),
        ];
        const slow = document.querySelector<HTMLInputElement>('#slow')!;
        simulations[1]!.setSlow(slow.checked);
        if (import.meta.env.DEV) {
            void import('@forge-ecs/devtools')
                .then(({ attachDevtools }) => {
                    if (stopped || generation !== current) return;
                    connection = attachDevtools({
                        enabled: true,
                        worlds: simulations.map((s) => s.definition()),
                    });
                    for (const simulation of simulations) simulation.instrument(connection);
                })
                .catch((error: unknown) => console.error('DevTools attach failed', error));
        }
    }
    function advance(dt: number) {
        for (const { world } of simulations) {
            world.update(dt);
            world.late(dt);
        }
    }
    function draw(now: number) {
        if (stopped) return;
        const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
        last = now;
        if (!paused) advance(dt);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        simulations.forEach(({ world, label }, index) => {
            ctx.save();
            ctx.translate(index * 440, 0);
            ctx.beginPath();
            ctx.rect(0, 0, 440, 360);
            ctx.clip();
            ctx.fillStyle = index ? '#e5a56a' : '#79d4ef';
            ctx.font = '16px system-ui';
            ctx.fillText(label, 12, 24);
            world.query(all(Position, Name)).forEachStableEntityComponents((_entity, p, name) => {
                ctx.beginPath();
                ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillText(name.value, p.x + 9, p.y + 4);
            });
            ctx.restore();
        });
        status.textContent = simulations
            .map(({ world, label }) => {
                const data = world.state.get(Simulation).read();
                return label + ' · сущностей ' + world.entityCount + ' · импульсов ' + data.pulses;
            })
            .join('\n');
        frame = requestAnimationFrame(draw);
    }
    function on(id: string, action: () => void) {
        document.getElementById(id)!.addEventListener('click', action, { signal: controller.signal });
    }
    let worker: Worker | undefined;
    const frames = document.querySelector<HTMLElement>('#frames')!;
    const targetStatus = document.querySelector<HTMLElement>('#target-status')!;
    let frameStatus = '';
    let workerStatus = '';
    function showTargets() {
        targetStatus.textContent = [frameStatus, workerStatus].filter(Boolean).join('\n');
    }
    if (!import.meta.env.DEV) document.querySelector<HTMLElement>('#targets')!.hidden = true;
    on('city-step', () => simulations[2]?.cityStep());
    on('reuse', () => simulations[2]?.deleteReuse());
    on('load', () => simulations[2]?.loadCheckpoint());
    document.querySelector<HTMLInputElement>('#slow')!.addEventListener(
        'change',
        (event) => {
            simulations[1]?.setSlow((event.target as HTMLInputElement).checked);
        },
        { signal: controller.signal },
    );
    on('frames-toggle', () => {
        if (frames.childElementCount) {
            frames.replaceChildren();
            frameStatus = '';
            showTargets();
            return;
        }
        for (const kind of ['known', 'duplicate', 'duplicate']) {
            const frame = document.createElement('iframe');
            frame.title = kind + ' frame';
            frame.src = new URL('frame.html?case=' + kind, document.baseURI).href;
            frames.append(frame);
            if (kind === 'known') frameStatus = 'Known URL: ' + frame.src;
        }
        showTargets();
    });
    on('worker-toggle', () => {
        if (worker) {
            worker.terminate();
            worker = undefined;
            workerStatus = 'Worker stopped';
            showTargets();
            return;
        }
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (event: MessageEvent<string>) => {
            workerStatus = event.data;
            showTargets();
        };
        worker.onerror = () => {
            workerStatus = 'Worker failed';
            showTargets();
        };
    });
    on('pause', () => {
        paused = !paused;
        pause.textContent = paused ? 'Продолжить' : 'Пауза';
    });
    on('step', () => {
        if (paused) advance(1 / 30);
    });
    on('reset', () => {
        for (const simulation of simulations) simulation.reset();
    });
    on('recreate', recreate);
    on('spawn', () => {
        for (const simulation of simulations) simulation.spawn();
    });
    recreate();
    frame = requestAnimationFrame(draw);
    return () => {
        stopped = true;
        generation++;
        controller.abort();
        worker?.terminate();
        frames.replaceChildren();
        cancelAnimationFrame(frame);
        connection?.dispose();
        for (const simulation of simulations) simulation.world.dispose();
    };
}

if (typeof document !== 'undefined') {
    const dispose = boot();
    import.meta.hot?.dispose(dispose);
}
