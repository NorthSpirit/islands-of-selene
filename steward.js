// The Steward: sent out from the Mansion to lay roads, raise lighthouses and improve what the land gives.
// What he builds stays, and bandits and pirates can wreck it if no guardian is near.
const ROAD_COST = 4;                           // Silver per hex of road.
const WORK = {
  light: { cost: [60, 100], turns: 4, label: 'lighthouse' },
  yield: { cost: [50, 90], turns: 3, label: 'works' },
};
const MAX_LEVEL = 2;
const VANDAL = { site: .12, road: .06, guard: 4 }; // Chance per turn, and how near a guardian must be.
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const pairKey = (a, b) => [a.join(','), b.join(',')].sort().join('|');

Object.assign(World.prototype, {
  // ---- Levels of what he has improved ----
  levelOf(p) {
    return this.levels?.get(p.join(','))?.level || 0;
  },
  lightReach(p) {
    return LIGHT_REACH + 2 * this.levelOf(p);
  },
  setLevel(p, kind, level, label) {
    this.levels = this.levels || new Map();
    this.levels.set(p.join(','), { at: p, kind, level, label });
  },
  note(text) {
    this.notices = this.notices || [];
    this.notices.push({ turn: this.turn, text });
    if (this.notices.length > 8) this.notices.shift();
  },
  // The hexes of land on the same island as a hex share a number.
  islandOf(p) {
    if (!this.islands) {
      this.islands = new Map();
      let n = 0;
      for (const c of this.map.cells) {
        const start = [c.col, c.row];
        if (!this.isLand(start) || this.islands.has(start.join(','))) continue;
        n++;
        this.islands.set(start.join(','), n);
        const queue = [start];
        for (const at of queue) for (const q of this.neighbours(at)) {
          if (this.isLand(q) && !this.islands.has(q.join(','))) { this.islands.set(q.join(','), n); queue.push(q); }
        }
      }
    }
    return this.islands.get(p.join(','));
  },
  // Could a man on foot get next to this hex from where he stands?
  reachable(from, p) {
    const here = this.islandOf(from);
    return [p, ...this.neighbours(p)].some(q => this.isLand(q) && this.islandOf(q) === here);
  },

  // ---- Roads ----
  linked(a, b) {
    return (this.roads.get(a.join(',')) || []).some(q => same(q, b));
  },
  link(a, b) {
    for (const [x, y] of [[a, b], [b, a]]) {
      if (!this.roads.has(x.join(','))) this.roads.set(x.join(','), []);
      this.roads.get(x.join(',')).push(y);
    }
    this.map.roads.push([a, b]);
    this.made = this.made || new Map();
    this.made.set(pairKey(a, b), [a, b]);
    this.roadVersion = (this.roadVersion || 0) + 1;
    this.linkNetwork();
  },
  cut(a, b) {
    for (const [x, y] of [[a, b], [b, a]]) {
      const list = (this.roads.get(x.join(',')) || []).filter(q => !same(q, y));
      if (list.length) this.roads.set(x.join(','), list); else this.roads.delete(x.join(','));
    }
    this.map.roads = this.map.roads.filter(([p, q]) => !(same(p, a) && same(q, b)) && !(same(p, b) && same(q, a)));
    this.made.delete(pairKey(a, b));
    this.roadVersion = (this.roadVersion || 0) + 1;
    this.linkNetwork();
  },
  // Every hex of a connected road network gets the same number.
  linkNetwork() {
    this.network = new Map();
    let networks = 0;
    for (const start of this.roads.keys()) {
      if (this.network.has(start)) continue;
      const queue = [start];
      this.network.set(start, ++networks);
      for (const at of queue) for (const n of this.roads.get(at)) {
        if (!this.network.has(n.join(','))) { this.network.set(n.join(','), networks); queue.push(n.join(',')); }
      }
    }
  },
  // A road between two towns, over dry open land: where it runs, and what the missing links cost.
  roadPlan(a, b) {
    if (this.islandOf(a.door) !== this.islandOf(b.door)) return null;
    const route = this.path(a.door, p => same(p, b.door),
      p => this.neighbours(p).filter(n => this.isLand(n) && (same(n, b.door) || (!this.wet(n) && this.terrain(n) !== 'mountain'))));
    if (!route.length) return null;
    let prev = a.door, cost = 0;
    for (const q of route) { if (!this.linked(prev, q)) cost += ROAD_COST; prev = q; }
    return cost ? { from: a.door, route, cost } : null;
  },
  // How far it is by the roads that exist, in hexes, from one town to every other (Infinity if cut off).
  roadDistances(from) {
    const dist = new Map([[from.door.join(','), 0]]), open = [from.door.join(',')];
    while (open.length) {
      open.sort((x, y) => dist.get(y) - dist.get(x));
      const k = open.pop(), p = k.split(',').map(Number);
      for (const n of this.roads.get(k) || []) {
        const d = dist.get(k) + this.distance(p, n);
        if (d < (dist.get(n.join(',')) ?? Infinity)) { dist.set(n.join(','), d); open.push(n.join(',')); }
      }
    }
    return dist;
  },
  // The roads worth building: ones that join towns the roads don't reach, or cut a long detour short.
  roadIdeas() {
    if (this.ideas && this.ideas.version === this.roadVersion) return this.ideas.list;
    const list = [];
    this.towns.forEach((a, i) => {
      if (!this.roads.has(a.door.join(','))) return;
      const far = this.roadDistances(a);
      this.towns.forEach((b, j) => {
        if (j <= i || !this.roads.has(b.door.join(','))) return;
        const plan = this.roadPlan(a, b);
        if (!plan || plan.route.length > 24) return;
        const by = far.get(b.door.join(',')) ?? Infinity;
        if (by < 1.4 * plan.route.length || by - plan.route.length < 5) return;
        list.push({ i, j, plan, by, saves: by === Infinity ? 99 : Math.round(by - plan.route.length) });
      });
    });
    list.sort((x, y) => y.saves - x.saves);
    this.ideas = { version: this.roadVersion, list: list.slice(0, 5) };
    return this.ideas.list;
  },

  // ---- What the Steward can be told to do ----
  stewardOrders(u) {
    const out = [['idle', 'wait at the Mansion']];
    for (const r of this.roadIdeas()) {
      out.push([`road:${r.i}:${r.j}`, `road ${this.nameOf(this.towns[r.i].at)} to ${this.nameOf(this.towns[r.j].at)}: ${r.plan.route.length} hexes, ~${r.plan.cost}, ${r.saves === 99 ? 'joins them up' : `saves ${r.saves} hexes`}`]);
    }
    this.lighthouses.forEach((l, i) => {
      if (this.levelOf(l) < MAX_LEVEL && this.reachable(this.mansion, l))
        out.push([`light:${i}`, `raise ${this.nameOf(l)} (${WORK.light.cost[this.levelOf(l)]})`]);
    });
    this.producers.forEach((p, i) => {
      if (p.good !== 'fish' && this.levelOf(p.at) < MAX_LEVEL && this.reachable(this.mansion, p.at))
        out.push([`yield:${i}`, `improve the ${this.cell(p.at).structure} by ${this.nameOf(this.townBy(p.at).at)} (${WORK.yield.cost[this.levelOf(p.at)]})`]);
    });
    return out;
  },

  // ---- His days ----
  steward(u) {
    if (u.unpaid) { u.goal = 'unpaid, not working'; return; }
    const order = u.order || 'idle';
    if (u.works && u.works.order !== order) u.works = null;
    const trek = goal => {
      const route = this.walk(u.pos, goal);
      for (let i = 0; i < 3 && i < route.length && !u.ford; i++) this.move(u, route[i]);
    };
    const pay = n => {
      this.economy.at(this.mansion).silver -= n;
    };
    if (order.startsWith('road:')) {
      const [, i, j] = order.split(':');
      const a = this.towns[+i], b = this.towns[+j];
      if (!u.works) {
        const plan = a && b && this.roadPlan(a, b);
        if (!plan) { u.order = 'idle'; u.goal = 'no road left to build there'; return; }
        u.works = { order, from: plan.from, route: plan.route, started: false };
      }
      const w = u.works;
      if (!w.started) {
        if (!same(u.pos, w.from)) { u.goal = `walking to ${this.nameOf(a.at)}`; trek(p => same(p, w.from)); return; }
        w.started = true;
      }
      // Hexes already paved are simply walked over.
      while (w.route.length && this.linked(u.pos, w.route[0])) this.move(u, w.route.shift());
      const next = w.route[0];
      if (next) {
        const rate = Math.max(2, ROAD_COST - this.toilBonus(u)); // A seasoned steward gets more from the road gang.
        if (this.silver() < rate) { u.goal = 'waiting for silver to pay the road gang'; return; }
        pay(rate);
        this.worked = this.worked || { road: 0, light: 0, yield: 0 };
        this.worked.road += rate;
        this.link(u.pos, next);
        this.move(u, w.route.shift());
        u.goal = `laying a road to ${this.nameOf(b.at)}`;
      }
      if (!w.route.length) {
        u.order = 'idle';
        u.works = null;
        u.goal = 'the road is finished';
        this.note(`Road from ${this.nameOf(a.at)} to ${this.nameOf(b.at)} finished.`);
        this.train(u, 3);
        this.gain('you', 1.5, 'you built a road', a.at);
        this.gain('you', 1.5, 'you built a road', b.at);
      }
      return;
    }
    const [kind, index] = order.split(':');
    if (kind === 'light' || kind === 'yield') {
      const at = kind === 'light' ? this.lighthouses[+index] : this.producers[+index]?.at;
      const spec = WORK[kind];
      if (!at || this.levelOf(at) >= MAX_LEVEL) { u.order = 'idle'; u.works = null; u.goal = 'nothing more to improve there'; return; }
      if (this.distance(u.pos, at) > 1) { u.goal = `walking to ${this.nameOf(at)}`; trek(p => this.distance(p, at) <= 1); return; }
      const cost = spec.cost[this.levelOf(at)];
      if (!u.works) {
        if (this.silver() < cost) { u.goal = `waiting for ${cost} silver`; return; }
        pay(cost);
        this.worked = this.worked || { road: 0, light: 0, yield: 0 };
        this.worked[kind] += cost;
        u.works = { order, left: Math.max(1, spec.turns - this.toilBonus(u)) };
      }
      u.works.left--;
      u.goal = `working on ${this.nameOf(at)}`;
      if (u.works.left <= 0) {
        const label = kind === 'light' ? this.nameOf(at) : `${this.cell(at).structure} by ${this.nameOf(this.townBy(at).at)}`;
        this.setLevel(at, kind, this.levelOf(at) + 1, label);
        this.note(kind === 'light' ? `${label} raised to level ${this.levelOf(at)}: it now reaches ${this.lightReach(at)} hexes.`
          : `The ${label} now yields more (level ${this.levelOf(at)}).`);
        u.works = null;
        u.order = 'idle';
        u.goal = 'job done';
        this.train(u, 3);
        this.gain('you', 1.5, 'you improved the land', u.pos);
      }
      return;
    }
    // Idle: back to the Mansion.
    u.works = null;
    if (!same(u.pos, this.mansion)) { u.goal = 'heading home'; trek(p => same(p, this.mansion)); }
    else u.goal = 'awaiting orders';
  },

  // Raiders wreck what is left unguarded.
  vandals() {
    const foes = this.units.filter(u => ['bandit', 'pirate ship', 'raider', 'skiff'].includes(u.type) && !u.gone && !u.sunk && !u.away && !u.ghost);
    if (!foes.length) return;
    const guards = this.units.filter(u => ['warden', 'hero', 'guard ship', 'escort'].includes(u.type) && !u.gone && !u.sunk && !u.away);
    const guarded = p => guards.some(g => this.distance(g.pos, p) <= VANDAL.guard);
    for (const rec of [...(this.levels?.values() || [])]) {
      if (rec.level <= 0) continue;
      const reach = rec.kind === 'light' ? 2 : 1;
      const foe = foes.find(f => this.distance(f.pos, rec.at) <= reach && (f.gang === RIVAL || (rec.kind === 'light' ? f.type !== 'bandit' : f.type === 'bandit')));
      if (foe && !guarded(rec.at) && Math.random() < VANDAL.site * (foe.gang === RIVAL ? 3 : 1)) {
        rec.level--;
        this.note(`${rec.label} was damaged by ${foe.type === 'bandit' ? 'bandits' : 'pirates'}.`);
      }
    }
    for (const [, [a, b]] of [...(this.made || [])]) {
      const bandit = foes.find(f => f.type === 'bandit' && (same(f.pos, a) || same(f.pos, b)));
      if (bandit && !guarded(a) && Math.random() < VANDAL.road * (bandit.gang === RIVAL ? 3 : 1)) {
        this.cut(a, b);
        this.note('Bandits dug up a stretch of your road.');
      }
    }
  },
  worksReport() {
    const worked = this.worked || { road: 0, light: 0, yield: 0 };
    const improved = [...(this.levels?.values() || [])].filter(r => r.level > 0);
    return {
      roads: this.made ? this.made.size : 0,
      lights: improved.filter(r => r.kind === 'light').length,
      yields: improved.filter(r => r.kind === 'yield').length,
      spent: worked.road + worked.light + worked.yield,
      notices: (this.notices || []).slice(-4).reverse().map(n => `Turn ${n.turn}: ${n.text}`),
    };
  },
});

