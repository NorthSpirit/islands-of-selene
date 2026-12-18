// Town events: a shock that lasts a while, so the best place to sell keeps changing.
// Towns short of something send for it, and you get paid more for supplying it.
const EVENTS = {
  famine: { label: 'Famine', mark: '\u26A0', towns: [VILLAGE, TOWN], note: 'The harvest failed: food and fish are scarce, and fetch double.',
    wants: { food: 12, fish: 8 }, price: { food: 2, fish: 2 }, silver: 20 },
  festival: { label: 'Festival', mark: '\u266A', towns: [VILLAGE, TOWN, CITY], note: 'Crowds want cloth and luxuries, and pay half again.',
    wants: { cloth: 6, wine: 5, spice: 5, glass: 5, oil: 3 }, price: { cloth: 1.5, wine: 1.5, spice: 1.5, glass: 1.5, oil: 1.5 }, silver: 30 },
  harvest: { label: 'Bumper harvest', mark: '\u2600', towns: [VILLAGE, TOWN], note: 'Food to spare, so a good place to buy it.' },
  raid: { label: 'Under raid', mark: '\u2694', manual: true, note: 'Bandits are plundering the stores. Wardens must drive them off.' },
  collapse: { label: 'Mine collapse', mark: '\u2692', towns: [TOWN], note: 'The workshops are short of tools and ore, and pay half again.',
    wants: { tools: 8, ore: 6 }, price: { tools: 1.5, ore: 1.5 }, silver: 20 },
};
const EVENT_EVERY = 4;  // Turns between chances of a new event.
const EVENT_CHANCE = .35;
const EVENT_MAX = 3;    // At once, anywhere.
const SONG = { reach: 3, chance: .015, cap: 3 }; // Per bird in earshot of a town, each round, up to three.

Object.assign(World.prototype, {
  // Songbirds near a town (as the turn ends) make good news a little likelier there.
  songs(town) {
    const birds = this.alive('songbirds');
    return birds.filter(b => town.hexes.some(h => this.distance(b.pos, h) <= SONG.reach)).length;
  },
  begin(kind, town, song) {
    const spec = EVENTS[kind], store = this.economy.at(town.at);
    this.events.push({ town, kind, song, until: this.turn + 16 + Math.floor(Math.random() * 9) });
    store.silver = (store.silver || 0) + (spec.silver || 0); // So the town can pay for what it is short of.
    if (kind === 'famine') for (const good of ['food', 'fish']) store[good] = Math.floor((store[good] || 0) / 2);
    if (kind === 'harvest') store.food = Math.min(30, (store.food || 0) + 16);
  },
  eventTick() {
    this.events = (this.events || []).filter(e => e.until > this.turn);
    if (this.turn % EVENT_EVERY) return;
    for (const t of this.towns) {
      const n = this.songs(t);
      if (!n || this.eventAt(t) || this.events.length >= EVENT_MAX + 1 || Math.random() > SONG.chance * Math.min(n, SONG.cap)) continue;
      const happy = ['festival', 'harvest'].filter(k => EVENTS[k].towns.includes(t.size));
      this.begin(this.pick(happy), t, true);
    }
    if (this.events.length >= EVENT_MAX || Math.random() > EVENT_CHANCE) return;
    const kind = this.pick(Object.keys(EVENTS).filter(k => !EVENTS[k].manual));
    const options = this.towns.filter(t => EVENTS[kind].towns.includes(t.size) && !this.eventAt(t));
    if (!options.length) return;
    this.begin(kind, this.pick(options));
  },
  eventAt(town) {
    return (this.events || []).find(e => e.town === town);
  },
  // How many more of a good a town wants because of what is going on there.
  stir(town, good) {
    const e = this.eventAt(town);
    return (e && EVENTS[e.kind].wants?.[good]) || 0;
  },
  // What the player is paid compared with usual, because of what is going on there.
  mood(town, good) {
    const e = this.eventAt(town);
    return (e && EVENTS[e.kind].price?.[good]) || 1;
  },
  eventLines(town) {
    const e = this.eventAt(town), n = this.songs(town);
    return [
      ...(e ? [`${EVENTS[e.kind].label}, ${e.until - this.turn} turns left: ${EVENTS[e.kind].note}${e.song ? ' The songbirds saw it coming.' : ''}`] : []),
      ...(n ? [`Songbirds nearby: ${n}. Good news comes a little more often here.`] : []),
    ];
  },
});
