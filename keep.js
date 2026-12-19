// Greywall Keep: a closed house. Its guards on land and its cutters at sea drive off everyone who is not its own:
// you, your hero and your crew, and the other houses, as well as bandits and pirates.
const GREYWALL = { reach: 6, patrol: 3, hit: .55, speed: 3 };

Object.assign(World.prototype, {
  keepGarrison(h) {
    const cfg = HOUSES.keep;
    for (let i = 0; i < cfg.guards; i++) {
      this.units.push({ type: 'fort guard', rival: true, house: 'keep', name: '(Greywall guard)', goal: 'on watch', hold: {}, pos: h.at, berth: h.at,
        trail: [h.at], path: [], hull: MAX['fort guard'] });
    }
    // Cutters lie in the nearest open water.
    let berth = null, best = 1e9;
    for (let c = h.at[0] - 9; c <= h.at[0] + 9; c++) for (let r = h.at[1] - 9; r <= h.at[1] + 9; r++) {
      const p = [c, r];
      if (c < 0 || r < 0 || !this.cell(p) || !this.isWater(p) || this.terrain(p) === 'reef' || this.terrain(p) === 'rocks') continue;
      const d = this.distance(p, h.at);
      if (d < best) { best = d; berth = p; }
    }
    if (!berth) return;
    for (let i = 0; i < cfg.cutters; i++) {
      this.units.push({ type: 'fort cutter', rival: true, house: 'keep', name: '(Greywall cutter)', goal: 'on watch', hold: {}, pos: berth, berth,
        trail: [berth], path: [], hull: MAX['fort cutter'] });
    }
  },
  // Everyone the keep turns away.
  keepFoes() {
    return this.units.filter(x => !x.gone && !x.sunk && !x.ghost && !x.away && !this.home(x.pos) && (
      x.mine || x.type === 'hero' || (x.rival && x.house !== 'keep') || x.type === 'bandit' || ['pirate ship', 'raider', 'skiff'].includes(x.type)));
  },
  fortWatch(u) {
    const house = this.houseById('keep');
    if (!house || !house.on) { u.gone = true; return; }
    const sea = u.type === 'fort cutter';
    if (this.turn % 3 === 0 && u.hull < MAX[u.type]) u.hull++;
    const foes = this.nearest(u, this.keepFoes().filter(f => this.distance(house.at, f.pos) <= GREYWALL.reach));
    const step = goal => {
      if (sea) {
        const route = this.path(u.pos, goal, p => this.water(p));
        for (let i = 0; i < GREYWALL.speed + 1 && i < route.length; i++) this.move(u, route[i]);
      } else this.march(u, goal, GREYWALL.speed);
    };
    for (const foe of foes) {
      if (this.isWater(foe.pos) !== sea && this.distance(u.pos, foe.pos) > 1) continue;
      const close = p => this.distance(p, foe.pos) <= 1;
      if (!close(u.pos)) step(close);
      u.goal = `driving off ${foe.called || foe.name || foe.type}`;
      if (close(u.pos) && Math.random() < GREYWALL.hit) this.wound(foe, u);
      return;
    }
    // Quiet: walk the walls, or lie off the coast.
    const home = sea ? u.berth : house.at;
    u.goal = 'on watch';
    if (this.distance(u.pos, home) > GREYWALL.patrol + (sea ? 2 : 0)) { step(p => this.distance(p, home) <= 1); return; }
    const open = (sea ? this.water(u.pos) : this.neighbours(u.pos).filter(p => this.isLand(p) && !this.wet(p)))
      .filter(p => this.distance(p, home) <= GREYWALL.patrol + (sea ? 2 : 0));
    if (open.length && Math.random() < .5) this.move(u, this.pick(open));
  },
});
