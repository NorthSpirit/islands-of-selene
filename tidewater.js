// Tidewater House's fleet. Two raiders lie off the harbours nearest your Mansion and stop your boats as they pass
// (nobody is hurt, but a held-up boat loses its turns); a fast skiff harasses your ships a little further out.
// None of them touch anyone else.
const BLOCKADE = { maxSkiffs: 3,  reach: 8, patrol: 2, hit: .4, speed: 4, halt: 2, immune: 4, ports: 3 };

Object.assign(World.prototype, {
  tideFleet(h) {
    const cfg = HOUSES.tide;
    const ports = [...this.harbours].filter(p => this.distance(p, this.mansion) > 0)
      .sort((a, b) => this.distance(a, this.mansion) - this.distance(b, this.mansion)).slice(0, BLOCKADE.ports);
    const berthOf = port => this.neighbours(port).find(p => this.isWater(p) && this.terrain(p) !== 'reef' && this.terrain(p) !== 'rocks');
    const add = (type, label, port) => {
      const berth = berthOf(port);
      if (!berth) return;
      this.units.push({ type, rival: true, house: 'tide', name: `(Tidewater ${label})`, goal: 'on watch', hold: {}, pos: berth, berth,
        trail: [berth], path: [], hull: MAX[type] });
    };
    if (!ports.length) return;
    for (let i = 0; i < cfg.raiders; i++) add('tide raider', 'raider', ports[i % ports.length]);
    for (let i = 0; i < cfg.skiffs; i++) add('tide skiff', 'skiff', ports[(cfg.raiders + i) % ports.length]);
  },
  // Your ships and boats on open water.
  tideFoes() {
    return this.units.filter(x => x.mine && !x.gone && !x.sunk && !x.ghost && !x.away && HULL[x.type] && !this.home(x.pos) && this.isWater(x.pos));
  },
  tideWatch(u) {
    const house = this.houseById('tide');
    if (!house || !house.on) { u.gone = true; return; }
    const raider = u.type === 'tide raider';
    if (this.turn % 3 === 0 && u.hull < MAX[u.type]) u.hull++;
    if (u.hull <= 2) { u.goal = 'limping home'; this.tideStep(u, p => this.distance(p, u.berth) <= 1); return; }
    const foes = this.nearest(u, this.tideFoes().filter(f => this.distance(u.berth, f.pos) <= BLOCKADE.reach && !(raider && f.pass > this.turn)));
    for (const foe of foes) {
      const close = p => this.distance(p, foe.pos) <= 1;
      if (!close(u.pos)) this.tideStep(u, close);
      if (!close(u.pos)) { u.goal = `after your ${foe.type}`; return; }
      if (raider) {
        foe.halt = BLOCKADE.halt;
        foe.pass = this.turn + BLOCKADE.immune;
        u.goal = `stopping your ${foe.type}`;
        if (this.note && this.turn % 2 === 0) this.note(`Tidewater raiders have stopped your ${foe.type} for ${BLOCKADE.halt} turns.`);
      } else {
        u.goal = `harassing your ${foe.type}`;
        if (Math.random() < BLOCKADE.hit) this.wound(foe, u);
      }
      return;
    }
    // Quiet: lie off the harbour.
    u.goal = 'on watch';
    if (this.distance(u.pos, u.berth) > BLOCKADE.patrol) { this.tideStep(u, p => this.distance(p, u.berth) <= 1); return; }
    const open = this.water(u.pos).filter(p => this.distance(p, u.berth) <= BLOCKADE.patrol);
    if (open.length && Math.random() < .4) this.move(u, this.pick(open));
  },
  // Tidewater does not sell its catch back to a cavern: an escort it beats is pressed into its own service as a skiff.
  turncoat(ship, raider) {
    const house = this.houseById(raider.house);
    const skiffs = this.units.filter(u => u.type === 'tide skiff' && !u.gone).length;
    if (!house || !house.on || skiffs >= BLOCKADE.maxSkiffs) { this.sink(ship); return; }
    this.note(`Tidewater's ${raider.name.replace(/[()]/g, '')} has taken the ${ship.type} ${ship.name}: it now sails as a Tidewater skiff.`);
    delete ship.charge;
    Object.assign(ship, { type: 'tide skiff', rival: true, house: raider.house, name: '(Tidewater skiff)', hold: {}, berth: raider.berth, hull: MAX['tide skiff'],
      path: [], away: 0, task: null, sunk: 0, goal: 'on watch' });
    raider.goal = 'took an escort for Tidewater';
  },
  tideStep(u, goal) {
    const route = this.path(u.pos, goal, p => this.water(p));
    for (let i = 0; i < BLOCKADE.speed + (u.type === 'tide skiff' ? 2 : 0) && i < route.length; i++) this.move(u, route[i]);
  },
});
