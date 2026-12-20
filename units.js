// Units and how they move. The rules for goods are in economy.js.
// What a hunter brings home from each kind of animal.
const BAG = { deer: { food: 4, pelts: 1 }, goat: { food: 3, pelts: 1 }, wolf: { pelts: 3 } };
// Hull points and speed of each kind of ship.
const HULL = { boat: 8, 'fishing boat': 6, 'great ship': 20, 'pirate ship': 12, raider: 9, privateer: 10, 'guard ship': 16, escort: 16, whaler: 10, skiff: 6 };
const HIT = 2;  // What one blow at sea takes off a hull.
const HEAL = 2; // What a turn of repair puts back.
const RETURN_FIRE = 1;  // How often a pirate answers a guardian's blow.
const SPEED = { boat: 5, 'fishing boat': 3, 'great ship': 6, 'pirate ship': 4, raider: 5, privateer: 5, 'guard ship': 5, escort: 6, whaler: 4, skiff: 6, smuggler: 5 };
const WALKERS = ['outlaw', 'steward', 'wagon', 'hunter', 'deer', 'wolf', 'sheep', 'goat', 'bandit', 'warden', 'fort guard'];
// Health of those on land who can be attacked.
const LIFE = {outlaw: 5, steward: 4, wagon: 3, warden: 5, bandit: 4, hero: 5, 'fort guard': 6, 'fort cutter': 8, 'tide raider': 8, 'tide skiff': 5, hunter: 3, wolf: 3, deer: 2, goat: 2, sheep: 2, whale: 4, dolphin: 3 };
const MAX = { ...HULL, ...LIFE };
// Friendly ships starting their turn this close to a lighthouse go 1 hex further.
const LIGHT_REACH = 5;
const WET_GRIDS = new WeakMap();
class World {
  constructor(map) {
    this.map = map;
    this.turn = 1;
    this.units = [];
    const key = p => p.join(',');
    this.settled = new Set(map.settlements.flat().map(key));

    this.roads = new Map();
    for (const [a, b] of map.roads) {
      if (!this.roads.has(key(a))) this.roads.set(key(a), []);
      if (!this.roads.has(key(b))) this.roads.set(key(b), []);
      this.roads.get(key(a)).push(b);
      this.roads.get(key(b)).push(a);
    }

    const cellsWith = kind => map.cells.filter(c => c.structure === kind).map(c => [c.col, c.row]);
    this.harbours = cellsWith('harbour');
    this.lighthouses = cellsWith('lighthouse');
    this.economy = new Economy();
    this.mansion = cellsWith('mansion')[0];
    // The rival houses: Ember House first, so the old single-rival code still finds it.
    this.houses = map.cells.filter(c => c.structure === 'rival mansion').map(c => ({ id: c.house || 'ember', at: [c.col, c.row], on: true }));
    this.rivalHouse = (this.houses.find(h => h.id === 'ember') || {}).at;
    this.slots = ['food', 'wood'];
    this.halves = [0, 0]; // Work in progress on the slower goods.
    // The waters of the mountain ponds close wounds.
    this.springs = map.cells.filter(c => c.terrain === 'pond').map(c => [c.col, c.row]);
    this.rivers = new Set((map.rivers || []).flatMap(r => r.path.map(key)));
    this.producers = Object.entries(PRODUCES)
      .flatMap(([kind, good]) => cellsWith(kind).map(at => ({ at, good })));
    // door: the hex of a town that the road reaches.
    this.towns = map.settlements.map(hexes => ({
      at: hexes[0], hexes, size: hexes.length, door: hexes.find(p => this.roads.has(key(p))) || hexes[0],
    }));
    // Every hex of a connected road network gets the same number.
    this.network = new Map();
    let networks = 0;
    for (const start of this.roads.keys()) {
      if (this.network.has(start)) continue;
      const queue = [start];
      this.network.set(start, ++networks);
      for (const at of queue) {
        for (const n of this.roads.get(at)) {
          if (!this.network.has(key(n))) {
            this.network.set(key(n), networks);
            queue.push(key(n));
          }
        }
      }
    }
    this.shipped = {};
    for (const h of this.harbours) this.townBy(h).port = true;
    for (const t of this.towns) Object.assign(this.economy.at(t.at), { food: 8 * t.size, silver: 20 * t.size });
    for (const s of this.producers) if (s.good !== 'fish') this.economy.at(s.at)[s.good] = 3;

    // Wagons start in settlements that have a road.
    for (const s of map.settlements) {
      const start = s.find(p => this.roads.has(key(p)));
      if (!start) continue;
      this.add('wagon', start);
    }
    // One boat beside every other harbour.
    this.harbours.filter((_, i) => i % 2 === 0).forEach(h => {
      const water = this.neighbours(h).find(p => this.isWater(p));
      if (water) this.add('boat', water);
    });
    // One fishing boat per harbour, if there is a fishing spot it can reach.
    this.spots = cellsWith('fishing spot');
    for (const h of this.harbours) {
      const water = this.neighbours(h).filter(p => this.isWater(p)).pop();
      if (water) this.units.push({ type: 'fishing boat', hold: {}, pos: water, home: h, trail: [water], path: [], task: 'out', wait: 0 });
    }
    // Great ships trade with the Mainland through the exits in map.json.
    this.exits = map.exits || [];
    if (this.exits.length && this.harbours.length) {
      ['Grey Heron', 'Salt Queen', 'Long Patience', 'Golden Hind'].forEach((name, i) => {
        const exit = this.exits[i % this.exits.length];
        this.units.push({ type: 'great ship', hold: {}, name, pos: exit, trail: [exit], path: [],
          away: 2 + i * 5, goal: 'at the Mainland' });
        // Each one sails with an escort from the Mainland.
        const ship = this.units[this.units.length - 1];
        this.units.push({ type: 'escort', name: ['Sentinel', 'Bulwark', 'Aegis', 'Bastion'][i], hold: {}, charge: ship, pos: exit, trail: [exit], path: [],
          away: 1, goal: 'at the Mainland' });
      });
    }
    for (const p of cellsWith('pasture')) {
      this.add('sheep', p);
      this.units[this.units.length - 1].home = p;
    }
    // A hunter for every town, and for the first settlement of any island that has no town.
    const hunted = new Set();
    for (const t of this.towns) {
      const isle = this.islandOf(t.door);
      if (t.size < 2 && hunted.has(isle)) continue;
      hunted.add(isle);
      this.units.push({ type: 'hunter', hold: {}, town: t, pos: t.door, trail: [t.door], path: [], rest: 2 });
    }
    // A pirate ship moored beside each cavern.
    for (const cave of cellsWith('pirate cavern')) {
      const berth = this.neighbours(cave).find(p => this.isWater(p));
      if (berth) {
        this.units.push({ type: 'pirate ship', name: this.cell(cave).name.replace(' Cavern', ''), hold: {},
          cave, berth, pos: berth, trail: [berth], path: [], rest: 1 });
      }
    }
    // And a raider from each, who lies in wait off the harbours.
    this.units.filter(u => u.type === 'pirate ship').forEach((p, i) => {
      this.units.push({ type: 'raider', name: ['Sea Wolf', 'Black Gull', 'Red Tide', 'Grey Reaver'][i % 4], hold: {},
        cave: p.cave, berth: p.berth, pos: p.berth, trail: [p.berth], path: [], rest: 3 + i * 2 });
    });
    // Whalers, from every third harbour.
    this.harbours.filter((_, i) => i % 3 === 0).forEach(h => {
      const water = this.neighbours(h).find(p => this.isWater(p));
      if (water) this.units.push({ type: 'whaler', hold: {}, home: h, pos: water, trail: [water], path: [], rest: 3 });
    });
    // Three guardians, based at harbours far from each other.
    if (this.harbours.length) {
      const first = this.harbours[0];
      const far = [...this.harbours].sort((a, b) => this.distance(b, first) - this.distance(a, first))[0];
      const apart = h => Math.min(this.distance(h, first), this.distance(h, far));
      const third = [...this.harbours].sort((a, b) => apart(b) - apart(a))[0];
      const spread = h => Math.min(this.distance(h, first), this.distance(h, far), this.distance(h, third));
      const fourth = [...this.harbours].sort((a, b) => spread(b) - spread(a))[0];
      [['Vigil', first], ['Stormward', far], ['Dawnstar', third], ['Evenfall', fourth]].forEach(([name, base]) => {
        const berth = this.neighbours(base).find(p => this.isWater(p));
        if (berth) this.units.push({ type: 'guard ship', name, hold: {}, base, pos: berth, trail: [berth], path: [] });
      });
    }
    // Birds are only there to be looked at.
    this.scatter('gulls', 20, p => this.terrain(p) === 'shallow');
    this.scatter('songbirds', 18, p => ['grass', 'forest'].includes(this.terrain(p)));
    this.scatter('dolphin', 13, p => this.terrain(p) === 'shallow');
    this.scatter('whale', 9, p => this.terrain(p) === 'deep');
    this.scatter('deer', 24, p => this.isOpen(p));
    this.scatter('wolf', 6, p => this.isOpen(p) && this.terrain(p) === 'forest');
    this.scatter('goat', 11, p => this.terrain(p) === 'mountain');
    for (const u of this.units) {
      if (!MAX[u.type]) continue;
      u.hull = MAX[u.type];
      u.berth = u.berth || u.pos; // Where a sunk ship reappears.
    }
    this.setUpBandits();
    this.setUpSmall();
    this.setUpPlayer();
    this.setUpHero();
  }

