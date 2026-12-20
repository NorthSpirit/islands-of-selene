// The rival houses. Each has its own theme, its own standing in the towns and its own way of playing.
// Ember House is a bandit house; Tidewater lives by the sea; Fairhand trades fairly and is loved for it;
// Greywall Keep keeps to itself: its town is closed to everyone else, and its guards drive strangers away.
const HOUSES = {
  ember: { key: 'rival', name: 'Ember House', short: 'Ember', colour: '#f08a24', blurb: 'bandits',
    wagons: 2, boats: 1, wagonMax: 3, boatMax: 2, goods: ['food', 'wood', 'ore'], scale: .8, focus: 4 },
  tide: { key: 'tide', name: 'Tidewater House', short: 'Tidewater', colour: '#2e86de', blurb: 'the sea',
    wagons: 1, boats: 3, wagonMax: 2, boatMax: 5, goods: ['fish', 'oil', 'food'], scale: .45, fast: 1, focus: 3, coastal: true, raiders: 2, skiffs: 1 },
  fair: { key: 'fair', name: 'Fairhand House', short: 'Fairhand', colour: '#d4a017', blurb: 'fair trade',
    wagons: 3, boats: 0, wagonMax: 5, boatMax: 0, goods: ['food', 'wood', 'wool'], scale: .45, focus: 3, fair: true, gatherers: true },
  keep: { key: 'keep', name: 'Greywall Keep', short: 'Greywall', colour: '#8e1b3a', blurb: 'a closed fortress',
    wagons: 1, boats: 0, wagonMax: 1, boatMax: 0, goods: ['food', 'wood', 'ore'], scale: 0, closed: true, guards: 4, cutters: 2 },
};
const FAIR = { cost: 15, food: 6, reach: 45, poor: 70 };   // Fairhand's relief: silver spent, food sent, and how far it will send it.
const HOUSE_IDS = Object.keys(HOUSES);
const rgbOf = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

Object.assign(World.prototype, {
  houseOf(u) {
    return (this.houses || []).find(h => h.id === (u.house || 'ember'));
  },
  houseById(id) {
    return (this.houses || []).find(h => h.id === id);
  },
  houseByKey(key) {
    return (this.houses || []).find(h => HOUSES[h.id].key === key);
  },
  // The houses that compete for standing in the towns (the keep stands apart).
  liveHouses() {
    return (this.houses || []).filter(h => h.on && !HOUSES[h.id].closed);
  },
  partyKeys() {
    return ['you', ...this.liveHouses().map(h => HOUSES[h.id].key)];
  },
  partyName(key) {
    return key === 'you' ? 'You' : (HOUSES[(this.houseByKey(key) || {}).id] || { name: 'The rival' }).name;
  },
  houseColour(u) {
    const h = this.houseOf(u);
    return h ? HOUSES[h.id].colour : '#f08a24';
  },
  // The town that a closed house holds.
  closedTown(t) {
    const r = this.townRep && this.townRep.get(t.at.join(','));
    return !!(r && r.closed);
  },
  // Turn a house off or on, in the middle of a game if need be.
  setHouseOn(id, on) {
    const h = this.houseById(id);
    if (!h || !!h.on === !!on) return;
    h.on = !!on;
    if (!on) {
      for (const u of this.units) if (u.house === id) u.gone = true;
      if (id === 'ember') {
        for (const u of this.units) if (u.type === 'bandit' && u.gang === RIVAL) u.gone = true;
        this.hideouts = this.hideouts.filter(d => d.gang !== RIVAL);
        this.regroup = this.regroup.filter(r => r.gang !== RIVAL);
      }
    } else {
      this.houseStart(h);
      if (id === 'ember' && !this.hideouts.some(d => d.gang === RIVAL)) this.found(RIVAL);
    }
    if (this.rep) this.refreshRep();
  },
});
