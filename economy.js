// Inventories and what happens to goods. Tune the numbers here.
const PRODUCES = { farm: 'food', pasture: 'wool', mine: 'ore', 'lumber mill': 'wood', harbour: 'fish', 'amber pit': 'amber' };
const EXPORTS = ['amber', 'pelts']; // What the Mainland mainly comes for.
const IMPORTS = ['spice', 'wine', 'glass']; // Only the Mainland has these.
// Value of one unit in silver, on the Mainland and between towns.
const PRICE = { amber: 5, oil: 4, pelts: 3, tools: 3, spice: 3, wine: 3, glass: 3, cloth: 2,
  food: 1, fish: 1, wool: 1, ore: 1, wood: 1 };
// Made in towns: what goes in, to get one of the result.
const RECIPES = { cloth: { wool: 2 }, tools: { wood: 1, ore: 1 } };
// How much of each good a town likes to hold, per hex of its size.
const WANTS = { food: 12, fish: 6, wool: 6, wood: 4, ore: 4, cloth: 3, tools: 3, spice: 3, wine: 3, glass: 3, oil: 3, amber: 0, pelts: 0 };

// The player's Mansion has two slots. What one slot makes every 2 turns.
// Imports are left out (only the Mainland has them), and so is silver.
const CRAFT = { food: 2, fish: 2, wool: 2, wood: 2, ore: 2, cloth: 1, tools: 1, pelts: 1, oil: .5, amber: .5 };
// A settlement's size decides its role: 1 a village, 2 a town, 3 the city.
const VILLAGE = 1, TOWN = 2, CITY = 3;
const RAW = ['wool', 'wood', 'ore']; // Only towns have workshops to use these.
const LUXURIES = ['spice', 'wine', 'glass'];
const CITY_PAY = 1.5;    // The city's market pays more than anyone.
const CITY_TAXES = 30;   // Silver from its market every 6 turns.
const wants = (good, size) => {
  if (RAW.includes(good)) return size === TOWN ? WANTS[good] * size : 0;
  if (size === CITY && good === 'amber') return 4 * size;
  if (size === CITY && LUXURIES.includes(good)) return 5 * size;
  return WANTS[good] * size;
};
// Prosperity runs from 0 to 100.
const standing = score => score >= 75 ? 'thriving' : score >= 50 ? 'comfortable' : score >= 25 ? 'getting by' : 'destitute';
class Economy {
  constructor() {
    this.stock = new Map(); // "col,row" -> { good: amount }
    this.hungry = new Set();
    this.prosperity = new Map(); // "col,row" of a town -> score
  }
  score(at) {
    return this.prosperity.get(at.join(',')) ?? 50;
  }
  prosper(at, change) {
    this.prosperity.set(at.join(','), Math.max(0, Math.min(100, this.score(at) + change)));
  }
  at(p) {
    const key = p.join(',');
    if (!this.stock.has(key)) this.stock.set(key, {});
    return this.stock.get(key);
  }
  // Move up to n of a good between two inventories. Returns how much moved.
  move(from, to, good, n) {
    const amount = Math.max(0, Math.min(n, from[good] || 0));
    if (amount) {
      from[good] -= amount;
      to[good] = (to[good] || 0) + amount;
    }
    return amount;
  }
  // The buyer pays what it can. Goods still arrive if it is broke.
  pay(buyer, seller, good, amount, rate = 1) {
    if (buyer !== seller) this.move(buyer, seller, 'silver', Math.round(amount * PRICE[good] * rate));
  }
  use(store, good, n) {
    return this.move(store, {}, good, n);
  }
  // towns: [{ at, size }], producers: [{ at, good }]
  tick(turn, towns, producers) {
    if (turn % 2) return;
    for (const { at, good, amount = 1 } of producers) {
      const store = this.at(at);
      if (good !== 'fish') store[good] = Math.min(20, (store[good] || 0) + amount);
    }
    for (const { at, size } of towns) {
      const store = this.at(at);
      // People eat: farm food first, then fish.
      const eaten = this.use(store, 'food', size);
      const fed = eaten + this.use(store, 'fish', size - eaten) === size;
      this.hungry[fed ? 'delete' : 'add'](at.join(','));
      // Hunger bites much faster than plenty builds up.
      if (!fed) this.prosper(at, -5);
      else if (this.score(at) < 50) this.prosper(at, 1);
      // Town workshops turn raw goods into cloth and tools, for everyone.
      // The destitute have no strength left for them.
      for (const [result, needs] of size !== TOWN || this.score(at) < 25 ? [] : Object.entries(RECIPES)) {
        for (let i = 0; i < size * 2 && (store[result] || 0) < wants(result, size) + 16; i++) {
          if (!Object.entries(needs).every(([good, n]) => (store[good] || 0) >= n)) break;
          for (const [good, n] of Object.entries(needs)) this.use(store, good, n);
          store[result] = (store[result] || 0) + 1;
        }
      }
      // Everyday wear, and the pleasures of imports.
      if (turn % 6 === 0) {
        if (size === CITY) store.silver = (store.silver || 0) + CITY_TAXES;
        const comforts = ['cloth', 'tools', 'oil', ...IMPORTS, ...(size === CITY ? ['amber'] : [])];
        const enjoyed = comforts.filter(good => this.use(store, good, size) > 0).length;
        // Three kinds of comfort or more make a town flourish. Going without
        // wears it down, though only hunger can make it destitute.
        if (enjoyed >= 3) this.prosper(at, (enjoyed - 2) * 2);
        else if (this.score(at) > 40) this.prosper(at, -2);
      }
    }
  }
}

const listGoods = store => Object.entries(store || {})
  .filter(([, n]) => n > 0)
  .map(([good, n]) => `${n} ${good}`)
  .join(', ');
