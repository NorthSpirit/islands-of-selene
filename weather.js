// A world that moves: seasons that change what things are worth, and storms that drift across the sea.
const SEASON_TURNS = 12;
const SEASONS = [
  { name: 'Spring', note: 'Seed time: nothing unusual.', price: {} },
  { name: 'Summer', note: 'Wine, spice and glass fetch a seventh more; fish is cheaper.', price: { wine: 1.15, spice: 1.15, glass: 1.15, fish: .9 } },
  { name: 'Autumn', note: 'The harvest is in: food is cheap.', price: { food: .8 } },
  { name: 'Winter', note: 'Food, wood and cloth fetch a quarter more. Storms are common.', price: { food: 1.25, wood: 1.25, cloth: 1.25 } },
];
const STORM = { radius: 1, min: 10, span: 10 };
// Odd-row offset grid, as the map is drawn: the six neighbours of a hex, for any hex, off-map ones included.
const hexStep = ([c, r], d) => {
  const odd = ((r % 2) + 2) % 2;
  const moves = odd ? [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]] : [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
  return [c + moves[d][0], r + moves[d][1]];
};
const hexRing = p => [0, 1, 2, 3, 4, 5].map(d => hexStep(p, d));
const seasonOf = turn => SEASONS[Math.floor((turn - 1) / SEASON_TURNS) % 4];

(() => {
  const eventTickOriginal = World.prototype.eventTick;
  const mood = World.prototype.mood, pace = World.prototype.pace;
  const eventLines = World.prototype.eventLines, goodsAt = World.prototype.goodsAt;
  Object.assign(World.prototype, {
    season() {
      return seasonOf(this.turn);
    },
    mood(town, good) {
      return mood.call(this, town, good) * (this.season().price[good] || 1);
    },
    eventLines(town) {
      const s = this.season();
      return [...eventLines.call(this, town), ...(Object.keys(s.price).length ? [`${s.name}: ${s.note}`] : [])];
    },
    // Every hex a storm covers right now. The centre may be off the map, with only its edge showing.
    stormHexes() {
      const inside = ([c, r]) => c >= 0 && r >= 0 && c < this.map.width && r < this.map.height;
      const seen = new Set(), out = [];
      const add = p => { const k = p.join(','); if (!seen.has(k)) { seen.add(k); if (inside(p) && this.isWater(p)) out.push(p); } };
      for (const s of this.storms || []) {
        const ring = hexRing(s.at);
        add(s.at);
        for (const n of ring) { add(n); for (const m of hexRing(n)) add(m); }
      }
      return out;
    },
    stormAt(p) {
      return this.stormHexes().some(h => h[0] === p[0] && h[1] === p[1]);
    },
    // Storms roll in from beyond one edge of the map, cross it and roll out the other side.
    stormTick() {
      const w = this.map.width, h = this.map.height, out = 3;
      const all = this.storms = (this.storms || []).filter(s =>
        s.at[0] > -out && s.at[1] > -out && s.at[0] < w + out && s.at[1] < h + out);
      for (const s of all) {
        // Wanders a little either side of the way it came in.
        if (Math.random() < .15) s.dir = (s.base + Math.floor(Math.random() * 3) + 5) % 6;
        s.at = hexStep(s.at, s.dir);
      }
      const want = this.season().name === 'Winter' ? 4 : this.season().name === 'Summer' ? 2 : 3;
      if (all.length < want && Math.random() < .25) {
        const side = Math.floor(Math.random() * 4);
        // Each side sends storms inward: west -> east, east -> west, north -> south, south -> north.
        const spec = [
          { at: [-2, Math.floor(Math.random() * h)], dir: 0 },
          { at: [w + 1, Math.floor(Math.random() * h)], dir: 3 },
          { at: [Math.floor(Math.random() * w), -2], dir: Math.random() < .5 ? 4 : 5 },
          { at: [Math.floor(Math.random() * w), h + 1], dir: Math.random() < .5 ? 1 : 2 },
        ][side];
        all.push({ ...spec, base: spec.dir });
      }
    },
    // A ship in a storm sails a hex short.
    pace(u, speed) {
      return Math.max(1, pace.call(this, u, speed) - (HULL[u.type] && this.stormAt(u.pos) && !(u.guided >= this.turn) ? 1 : 0)); // A dolphin at the bow sees a ship through.
    },
    goodsAt(p) {
      const lines = goodsAt.call(this, p);
      return this.stormAt(p) && Array.isArray(lines) ? ['Storm: ships here sail 1 hex short.', ...lines] : lines;
    },
    eventTick() {
      this.stormTick();
      this.eventTickBase();
    },
  });
  World.prototype.eventTickBase = eventTickOriginal;
})();
