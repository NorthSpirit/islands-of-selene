// Outlaws of your own: a Privateer at sea and an Outlaw on land. They raid the rival houses and nobody else.
// The good folk do not know whose they are, so wardens and guard ships hunt them if they are seen.
// Your own guards, and your hero, leave them alone.
const OUTLAW = { sight: 18, seen: 4, flee: 6, steal: 8, cool: 12, loss: 5, fence: 5 };
const sameHex = (a, b) => a[0] === b[0] && a[1] === b[1];

Object.assign(World.prototype, {
  // Your raiders that the good folk can hunt.
  wanted() {
    return this.units.filter(u => u.mine && (u.type === 'privateer' || u.type === 'outlaw') && !u.gone && !u.sunk);
  },
  rivalPrey(type) {
    return this.units.filter(x => x.rival && x.type === type && !x.sunk && !x.gone && !x.away
      && !this.home(x.pos) && !(type === 'boat' && this.docked(x.pos)));
  },
  // A raid near a town is seen by people who will talk.
  raided(u, prey) {
    this.raidsMade = (this.raidsMade || 0) + 1;
    // The house loses the trade, and the cargo is sold on quietly.
    const house = prey && this.houseOf(prey);
    if (house) this.economy.at(house.at).silver -= OUTLAW.loss;
    u.hold.silver = (u.hold.silver || 0) + OUTLAW.fence;
    if (this.towns.some(t => t.hexes.some(h => this.distance(u.pos, h) <= OUTLAW.seen)) && !(u.seen > this.turn - 5)) {
      u.seen = this.turn;
      this.gain('you', -.5, 'your raiders were seen near a town', u.pos);
    }
  },

  privateer(u) {
    const home = p => sameHex(p, u.berth);
    const sail = goal => {
      const route = this.path(u.pos, goal, p => this.water(p));
      for (let i = 0, n = this.pace(u, SPEED.privateer); i < n && i < route.length; i++) this.move(u, route[i]);
      return route.length;
    };
    const loaded = Object.values(u.hold).some(n => n > 0);
    if (u.unpaid || u.order === 'idle' || loaded || u.mending || u.hull <= HULL.privateer / 2) {
      if (!home(u.pos)) { sail(home); u.goal = loaded ? 'running the loot home' : 'heading home'; return; }
      this.unload(u);
      if (u.hull < HULL.privateer) {
        u.hull = Math.min(HULL.privateer, u.hull + HEAL);
        u.mending = u.hull < HULL.privateer;
        u.goal = 'under repair';
        return;
      }
      u.mending = false;
      if (u.unpaid || u.order === 'idle') { u.goal = u.unpaid ? 'waiting to be paid' : 'at anchor'; return; }
    }
    if (u.order === 'wreck') {
      const wreck = [...(this.wrecks || [])].sort((a, b) => this.distance(u.pos, a.at) - this.distance(u.pos, b.at))[0];
      if (wreck) {
        const close = p => this.distance(p, wreck.at) <= 1;
        if (!close(u.pos)) sail(close);
        u.goal = close(u.pos) ? 'alongside a wreck' : 'racing to a wreck';
        return;
      }
      if (!home(u.pos)) sail(home);
      u.goal = 'no wrecks about';
      return;
    }
    for (const boat of this.nearest(u, this.rivalPrey('boat').filter(b => this.distance(u.pos, b.pos) <= OUTLAW.sight))) {
      const close = p => this.distance(p, boat.pos) <= 1;
      if (!close(u.pos) && !sail(close)) continue;
      u.goal = `stalking one of ${HOUSES[this.houseOf(boat).id].name}'s boats`;
      if (close(u.pos)) { this.raid(u, boat); this.raided(u, boat); }
      return;
    }
    if (!home(u.pos)) sail(home);
    u.goal = 'no prey in sight';
  },

  outlaw(u) {
    const mansion = this.mansion, home = p => sameHex(p, mansion);
    const march = goal => this.march(u, goal, 3);
    const foe = this.alive('warden').find(w => !w.mine && !w.sunk && !this.home(w.pos) && this.distance(w.pos, u.pos) <= 1);
    if (foe) { u.goal = 'fighting off a warden'; this.strike(foe, u); return; }
    const patrol = this.alive('warden').some(w => !w.mine && !w.sunk && this.distance(w.pos, u.pos) <= OUTLAW.flee);
    const loaded = Object.values(u.hold).some(n => n > 0);
    if (u.unpaid || u.order === 'idle' || loaded || patrol || u.hull <= 2 || u.mending) {
      if (!home(u.pos)) { march(home); u.goal = patrol ? 'slipping away from a patrol' : loaded ? 'taking the loot home' : 'heading home'; return; }
      this.unload(u);
      if (u.hull < MAX.outlaw) { u.hull++; u.mending = u.hull < MAX.outlaw; u.goal = 'resting at the Mansion'; return; }
      u.mending = false;
      if (u.unpaid || u.order === 'idle') { u.goal = u.unpaid ? 'waiting to be paid' : 'lying low'; return; }
    }
    // The nearest rival house that is open to a thief: not the keep, whose guards would catch him.
    const target = this.houses.filter(h => h.on && !HOUSES[h.id].closed).sort((x, y) => this.distance(u.pos, x.at) - this.distance(u.pos, y.at))[0];
    const house = target && target.at, name = target && HOUSES[target.id].name;
    if (u.order === 'house' && house) {
      if (this.distance(u.pos, house) > 1) { march(p => this.distance(p, house) <= 1); u.goal = `sneaking up on ${name}`; return; }
      if ((target.hit || 0) > this.turn) { u.goal = 'waiting for the guards to look away'; return; }
      const purse = this.economy.at(house), take = Math.min(this.has('strongroom') ? Math.ceil(OUTLAW.steal / 2) : OUTLAW.steal, Math.max(0, purse.silver || 0));
      purse.silver -= take;
      if (take) u.hold.silver = (u.hold.silver || 0) + take;
      let room = 3;
      for (const good of Object.keys(purse)) if (good !== 'silver') room -= this.economy.move(purse, u.hold, good, room);
      target.hit = this.turn + OUTLAW.cool;
      this.note(`Your outlaws robbed ${name}${take ? ` of ${take} silver` : ''}.`);
      u.goal = `robbing ${name}`;
      this.raided(u, { house: target.id });
      return;
    }
    for (const wagon of this.nearest(u, this.rivalPrey('wagon').filter(w => this.distance(u.pos, w.pos) <= OUTLAW.sight))) {
      const close = p => this.distance(p, wagon.pos) <= 1;
      if (!close(u.pos) && !this.walk(u.pos, close).length) continue;
      if (!close(u.pos)) this.march(u, close, 3);
      u.goal = `stalking one of ${HOUSES[this.houseOf(wagon).id].name}'s wagons`;
      if (close(u.pos)) { this.rob(u, wagon); this.raided(u, wagon); }
      return;
    }
    if (!home(u.pos)) march(home);
    u.goal = 'no prey in sight';
  },
});
