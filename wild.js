// Wildlife that comes and goes: animals breed when there is room, die off, and wander in from beyond the map.
// Each kind drifts between a floor and a ceiling instead of staying at a fixed number.
const WILD = {
  deer: { min: 11, max: 38, fits: (w, p) => w.isOpen(p) },
  wolf: { min: 3, max: 10, fits: (w, p) => w.isOpen(p) && w.terrain(p) === 'forest' },
  goat: { min: 6, max: 17, fits: (w, p) => w.terrain(p) === 'mountain' },
  whale: { min: 4, max: 12, fits: (w, p) => w.terrain(p) === 'deep', sea: true },
  dolphin: { min: 7, max: 19, fits: (w, p) => w.terrain(p) === 'shallow', sea: true },
  gulls: { min: 11, max: 30, fits: (w, p) => w.terrain(p) === 'shallow' },
  songbirds: { min: 8, max: 27, fits: (w, p) => ['grass', 'forest'].includes(w.terrain(p)) },
};
const WILD_EVERY = 3;   // Turns between births and deaths being decided.

(() => {
  const eventTick = World.prototype.eventTick;
  Object.assign(World.prototype, {
    eventTick() {
      if (this.turn % WILD_EVERY === 0) this.wildTick();
      eventTick.call(this);
    },
    wildTick() {
      const count = type => this.units.filter(u => u.type === type && !u.gone).length;
      for (const [type, spec] of Object.entries(WILD)) {
        const n = count(type), room = 1 - n / spec.max;
        let birth = .45 * room;
        let death = .25 * (n / spec.max);
        if (type === 'wolf') { // Wolves follow the deer.
          const deer = count('deer');
          birth = deer >= 14 ? birth : 0;
          death = deer < 9 ? death + .25 : death;
        }
        if (type === 'deer') birth *= 1 - Math.min(.5, count('wolf') / 14); // Fewer fawns where wolves are many.
        if (type === 'whale' || type === 'dolphin') birth *= this.season().name === 'Winter' ? .5 : 1.3; // Pods pass in the warm months.
        if (n < spec.max && Math.random() < birth) this.born(type, spec);
        if (n > spec.min && Math.random() < death) this.dies(type);
      }
    },
    born(type, spec) {
      let at = null;
      if (spec.sea) { // Arrives from over the edge of the map.
        const edge = this.map.cells.filter(c => (c.col === 0 || c.row === 0 || c.col === this.map.width - 1 || c.row === this.map.height - 1)
          && spec.fits(this, [c.col, c.row]));
        if (edge.length) { const c = this.pick(edge); at = [c.col, c.row]; }
      }
      if (!at) { // Born beside a living adult, where there is room.
        const parents = this.units.filter(u => u.type === type && !u.ghost && !u.gone);
        const home = parents.length ? this.pick(parents).pos : null;
        const spots = home ? [home, ...this.neighbours(home)].filter(p => spec.fits(this, p)) : [];
        if (!spots.length) return;
        at = this.pick(spots);
      }
      this.add(type, at);
      const baby = this.units[this.units.length - 1];
      baby.hull = MAX[type] || 1;
      baby.born = this.turn;
    },
    // The one that goes is a ghost if there is one, so hunting thins the herds for good now.
    dies(type) {
      const all = this.units.filter(u => u.type === type && !u.gone);
      const ghosts = all.filter(u => u.ghost);
      const old = (ghosts.length ? ghosts : all)[Math.floor(Math.random() * (ghosts.length || all.length))];
      if (old) old.gone = true;
    },
  });
})();
