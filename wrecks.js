// Shipwrecks: a ship that goes down may leave wreckage afloat for a while. Reach it with one of your own
// ships in time to save the sailors clinging to it, or to haul in the cargo. Gulls gather over it.
const WRECK = { chance: .4, last: 14, max: 5, reach: 1, gullsNear: 14 };
const CIVIL = ['boat', 'fishing boat', 'whaler', 'great ship', 'guard ship', 'escort'];

(() => {
  const sink = World.prototype.sink, flutter = World.prototype.flutter, goodsAt = World.prototype.goodsAt, eventTick = World.prototype.eventTick;
  Object.assign(World.prototype, {
    sink(ship) {
      const cargo = { ...ship.hold }, pos = ship.pos;
      sink.call(this, ship);
      this.wrecks = this.wrecks || [];
      if (!this.isWater(pos) || this.wrecks.length >= WRECK.max || Math.random() > WRECK.chance) return;
      if (this.wrecks.some(w => this.distance(w.at, pos) < 3)) return;
      const survivors = CIVIL.includes(ship.type) && Math.random() < .5;
      const loot = {};
      if (!survivors) {
        for (const g of Object.keys(cargo)) if (cargo[g] > 0) loot[g] = cargo[g];
        const goods = Object.keys(PRICE);
        for (let i = 0; i < 2; i++) { const g = goods[Math.floor(Math.random() * goods.length)]; loot[g] = (loot[g] || 0) + 3 + Math.floor(Math.random() * 4); }
      }
      this.wrecks.push({ at: pos, type: ship.type, survivors: survivors ? 2 + Math.floor(Math.random() * 4) : 0, loot, until: this.turn + WRECK.last });
    },
    wreckAt(p) {
      return (this.wrecks || []).find(w => w.at[0] === p[0] && w.at[1] === p[1]);
    },
    // Any ship of yours alongside takes what the wreck has to give.
    salvage() {
      this.wrecks = (this.wrecks || []).filter(w => w.until > this.turn);
      for (const w of [...this.wrecks]) {
        const crew = this.units.find(u => (u.mine && HULL[u.type] || (u === this.hero && this.isWater(u.pos))) && !u.sunk && !u.away && this.distance(u.pos, w.at) <= WRECK.reach);
        if (!crew) continue;
        this.wrecks.splice(this.wrecks.indexOf(w), 1);
        const label = `the wreck of ${/^[aeiou]/.test(w.type) ? 'an' : 'a'} ${w.type}`;
        if (w.survivors) {
          // A hero at the oars is a story the towns repeat.
          this.gain('you', crew === this.hero ? 8 : 2, `you pulled ${w.survivors} sailors from ${label}`, w.at);
          this.note(`Saved ${w.survivors} sailors from ${label}: the towns will remember.`);
          crew.goal = `rescued ${w.survivors} sailors`;
        } else {
          const store = this.economy.at(this.mansion), got = [];
          for (const g of Object.keys(w.loot)) { store[g] = (store[g] || 0) + w.loot[g]; got.push(`${w.loot[g]} ${g}`); }
          this.note(`Salvaged ${got.join(', ')} from ${label}.`);
          crew.goal = 'hauling in salvage';
        }
      }
    },
    eventTick() {
      this.salvage();
      eventTick.call(this);
    },
    // Gulls wheel over wreckage from far off.
    flutter(u) {
      const near = u.type === 'gulls' && (this.wrecks || []).map(w => [w, this.distance(u.pos, w.at)]).filter(([, d]) => d <= WRECK.gullsNear).sort((a, b) => a[1] - b[1])[0];
      if (!near) return flutter.call(this, u);
      const [wreck] = near;
      for (let i = 0; i < 3; i++) {
        const open = this.neighbours(u.pos).sort((a, b) => this.distance(a, wreck.at) - this.distance(b, wreck.at));
        const here = this.distance(u.pos, wreck.at);
        this.move(u, here <= 1 ? this.pick(this.neighbours(u.pos).filter(p => this.distance(p, wreck.at) <= 2)) : open[Math.floor(Math.random() * 2)]);
      }
      u.goal = 'wheeling over a wreck';
    },
    goodsAt(p) {
      const lines = goodsAt.call(this, p), w = this.wreckAt(p);
      if (!w || !Array.isArray(lines)) return lines;
      return [`Wreck of ${/^[aeiou]/.test(w.type) ? 'an' : 'a'} ${w.type}, ${w.until - this.turn} turns left. ${w.survivors ? `${w.survivors} sailors cling to the wreckage` : 'Cargo floats among the planks'}: bring one of your ships alongside to ${w.survivors ? 'save them (and win the towns\u2019 thanks)' : 'haul it in'}.`, ...lines];
    },
  });
})();