  add(type, pos) {
    this.units.push({ type, pos, trail: [pos], path: [], hold: {} });
  }
  scatter(type, count, fits) {
    const spots = this.map.cells.map(c => [c.col, c.row]).filter(fits);
    for (let i = 0; i < count && spots.length; i++) this.add(type, this.pick(spots));
  }
  pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }
  cell([col, row]) {
    return this.map.cells[row * this.map.width + col];
  }
  terrain(p) {
    return this.cell(p).terrain;
  }
  isWater(p) {
    // A grid of wet hexes, built once per map: the sea is asked about millions of times when ships plan routes.
    let grid = WET_GRIDS.get(this.map);
    if (!grid) WET_GRIDS.set(this.map, grid = Uint8Array.from(this.map.cells, c => c.terrain === 'deep' || c.terrain === 'shallow' ? 1 : 0));
    return grid[p[1] * this.map.width + p[0]] === 1;
  }
  // Ground that deer and wolves can walk on.
  isOpen(p) {
    return ['grass', 'forest', 'sand'].includes(this.terrain(p)) &&
      !this.settled.has(p.join(',')) && !this.cell(p).structure;
  }
  neighbours([col, row]) {
    const o = row % 2;
    return [[col + o, row - 1], [col + 1, row], [col + o, row + 1],
      [col + o - 1, row + 1], [col - 1, row], [col + o - 1, row - 1]]
      .filter(([c, r]) => c >= 0 && c < this.map.width && r >= 0 && r < this.map.height);
  }
  distance(a, b) {
    const x = ([col, row]) => col - (row - (row % 2)) / 2;
    const dx = x(a) - x(b), dz = a[1] - b[1];
    return Math.max(Math.abs(dx), Math.abs(dz), Math.abs(dx + dz));
  }
  // Shortest path from start to goal, leaving out the start. Empty if there is none.
  path(start, goal, next) {
    const from = new Map([[start.join(','), null]]);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const p = queue[i];
      if (goal(p)) {
        const route = [];
        for (let q = p; from.get(q.join(',')); q = from.get(q.join(','))) route.unshift(q);
        return route;
      }
      for (const n of next(p)) {
        if (!from.has(n.join(','))) {
          from.set(n.join(','), p);
          queue.push(n);
        }
      }
    }
    return [];
  }

  // The settlement covering a hex, if any, as its first hex.
  home(p) {
    const s = this.map.settlements.find(list => list.some(q => q.join(',') === p.join(',')));
    return s && s[0];
  }
  nameOf(p) {
    return this.cell(this.home(p) || p).name;
  }
  roadFrom(p) {
    return this.roads.get(p.join(',')) || [];
  }

  // The town that a harbour (or any hex) deals with: the nearest one.
  townBy(p) {
    return this.towns
      .map(t => [Math.min(...t.hexes.map(h => this.distance(h, p))), t])
      .sort((a, b) => a[0] - b[0])[0][1];
  }
  have(town, good) {
    return this.economy.at(town.at)[good] || 0;
  }
  // How much a town is short of a good, or has to spare.
  // Exports are wanted only in port towns, where the great ships pick them up.
  need(town, good) {
    if (EXPORTS.includes(good) && !(town.size === CITY && good === 'amber')) {
      return town.port ? Math.max(0, 40 - this.have(town, good)) : 0;
    }
    return Math.max(0, wants(good, town.size) + this.stir(town, good) - this.have(town, good));
  }
  spare(town, good) {
    if (EXPORTS.includes(good) && town.port) return 0;
    return Math.max(0, this.have(town, good) - wants(good, town.size) - this.stir(town, good));
  }
  // What a town pays, compared with the usual price.
  rate(town) {
    return town.size === CITY ? CITY_PAY : 1;
  }
  water(p) {
    return this.neighbours(p).filter(n => this.isWater(n));
  }

  // Sailing boats carry what one town can spare to a town that is short of it.
  sail(u) {
    if (u.mine) return this.carry(u);
    if (!u.path.length) {
      const here = this.townBy(u.pos);
      if (u.port) {
        const there = this.townBy(u.port);
        for (const good of Object.keys(u.hold)) {
          const moved = this.economy.move(u.hold, this.economy.at(there.at), good, u.hold[good]);
          if (u.seller && good !== 'silver') this.economy.pay(this.economy.at(there.at), this.economy.at(u.seller), good, moved, this.rate(there));
        }
      }
      const from = u.port ? this.townBy(u.port) : here;
      let best = { score: -1 };
      for (const h of this.harbours) {
        if (this.distance(u.pos, h) === 1) continue;
        const to = this.townBy(h);
        for (const good of Object.keys(WANTS)) {
          const amount = to === from ? 0 : Math.min(10, this.spare(from, good), this.need(to, good));
          const score = amount + Math.random();
          if (score > best.score) best = { score, amount, good, h };
        }
      }
      if (!best.h) return;
      u.path = this.path(u.pos, p => this.distance(p, best.h) === 1, p => this.water(p));
      if (!u.path.length) return;
      u.port = best.h;
      u.seller = from.at;
      if (best.amount) this.economy.move(this.economy.at(from.at), u.hold, best.good, best.amount);
      u.goal = `sailing to ${this.nameOf(best.h)}`;
    }
    for (let i = 0, n = this.pace(u, 5); i < n && u.path.length; i++) this.move(u, u.path.shift());
  }

  // Out: harbour, load, exit, gone for a while. Back: exit, harbour, unload.
  trade(u) {
    const water = p => this.water(p);
    if (u.away > 0) {
      u.away--;
      if (u.away > 0) return;
      // Back with a purse of silver and things the islands cannot make.
      u.hold = { silver: 250 };
      for (let i = 0; i < 30; i++) {
        const good = this.pick(IMPORTS);
        u.hold[good] = (u.hold[good] || 0) + 1;
      }
      u.task = 'in';
      u.goal = 'back from the Mainland';
      return;
    }
    if (!u.path.length) {
      if (u.task === 'out') {
        const exits = [...this.exits].sort((a, b) => this.distance(u.pos, a) - this.distance(u.pos, b));
        u.path = this.path(u.pos, p => p.join(',') === exits[0].join(','), water);
        u.goal = 'bound for the Mainland';
      } else {
        // Head for one of the harbours that no other great ship is using.
        const taken = this.units.filter(o => o !== u && o.type === 'great ship' && o.port).map(o => o.port.join(','));
        const free = this.harbours.filter(h => !taken.includes(h.join(',')));
        u.port = this.pick(free.length ? free : this.harbours);
        u.path = this.path(u.pos, p => this.distance(p, u.port) === 1, water);
        u.goal = `bringing imports to ${this.nameOf(u.port)}`;
      }
    }
    for (let i = 0, n = this.pace(u, 6); i < n && u.path.length; i++) this.move(u, u.path.shift());
    if (u.path.length) return;

    if (u.task === 'out' && this.exits.some(e => e.join(',') === u.pos.join(','))) {
      u.away = 8 + Math.floor(Math.random() * 8);
      for (const good of [...EXPORTS, 'oil']) this.shipped[good] = (this.shipped[good] || 0) + (u.hold[good] || 0);
      u.hold = {}; // Sold on the Mainland.
      u.goal = 'at the Mainland';
    } else if (u.task === 'in' && this.harbours.some(h => this.distance(u.pos, h) === 1)) {
      this.exchange(u);
      u.task = 'out';
      u.port = null;
    }
  }

  // Sell the imports, then buy what the town can spare, paying in silver.
  exchange(u) {
    const town = this.townBy(u.pos);
    const store = this.economy.at(town.at);
    for (const good of IMPORTS) {
      const sold = this.economy.move(u.hold, store, good, u.hold[good] || 0);
      this.economy.pay(store, u.hold, good, sold);
    }
    let room = 30;
    const buy = (good, available) => {
      const afford = Math.floor((u.hold.silver || 0) / PRICE[good]);
      const bought = this.economy.move(store, u.hold, good, Math.min(room, available, afford));
      this.economy.pay(u.hold, store, good, bought);
      room -= bought;
    };
    // Amber and pelts first, then spare oil, cloth and tools.
    for (const good of EXPORTS) buy(good, store[good] || 0);
    for (const good of ['oil', 'cloth', 'tools']) buy(good, this.spare(town, good));
    u.goal = `trading at ${this.nameOf(town.at)}`;
  }

  shipReport() {
    const ships = this.units.filter(u => u.type === 'great ship');
    if (!ships.length) return '';
    const away = ships.filter(u => u.away > 0);
    const next = away.length ? `, next back in ${Math.min(...away.map(u => u.away))}` : '';
    return `Great ships: ${ships.length - away.length} here, ${away.length} at the Mainland${next}. Shipped out: ${listGoods(this.shipped) || 'nothing yet'}`;
  }

  // Wagons take the most useful load they can find on their own road network.
  haul(u) {
    if (u.mine) return this.carry(u);
    const next = p => this.roadFrom(p);
    const goTo = p => this.path(u.pos, q => q.join(',') === p.join(','), next);
    if (!u.job) {
      const towns = this.towns.filter(t => this.network.get(t.door.join(',')) === this.network.get(u.pos.join(',')));
      const sources = [
        ...this.producers
          .filter(s => this.network.get(s.at.join(',')) === this.network.get(u.pos.join(',')) && !this.heldAt(s.at))
          .map(s => ({ at: s.at, stop: s.at, good: s.good, spare: this.economy.at(s.at)[s.good] || 0 })),
        // The Mansion's store, if a road leads there.
        ...(this.mansion && this.network.get(this.mansion.join(',')) === this.network.get(u.pos.join(','))
          ? Object.keys(CRAFT).map(good => ({ at: this.mansion, stop: this.mansion, good,
            spare: this.economy.at(this.mansion)[good] || 0 }))
          : []),
        ...towns.flatMap(t => Object.keys(WANTS)
          .map(good => ({ at: t.at, stop: t.door, good, spare: this.spare(t, good) }))),
      ];
      const claimed = new Set(this.units.filter(o => o.job).map(o => `${o.job.from.at}/${o.job.good}`));
      let best = { score: 0 };
      for (const from of sources) {
        if (!from.spare || claimed.has(`${from.at}/${from.good}`)) continue;
        for (const to of towns) {
          if (to.at.join(',') === from.at.join(',')) continue;
          const gathers = to.size === VILLAGE && RAW.includes(from.good) && !this.home(from.at)
            && !towns.some(t => t.size === TOWN);
          const amount = Math.min(8, from.spare, gathers ? Math.max(0, 8 - this.have(to, from.good)) : this.need(to, from.good));
          const urgent = ['food', 'fish'].includes(from.good) && (this.economy.hungry.has(to.at.join(','))
            || this.have(to, 'food') + this.have(to, 'fish') < 4 * to.size);
          const keen = urgent ? 4 : RAW.includes(from.good) ? 2 : 1; // Workshops mustn't stand idle.
          const score = amount * keen /
            (this.distance(u.pos, from.stop) + this.distance(from.stop, to.door) + 5);
          if (score > best.score) best = { score, from, to, good: from.good };
        }
      }
      if (!best.from) {
        u.goal = 'waiting for work';
        return;
      }
      u.job = best;
      u.path = goTo(best.from.stop);
      u.goal = `going to load ${best.good} at ${this.nameOf(best.from.at)}`;
    }
    for (let i = 0; i < 4 + this.speedBonus(u) && u.path.length && !u.ford; i++) this.move(u, u.path.shift());
    if (u.path.length) return;

    const { from, to, good } = u.job;
    if (!u.job.loaded) {
      this.economy.move(this.economy.at(from.at), u.hold, good, 8 + this.loadBonus(u));
      u.job.loaded = true;
      u.path = goTo(to.door);
      u.goal = `carrying ${good} to ${this.nameOf(to.at)}`;
    } else {
      const moved = this.economy.move(u.hold, this.economy.at(to.at), good, u.hold[good] || 0);
      // The Mansion and towns are paid for deliveries; other producers are not.
      if (from.at.join(',') === this.mansion?.join(',')) {
        this.economy.move(this.economy.at(to.at), this.economy.at(from.at), 'silver', Math.floor(moved * PRICE[good] * this.rate(to) / 2));
      } else if (this.home(from.at)) this.economy.pay(this.economy.at(to.at), this.economy.at(from.at), good, moved, this.rate(to));
      u.goal = `delivered ${good} to ${this.nameOf(to.at)}`;
      u.job = null;
    }
  }

  // What the information panel shows about the goods on a hex.
  goodsAt(p) {
    const producer = PRODUCES[this.cell(p).structure];
    const home = this.home(p);
    if (this.cell(p).structure === 'pirate cavern') {
      const den = this.dens.find(d => d.cave.join(',') === p.join(','));
      const skiff = den && this.units.some(u => u.type === 'skiff' && !u.gone && u.cave === den.cave);
      return [`Loot: ${listGoods(this.economy.at(p)) || 'none yet'}`,
        ...(den && !skiff ? [`A new skiff costs ${SMALL.skiffPrice}`] : [])];
    }
    if (this.hideoutAt(p)) return this.denReport(p);
    if (this.cell(p).structure === 'lighthouse') return [`Friendly ships within ${LIGHT_REACH} hexes sail 1 faster. Skiffs and smugglers keep out of the light.`];
    if (this.terrain(p) === 'pond') return ['Anyone hurt beside it, people and animals alike, heals 1 each turn.'];
    if (this.cell(p).structure === 'mansion') {
      const store = this.economy.at(p);
      const { silver = 0, ...goods } = store;
      return [`Store: ${listGoods(goods) || 'empty'}`,
        'Other wagons pay you half price for what they take.'];
    }
    if (!producer && !home) return [];
    const at = home || p;
    const lines = [`Inventory: ${listGoods(this.economy.at(at)) || 'empty'}`];
    if (producer) lines.unshift(`Produces: ${producer}`);
    if (producer === 'wool' && this.sheepAt(p)?.ghost) lines.push('No wool until the sheep returns.');
    if (producer === 'food' && this.fertilised(p)) lines.push('Fertilised by sheep: extra food.');
    if (home) lines.unshift({
      [VILLAGE]: 'Village: gathers from the land, has no workshops.',
      [TOWN]: 'Town: makes cloth and tools.',
      [CITY]: 'City: pays half again as much, and craves amber and luxuries.',
    }[this.townBy(home).size]);
    if (home) lines.unshift(`Prosperity: ${this.economy.score(home)} (${standing(this.economy.score(home))})`);
    if (home && this.economy.hungry.has(at.join(','))) lines.push('The people are hungry!');
    if (home) lines.unshift(...this.eventLines(this.townBy(home)));
    return lines;
  }

  // Out to a fishing spot, fish for a while, bring the catch home, repeat.
  fish(u) {
    const water = p => this.neighbours(p).filter(n => this.isWater(n));
    if (u.wait > 0) {
      u.wait--;
      return;
    }
    if (!u.path.length) {
      if (u.task === 'out') {
        const onSpot = p => this.cell(p).structure === 'fishing spot';
        u.path = this.path(u.pos, onSpot, water);
        if (!u.path.length && !onSpot(u.pos)) {
          u.goal = 'staying in port';
          return;
        }
      } else {
        u.path = this.path(u.pos, p => this.distance(p, u.home) === 1, water);
      }
    }
    for (let i = 0, n = this.pace(u, 3); i < n && u.path.length; i++) this.move(u, u.path.shift());
    u.goal = u.task === 'out' ? 'heading out to fish' : 'bringing the catch home';
    if (!u.path.length) {
      u.wait = u.task === 'out' ? 3 : 1;
      u.goal = u.task === 'out' ? 'fishing' : 'unloading the catch';
      // Fill the hold at the spot, empty it into the harbour at home.
      if (u.task === 'out') u.hold.fish = 6;
      else this.economy.move(u.hold, this.economy.at(u.home), 'fish', u.hold.fish || 0);
      u.task = u.task === 'out' ? 'home' : 'out';
    }
  }

  // A slain animal lingers as a ghost, then comes back. Numbers never drop.
  // Returns true if the blow finished it.
  hurtAnimal(animal, n) {
    animal.hull -= n;
    if (animal.hull > 0) return false;
    this.slay(animal);
    return true;
  }
  slay(animal) {
    animal.hull = MAX[animal.type]; // It comes back whole.
    animal.ghost = 6 + Math.floor(Math.random() * 7);
    animal.goal = '';
    animal.haunt = null;
    animal.ford = 0;
  }
  // Where each kind of animal is able to come back to life.
  suits(animal, p) {
    if (animal.type === 'whale') return this.terrain(p) === 'deep';
    if (animal.type === 'goat') return this.terrain(p) === 'mountain';
    if (animal.type === 'sheep') return this.distance(p, animal.home) <= 1 && !this.settled.has(p.join(',')) && this.isLand(p);
    return this.isOpen(p);
  }

  // A ghost drifts over land at twice its living speed, towards somewhere
  // it can return to, and manifests there once its time is up.
  haunt(u) {
    // Whale ghosts keep to the water, the others to land.
    const land = p => u.type === 'whale' ? this.water(p) : this.neighbours(p).filter(n => this.isLand(n));
    for (let i = 0; i < 2; i++) {
      if (!u.haunt || u.pos.join(',') === u.haunt.join(',')) {
        // Sheep stay around their pasture, others roam further.
        const reach = u.type === 'sheep' ? 1 : 12;
        const centre = u.type === 'sheep' ? u.home : u.pos;
        const spots = this.map.cells.map(c => [c.col, c.row]).filter(p =>
          this.distance(p, centre) <= reach && p.join(',') !== u.pos.join(',') && this.suits(u, p));
        u.haunt = null;
        for (let tries = 0; tries < 5 && spots.length && !u.haunt; tries++) {
          const spot = this.pick(spots);
          if (this.path(u.pos, p => p.join(',') === spot.join(','), land).length) u.haunt = spot;
        }
        if (!u.haunt) break;
      }
      const goal = u.haunt.join(',');
      const [next] = this.path(u.pos, p => p.join(',') === goal, land);
      if (next) this.move(u, next);
      else u.haunt = null;
    }
    u.ghost--;
    if (u.ghost > 0) return;
    if (this.suits(u, u.pos)) {
      u.ghost = 0;
      u.hunger = 0;
      u.goal = 'back among the living';
    } else {
      u.ghost = 1; // Not a fit spot yet: drift on.
    }
  }

  alive(...types) {
    return this.units.filter(u => types.includes(u.type) && !u.ghost);
  }
  isLand(p) {
    return !this.isWater(p) && !['pond', 'reef', 'rocks'].includes(this.terrain(p));
  }

  // Find an animal, get next to it, carry the spoils home, rest, repeat.
  hunt(u) {
    const land = p => this.neighbours(p).filter(n => this.isLand(n));
    const bagged = Object.keys(u.hold).some(good => u.hold[good] > 0);
    // Hunters carry bows, and shoot at any bandit who gets close.
    const foe = u.hull > 1 && this.alive('bandit').find(b => !b.gone && this.distance(u.pos, b.pos) <= 1);
    if (foe) {
      u.goal = `shooting at a bandit of the ${foe.gang}`;
      if (Math.random() < .2) this.wound(foe, u);
      return;
    }
    if (u.rest > 0) {
      u.rest--;
      u.goal = 'resting';
      return;
    }
    if (bagged) {
      const home = p => this.home(p)?.join(',') === u.town.at.join(',');
      for (let i = 0; i < 2 && !home(u.pos); i++) {
        const [next] = this.walk(u.pos, home);
        if (next) this.move(u, next);
        if (u.ford) break;
      }
      u.goal = `carrying the spoils to ${this.nameOf(u.town.at)}`;
      if (home(u.pos)) {
        for (const good of Object.keys(u.hold)) {
          this.economy.move(u.hold, this.economy.at(u.town.at), good, u.hold[good]);
        }
        u.rest = 4;
      }
      return;
    }
    // A hurt hunter limps home and rests until he is well.
    if (u.hull <= 1) u.mending = true;
    if (u.mending) {
      const home = p => this.home(p)?.join(',') === u.town.at.join(',');
      for (let i = 0; i < 2 && !home(u.pos); i++) {
        const [next] = this.walk(u.pos, home);
        if (next) this.move(u, next);
        if (u.ford) break;
      }
      if (home(u.pos)) {
        u.hull++;
        if (u.hull >= LIFE.hunter) u.mending = false;
        u.goal = 'recovering from his wounds';
      } else u.goal = 'limping home, wounded';
      return;
    }
    // Nearest first, but wolves count as closer because they are a menace.
    const score = a => this.distance(u.pos, a.pos) - (a.type === 'wolf' ? 2 : 0);
    const quarry = this.alive('deer', 'goat', 'wolf')
      .filter(a => this.distance(u.pos, a.pos) <= 16 && !this.hideouts.some(h => this.distance(h.at, a.pos) <= 3)) // Not near a gang.
      .sort((a, b) => score(a) - score(b));
    for (const prey of quarry) {
      const close = p => this.distance(p, prey.pos) <= 1;
      const route = this.walk(u.pos, close);
      if (!route.length && !close(u.pos)) continue; // On another island.
      for (let i = 0; i < 2 && route.length && !u.ford; i++) this.move(u, route.shift());
      u.goal = `tracking a ${prey.type}`;
      if (close(u.pos)) {
        if (this.hurtAnimal(prey, 1)) {
          u.hold = { ...BAG[prey.type] };
          u.goal = `slew a ${prey.type}`;
        } else {
          u.goal = `fighting a ${prey.type}`;
          // A wolf bites back, though never badly enough to kill.
          if (prey.type === 'wolf' && u.hull > 1 && Math.random() < .5) u.hull--;
        }
      }
      return;
    }
    u.goal = 'finding no game';
  }

  // Wolves prowl until hungry, then run down deer and sheep.
  wolf(u) {
    u.hunger = (u.hunger || 0) + 1;
    const hungry = u.hunger >= 5;
    const prey = hungry && this.alive('deer', 'sheep')
      .filter(a => this.distance(u.pos, a.pos) <= 10)
      .sort((a, b) => this.distance(u.pos, a.pos) - this.distance(u.pos, b.pos))[0];
    for (let i = 0; i < (prey ? 2 : 1) && !u.ford; i++) {
      if (prey && this.distance(u.pos, prey.pos) <= 1) break;
      const open = this.neighbours(u.pos).filter(p => this.isOpen(p));
      if (!open.length) break;
      if (prey) open.sort((a, b) => this.distance(a, prey.pos) - this.distance(b, prey.pos));
      this.move(u, prey ? open[0] : this.pick(open));
    }
    if (prey && this.distance(u.pos, prey.pos) <= 1) {
      if (this.hurtAnimal(prey, 1)) {
        u.hunger = 0;
        u.goal = `feasting on a ${prey.type}`;
      } else u.goal = `biting a ${prey.type}`;
    } else {
      u.goal = hungry ? (prey ? `hungry, hunting a ${prey.type}` : 'hungry') : 'fed and prowling';
    }
  }

  // In harbour: moored in water next to one. Pirates can't attack there.
  docked(p) {
    return this.harbours.some(h => this.distance(p, h) === 1);
  }

  // A damaged ship drops what it was doing, runs for harbour and mends there.
  repair(u) {
    u.mending = true;
    if (this.docked(u.pos)) {
      u.hull = Math.min(HULL[u.type], u.hull + HEAL);
      u.mending = u.hull < HULL[u.type];
      u.path = [];
      u.goal = u.hull < HULL[u.type] ? 'under repair' : 'repaired';
      // A sailing boat puts its cargo ashore where it was mended.
      if (u.type === 'boat') u.port = this.harbours.find(h => this.distance(u.pos, h) === 1);
      return;
    }
    const route = this.path(u.pos, p => this.docked(p), p => this.water(p));
    for (let i = 0, n = this.pace(u, SPEED[u.type]); i < n && route.length; i++) this.move(u, route.shift());
    u.path = [];
    u.wait = 0;
    u.goal = 'damaged, running for harbour';
  }

  // Find a whale, harpoon it, bring the meat and oil home, rest.
  whaling(u) {
    const water = p => this.water(p);
    if (u.rest > 0) {
      u.rest--;
      u.goal = 'in port';
      return;
    }
    if (u.hold.food || u.hold.oil) {
      const home = p => this.distance(p, u.home) === 1;
      const route = this.path(u.pos, home, water);
      for (let i = 0, n = this.pace(u, SPEED.whaler); i < n && route.length; i++) this.move(u, route.shift());
      u.goal = 'bringing home whale meat and oil';
      if (home(u.pos)) {
        const town = this.townBy(u.home);
        for (const good of Object.keys(u.hold)) {
          this.economy.move(u.hold, this.economy.at(town.at), good, u.hold[good]);
        }
        u.rest = 5;
      }
      return;
    }
    const whales = this.alive('whale').sort((a, b) => this.distance(u.pos, a.pos) - this.distance(u.pos, b.pos));
    for (const whale of whales) {
      const close = p => this.distance(p, whale.pos) <= 1;
      const route = this.path(u.pos, close, water);
      if (!route.length && !close(u.pos)) continue;
      for (let i = 0, n = this.pace(u, SPEED.whaler); i < n && route.length; i++) this.move(u, route.shift());
      u.goal = 'chasing a whale';
      if (close(u.pos)) {
        if (this.hurtAnimal(whale, 2)) {
          u.hold = { food: 6, oil: 4 };
          u.goal = 'harpooned a whale';
        } else u.goal = 'harpooning a whale';
      }
      return;
    }
    u.goal = 'finding no whales';
  }

  // Pirates chase ships at sea, strip them, and take the loot home.
  prowl(u) {
    const water = p => this.water(p);
    const cargo = store => Object.values(store).reduce((sum, n) => sum + n, 0);
    if (u.rest > 0) {
      u.rest--;
      u.goal = 'lying low in the cavern';
      return;
    }
    const home = u.pos.join(',') === u.berth.join(',');
    if (home && u.hull < HULL[u.type]) {
      u.hull = Math.min(HULL[u.type], u.hull + HEAL);
      u.goal = 'patching up in the cavern';
      return;
    }
    let prey = null, route = [];
    const guards = this.alive('guard ship', 'escort').filter(g => !g.sunk && !g.away);
    // A loaded or battered pirate makes for home.
    const camper = u.type === 'raider';
    if (cargo(u.hold) < 12 && u.hull > 4) {
      const ships = this.alive('boat', 'fishing boat', 'whaler', 'great ship')
        .filter(s => !s.away && !s.sunk && !s.captor && !this.docked(s.pos) && this.distance(u.pos, s.pos) <= (camper ? 9 : 18)
          && (!camper || this.harbours.some(h => this.distance(h, s.pos) <= 6)) // Raiders keep to the harbour approaches.
          && !guards.some(g => this.distance(g.pos, s.pos) <= 3)) // Not under a guardian's nose.
        // Loaded ships are worth going further for.
        .sort((a, b) => (this.distance(u.pos, a.pos) - (cargo(a.hold) ? 6 : 0))
          - (this.distance(u.pos, b.pos) - (cargo(b.hold) ? 6 : 0)));
      for (const ship of ships) {
        const close = p => this.distance(p, ship.pos) <= 1;
        route = this.path(u.pos, close, water);
        if (route.length || close(u.pos)) {
          prey = ship;
          break;
        }
      }
    }
    if (prey) {
      for (let i = 0; i < SPEED[u.type] && route.length; i++) this.move(u, route.shift());
      u.goal = `hunting a ${prey.type}`;
      if (this.distance(u.pos, prey.pos) <= 1) this.raid(u, prey);
      return;
    }
    if (camper && !cargo(u.hold) && u.hull > 4) return this.camp(u);
    if (cargo(u.hold) || u.hull <= 4 || !home) {
      route = this.path(u.pos, p => p.join(',') === u.berth.join(','), water);
      for (let i = 0; i < SPEED[u.type] && route.length; i++) this.move(u, route.shift());
      u.goal = 'heading back to the cavern';
      if (u.pos.join(',') === u.berth.join(',')) {
        const loot = this.economy.at(u.cave);
        for (const good of Object.keys(u.hold)) this.economy.move(u.hold, loot, good, u.hold[good]);
        u.rest = 4;
      }
      return;
    }
    // Nothing about: drift near the cavern and keep watch.
    const open = this.water(u.pos).filter(p => this.distance(p, u.cave) <= 8);
    if (open.length) this.move(u, this.pick(open));
    u.goal = 'keeping watch';
  }

  // Guardians run down pirates at sea, and patrol the shipping otherwise.
  guard(u) {
    if (u.mine) return this.fleet(u);
    const water = p => this.water(p);
    // A pirate sitting in its own cavern mouth is out of reach.
    const exposed = p => !p.sunk && !p.gone && p.pos.join(',') !== (p.captor ? p.captor.berth : p.berth).join(',');
    // Recovered loot goes ashore at the next harbour passed.
    if (this.docked(u.pos)) {
      const town = this.townBy(u.pos);
      for (const good of Object.keys(u.hold)) {
        this.economy.move(u.hold, this.economy.at(town.at), good, u.hold[good]);
      }
    }
    // Smugglers are harder to spot, and pirates matter more.
    const reach = p => p.type === 'smuggler' ? (p.mine ? 2 : 4) : p.type === 'privateer' ? 10 : 14;
    const rank = p => this.distance(u.pos, p.pos) + (p.type === 'smuggler' ? 4 : 0);
    const foes = [...this.alive('pirate ship', 'raider', 'skiff', 'smuggler', 'tide raider', 'tide skiff'), ...this.wanted().filter(w => w.type === 'privateer'), ...this.captives()]
      .filter(p => exposed(p) && this.distance(u.pos, p.pos) <= reach(p))
      .sort((a, b) => rank(a) - rank(b));
    for (const foe of foes) {
      const close = p => this.distance(p, foe.pos) <= 1;
      const route = this.path(u.pos, close, water);
      if (!route.length && !close(u.pos)) continue;
      for (let i = 0, n = this.pace(u, SPEED[u.type]); i < n && route.length; i++) this.move(u, route.shift());
      u.path = [];
      u.goal = foe.captor ? `chasing the captured ${foe.name}` : foe.type === 'smuggler' ? 'chasing a smuggler' : `chasing ${foe.house ? foe.name.replace(/[()]/g, '') : 'the pirate ' + foe.name}`;
      if (close(u.pos)) {
        if (foe.captor) this.retake(u, foe);
        else if (foe.type === 'smuggler') this.seize(u, foe);
        else this.battle(u, foe);
      }
      return;
    }
    if (!u.path.length) {
      // Sail for some other ship, or back to base if there is none.
      const ships = this.alive('boat', 'fishing boat', 'whaler', 'great ship').filter(s => !s.away && !s.sunk);
      const mark = ships.length ? this.pick(ships).pos : u.base;
      u.path = this.path(u.pos, p => this.distance(p, mark) <= 2, water);
    }
    for (let i = 0, n = this.pace(u, 3); i < n && u.path.length; i++) this.move(u, u.path.shift());
    u.goal = 'on patrol';
  }

  // The guardian hits every turn, the pirate only answers half the time.
  battle(guard, pirate) {
    pirate.hull -= HIT;
    // Skiffs only try to get away, they don't fight back.
    if (pirate.type !== 'skiff' && Math.random() < (this.returnFire ?? RETURN_FIRE)) {
      guard.hull -= HIT;
      if (guard.type === 'escort') guard.slow = (guard.slow || 0) + 1; // Guard ships shrug it off.
    }
    guard.goal = `fighting ${pirate.house ? pirate.name.replace(/[()]/g, '') : 'the pirate ' + pirate.name}`;
    pirate.goal = `fighting the guardian ${guard.name}`;
    if (pirate.hull <= 0) {
      for (const good of Object.keys(pirate.hold)) this.economy.move(pirate.hold, guard.hold, good, pirate.hold[good]);
      this.sink(pirate);
      guard.goal = `sank ${pirate.house ? pirate.name.replace(/[()]/g, '') : 'the pirate ' + pirate.name}`;
      // A house whose ships are sunk loses face, a little more when it was your side that did it.
      const owner = pirate.house && HOUSES[pirate.house];
      if (owner && !owner.closed) this.gain(owner.key, guard.mine ? -3 : -1.5, 'its ship was sunk by the guardians', pirate.pos);
    }
    if (guard.hull <= 0) {
      // A convoy escort is taken over, not sunk.
      if (guard.type === 'escort' && pirate.hull > 0 && pirate.type !== 'skiff' && !pirate.mine) pirate.house ? this.turncoat(guard, pirate) : this.capture(guard, pirate); // Yours take no prizes.
      else this.sink(guard);
    }
  }

  // One point of damage, and up to four goods taken.
  raid(pirate, ship) {
    let room = 4;
    for (const good of Object.keys(ship.hold).filter(g => g !== 'silver')) room -= this.economy.move(ship.hold, pirate.hold, good, room);
    this.economy.move(ship.hold, pirate.hold, 'silver', 25);
    ship.hull -= HIT;
    ship.slow = (ship.slow || 0) + 1; // Skiffs never do this: see pilfer().
    pirate.goal = `raiding a ${ship.type}`;
    if (ship.hull <= 0) {
      // A great ship is taken over, not sunk.
      if (ship.type === 'great ship') this.capture(ship, pirate);
      else this.sink(ship);
    }
  }

  // A sunk ship loses its cargo and is back 10 turns later.
  sink(ship) {
    // A sunk skiff is gone until its cavern can pay for another.
    if (ship.type === 'skiff') {
      ship.gone = true;
      this.dens.find(d => d.cave === ship.cave).wait = SMALL.skiffWait;
      return;
    }
    ship.sunk = 10;
    ship.hold = {};
  }

  // Gulls keep to the coasts, songbirds to meadows and woods. They fly over anything.
  flutter(u) {
    const likes = u.type === 'gulls' ? ['shallow', 'sand', 'rocks', 'reef'] : ['grass', 'forest'];
    for (let i = 0; i < 3; i++) {
      const all = this.neighbours(u.pos);
      const good = all.filter(p => likes.includes(this.terrain(p)));
      // Mostly carry on the same way, so a flock gets somewhere.
      const ahead = good.filter(p => !u.from || this.distance(p, u.from) > this.distance(u.pos, u.from));
      const next = this.pick(ahead.length && Math.random() < 0.8 ? ahead : good.length ? good : all);
      u.from = u.pos;
      this.move(u, next);
    }
    u.goal = u.type === 'gulls' ? 'wheeling over the shore' : 'flitting about';
  }

  // Dolphins chase any vessel close by, otherwise they just play about.
  frolic(u) {
    const vessels = this.alive('boat', 'fishing boat', 'whaler', 'great ship', 'pirate ship', 'raider', 'escort', 'skiff', 'smuggler')
      .filter(v => !v.away && !v.sunk && this.distance(u.pos, v.pos) <= 4);
    // They lose interest now and then, so they don't all end up round one hull.
    const ship = Math.random() < 0.5 && vessels.sort((a, b) => this.distance(u.pos, a.pos) - this.distance(u.pos, b.pos))[0];
    for (let i = 0; i < 3; i++) {
      const open = this.water(u.pos);
      if (!open.length || (ship && this.distance(u.pos, ship.pos) <= 1)) break;
      if (ship) open.sort((a, b) => this.distance(a, ship.pos) - this.distance(b, ship.pos));
      this.move(u, ship ? open[0] : this.pick(open));
    }
    u.goal = ship ? `racing alongside a ${ship.type}` : 'leaping about';
  }

  // A river without a bridge: wading in ends the move and costs the next turn.
  wet(p) {
    return this.rivers.has(p.join(',')) && !this.isWater(p) && this.cell(p).structure !== 'bridge';
  }
  // Shortest way on foot in turns, so bridges are preferred to fords.
  walk(start, goal) {
    const open = [[0, start, []]];
    const best = new Map([[start.join(','), 0]]);
    while (open.length) {
      let i = 0;
      for (let j = 1; j < open.length; j++) if (open[j][0] < open[i][0]) i = j;
      const [cost, p, route] = open.splice(i, 1)[0];
      if (goal(p)) return route;
      for (const n of this.neighbours(p).filter(q => this.isLand(q))) {
        const next = cost + (this.wet(n) && !this.wet(p) ? 5 : 1);
        if (next < (best.get(n.join(',')) ?? Infinity)) {
          best.set(n.join(','), next);
          open.push([next, n, [...route, n]]);
        }
      }
    }
    return [];
  }

  move(u, to) {
    if (!u.ghost && WALKERS.includes(u.type) && this.wet(to) && !this.wet(u.pos)) u.ford = 1;
    u.pos = to;
    u.trail.push(to);
  }

  sheepAt(pasture) {
    return this.units.find(u => u.type === 'sheep' && u.home.join(',') === pasture.join(','));
  }
  // Is a living sheep's pasture close enough to fertilise this farm?
  fertilised(farm) {
    return this.units.some(u => u.type === 'sheep' && !u.ghost && this.distance(u.home, farm) <= 6);
  }
  // What the land gives this turn. No sheep, no wool; sheep near a farm, more food.
  yields() {
    return this.producers
      .filter(p => (p.good !== 'wool' || !this.sheepAt(p.at)?.ghost) && !this.heldAt(p.at))
      .map(p => ({ ...p, amount: p.good === 'food' && this.turn % 4 === 0 && this.fertilised(p.at) ? 2 : 1 }));
  }
  // A thriving town puts a second wagon on the road, and gives it up in bad times.
  hireWagons() {
    for (const t of this.towns) {
      const score = this.economy.score(t.at);
      const extra = this.units.find(u => u.hiredBy === t);
      if (!extra && score >= 75 && this.roads.has(t.door.join(','))) {
        this.units.push({ type: 'wagon', hiredBy: t, hold: {}, pos: t.door, berth: t.door, trail: [t.door], path: [], hull: LIFE.wagon });
      } else if (extra && score < 50 && !Object.values(extra.hold).some(n => n > 0)) {
        extra.gone = true;
      }
    }
  }

  bySpring(p) {
    return this.springs.some(s => this.distance(s, p) <= 1);
  }
  // Anyone hurt on land gets a point back each turn beside a spring.
  bathe(u) {
    if (!LIFE[u.type] || u.hull >= LIFE[u.type] || !this.bySpring(u.pos)) return false;
    u.hull++;
    return true;
  }

  lit(p) {
    return this.lighthouses.some(l => this.distance(l, p) <= LIGHT_REACH);
  }
  pace(u, speed) {
    // Each blow taken from a pirate last turn costs a point of speed.
    const dock = u.mine && HULL[u.type] && this.has('dock') ? 1 : 0; // Your ships, from your own dock.
    return Math.max(1, speed + (this.lit(u.pos) ? 1 : 0) + dock - (u.drag || 0));
  }

  // Each slot adds to the Mansion's store, up to 20 of a good (40 if doubled up).
  craft() {
    if (!this.mansion || this.turn % 2) return;
    const store = this.economy.at(this.mansion);
    this.slots.forEach((good, i) => {
      this.halves[i] += CRAFT[good];
      const made = Math.floor(this.halves[i]);
      this.halves[i] -= made;
      const cap = (this.has('warehouse') ? 40 : 20) * this.slots.filter(g => g === good).length;
      store[good] = Math.max(store[good] || 0, Math.min(cap, (store[good] || 0) + made));
    });
  }
  setSlot(i, good) {
    if (!(good in CRAFT) || this.slots[i] === good) return;
    this.slots[i] = good;
    this.halves[i] = 0;
  }

  // Villages take in the harvest from farms on their doorstep.
  harvest() {
    for (const farm of this.producers.filter(p => p.good === 'food' && !this.heldAt(p.at))) {
      const village = this.towns.find(t => t.size === VILLAGE && this.distance(t.at, farm.at) <= 3);
      if (!village) continue;
      const from = this.economy.at(farm.at);
      this.economy.move(from, this.economy.at(village.at), 'food', Math.min(from.food || 0, 30 - this.have(village, 'food')));
    }
  }

  step() {
    this.turn++;
    this.economy.tick(this.turn, this.towns, this.yields());
    this.hireWagons();
    this.craft();
    this.harvest();
    this.eventTick();
    this.payDay();
    this.lastUnit = undefined; // The ledger starts over with the first unit.
    const threats = this.alive('wolf', 'hunter');
    const nearest = (u, others) => others
      .map(o => [this.distance(u.pos, o.pos), o])
      .sort((a, b) => a[0] - b[0])[0] || [Infinity];

    this.gangBusiness();
    this.denBusiness();
    for (const r of this.regroup) r.wait--;
    this.regroup = this.regroup.filter(r => r.wait > 0 || !this.found(r.gang, r.near));
    for (const u of [...this.units]) {
      if (u.gone) continue;
      this.mark(u);
      u.trail = [u.pos];
      u.drag = u.slow || 0; // Blows taken since its last move slow it now.
      u.slow = 0;
      if (!u.sunk) this.bathe(u);
      // Hurt animals mend slowly on their own.
      if (!u.ghost && this.turn % 3 === 0 && ['wolf', 'deer', 'goat', 'sheep', 'whale', 'dolphin'].includes(u.type) && u.hull < MAX[u.type]) u.hull++;
      if (u.sunk) {
        u.sunk--;
        if (!u.sunk) {
          u.pos = u.berth || (u.home && this.neighbours(u.home).find(p => this.isWater(p))) || u.pos;
          u.trail = [u.pos];
          u.path = [];
          u.port = null;
          u.wait = 0;
          u.mending = false;
          u.task = 'out';
          u.hull = MAX[u.type];
          u.job = null;
          u.trip = null;
          u.dest = null;
          u.ford = 0;
          if (u.type === 'pirate ship' || u.type === 'raider') u.rest = 2;
          // A great ship is replaced by one from the Mainland.
          if (u.type === 'great ship') {
            u.away = 1;
            u.pos = this.exits[0];
            u.trail = [u.pos];
          }
        }
      } else if (u.mine && u.halt > 0 && HULL[u.type]) {
        u.halt--;
        u.goal = 'held up by Tidewater raiders';
      } else if (u.captor) {
        this.prize(u);
      } else if (HULL[u.type] && !['pirate ship', 'raider', 'escort', 'skiff', 'privateer'].includes(u.type) && !u.away && u.hull < HULL[u.type]
          // Guardians shrug off light damage and only turn back when half wrecked.
          && (u.type !== 'guard ship' || u.mending || u.hull <= HULL[u.type] / 2)) {
        this.repair(u);
      } else if (u.ghost) {
        this.haunt(u);
      } else if (u.type === 'whaler') {
        this.whaling(u);
      } else if (u.type === 'guard ship') {
        this.guard(u);
      } else if (u.type === 'escort') {
        this.escort(u);
      } else if (u.type === 'pirate ship' || u.type === 'raider') {
        this.prowl(u);
      } else if (u.type === 'skiff') {
        this.skiff(u);
      } else if (u.type === 'smuggler') {
        this.smuggle(u);
      } else if (u.type === 'gulls' || u.type === 'songbirds') {
        this.flutter(u);
      } else if (u.type === 'dolphin') {
        this.frolic(u);
      } else if (u.ford) {
        u.ford--;
        u.goal = 'fording a river';
      } else if (u.type === 'bandit') {
        this.bandit(u);
      } else if (u.type === 'hero') {
        this.heroTurn(u);
      } else if (u.type === 'steward') {
        this.steward(u);
      } else if (u.type === 'privateer') {
        this.privateer(u);
      } else if (u.type === 'outlaw') {
        this.outlaw(u);
      } else if (u.type === 'wagon' && u.halt > 0) {
        u.halt--;
        u.goal = 'held up on the road';
      } else if (u.type === 'fort guard' || u.type === 'fort cutter') {
        this.fortWatch(u);
      } else if (u.type === 'tide raider' || u.type === 'tide skiff') {
        this.tideWatch(u);
      } else if (u.type === 'warden') {
        this.warden(u);
      } else if (u.type === 'wagon' && u.hull < LIFE.wagon) {
        this.mend(u);
      } else if (u.type === 'hunter') {
        this.hunt(u);
      } else if (u.type === 'great ship') {
        this.trade(u);
      } else if (u.type === 'wagon') {
        this.haul(u);
      } else if (u.type === 'boat') {
        this.sail(u);
      } else if (u.type === 'sheep') {
        const near = [u.home, ...this.neighbours(u.home).filter(p => this.isOpen(p))];
        if (Math.random() < 0.5) this.move(u, this.pick(near));
        u.goal = 'grazing by the pasture';
      } else if (u.type === 'fishing boat') {
        this.fish(u);
      } else if (u.type === 'whale') {
        // Whales keep to deep water and tend to carry on the same way.
        for (let i = 0; i < 2; i++) {
          const deep = this.neighbours(u.pos).filter(p => this.terrain(p) === 'deep');
          if (!deep.length) break;
          const onward = u.last ? deep.filter(p => this.distance(p, u.last) === 2) : [];
          u.last = u.pos;
          this.move(u, this.pick(onward.length && Math.random() < 0.8 ? onward : deep));
        }
        u.goal = 'cruising the deep';
      } else if (u.type === 'goat') {
        const rocks = this.neighbours(u.pos).filter(p => this.terrain(p) === 'mountain');
        if (rocks.length && Math.random() < 0.7) this.move(u, this.pick(rocks));
        u.goal = 'clambering about';
      } else if (u.type === 'deer') {
        const [near, threat] = nearest(u, threats);
        const fleeing = near <= 3;
        // A startled deer sometimes manages a second bound.
        for (let i = 0; i < (fleeing && Math.random() < 0.4 ? 2 : 1) && !u.ford; i++) {
          const open = this.neighbours(u.pos).filter(p => this.isOpen(p));
          if (!open.length) break;
          if (fleeing) {
            open.sort((a, b) => this.distance(b, threat.pos) - this.distance(a, threat.pos));
            this.move(u, open[0]);
          } else {
            // Forest counts three times, so deer drift into the woods.
            this.move(u, this.pick(open.flatMap(p => this.terrain(p) === 'forest' ? [p, p, p] : [p])));
          }
        }
        u.goal = fleeing ? `fleeing a ${threat.type}` : 'grazing';
      } else {
        this.wolf(u);
      }
    }
    this.mark(null);
    const before = this.silver();
    this.salvage();
    this.book('spoils', this.silver() - before);
    this.units = this.units.filter(u => !u.gone);
  }

  at(p) {
    return this.units.filter(u => !u.away && !u.sunk && u.pos.join(',') === p.join(','));
  }
}
