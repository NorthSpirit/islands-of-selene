// Your soldiers, who follow simple orders, and your hero, whom you move yourself.
const HERO_MOVES = 10; // Points a turn: a hex costs 2 (a road hex 1), getting on or off a ship 4.
const HERO_STEP = 2, HERO_ROAD = 1, HERO_BOARD = 4;
const PASSAGE = { price: 3, far: 8, per: 30 }; // A hired cutter between harbours: silver, least distance, hexes a turn.
// A hero grows with experience: level 1 fights like a warden; a veteran strikes twice, harder, and takes more punishment.
const HERO_FIGHT = { hit: .6, hitPerLevel: .05, twoBlows: 3, healthPerLevel: [0, 0, 1, 2, 3] };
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
    const atMansion = this.has('barracks') && u.pos.join(',') === this.mansion.join(',');
    if ((this.home(u.pos) || atMansion) && u.hull < LIFE.warden) u.hull = Math.min(LIFE.warden, u.hull + (atMansion ? this.barracksLevel() : 1));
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
    const foes = [...this.alive('pirate ship', 'raider', 'skiff', 'tide raider', 'tide skiff'), ...this.captives()]
      .filter(p => !p.sunk && !p.gone && p.pos.join(',') !== (p.captor ? p.captor.berth : p.berth).join(',') && this.distance(post.pos, p.pos) <= post.reach)
      .sort((a, b) => this.distance(u.pos, a.pos) - this.distance(u.pos, b.pos));
    for (const foe of foes) {
      const close = p => this.distance(p, foe.pos) <= 1;
      if (!close(u.pos) && !sail(close)) continue;
      u.goal = `chasing ${foe.house ? foe.name.replace(/[()]/g, '') : 'the pirate ' + foe.name}`;
      if (close(u.pos)) foe.captor ? this.retake(u, foe) : this.battle(u, foe);
      return;
    }
    if (this.distance(u.pos, post.pos) > 2) sail(p => this.distance(p, post.pos) <= 2);
    u.goal = post.note;
  },

  // Where the hero can go, and at what cost.
  heroSteps(p) {
    return this.neighbours(p).filter(n => this.isWater(n) || this.isLand(n)).map(n => {
      let cost = HERO_STEP;
      if (this.isWater(n) !== this.isWater(p)) cost = HERO_BOARD;
      // On a road he rides: half the cost, and bridges are crossed without wading.
      else if (this.roadFrom(p).some(q => q[0] === n[0] && q[1] === n[1])) cost = HERO_ROAD;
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
    const name = f => f.gang ? `the ${f.gang}` : f.house ? `${f.name.replace(/[()]/g, '')}` : `${f.house ? f.name.replace(/[()]/g, '') : 'the pirate ' + f.name}`;
    const here = this.heroTargets(h.pos), there = h.dest ? this.heroTargets(h.dest) : [];
    const fight = here.length ? ` He will fight ${name(here[0])}${here.length > 1 ? ' (the most hurt of those beside him)' : ''} at the end of the turn.`
      : there.length ? ` On arrival he will fight ${name(there[0])}${there.length > 1 ? ' (the most hurt of those beside him)' : ''}.`
      : ' Nobody beside him to fight. He attacks bandits, and at sea pirates, that are next to him when the turn ends, along with the armed men and ships of Greywall and Tidewater, and never in a town.';
    return `Your hero: ${h.points / 2} moves left, health ${h.hull}/${MAX.hero}, ${h.goal}.${fight} ${this.docked(h.pos) ? ` A hired cutter from here takes him to any other harbour for ${PASSAGE.price} silver: tap a hex beside one.` : ''} Roads halve the cost of riding. Tap a hexagon to send him there, or tap him again to let go.`;
  },
  // Whoever the hero would fight if he ended the turn standing on this hex.
  // The rival houses' armed units, which the hero may fight too: Greywall's guards on land, and at sea Greywall's cutters and Tidewater's raiders and skiff.
  houseFoes(sea) {
    return this.alive(...(sea ? ['fort cutter', 'tide raider', 'tide skiff'] : ['fort guard'])).filter(f => !f.gone && !f.sunk);
  },
  heroTargets(p) {
    const near = o => this.distance(p, o.pos) <= 1;
    return [
      ...(this.home(p) ? [] : this.houseFoes(this.isWater(p)).filter(near).sort((a, b) => a.hull - b.hull)),
      ...(this.home(p) ? [] : this.alive('bandit').filter(b => !b.gone && near(b)).sort((a, b) => a.hull - b.hull)),
      ...(this.isWater(p) ? this.alive('pirate ship', 'raider', 'skiff').filter(f => !f.sunk && !f.gone && f.pos.join(',') !== f.berth.join(',') && near(f)).sort((a, b) => a.hull - b.hull) : []),
    ];
  },
  // The closest bandit, held post or shipwreck, by the hero's own travel cost. Returns where to stand and what is there.
  heroTrouble() {
    const h = this.hero;
    if (!h || h.sunk) return null;
    const { best } = this.heroSearch(null);
    const cost = p => best.get(p.join(','))?.cost;
    const finds = [];
    for (const b of this.alive('bandit')) {
      if (b.gone || this.home(b.pos)) continue;
      const kind = b.garrison ? 'garrison holding a post' : b.kind === 'rider' ? 'rider' : b.kind === 'toll' ? 'tollman' : 'bandit';
      finds.push({ at: b.pos, what: `a ${kind} of the ${b.gang}`, ring: this.neighbours(b.pos) });
    }
    for (const w of this.wrecks || []) if (w.survivors) finds.push({ at: w.at, what: 'a wreck with sailors to rescue', ring: [w.at, ...this.neighbours(w.at)] });
    let top = null;
    for (const f of finds) {
      for (const p of f.ring) {
        const c = cost(p);
        if (c !== undefined && (!top || c < top.cost)) top = { cost: c, stand: p, at: f.at, what: f.what };
      }
    }
    if (top) top.turns = Math.max(1, Math.ceil(top.cost / HERO_MOVES));
    return top;
  },
  // Head for a hex now, as far as this turn's points reach.
  heroOrder(p) {
    const h = this.hero;
    if (!h || h.sunk) return;
    if (!this.heroSearch(p).route) {
      h.goal = 'cannot get there';
      return;
    }
    if (this.hirePassage(p)) return;
    h.dest = p;
    h.trail = [h.pos];
    this.heroGo();
  },
  // From one harbour to a far one by hired cutter, when walking would take more than two turns.
  hirePassage(p) {
    const h = this.hero;
    if (!this.docked(h.pos) || !this.docked(p) || this.distance(h.pos, p) < PASSAGE.far || this.isWater(p) !== this.isWater(h.pos)) return false;
    if ((this.heroSearch(p).route || []).reduce((sum, [, c]) => sum + c, 0) <= HERO_MOVES * 2) return false;
    const purse = this.economy.at(this.mansion);
    if ((purse.silver || 0) < PASSAGE.price) return false;
    purse.silver -= PASSAGE.price;
    const turns = Math.ceil(this.distance(h.pos, p) / PASSAGE.per);
    h.trail = [h.pos, p];
    h.pos = p;
    h.dest = null;
    h.points = 0;
    h.rest = turns - 1;
    h.goal = 'sailed on a hired cutter';
    this.note(`Your hero takes a cutter to ${this.nameOf(this.townBy(p).at)} for ${PASSAGE.price} silver.`);
    return true;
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
    if (h.rest > 0) {
      h.rest--;
      h.points = 0;
      h.goal = 'aboard a hired cutter';
      return;
    }
    // A queued journey uses up the new turn's points first.
    h.points = HERO_MOVES;
    this.heroGo();
    const safe = this.home(h.pos) || h.pos.join(',') === this.mansion.join(',') || this.docked(h.pos);
    if (safe && h.hull < MAX.hero) h.hull++;
    const beside = o => this.distance(h.pos, o.pos) <= 1;
    // Whoever is alongside, the most hurt first, so a wounded foe is finished off before a fresh one is started.
    const weakest = (a, b) => a.hull - b.hull;
    const bandit = !this.home(h.pos) && this.alive('bandit').filter(b => !b.gone && beside(b)).sort(weakest)[0];
    if (bandit) {
      h.goal = `fighting the ${bandit.gang}`;
      // Each blow goes to whoever is now the most hurt.
      const level = this.skill(h);
      for (let i = 0; i < (level >= HERO_FIGHT.twoBlows ? 2 : 1); i++) {
        const foe = this.alive('bandit').filter(b => !b.gone && beside(b)).sort(weakest)[0];
        if (foe && Math.random() < HERO_FIGHT.hit + HERO_FIGHT.hitPerLevel * (level - 1)) this.wound(foe, h);
      }
    }
    // The houses' armed units, fought like bandits: blow for blow, the most hurt first.
    if (!this.home(h.pos)) {
      const level = this.skill(h);
      for (let i = 0; i < (level >= HERO_FIGHT.twoBlows ? 2 : 1); i++) {
        const foe = this.houseFoes(this.isWater(h.pos)).filter(beside).sort(weakest)[0];
        if (!foe) break;
        h.goal = `fighting ${foe.name.replace(/[()]/g, '')}`;
        if (Math.random() < HERO_FIGHT.hit + HERO_FIGHT.hitPerLevel * (level - 1)) this.wound(foe, h);
      }
    }
    const pirate = this.isWater(h.pos) && this.alive('pirate ship', 'raider', 'skiff')
      .filter(p => !p.sunk && !p.gone && p.pos.join(',') !== p.berth.join(',') && beside(p)).sort(weakest)[0];
    if (pirate) {
      h.goal = `fighting ${pirate.house ? pirate.name.replace(/[()]/g, '') : 'the pirate ' + pirate.name}`;
      if (Math.random() < FIGHT.hit) pirate.hull -= HIT;
      if (pirate.hull <= 0) {
        for (const good of Object.keys(pirate.hold)) this.economy.move(pirate.hold, h.hold, good, pirate.hold[good]);
        this.sink(pirate);
      }
      if (pirate.type !== 'skiff' && Math.random() < FIGHT.hit && --h.hull <= 0) this.sink(h);
    }
  },
});
