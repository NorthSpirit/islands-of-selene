// The sea in the age of sail: a wind that follows the seasons, a few steady currents, and the tides.
const WIND_BY_SEASON = [0, 5, 3, 4];             // The way the wind usually blows in Spring, Summer, Autumn, Winter.
const WIND_NAME = ['east', 'north-east', 'north-west', 'west', 'south-west', 'south-east'];
const WIND_ARROW = ['\u2192', '\u2197', '\u2196', '\u2190', '\u2199', '\u2198'];
const TIDE = { turns: 6, high: 3 };               // Three turns of high water, three of low.
const CURRENTS = { lanes: 4, min: 12, max: 24 };
const FOG = { radius: 2, min: 6, span: 5, coast: 3 };     // Banks of fog gather off the coasts.
const FOG_VESSELS = ['boat', 'fishing boat', 'whaler', 'great ship', 'pirate ship', 'raider', 'escort', 'skiff', 'smuggler', 'guard ship', 'privateer'];

Object.assign(World.prototype, {
  setUpSea() {
    this.wind = WIND_BY_SEASON[0];
    this.fogs = [];
    this.fogSet = new Set();
    // Fog gathers only where the water is within a few hexes of land.
    this.coastal = this.map.cells.map(c => [c.col, c.row]).filter(p => {
      if (!this.isWater(p)) return false;
      let ring = [p];
      for (let i = 0; i < FOG.coast; i++) {
        ring = ring.flatMap(q => hexRing(q)).filter(q => q[0] >= 0 && q[1] >= 0 && q[0] < this.map.width && q[1] < this.map.height);
        if (ring.some(q => this.isLand(q))) return true;
      }
      return false;
    });
    this.currents = new Map();
    const w = this.map.width, h = this.map.height;
    const inside = ([c, r]) => c >= 0 && r >= 0 && c < w && r < h;
    for (let lane = 0, tries = 0; lane < CURRENTS.lanes && tries < 200; tries++) {
      let p = [Math.floor(Math.random() * w), Math.floor(Math.random() * h)], d = Math.floor(Math.random() * 6);
      if (this.terrain(p) !== 'deep') continue;
      const run = new Map();
      for (let i = 0; i < CURRENTS.max; i++) {
        run.set(p.join(','), d);
        if (i % 5 === 4 && Math.random() < .6) d = (d + (Math.random() < .5 ? 1 : 5)) % 6; // Lanes bend a little.
        const next = hexStep(p, d);
        if (!inside(next) || !this.isWater(next)) break;
        p = next;
      }
      if (run.size < CURRENTS.min) continue;
      run.forEach((dir, key) => this.currents.set(key, dir));
      lane++;
    }
  },
  dirOf(a, b) {
    const dr = b[1] - a[1];
    if (dr < -1 || dr > 1) return null;
    const o = a[1] % 2, dc = b[0] - a[0];
    // The same six steps as hexStep, found without trying each one.
    if (dr === 0) return dc === 1 ? 0 : dc === -1 ? 3 : null;
    if (dr === -1) return dc === o ? 1 : dc === o - 1 ? 2 : null;
    return dc === o - 1 ? 4 : dc === o ? 5 : null;
  },
  tide() {
    return (this.turn % TIDE.turns) < TIDE.high ? 'high' : 'low';
  },
  // Wind drifts slowly toward the season's usual direction, with the odd shift of its own.
  windTick() {
    if (this.turn % 4) return;
    const usual = WIND_BY_SEASON[Math.floor((this.turn - 1) / SEASON_TURNS) % 4];
    const gap = (usual - this.wind + 6) % 6;
    if (gap && Math.random() < .5) this.wind = (this.wind + (gap <= 3 ? 1 : 5)) % 6;
    else if (Math.random() < .25) this.wind = (this.wind + (Math.random() < .5 ? 1 : 5)) % 6;
  },
  // +1 with the wind or a current, -1 against it, and -1 on the shallows at low tide.
  seaPush(u) {
    let push = 0;
    const h = u.heading;
    if (h != null) {
      const rel = (h - this.wind + 6) % 6;
      push += rel === 0 || rel === 1 || rel === 5 ? 1 : rel === 3 ? -1 : 0; // Wind behind, or nearly so, fills the sails.
      const flow = this.currents.get(u.pos.join(','));
      if (flow != null) {
        const along = (h - flow + 6) % 6;
        push += along === 0 || along === 1 || along === 5 ? 1 : along === 3 ? -1 : 0;
      }
    }
    if (this.tide() === 'low' && this.terrain(u.pos) === 'shallow') push -= 1;
    if (this.fogAt(u.pos) && !this.guided(u)) push -= 1;
    return push;
  },
  // Fog: banks that gather off the coast, drift with the wind and thin away. Ships in them sail a hex short
  // and cannot be seen from afar, unless a dolphin is guiding them through.
  fogTick() {
    const inside = ([c, r]) => c >= 0 && r >= 0 && c < this.map.width && r < this.map.height;
    for (const f of this.fogs) {
      f.life--;
      if (this.turn % 2 === 0) f.at = hexStep(f.at, this.wind);
    }
    this.fogs = this.fogs.filter(f => f.life > 0 && inside(f.at));
    const season = this.season().name;
    const want = season === 'Autumn' ? 2 : season === 'Summer' ? (Math.random() < .3 ? 1 : 0) : 1;
    if (this.fogs.length < want && this.coastal.length && Math.random() < (season === 'Autumn' ? .12 : .07)) {
      this.fogs.push({ at: this.coastal[Math.floor(Math.random() * this.coastal.length)], life: FOG.min + Math.floor(Math.random() * FOG.span) });
    }
    this.fogSet = new Set();
    for (const f of this.fogs) {
      const add = p => { if (inside(p) && this.isWater(p)) this.fogSet.add(p.join(',')); };
      add(f.at);
      for (const n of hexRing(f.at)) { add(n); for (const m of hexRing(n)) add(m); }
    }
  },
  fogAt(p) {
    return !!this.fogSet && this.fogSet.has(p.join(','));
  },
  // A dolphin at the bow guides a ship through storm and fog alike.
  guided(u) {
    return u.guided >= this.turn;
  },
  // Out in the fog, other people's ships can only be seen from close by.
  hiddenInFog(u) {
    if (u.mine || !this.fogAt(u.pos) || this.guided(u)) return false;
    return !this.units.some(m => (m.mine || m === this.hero) && !m.sunk && this.distance(m.pos, u.pos) <= 2);
  },
  seaLine() {
    return `Wind ${WIND_ARROW[this.wind]} \u00B7 ${this.tide() === 'high' ? 'High' : 'Low'} tide` + (this.fogs.length ? ' \u00B7 Fog' : '');
  },
});

