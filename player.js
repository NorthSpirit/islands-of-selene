// What the player owns: a crew hired at the Mansion, and the silver it earns.
// Carriers only trade what the Mansion makes, so nothing comes from nowhere.
const CREW_CAP = 6;
const HIRE = {
  wagon: { label: 'Wagon', cost: 40, pop: 1, load: 8 },
  boat: { label: 'Trade boat', cost: 60, pop: 1, load: 10 },
  smuggler: { label: 'Smuggler', cost: 60, pop: 1, load: 10 }, // load: of each good.
  // Outlaws: wanted by the good folk, they raid the rival houses and nobody else.
  privateer: { label: 'Privateer', cost: 90, pop: 2, upkeep: 4 },
  outlaw: { label: 'Outlaw', cost: 60, pop: 1, upkeep: 3 },
  steward: { label: 'Steward', cost: 70, pop: 1, upkeep: 4 }, // Builds roads and improves what the land gives.
  // Soldiers are hired in the city, and want paying every 10 turns.
  warden: { label: 'Warden', cost: 80, pop: 2, upkeep: 5, city: true },
  'guard ship': { label: 'Guard ship', cost: 150, pop: 3, upkeep: 12, city: true },
};
const PURSE = 60; // Silver at the start, and one wagon already in the yard.
const BOUNTY = 15; // For each bandit your wardens or hero take down.
const GLUT = 14;   // A town's price drops by n/GLUT after you sell it n of a good...
const GLUT_FADE = .93; // ...and the glut fades by this much each turn (half gone in ~10).
const BUY = .6;    // What a surplus costs in the town that has it, against the usual price.
const FEE = 40; // What pirates pay your smuggler for bringing them supplies.

