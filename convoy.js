// Raiders that lie in wait off the harbours, escorts that sail with the great ships,
// and what happens when pirates take a big ship instead of sinking it.
const CAMP_FOR = 40;   // Turns a raider waits off one harbour before trying another.
const CAMP_NEAR = [2, 3]; // How far from the harbour it lies.

Object.assign(World.prototype, {
  // ---- Raiders ----
  // Wait in the dark water just outside a harbour, where ships come and go.
  camp(u) {
    const water = p => this.water(p);
    // A guardian in or near the harbour, or close by, means finding somewhere else.
    const guards = this.alive('guard ship', 'escort').filter(g => !g.sunk && !g.away);
    const watched = p => guards.some(g => this.distance(g.pos, p) <= 7);
    if (u.camp && (watched(u.camp) || guards.some(g => this.distance(g.pos, u.pos) <= 5))) u.camp = u.spot = null;
    if (!u.camp || this.turn >= u.campUntil || !u.spot) {
      // One of the harbours nearest its own cavern, and not one with a guardian about.
      const ports = [...this.harbours].filter(h => !watched(h))
        .sort((x, y) => this.distance(x, u.berth) - this.distance(y, u.berth)).slice(0, 4);
      if (!ports.length) {
        // Every harbour is watched: slip home and wait.
        const home = p => p.join(',') === u.berth.join(',');
        const route = this.path(u.pos, home, water);
        for (let i = 0; i < SPEED.raider && route.length; i++) this.move(u, route.shift());
        u.goal = 'staying clear of the guardians';
        return;
      }
      u.camp = this.pick(ports);
      u.campUntil = this.turn + CAMP_FOR + Math.floor(Math.random() * 10);
      const spots = this.map.cells.map(c => [c.col, c.row]).filter(p => this.isWater(p) && !this.lit(p)
        && this.distance(p, u.camp) >= CAMP_NEAR[0] && this.distance(p, u.camp) <= CAMP_NEAR[1]);
      u.spot = spots.length ? this.pick(spots) : u.camp;
    }
    const there = p => p.join(',') === u.spot.join(',');
    if (!there(u.pos)) {
      const route = this.path(u.pos, there, water);
      for (let i = 0; i < SPEED.raider && route.length; i++) this.move(u, route.shift());
      if (!route.length && !there(u.pos)) u.spot = null; // Cannot get there: pick another next turn.
    }
    u.goal = there(u.pos) ? `lying in wait off ${this.nameOf(u.camp)}` : `creeping towards ${this.nameOf(u.camp)}`;
  },

  // ---- Prizes ----
  captives() {
    return this.units.filter(u => u.captor && !u.sunk && !u.gone);
  },
  // A big ship that has taken all it can is seized, crew and cargo, and sailed to the cavern.
  capture(ship, pirate) {
    this.note(`The pirate ${pirate.name} has taken the ${ship.type} ${ship.name}.`);
    ship.captor = pirate;
    ship.hull = Math.ceil(HULL[ship.type] / 4);
    ship.path = [];
    ship.task = ship.task || 'out';
    ship.goal = `taken by the pirate ${pirate.name}`;
    pirate.goal = `took the ${ship.type} ${ship.name}`;
  },
  // A prize sails for its captor's cavern, is stripped there, and is gone.
  prize(u) {
    const home = u.captor.berth;
    const here = p => p.join(',') === home.join(',');
    if (!here(u.pos)) {
      const route = this.path(u.pos, here, p => this.water(p));
      for (let i = 0; i < 4 && route.length; i++) this.move(u, route.shift());
      u.goal = `a prize of the pirate ${u.captor.name}`;
      return;
    }
    const loot = this.economy.at(u.captor.cave);
    for (const good of Object.keys(u.hold)) this.economy.move(u.hold, loot, good, u.hold[good]);
    u.stripped = (u.stripped || 0) + 1;
    u.goal = 'being stripped in the cavern';
    if (u.stripped >= 3) {
      u.stripped = 0;
      u.captor = null;
      this.sink(u); // Back from the Mainland later, as ever.
    }
  },
  // Guardians wear a prize down; when its hull gives out the prize crew surrenders.
  retake(guard, ship) {
    ship.hull -= HIT;
    guard.goal = `retaking the ${ship.type} ${ship.name}`;
    if (ship.hull > 0) return;
    ship.captor = null;
    ship.stripped = 0;
    ship.hull = Math.ceil(HULL[ship.type] / 2);
    ship.goal = `freed by ${guard.name}`;
    guard.goal = `retook the ${ship.type} ${ship.name}`;
  },

  // ---- Escorts ----
  // Sails with its great ship, from the Mainland and back, and fights what comes near.
  escort(u) {
    const ch = u.charge;
    const water = p => this.water(p);
    if (ch.away > 0) {
      u.away = 1;
      u.pos = ch.pos;
      u.trail = [u.pos];
      u.goal = 'at the Mainland';
      return;
    }
    if (u.away) {
      u.away = 0;
      u.pos = ch.pos;
      u.trail = [u.pos];
    }
    if (this.docked(u.pos) && u.hull < HULL.escort) u.hull = Math.min(HULL.escort, u.hull + 1);
    if (ch.sunk) {
      u.goal = `awaiting the ${ch.name}`;
      return;
    }
    const exposed = p => !p.sunk && !p.gone && p.pos.join(',') !== p.berth.join(',');
    const foes = [...this.alive('pirate ship', 'raider', 'skiff', 'tide raider', 'tide skiff').filter(exposed), ...this.wanted().filter(w => w.type === 'privateer' && exposed(w)), ...(ch.captor ? [ch] : [])]
      .filter(p => this.distance(ch.pos, p.pos) <= 6 || this.distance(u.pos, p.pos) <= 3)
      .sort((a, b) => this.distance(u.pos, a.pos) - this.distance(u.pos, b.pos));
    for (const foe of foes) {
      const close = p => this.distance(p, foe.pos) <= 1;
      const route = this.path(u.pos, close, water);
      if (!route.length && !close(u.pos)) continue;
      for (let i = 0, n = this.pace(u, SPEED.escort); i < n && route.length; i++) this.move(u, route.shift());
      u.goal = foe.captor ? `chasing the captors of the ${ch.name}` : `driving off the pirate ${foe.name}`;
      if (close(u.pos)) foe.captor ? this.retake(u, foe) : this.battle(u, foe);
      return;
    }
    if (this.distance(u.pos, ch.pos) > 1) {
      const route = this.path(u.pos, p => this.distance(p, ch.pos) <= 1, water);
      for (let i = 0, n = this.pace(u, SPEED.escort); i < n && route.length; i++) this.move(u, route.shift());
    }
    u.goal = `escorting the ${ch.name}`;
  },
});