// A ship sets its course by what the sea will give it: wind and currents behind, storms and fog avoided.
// What the sea costs a ship, hex by hex, worked out once whenever the weather changes and kept in flat arrays.
const SEA_COSTS = new WeakMap();
const seaCosts = w => {
  if (!w.stormSet) w.stormSet = new Set(w.stormHexes().map(h => h.join(',')));
  let s = SEA_COSTS.get(w);
  if (!s || s.storm !== w.stormSet || s.fog !== w.fogSet || s.wind !== w.wind) {
    const width = w.map.width, size = width * w.map.height;
    const extra = new Float32Array(size), flow = new Int8Array(size).fill(-1);
    const at = k => { const [c, r] = k.split(',').map(Number); return r * width + c; };
    for (const k of w.stormSet) extra[at(k)] += 2;
    if (w.fogSet) for (const k of w.fogSet) extra[at(k)] += 1.2;
    for (const [k, d] of w.currents) flow[at(k)] = d;
    SEA_COSTS.set(w, s = { storm: w.stormSet, fog: w.fogSet, wind: w.wind, extra, flow });
  }
  return s;
};
const stepCost = (w, p, n, s = seaCosts(w)) => {
  const d = w.dirOf(p, n);
  let c = 1;
  if (d != null) {
    const rel = (d - w.wind + 6) % 6;
    c *= rel === 0 || rel === 1 || rel === 5 ? .8 : rel === 3 ? 1.3 : 1;
    const flow = s.flow[p[1] * w.map.width + p[0]];
    if (flow >= 0) {
      const along = (d - flow + 6) % 6;
      c *= along === 0 || along === 1 || along === 5 ? .8 : along === 3 ? 1.3 : 1;
    }
  }
  return c + s.extra[n[1] * w.map.width + n[0]];
};
const SEARCH = new WeakMap();
const heapPush = (h, item) => {
  h.push(item);
  for (let i = h.length - 1; i > 0;) {
    const up = (i - 1) >> 1;
    if (h[up][0] <= h[i][0]) break;
    [h[up], h[i]] = [h[i], h[up]];
    i = up;
  }
};
const heapPop = h => {
  const top = h[0], last = h.pop();
  if (h.length) {
    h[0] = last;
    for (let i = 0; ;) {
      let m = i;
      for (const c of [2 * i + 1, 2 * i + 2]) if (c < h.length && h[c][0] < h[m][0]) m = c;
      if (m === i) break;
      [h[m], h[i]] = [h[i], h[m]];
      i = m;
    }
  }
  return top;
};

