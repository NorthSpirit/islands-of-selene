// Skiffs (small pirate boats) and smugglers. Both live off the pirate caverns,
// sneak around lighthouses and big ships, and can slip across reefs and rocks.
const SMALL = {
  skiffPrice: 40,   // Loot, in silver's worth, to build a new skiff.
  skiffWait: 15,    // Turns before a lost one can be replaced.
  smugglers: 2,
  smugglerPrice: 30, // Loot it takes to replace a caught one.
  smugglerWait: 20,
  perGood: 6,       // A smuggler carries at most this much of each good.
  fear: 3,          // How close a big ship may come before they shy away.
};
const loaded = hold => Object.values(hold).reduce((sum, n) => sum + n, 0);

Object.assign(World.prototype, {
  setUpSmall() {
    this.dens = this.units.filter(u => u.type === 'pirate ship')
      .map(p => ({ cave: p.cave, berth: p.berth, name: p.name, wait: 0 }));
    for (const den of this.dens) this.launch(den);
    this.smugglerWait = 0;
    for (const den of this.dens.slice(0, SMALL.smugglers)) this.hireSmuggler(den);
  },
  hireSmuggler(den) {
    this.units.push({ type: 'smuggler', hold: {}, cave: den.cave, berth: den.berth, pos: den.berth, trail: [den.berth], path: [], rest: 4 });
  },
  // A guardian takes everything aboard, and that is the end of the smuggler.
  seize(guard, smuggler) {
    for (const good of Object.keys(smuggler.hold)) this.economy.move(smuggler.hold, guard.hold, good, smuggler.hold[good]);
    smuggler.gone = true;
    if (!smuggler.mine) this.smugglerWait = SMALL.smugglerWait;
    guard.goal = 'seized a smuggler';
  },
  launch(den) {
    this.units.push({ type: 'skiff', name: `of ${den.name}`, hold: {}, cave: den.cave, berth: den.berth,
      pos: den.berth, trail: [den.berth], path: [], rest: 1, hull: HULL.skiff });
  },
  // Each cavern keeps one skiff, if its loot can pay for a new one.
  denBusiness() {
    const smugglers = this.units.filter(u => u.type === 'smuggler' && !u.mine && !u.gone).length;
    if (this.smugglerWait > 0) this.smugglerWait--;
    else if (smugglers < SMALL.smugglers) {
      const den = this.dens.find(d => worth(this.economy.at(d.cave)) >= SMALL.smugglerPrice);
      if (den) {
        this.spend(this.economy.at(den.cave), SMALL.smugglerPrice);
        this.hireSmuggler(den);
        this.smugglerWait = SMALL.smugglerWait;
      }
    }
    for (const den of this.dens) {
      if (this.units.some(u => u.type === 'skiff' && !u.gone && u.cave === den.cave)) continue;
      if (den.wait > 0) { den.wait--; continue; }
      const loot = this.economy.at(den.cave);
      if (worth(loot) < SMALL.skiffPrice) continue;
      this.spend(loot, SMALL.skiffPrice);
      this.launch(den);
    }
  },
  bigShips() {
    return this.alive('great ship', 'guard ship', 'escort').filter(s => !s.away && !s.sunk);
  },
  scared(p, big) {
    return this.lit(p) || big.some(s => this.distance(s.pos, p) <= SMALL.fear);
  },
  shallows(p) {
    return this.neighbours(p).filter(n => this.isWater(n) || ['reef', 'rocks'].includes(this.terrain(n)));
  },
  // Like path(), but goes a long way round to stay in the dark and clear of big ships.
  sneak(start, goal) {
    const big = this.bigShips();
    const best = new Map([[start.join(','), 0]]);
    const open = [[[start, []]]]; // open[cost] lists the hexes reached at that cost.
    for (let cost = 0; cost < open.length; cost++) {
      for (const [p, route] of open[cost] || []) {
        if (cost > best.get(p.join(','))) continue;
        if (goal(p)) return route;
        for (const n of this.shallows(p)) {
          const near = big.some(s => this.distance(s.pos, n) <= SMALL.fear);
          const next = cost + 1 + (this.lit(n) ? 4 : 0) + (near ? 25 : 0);
          if (next < (best.get(n.join(',')) ?? Infinity)) {
            best.set(n.join(','), next);
            (open[next] = open[next] || []).push([n, [...route, n]]);
          }
        }
      }
    }
    return [];
  },
  sailSmall(u, route, speed) {
    for (let i = 0; i < speed && route.length; i++) this.move(u, route.shift());
  },

  // Dart out, grab cargo from a small ship in dark water, dart home.
  skiff(u) {
    if (u.rest > 0) {
      u.rest--;
      u.goal = 'hiding in the cavern';
      return;
    }
    const home = p => p.join(',') === u.berth.join(',');
    if (home(u.pos) && u.hull < HULL.skiff) {
      u.hull = Math.min(HULL.skiff, u.hull + HEAL);
      u.goal = 'patching up in the cavern';
      return;
    }
    const big = this.bigShips();
    const threatened = big.some(s => this.distance(s.pos, u.pos) <= SMALL.fear);
    if (!threatened && u.hull > HIT && loaded(u.hold) < 6) {
      const marks = this.alive('boat', 'fishing boat', 'whaler')
        .filter(s => !s.sunk && !this.docked(s.pos) && loaded(s.hold) && !this.scared(s.pos, big)
          && this.distance(u.pos, s.pos) <= 20)
        .sort((a, b) => this.distance(u.pos, a.pos) - this.distance(u.pos, b.pos));
      for (const ship of marks) {
        const close = p => this.distance(p, ship.pos) <= 1;
        const route = this.sneak(u.pos, close);
        if (!route.length && !close(u.pos)) continue;
        this.sailSmall(u, route, SPEED.skiff);
        u.goal = `stalking a ${ship.type}`;
        if (close(u.pos)) this.pilfer(u, ship);
        return;
      }
    }
    if (!home(u.pos)) {
      this.sailSmall(u, this.sneak(u.pos, home), SPEED.skiff);
      u.goal = threatened ? 'fleeing a big ship' : 'slipping back to the cavern';
      if (home(u.pos)) {
        for (const good of Object.keys(u.hold)) this.economy.move(u.hold, this.economy.at(u.cave), good, u.hold[good]);
        u.rest = 3;
      }
      return;
    }
    const open = this.shallows(u.pos).filter(p => this.distance(p, u.cave) <= 4 && !this.lit(p));
    if (open.length) this.move(u, this.pick(open));
    u.goal = 'lurking';
  },
  // Steals and damages, but can never sink a ship.
  pilfer(skiff, ship) {
    let room = 3;
    for (const good of Object.keys(ship.hold).filter(g => g !== 'silver')) room -= this.economy.move(ship.hold, skiff.hold, good, room);
    this.economy.move(ship.hold, skiff.hold, 'silver', 10);
    if (ship.hull > HIT) ship.hull -= HIT;
    skiff.goal = `robbing a ${ship.type}`;
  },

  // Takes loot from the richest cavern, sells it cheaply near a town, brings back silver.
  smuggle(u) {
    if (u.mine) return this.run(u);
    if (u.rest > 0) {
      u.rest--;
      u.goal = 'waiting for a quiet night';
      return;
    }
    const at = goal => p => p.join(',') === goal.join(',');
    const sail = goal => this.sailSmall(u, this.sneak(u.pos, goal), SPEED.smuggler);
    if (!u.deal) {
      // Go to whichever cavern has the most to sell.
      const goodsWorth = den => { const { silver, ...goods } = this.economy.at(den.cave); return worth(goods); };
      const claimed = new Set(this.units.filter(o => o !== u && o.type === 'smuggler' && !o.mine && !o.gone).map(o => o.cave));
      const den = this.dens.filter(d => !claimed.has(d.cave)).sort((a, b) => goodsWorth(b) - goodsWorth(a))[0];
      if (den && goodsWorth(den) >= 8) [u.cave, u.berth] = [den.cave, den.berth];
      if (!at(u.berth)(u.pos)) {
        sail(at(u.berth));
        u.goal = 'creeping back to a cavern';
        return;
      }
      if (!den || goodsWorth(den) < 8) {
        u.goal = 'waiting for loot';
        return;
      }
      this.load(u);
      return;
    }
    if (!u.deal.sold) {
      // Any quiet shore within reach of the town will do.
      const shore = p => this.isWater(p) && u.deal.town.hexes.some(h => this.distance(p, h) <= 3)
        && this.neighbours(p).some(n => this.isLand(n));
      if (!shore(u.pos)) sail(shore);
      u.goal = `smuggling goods to ${this.nameOf(u.deal.town.at)}`;
      if (shore(u.pos)) this.fence(u);
      return;
    }
    sail(at(u.berth));
    u.goal = 'sneaking home with silver';
    if (at(u.berth)(u.pos)) {
      for (const good of Object.keys(u.hold)) this.economy.move(u.hold, this.economy.at(u.cave), good, u.hold[good]);
      u.deal = null;
      u.rest = 3;
    }
  },
  load(u) {
    const loot = this.economy.at(u.cave);
    // The town that wants the most of it, and can pay.
    let best = { score: 0 };
    for (const town of this.towns) {
      const near = p => this.isWater(p) && town.hexes.some(h => this.distance(p, h) <= 3) && this.neighbours(p).some(n => this.isLand(n));
      const route = this.sneak(u.pos, near);
      if (!route.length) continue;
      const wanted = Object.keys(loot).filter(g => g !== 'silver')
        .reduce((sum, g) => sum + Math.min(SMALL.perGood, loot[g], this.need(town, g)) * PRICE[g], 0);
      const score = Math.min(wanted, this.have(town, 'silver') * 2) / (route.length + 10);
      if (score > best.score) best = { score, town };
    }
    if (!best.town) {
      u.goal = 'finding no buyers';
      return;
    }
    for (const good of Object.keys(loot).filter(g => g !== 'silver')) {
      this.economy.move(loot, u.hold, good, Math.min(SMALL.perGood, this.need(best.town, good)));
    }
    u.deal = { town: best.town };
    u.goal = `loading up for ${this.nameOf(best.town.at)}`;
  },
  // Sold at half price. Whatever the town can't afford goes back.
  fence(u) {
    const store = this.economy.at(u.deal.town.at);
    for (const good of Object.keys(u.hold).filter(g => g !== 'silver')) {
      const price = Math.ceil(PRICE[good] / 2);
      const n = this.economy.move(u.hold, store, good, Math.floor((store.silver || 0) / price));
      this.economy.move(store, u.hold, 'silver', n * price);
    }
    u.deal.sold = true;
  },
});