const LIT_MEMO = new WeakMap();
(() => {
  const lit = World.prototype.lit, yields = World.prototype.yields, goodsAt = World.prototype.goodsAt;
  const eventTick = World.prototype.eventTick;
  Object.assign(World.prototype, {
    lit(p) {
      // Remembered for the turn (and until a light is raised): ships ask about the same hexes again and again.
      const sig = this.turn + ':' + (this.levels ? [...this.levels.values()].map(l => l.level).join('') : '');
      let memo = LIT_MEMO.get(this);
      if (!memo || memo.sig !== sig) LIT_MEMO.set(this, memo = { sig, seen: new Map() });
      const k = p[0] * 1000 + p[1];
      let v = memo.seen.get(k);
      if (v === undefined) memo.seen.set(k, v = this.lighthouses.some(l => this.distance(l, p) <= this.lightReach(l)));
      return v;
    },
    yields() {
      return yields.call(this).map(y => (y.good === 'fish' ? y : { ...y, amount: y.amount + this.levelOf(y.at) }));
    },
    goodsAt(p) {
      const lines = goodsAt.call(this, p);
      const level = this.levelOf(p);
      if (!level || !Array.isArray(lines)) return lines;
      const kind = this.levels.get(p.join(',')).kind;
      return kind === 'light'
        ? [...lines.map(l => l.replace(`within ${LIGHT_REACH} hexes`, `within ${this.lightReach(p)} hexes`)), `Raised by your steward to level ${level}.`]
        : [...lines, `Improved by your steward (level ${level}): it yields ${level} more each time.`];
    },
    eventTick() {
      this.vandals();
      eventTick.call(this);
    },
  });
})();