(() => {
  const path = World.prototype.path, frolic = World.prototype.frolic;
  const pace = World.prototype.pace, move = World.prototype.move, goodsAt = World.prototype.goodsAt;
  const eventTick = World.prototype.eventTick, setUpPlayer = World.prototype.setUpPlayer;
  Object.assign(World.prototype, {
    path(start, goal, next) {
      const first = this.currents && this.isWater(start) ? next(start) : [];
      if (!first.length || !first.every(p => this.isWater(p))) return path.call(this, start, goal, next);
      const width = this.map.width, size = width * this.map.height, costs = seaCosts(this);
      let sc = SEARCH.get(this);
      if (!sc) SEARCH.set(this, sc = { best: new Float64Array(size), from: new Int32Array(size), seen: new Int32Array(size), done: new Int32Array(size), stamp: 0 });
      const stamp = ++sc.stamp, { best, from, seen, done } = sc;
      const s0 = start[1] * width + start[0];
      best[s0] = 0; from[s0] = -1; seen[s0] = stamp;
      const heap = [[0, start]];
      while (heap.length) {
        const [cost, p] = heapPop(heap), k = p[1] * width + p[0];
        if (done[k] === stamp) continue;
        done[k] = stamp;
        if (goal(p)) {
          const route = [];
          for (let q = k; from[q] >= 0; q = from[q]) route.unshift([q % width, (q / width) | 0]);
          return route;
        }
        for (const n of next(p)) {
          const nk = n[1] * width + n[0], c = cost + stepCost(this, p, n, costs);
          if (seen[nk] !== stamp || c < best[nk] - 1e-9) {
            best[nk] = c; from[nk] = k; seen[nk] = stamp;
            heapPush(heap, [c, n]);
          }
        }
      }
      return [];
    },
    // Dolphins take a liking to a ship and keep it company, often for a good while.
    frolic(u) {
      const mate = u.follows;
      if (mate && !mate.sunk && !mate.away && !mate.gone && this.distance(u.pos, mate.pos) <= 6 && Math.random() < .92) {
        for (let i = 0; i < 3 && this.distance(u.pos, mate.pos) > 1; i++) {
          const open = this.water(u.pos).sort((a, b) => this.distance(a, mate.pos) - this.distance(b, mate.pos));
          if (!open.length) break;
          this.move(u, open[0]);
        }
        u.goal = `guiding a ${mate.type}`;
        mate.guided = this.turn + 1;
        return;
      }
      u.follows = null;
      frolic.call(this, u);
      const near = this.alive(...FOG_VESSELS).filter(v => !v.away && !v.sunk && this.distance(u.pos, v.pos) <= 1);
      if (near.length && Math.random() < .3) u.follows = near[Math.floor(Math.random() * near.length)];
    },
    setUpPlayer() {
      setUpPlayer.call(this);
      this.setUpSea();
    },
    move(u, to) {
      if (HULL[u.type] && !u.ghost) {
        const d = this.dirOf(u.pos, to);
        if (d != null) u.heading = d;
      }
      move.call(this, u, to);
    },
    pace(u, speed) {
      const base = pace.call(this, u, speed);
      return HULL[u.type] && this.currents ? Math.max(1, base + this.seaPush(u)) : base;
    },
    goodsAt(p) {
      const lines = goodsAt.call(this, p);
      if (!Array.isArray(lines) || !this.currents || !this.isWater(p)) return lines;
      const flow = this.currents.get(p.join(','));
      return [
        ...lines,
        `Wind: blowing ${WIND_NAME[this.wind]}. Ships running before it gain a hex; those beating into it lose one.`,
        ...(this.fogAt(p) ? ['Fog: ships here sail 1 hex short and are hidden from afar, unless a dolphin guides them.'] : []),
        ...(flow != null ? [`Current: it runs ${WIND_NAME[flow]}. Ships going with it gain a hex; against it, one fewer.`] : []),
        ...(this.terrain(p) === 'shallow' ? [`Tide: ${this.tide()}.${this.tide() === 'low' ? ' Ships in the shallows sail 1 hex short.' : ''}`] : []),
      ];
    },
    eventTick() {
      this.windTick();
      this.fogTick();
      eventTick.call(this);
      this.stormSet = null; // The storms have moved: work out where they are again when next asked.
    },
  });
})();