Object.assign(World.prototype, {
  setUpPlayer() {
    this.hired = 0;
    this.glut = new Map(); // "town,good" -> { n, turn }
    if (!this.mansion) return;
    this.economy.at(this.mansion).silver = PURSE;
    this.hire('wagon', true);
  },
  silver() {
    return this.economy.at(this.mansion).silver || 0;
  },
  crew() {
    return this.units.filter(u => u.mine && !u.gone);
  },
  crewSize() {
    return this.crew().reduce((sum, u) => sum + HIRE[u.type].pop, 0);
  },
  canHire(type) {
    return !!this.mansion && this.silver() >= HIRE[type].cost && this.crewSize() + HIRE[type].pop <= this.crewCap();
  },
  hire(type, free) {
    if (!free && !this.canHire(type)) return;
    if (!free) {
      this.economy.at(this.mansion).silver -= HIRE[type].cost;
      this.book('crew', -HIRE[type].cost);
    }
    // Wardens start in the city. Ships are fitted out at the Mansion's shore.
    const pos = type === 'wagon' || type === 'steward' || type === 'outlaw' ? this.mansion : type === 'warden' ? (this.has('barracks') ? this.mansion : this.city().door)
      : this.neighbours(this.mansion).find(p => this.isWater(p));
    const id = ++this.hired;
    this.units.push({ type, mine: id, name: `(yours #${id})`, order: SOLDIERS.includes(type) || type === 'privateer' || type === 'outlaw' ? 'hunt' : type === 'steward' ? 'idle' : 'best', trip: null, goal: 'awaiting orders',
      hold: {}, pos, berth: pos, trail: [pos], path: [], rest: 0, hull: MAX[type] });
  },
  setOrder(id, order) {
    const u = this.crew().find(x => x.mine === id);
    if (u) u.order = order; // Takes effect on the next trip.
  },
  dismiss(id) {
    const u = this.crew().find(x => x.mine === id);
    if (!u) return;
    this.unload(u);
    this.units = this.units.filter(o => o !== u);
  },

  // The choices of order for each kind of unit.
  orders(u) {
    if (u.type === 'steward') return this.stewardOrders(u);
    if (u.type === 'privateer') return [['hunt', "raid the rival houses' boats"], ['wreck', 'sail for shipwrecks'], ['idle', 'stay in port']];
    if (u.type === 'outlaw') return [['hunt', "raid the rival houses' wagons"], ['house', 'raid the nearest rival house itself'], ['idle', 'lie low at the Mansion']];
    if (u.type === 'smuggler') return [['best', 'richest cavern'], ...this.dens.map(d => [d.name, `${d.name} Cavern`])];
    const escorts = types => this.crew().filter(o => types.includes(o.type))
      .map(o => [`escort:${o.mine}`, `escort ${HIRE[o.type].label.toLowerCase()} #${o.mine}`]);
    if (u.type === 'warden') {
      return [['hunt', 'hunt any bandits'], ...escorts(['wagon']),
        ...this.hideouts.map(h => [`gang:${h.gang}`, `hunt the ${h.gang}`]),
        ...this.towns.map((t, i) => [`town:${i}`, `guard ${this.nameOf(t.at)}`])];
    }
    if (u.type === 'guard ship') {
      return [['hunt', 'hunt any pirates'], ...escorts(['boat', 'smuggler']),
        ...this.harbours.map((h, i) => [`port:${i}`, `guard ${this.nameOf(h)}`])];
    }
    return [['best', 'whatever pays best'], ...Object.keys(CRAFT).map(g => [g, `carry ${g}`])];
  },

  // What a town pays you for a good: its usual rate, less what you have lately flooded it with.
  gluted(town, good) {
    const g = this.glut.get(`${town.at},${good}`);
    return g ? g.n * Math.pow(GLUT_FADE, this.turn - g.turn) : 0;
  },
  quote(town, good) {
    return this.rate(town) * this.mood(town, good) * Math.max(.4, 1 - this.gluted(town, good) / GLUT) * this.repMult('you', town);
  },
  flood(town, good, n) {
    this.glut.set(`${town.at},${good}`, { n: this.gluted(town, good) + n, turn: this.turn });
  },

  // Sell what the town can pay for. The rest stays aboard.
  sellTo(u, town) {
    const store = this.economy.at(town.at);
    const purse = u.type === 'smuggler' ? u.hold : this.economy.at(this.mansion);
    let earned = 0;
    for (const good of Object.keys(u.hold).filter(g => g !== 'silver')) {
      const price = PRICE[good] * this.quote(town, good);
      const n = this.economy.move(u.hold, store, good, Math.floor((store.silver || 0) / price));
      if (u.type !== 'smuggler') this.flood(town, good, n);
      earned += this.economy.move(store, purse, 'silver', Math.round(n * price));
      // Bringing a town what it is short of earns its thanks, once a turn per town.
      this.helped = this.helped || new Map();
      if (n > 0 && u.type !== 'smuggler' && this.stir(town, good) > 0 && this.helped.get(town.at.join(',')) !== this.turn) {
        this.helped.set(town.at.join(','), this.turn);
        this.gain('you', 5, `you supplied ${this.nameOf(town.at)} in its need`, town.at);
      }
    }
    if (earned > 0 && u.type !== 'smuggler') this.gain('you', 1.6, 'trade', town.at); // Honest trade earns a good name.
    return earned;
  },
  unload(u) {
    for (const good of Object.keys(u.hold)) this.economy.move(u.hold, this.economy.at(this.mansion), good, u.hold[good]);
  },

  // Your wagons and boats: load at the Mansion, sell in a town, come back.
  carry(u) {
    const onRoad = u.type === 'wagon';
    const next = onRoad ? p => this.roadFrom(p) : p => this.water(p);
    const speed = onRoad ? 4 + this.speedBonus(u) : this.pace(u, SPEED.boat);
    const sail = goal => {
      const route = this.path(u.pos, goal, next);
      for (let i = 0; i < speed && i < route.length && !u.ford; i++) this.move(u, route[i]);
    };
    const home = p => p.join(',') === u.berth.join(',');
    if (!u.trip) {
      if (!home(u.pos)) {
        sail(home);
        u.goal = 'returning to the Mansion';
        return;
      }
      this.unload(u);
      const stops = onRoad
        ? this.towns.filter(t => this.network.get(t.door.join(',')) === this.network.get(u.pos.join(',')))
          .map(town => ({ town, at: town.door, goal: p => p.join(',') === town.door.join(',') }))
        : this.harbours.map(h => ({ town: this.townBy(h), at: h, goal: p => this.distance(p, h) === 1 }));
      const store = this.economy.at(this.mansion);
      const load = this.loadOf(u), goods = u.order === 'best' ? Object.keys(CRAFT) : [u.order];
      let best = { score: 0 };
      for (const good of goods) {
        const worth = stop => PRICE[good] * this.quote(stop.town, good);
        for (const stop of stops) {
          // What the Mansion makes, free of charge.
          const amount = Math.min(load, store[good] || 0, this.need(stop.town, good),
            Math.floor(this.have(stop.town, 'silver') / worth(stop)));
          const score = amount * worth(stop) / (this.distance(u.pos, stop.at) + 5);
          if (score > best.score) best = { score, amount, good, stop };
          // A surplus bought cheap in another town and sold where it is short.
          const spare = this.spare(stop.town, good);
          if (!spare) continue;
          for (const to of stops.filter(t => t.town !== stop.town)) {
            const n = Math.min(load, spare, this.need(to.town, good), Math.floor(this.silver() / (PRICE[good] * BUY)),
              Math.floor(this.have(to.town, 'silver') / worth(to)));
            const gain = n * worth(to) - Math.round(n * PRICE[good] * BUY);
            const trade = gain / (this.distance(u.pos, stop.at) + this.distance(stop.at, to.at) + 5);
            if (n && trade > best.score) best = { score: trade, amount: n, good, stop: to, buy: stop };
          }
        }
      }
      if (!best.stop) {
        u.goal = u.order === 'best' ? 'waiting for goods or a buyer' : `waiting to sell ${u.order}`;
        return;
      }
      if (!best.buy) this.economy.move(store, u.hold, best.good, best.amount);
      u.trip = { ...best.stop, good: best.good, buy: best.buy && { ...best.buy, amount: best.amount } };
    }
    // Goods bought on the way: fetch them first.
    if (u.trip.buy) {
      const { buy } = u.trip;
      if (!buy.goal(u.pos)) {
        sail(buy.goal);
        u.goal = `buying ${u.trip.good} in ${this.nameOf(buy.town.at)}`;
        return;
      }
      const cost = Math.round(buy.amount * PRICE[u.trip.good] * BUY);
      const n = Math.min(buy.amount, this.spare(buy.town, u.trip.good), cost ? Math.floor(this.silver() * buy.amount / cost) : 0);
      this.economy.move(this.economy.at(buy.town.at), u.hold, u.trip.good, n);
      this.economy.move(this.economy.at(this.mansion), this.economy.at(buy.town.at), 'silver', Math.round(n * PRICE[u.trip.good] * BUY));
      u.trip.buy = null;
      if (!n) {
        u.trip = null;
        u.goal = 'found nothing to buy';
        return;
      }
    }
    if (!u.trip.goal(u.pos)) sail(u.trip.goal);
    u.goal = `taking ${u.trip.good} to ${this.nameOf(u.trip.town.at)}`;
    if (u.trip.goal(u.pos)) {
      u.goal = `sold ${u.trip.good} for ${this.sellTo(u, u.trip.town)} silver`;
      u.trip = null;
    }
  },

  quietShore(town) {
    return p => this.isWater(p) && town.hexes.some(h => this.distance(p, h) <= 3)
      && this.neighbours(p).some(n => this.isLand(n));
  },
  // Your smuggler: buy loot at a third of its price, sell it at full price.
  // Contraband finds a buyer whether or not the town is short of it.
  run(u) {
    if (u.rest > 0) {
      u.rest--;
      u.goal = 'waiting for a quiet night';
      return;
    }
    const at = goal => p => p.join(',') === goal.join(',');
    const sail = goal => this.sailSmall(u, this.sneak(u.pos, goal), SPEED.smuggler + 1 + (this.has('dock') ? 1 : 0)); // A better crew than most.
    const goods = den => Object.entries(this.economy.at(den.cave)).filter(([g, n]) => g !== 'silver' && n > 0);
    if (!u.trip) {
      const value = den => goods(den).reduce((sum, [g, n]) => sum + n * PRICE[g], 0)
        + Math.min(FEE, this.economy.at(den.cave).silver || 0);
      const den = u.order === 'best'
        ? [...this.dens].sort((a, b) => value(b) - value(a))[0]
        : this.dens.find(d => d.name === u.order);
      if (!den || !value(den)) {
        if (!at(u.berth)(u.pos)) sail(at(u.berth));
        else this.unload(u);
        u.goal = 'waiting for loot';
        return;
      }
      u.trip = { den };
    }
    const { den, town, back } = u.trip;
    if (back) {
      sail(at(u.berth));
      u.goal = 'sneaking home with silver';
      if (at(u.berth)(u.pos)) this.payOut(u);
      return;
    }
    if (!town) {
      if (!at(den.berth)(u.pos)) sail(at(den.berth));
      u.goal = `creeping to ${den.name} Cavern`;
      if (at(den.berth)(u.pos)) this.buyLoot(u, den);
      return;
    }
    const shore = this.quietShore(town);
    if (!shore(u.pos)) sail(shore);
    u.goal = `smuggling goods to ${this.nameOf(town.at)}`;
    if (shore(u.pos)) {
      u.goal = `sold loot for ${this.sellTo(u, town)} silver`;
      u.trip.back = true;
    }
  },
  // Home safe: the silver is yours, and unsold goods go into the store.
  payOut(u) {
    u.goal = `brought home ${u.hold.silver || 0} silver`;
    this.unload(u);
    u.trip = null;
    u.rest = 2;
  },
  // Pick the town that offers the best return, and buy what it wants.
  buyLoot(u, den) {
    const loot = this.economy.at(den.cave);
    this.economy.move(loot, u.hold, 'silver', FEE);
    this.gain('you', -3, 'your smuggler fed the pirates', u.pos);
    const cost = good => Math.ceil(PRICE[good] / 3);
    let best = { score: 0 };
    for (const town of this.towns) {
      const route = this.sneak(u.pos, this.quietShore(town));
      if (!route.length) continue;
      let money = this.silver(), budget = this.have(town, 'silver'), gain = 0;
      const list = [];
      // Dearest goods first.
      // Goods worth a single silver make no profit, so they stay behind.
      for (const good of Object.keys(loot).filter(g => g !== 'silver' && PRICE[g] > cost(g) && loot[g] > 0).sort((a, b) => PRICE[b] - PRICE[a])) {
        const n = Math.max(0, Math.min(this.loadOf({ type: 'smuggler' }), loot[good],
          Math.floor(money / cost(good)), Math.floor(budget / (PRICE[good] * this.rate(town)))));
        money -= n * cost(good);
        budget -= n * PRICE[good] * this.rate(town);
        gain += n * (PRICE[good] * this.rate(town) - cost(good));
        if (n) list.push([good, n]);
      }
      const score = gain / (route.length + 10);
      if (score > best.score) best = { score, town, list };
    }
    if (!best.town) {
      u.goal = 'taking the pirates\' silver home';
      u.trip.back = true;
      return;
    }
    for (const [good, n] of best.list) {
      this.economy.move(loot, u.hold, good, n);
      this.economy.move(this.economy.at(this.mansion), loot, 'silver', n * cost(good));
    }
    u.trip.town = best.town;
    u.goal = `loading up for ${this.nameOf(best.town.at)}`;
  },

  // What the panel needs to show at the Mansion or in the city.
  crewReport(place) {
    return {
      hire: Object.entries(HIRE).filter(([, h]) => !!h.city === (place === 'city') || (place === 'mansion' && h.city && this.has('barracks')))
        .map(([type, h]) => ({ type, ...h, ok: this.canHire(type) })),
      units: this.crew().map(u => ({
        id: u.mine,
        type: u.type,
        title: `${this.called(u)} (${HIRE[u.type].label.toLowerCase()})`,
        status: u.sunk ? `lost, a new one in ${u.sunk}` : u.goal,
        order: u.order,
        options: this.orders(u),
      })),
    };
  },
});
