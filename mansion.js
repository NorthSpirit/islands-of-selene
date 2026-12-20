// The Mansion grows: buildings to buy, and a ledger of where the silver comes and goes.
const BUILD = {
  workshop: { label: 'Workshop', cost: 120, note: 'A third production slot.' },
  warehouse: { label: 'Warehouse', cost: 100, note: 'The store holds twice as much, and wagons and boats carry half as much again.' },
  dock: { label: 'Dock', cost: 90, note: 'Your ships and smugglers sail 1 faster.' },
  barracks: { label: 'Barracks', cost: 150, note: 'Room for 2 more crew. Wardens can be hired here, and heal 1 a turn here.' },
  barracks2: { label: 'Barracks II', cost: 250, needs: 'barracks', note: 'Room for 1 more crew (9 in all). Wardens heal 2 a turn here.' },
  barracks3: { label: 'Barracks III', cost: 400, needs: 'barracks2', note: 'Room for 1 more crew (10 in all). Wardens heal 3 a turn here.' },
  yard: { label: 'Training yard', cost: 140, note: 'Your crew earns experience half as fast again.' },
  hall: { label: 'Great hall', cost: 220, note: 'Your good deeds are remembered further: the standing you earn is worth 40% more.' },
  strongroom: { label: 'Strongroom', cost: 110, note: 'Thieves who break in get only half as much silver.' },
  watchtower: { label: 'Watchtower', cost: 80, note: 'Shows the bandits and pirates within 10 hexes, with a red ring.' },
};
const SIGHT = 10;      // How far the watchtower sees.
const WINDOW = 50;     // Turns the ledger looks back over.
const KEEP = 400;      // Turns of entries it keeps.

Object.assign(World.prototype, {
  has(key) {
    return !!this.built && this.built.has(key);
  },
  crewCap() {
    return CREW_CAP + (this.has('barracks') ? 2 : 0) + (this.has('barracks2') ? 1 : 0) + (this.has('barracks3') ? 1 : 0);
  },
  // How many a warden heals each turn at the Mansion: one for each level of barracks.
  barracksLevel() {
    return ['barracks', 'barracks2', 'barracks3'].filter(k => this.has(k)).length;
  },
  loadOf(u) {
    return Math.round(HIRE[u.type].load * (this.has('warehouse') ? 1.5 : 1));
  },
  canBuild(key) {
    return !!this.mansion && !this.has(key) && (!BUILD[key].needs || this.has(BUILD[key].needs)) && this.silver() >= BUILD[key].cost;
  },
  build(key) {
    if (!BUILD[key] || !this.canBuild(key)) return;
    this.economy.at(this.mansion).silver -= BUILD[key].cost;
    this.book('building', -BUILD[key].cost);
    this.built = this.built || new Set();
    this.built.add(key);
    if (key === 'workshop') {
      this.slots.push('cloth');
      this.halves.push(0);
    }
  },

  // ---- The ledger ----
  // Anything that changes the purse is booked, with the unit it belongs to if there is one.
  book(kind, n, unit) {
    if (!n || !this.mansion) return;
    this.books = this.books || [];
    this.books.push({ turn: this.turn, kind, n, who: unit && unit.mine || 0 });
    if (unit && unit.mine) unit.net = (unit.net || 0) + n;
    if (this.books.length > 4000) this.books = this.books.filter(b => b.turn > this.turn - KEEP);
  },
  // Called at the start of each unit's turn and once after the last: whatever the purse did since
  // the last call is the last unit's doing.
  mark(next) {
    if (!this.mansion) return;
    const now = this.silver();
    if (this.lastUnit !== undefined && this.lastSilver !== undefined && now !== this.lastSilver) {
      this.book('trade', now - this.lastSilver, this.lastUnit && this.lastUnit.mine ? this.lastUnit : null);
    }
    this.lastUnit = next;
    this.lastSilver = now;
  },
  upkeep() {
    return this.crew().reduce((sum, u) => sum + (HIRE[u.type].upkeep || 0), 0);
  },
  // What the panel shows when the Mansion is selected.
  mansionReport() {
    const books = this.books || [];
    const since = turns => books.filter(b => b.turn > this.turn - turns);
    const sum = (list, pick) => list.filter(pick).reduce((s, b) => s + b.n, 0);
    const recent = since(10), long = since(WINDOW);
    const span = Math.max(1, Math.min(WINDOW, this.turn));
    const kinds = {};
    for (const b of books) kinds[b.kind] = (kinds[b.kind] || 0) + b.n;
    return {
      upgrades: Object.entries(BUILD).map(([key, b]) => ({ key, ...b, built: this.has(key), ok: this.canBuild(key) })),
      ledger: {
        in10: sum(recent, b => b.n > 0), out10: -sum(recent, b => b.n < 0),
        net50: sum(long, () => true), rate: Math.round(sum(long, () => true) * 10 / span * 10) / 10,
        span, upkeep: this.upkeep(),
        stolen: -(kinds.theft || 0), spentCrew: -(kinds.crew || 0), spentBuilding: -(kinds.building || 0), wages: -(kinds.wages || 0),
        crew: this.crew().map(u => ({
          title: `${this.called(u)} (${HIRE[u.type].label.toLowerCase()})`, type: u.type,
          recent: sum(long, b => b.who === u.mine) , total: u.net || 0,
        })),
      },
      works: this.worksReport(),
      rival: this.rivalReport(),
      standing: this.standingReport(),
      sights: this.has('watchtower') ? this.sights().length : null,
    };
  },
  // Bandits and pirates close enough for the watchtower to see.
  sights() {
    if (!this.has('watchtower') || !this.mansion) return [];
    return [...this.alive('bandit'), ...this.alive('pirate ship', 'raider', 'skiff', 'tide raider', 'tide skiff')]
      .filter(u => !u.gone && !u.sunk && !u.away && this.distance(u.pos, this.mansion) <= SIGHT
        && u.pos.join(',') !== (u.berth || []).join(','));
  },
});
