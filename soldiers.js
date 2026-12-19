// Your soldiers, who follow simple orders, and your hero, whom you move yourself.
const HERO_MOVES = 5;  // Points a turn: a hex costs 1, getting on or off a ship 1 more.
const SOLDIERS = ['warden', 'guard ship'];

Object.assign(World.prototype, {
  setUpHero() {
    if (!this.mansion) return;
    this.hero = { type: 'hero', hold: {}, pos: this.mansion, berth: this.mansion, trail: [this.mansion], path: [],
      hull: LIFE.hero, dest: null, points: HERO_MOVES, goal: 'awaiting you' };
    this.units.push(this.hero);
  },
  city() {
    return this.towns.find(t => t.size === CITY);
  },

  // Every 10 turns soldiers want their pay. The unpaid go home and wait.
  payDay() {
    if (this.turn % 10) return;
    const purse = this.economy.at(this.mansion);
    for (const u of this.crew().filter(u => HIRE[u.type].upkeep)) {
      u.unpaid = this.silver() < HIRE[u.type].upkeep;
      if (!u.unpaid) {
        purse.silver -= HIRE[u.type].upkeep;
        this.book('wages', -HIRE[u.type].upkeep, u);
      }
    }
  },
  // What your fighters recover: silver is yours, goods are sold off at half price.
  salvage() {
    const purse = this.economy.at(this.mansion);
    for (const u of this.units) {
      if (u !== this.hero && !(u.mine && SOLDIERS.includes(u.type))) continue;
      for (const [good, n] of Object.entries(u.hold)) {
        const value = good === 'silver' ? n : Math.floor(n * PRICE[good] / 2);
        if (value) purse.silver = (purse.silver || 0) + value;
        delete u.hold[good];
      }
    }
  },

  // What a soldier's order points at: a spot, how far to look from it, and for whom.
  anchor(u) {
    const [kind, what] = u.order.split(':');
    if (kind === 'escort') {
      const ward = this.crew().find(o => o.mine === +what);
      if (ward && !ward.sunk) return { pos: ward.pos, reach: 5, note: `escorting #${what}` };
    }
    if (kind === 'gang') {
      const den = this.hideouts.find(h => h.gang === what);
      if (den) return { pos: den.at, reach: 6, gang: what, note: `hunting the ${what}` };
    }
    if (kind === 'town') {
      const town = this.towns[+what];
      return { pos: town.door, reach: 6, note: `guarding ${this.nameOf(town.at)}` };
    }
    if (kind === 'port') {
      const port = this.harbours[+what];
      const water = this.neighbours(port).find(p => this.isWater(p));
      return { pos: water, reach: 9, note: `guarding the waters off ${this.nameOf(port)}` };
    }
    return { pos: u.pos, reach: 30, note: 'on the hunt' };
  },

  // Which island a hex is on, so nobody searches for a way across the sea.
  island(p) {
    if (!this.islands) {
      this.islands = new Map();
      let id = 0;
      for (const cell of this.map.cells) {
        const start = [cell.col, cell.row];
        if (!this.isLand(start) || this.islands.has(start.join(','))) continue;
        this.islands.set(start.join(','), ++id);
        const queue = [start];
        for (const at of queue) {
          for (const n of this.neighbours(at).filter(q => this.isLand(q))) {
            if (this.islands.has(n.join(','))) continue;
            this.islands.set(n.join(','), id);
            queue.push(n);
          }
        }
      }
    }
    return this.islands.get(p.join(','));
  },
  // Your warden: same health and blows as the others.
  soldier(u) {
    const next = this.alive('bandit').find(b => !b.gone && this.distance(u.pos, b.pos) <= 1);
    if ((this.home(u.pos) || (this.has('barracks') && u.pos.join(',') === this.mansion.join(','))) && u.hull < LIFE.warden) u.hull++;
    if (u.hull <= 2) u.hurt = true;
    if (u.hull >= 4) u.hurt = false;
    if (u.hurt || u.unpaid) {
      const refuge = u.unpaid ? p => this.home(p) : p => this.home(p) || this.bySpring(p);
      if (!refuge(u.pos)) this.march(u, refuge, 3);
      u.goal = u.unpaid ? 'waiting to be paid' : 'wounded, resting';
      return;
    }
    if (next) {
      this.strike(next, u);
      u.goal = `fighting the ${next.gang}`;
      return;
    }
    const post = this.anchor(u);
    const foes = this.nearest(u, this.alive('bandit').filter(b => !b.gone && (!post.gang || b.gang === post.gang)
      && this.distance(post.pos, b.pos) <= post.reach && this.island(b.pos) === this.island(u.pos)));
    for (const foe of foes) {
      const close = p => this.distance(p, foe.pos) <= 1;
      const route = this.walk(u.pos, close);
      if (!route.length) continue;
      this.march(u, close, 3);
      u.goal = `closing on the ${foe.gang}`;
      if (close(u.pos)) this.strike(foe, u);
      return;
    }
    const near = p => this.distance(p, post.pos) <= 1;
    if (!near(u.pos)) {
      if (this.walk(u.pos, near).length) this.march(u, near, 3);
      else {
        u.goal = 'no way there on foot';
        return;
      }
    }
    u.goal = post.note;
  },

  // Your guard ship fights like the other guardians.
  fleet(u) {
    const water = p => this.water(p);
    const sail = goal => {
      const route = this.path(u.pos, goal, water);
      for (let i = 0, n = this.pace(u, SPEED['guard ship']); i < n && i < route.length; i++) this.move(u, route[i]);
      return route.length;
    };
    if (u.unpaid) {
      if (u.pos.join(',') !== u.berth.join(',')) sail(p => p.join(',') === u.berth.join(','));
      u.goal = 'waiting to be paid';
      return;
    }
    const post = this.anchor(u);
    const foes = [...this.alive('pirate ship', 'raider', 'skiff'), ...this.captives()]
      .filter(p => !p.sunk && !p.gone && p.pos.join(',') !== (p.captor ? p.captor.berth : p.berth).join(',') && this.distance(post.pos, p.pos) <= post.reach)
      .sort((a, b) => this.distance(u.pos, a.pos) - this.distance(u.pos, b.pos));
    for (const foe of foes) {
      const close = p => this.distance(p, foe.pos) <= 1;
      if (!close(u.pos) && !sail(close)) continue;
      u.goal = `chasing the pirate ${foe.name}`;
      if (close(u.pos)) foe.captor ? this.retake(u, foe) : this.battle(u, foe);
      return;
    }
    if (this.distance(u.pos, post.pos) > 2) sail(p => this.distance(p, post.pos) <= 2);
    u.goal = post.note;
  },

  // Where the hero can go, and at what cost.
  heroSteps(p) {
    return this.neighbours(p).filter(n => this.isWater(n) || this.isLand(n)).map(n => {
      let cost = 1;
      if (this.isWater(n) !== this.isWater(p)) cost = 2;
      // Wading a river takes the rest of the turn.
      else if (this.wet(n) && !this.wet(p)) cost = HERO_MOVES;
      return [n, cost];
    });
  },
  // Cheapest way from the hero to each hex, as far as the goal or the limit.
  heroSearch(goal, limit = Infinity) {
    const start = this.hero.pos.join(',');
    const best = new Map([[start, { cost: 0, route: [], p: this.hero.pos }]]);
    const open = [[[this.hero.pos, []]]];
    for (let cost = 0; cost < open.length; cost++) {
      for (const [p, route] of open[cost] || []) {
        if (cost > best.get(p.join(',')).cost) continue;
        if (goal && p.join(',') === goal.join(',')) return { best, route };
        for (const [n, step] of this.heroSteps(p)) {
          const next = cost + step, key = n.join(',');
          if (next > limit || next >= (best.get(key)?.cost ?? Infinity)) continue;
          const way = [...route, [n, step]];
          best.set(key, { cost: next, route: way, p: n });
          (open[next] = open[next] || []).push([n, way]);
        }
      }
    }
    return { best, route: null };
  },
  // The hexes still within reach this turn.
  heroReach() {
    const h = this.hero;
    if (!h || h.sunk || !h.points) return [];
    return [...this.heroSearch(null, h.points).best.values()].filter(x => x.cost).map(x => x.p);
  },
  heroRoute() {
    const h = this.hero;
    return h && !h.sunk && h.dest ? (this.heroSearch(h.dest).route || []).map(([p]) => p) : [];
  },
  // A line for the panel while you are moving the hero.
  heroLine() {
    const h = this.hero;
    if (h.sunk) return `Your hero fell, and returns in ${h.sunk} turns.`;
    const name = f => f.gang ? `the ${f.gang}` : `the pirate ${f.name}`;
    const here = this.heroTargets(h.pos), there = h.dest ? this.heroTargets(h.dest) : [];
    const fight = here.length ? ` He will fight ${name(here[0])}${here.length > 1 ? ' (the most hurt of those beside him)' : ''} at the end of the turn.`
      : there.length ? ` On arrival he will fight ${name(there[0])}${there.length > 1 ? ' (the most hurt of those beside him)' : ''}.`
      : ' Nobody beside him to fight. He attacks bandits, and at sea pirates, that are next to him when the turn ends, and never in a town.';
    return `Your hero: ${h.points} moves left, health ${h.hull}/${LIFE.hero}, ${h.goal}.${fight} Tap a hexagon to send him there, or tap him again to let go.`;
  },
  // Whoever the hero would fight if he ended the turn standing on this hex.
  heroTargets(p) {
    const near = o => this.distance(p, o.pos) <= 1;
    return [
      ...(this.home(p) ? [] : this.alive('bandit').filter(b => !b.gone && near(b)).sort((a, b) => a.hull - b.hull)),
      ...(this.isWater(p) ? this.alive('pirate ship', 'raider', 'skiff').filter(f => !f.sunk && !f.gone && f.pos.join(',') !== f.berth.join(',') && near(f)).sort((a, b) => a.hull - b.hull) : []),
    ];
  },
  // Head for a hex now, as far as this turn's points reach.
  heroOrder(p) {
    const h = this.hero;
    if (!h || h.sunk) return;
    if (!this.heroSearch(p).route) {
      h.goal = 'cannot get there';
      return;
    }
    h.dest = p;
    h.trail = [h.pos];
    this.heroGo();
  },
  heroGo() {
    const h = this.hero;
    if (!h.dest) return;
    const { route } = this.heroSearch(h.dest);
    for (const [p, cost] of route || []) {
      // A ford may always be entered with whatever is left.
      if (!h.points || (cost > h.points && cost < HERO_MOVES)) break;
      h.points = Math.max(0, h.points - cost);
      h.pos = p;
      h.trail.push(p);
    }
    const there = h.pos.join(',') === h.dest.join(',');
    if (there) h.dest = null;
    h.goal = there ? (this.isWater(h.pos) ? 'holding position at sea' : 'standing by') : 'on the way';
  },
  // At the end of a turn: carry on travelling, heal, and fight whatever is alongside.
  heroTurn(h) {
    // A queued journey uses up the new turn's points first.
    h.points = HERO_MOVES;
    this.heroGo();
    const safe = this.home(h.pos) || h.pos.join(',') === this.mansion.join(',') || this.docked(h.pos);
    if (safe && h.hull < LIFE.hero) h.hull++;
    const beside = o => this.distance(h.pos, o.pos) <= 1;
    // Whoever is alongside, the most hurt first, so a wounded foe is finished off before a fresh one is started.
    const weakest = (a, b) => a.hull - b.hull;
    const bandit = !this.home(h.pos) && this.alive('bandit').filter(b => !b.gone && beside(b)).sort(weakest)[0];
    if (bandit) {
      h.goal = `fighting the ${bandit.gang}`;
      this.strike(bandit, h);
    }
    const pirate = this.isWater(h.pos) && this.alive('pirate ship', 'raider', 'skiff')
      .filter(p => !p.sunk && !p.gone && p.pos.join(',') !== p.berth.join(',') && beside(p)).sort(weakest)[0];
    if (pirate) {
      h.goal = `fighting the pirate ${pirate.name}`;
      if (Math.random() < FIGHT.hit) pirate.hull -= HIT;
      if (pirate.hull <= 0) {
        for (const good of Object.keys(pirate.hold)) this.economy.move(pirate.hold, h.hold, good, pirate.hold[good]);
        this.sink(pirate);
      }
      if (pirate.type !== 'skiff' && Math.random() < FIGHT.hit && --h.hull <= 0) this.sink(h);
    }
  },
});
