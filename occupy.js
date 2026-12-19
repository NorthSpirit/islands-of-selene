// Bandits take over farms, mines and other works for a while. A held place makes nothing, is watched by a small
// garrison that stays put and never heals, and raises its gang's size limit by one while it lasts.
const SEIZE = {
  price: 20,    // What the gang pays from its stash to put a garrison in.
  reach: 10,    // How far from its den a gang will look.
  ward: 4,      // Not if a warden is this close.
  near: 3,      // Nor within this of a town, where the wardens gather.
  cap: 2,       // At most this many places held per gang.
  last: 14,     // Turns before the garrison drifts home.
  cool: 10,     // Turns between one takeover and the next, per gang.
  men: 2,       // The garrison.
};

(() => {
  const members = World.prototype.members, band = World.prototype.band, bandit = World.prototype.bandit;
  const repOnKill = World.prototype.repOnKill, gangBusiness = World.prototype.gangBusiness, goodsAt = World.prototype.goodsAt, fish = World.prototype.fish;
  const key = p => p.join(',');
  Object.assign(World.prototype, {
    occ() {
      return this.occupied || (this.occupied = new Map());
    },
    heldAt(p) {
      return this.occupied && this.occupied.get(key(p));
    },
    heldBy(gang) {
      return [...this.occ().values()].filter(h => h.gang === gang).length;
    },
    garrison(h) {
      return this.units.filter(u => u.garrison === key(h.at) && !u.gone);
    },
    // The garrison are not part of the gang: they do not count towards its size, its upkeep or its raids.
    members(gang) {
      return members.call(this, gang).filter(u => !u.garrison);
    },
    // Each place held lets the gang grow by one more.
    band(gang) {
      const b = band.call(this, gang);
      return { ...b, max: b.max + Math.min(SEIZE.cap, this.heldBy(gang)) };
    },
    structureName(p) {
      const c = this.cell(p);
      return c.name || c.structure;
    },
    // The place a gang's lead man could take, if the gang can afford it and nobody would stop him.
    seizeTarget(u) {
      const den = this.hideoutOf(u.gang);
      if (!den || den.seizeCool > 0 || this.heldBy(u.gang) >= SEIZE.cap || this.members(u.gang).length < 3) return null;
      if (worth(this.economy.at(den.at)) < SEIZE.price) return null;
      const guards = this.alive('warden', 'hero').filter(w => !w.sunk);
      const ok = s => !this.heldAt(s.at) && this.distance(den.at, s.at) <= SEIZE.reach
        && !guards.some(w => this.distance(w.pos, s.at) <= SEIZE.ward)
        && !this.towns.some(t => this.distance(t.door, s.at) <= SEIZE.near);
      const aim = den.aim && this.producers.find(s => key(s.at) === den.aim && ok(s));
      if (aim) return aim;
      const options = this.producers.filter(ok)
        .sort((a, b) => this.distance(den.at, a.at) - this.distance(den.at, b.at));
      const found = options.find(s => key(s.at) === key(u.pos) || this.walk(u.pos, p => key(p) === key(s.at)).length);
      den.aim = found ? key(found.at) : null;
      return found || null;
    },
    occupy(u, spot) {
      const den = this.hideoutOf(u.gang);
      this.spend(this.economy.at(den.at), SEIZE.price);
      den.seizeCool = SEIZE.cool;
      den.aim = null;
      const at = spot.at, name = this.structureName(at);
      this.occ().set(key(at), { at, gang: u.gang, until: this.turn + SEIZE.last, name, kind: this.cell(at).structure });
      for (let i = 0; i < SEIZE.men; i++) {
        this.units.push({ type: 'bandit', gang: u.gang, name: `of the ${u.gang}`, slot: -1, garrison: key(at), hold: {}, pos: at, trail: [at], path: [], hull: LIFE.bandit });
      }
      this.note(`The ${u.gang} have taken ${name}.`);
      u.goal = `taking ${name}`;
    },
    release(h, why) {
      for (const g of this.garrison(h)) g.gone = true;
      this.occ().delete(key(h.at));
      if (why === 'freed') {
        this.note(`${h.name} has been freed from the ${h.gang}.`);
        if (this.gain) this.gain('you', 1, `${h.name} was freed`, h.at);
      } else this.note(`The ${h.gang} have left ${h.name}.`);
    },
    // A garrison holds its post: it fights whoever comes alongside, and robs a passing wagon.
    holdPost(u) {
      u.goal = `holding ${this.structureName(u.garrison.split(',').map(Number))}`;
      const foe = this.alive('warden', 'hero').find(w => !w.sunk && !this.home(w.pos) && this.distance(u.pos, w.pos) <= 1);
      if (foe) {
        u.goal = 'fighting off a warden';
        this.strike(foe, u);
        return;
      }
      const wagon = this.alive('wagon').find(w => !w.sunk && !this.home(w.pos) && !(u.gang === RIVAL && w.rival) && this.distance(u.pos, w.pos) <= 1);
      if (wagon) this.rob(u, wagon);
    },
    bandit(u) {
      if (u.garrison) return this.holdPost(u);
      const den = this.hideoutOf(u.gang);
      const lead = this.members(u.gang)[0] === u;
      if (lead && den && !Object.values(u.hold).some(n => n > 0) && u.hull > 1) {
        const spot = this.seizeTarget(u);
        if (spot) {
          const here = key(u.pos) === key(spot.at);
          if (!here) this.march(u, p => key(p) === key(spot.at), 2);
          if (key(u.pos) === key(spot.at)) this.occupy(u, spot);
          else u.goal = `marching on ${this.structureName(spot.at)}`;
          return;
        }
      }
      return bandit.call(this, u);
    },
    // Driving a garrison off a post is a small public deed, and the hero's counts for more.
    repOnKill(victim, attacker) {
      repOnKill.call(this, victim, attacker);
      if (victim.garrison && attacker === this.hero) this.gain('you', 2, 'your hero drove the bandits from a post', victim.pos);
    },
    gangBusiness() {
      for (const den of this.hideouts) if (den.seizeCool > 0) den.seizeCool--;
      gangBusiness.call(this);
      for (const h of [...this.occ().values()]) {
        if (!this.garrison(h).length) this.release(h, 'freed');
        else if (this.turn >= h.until || !this.members(h.gang).length) this.release(h, 'left');
      }
    },
    goodsAt(p) {
      const lines = goodsAt.call(this, p), h = this.heldAt(p);
      if (!h) return lines;
      return [`Held by the ${h.gang}: ${this.garrison(h).length} men at the post, nothing is made here until it is freed or they leave (turn ${h.until}).`, ...lines];
    },
    fish(u) {
      const h = u.home && this.heldAt(u.home);
      if (h && !Object.values(u.hold).some(n => n > 0)) {
        u.goal = `waiting: the ${h.gang} hold the harbour`;
        return;
      }
      return fish.call(this, u);
    },
  });
})();
