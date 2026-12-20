// Names and experience. Everyone gets a name, and everyone who works for a living gets better at it:
// wagons and boats by hauling, whalers by whaling, soldiers by fighting, and so on.
const FIRST = ['Alder', 'Bram', 'Cass', 'Dorn', 'Edda', 'Fenn', 'Gwen', 'Hob', 'Ines', 'Jory', 'Kit', 'Lena', 'Mabs', 'Nell', 'Orrin', 'Pell', 'Quill', 'Rue', 'Sven', 'Tilda', 'Ulla', 'Vance', 'Wren', 'Yara', 'Zeb',
  'Aldous', 'Birgit', 'Corin', 'Dessa', 'Elric', 'Freya', 'Garrick', 'Hilde', 'Ivo', 'Joss', 'Kari', 'Lorcan', 'Maren', 'Nils', 'Odette', 'Piers', 'Rhosyn', 'Sigrun', 'Tobin', 'Una', 'Valen', 'Wilf', 'Ysolde', 'Anselm', 'Bryn',
  'Cob', 'Dag', 'Edmund', 'Fern', 'Greta', 'Harl', 'Isolde', 'Jasper', 'Kerr', 'Lysa', 'Marek', 'Neve', 'Osric', 'Perrin', 'Ragna', 'Silas', 'Thea', 'Ulf', 'Vera', 'Willa', 'Yorick', 'Aveline', 'Brandt', 'Calla', 'Dunstan'];
const LAST = ['Ashby', 'Barrow', 'Brook', 'Cobb', 'Dunmore', 'Eddy', 'Fairweather', 'Gale', 'Harrow', 'Ironside', 'Kettle', 'Lark', 'Marsh', 'Nettle', 'Oakes', 'Penny', 'Quarry', 'Reed', 'Sallow', 'Thorne', 'Underhill', 'Vane', 'Wick', 'Yarrow',
  'Bellamy', 'Crane', 'Dale', 'Fenwick', 'Greaves', 'Hale', 'Ketch', 'Lowe', 'Mercer', 'Northcott', 'Orchard', 'Pike', 'Rook', 'Stone', 'Tanner', 'Upton', 'Wardle', 'Alcott', 'Bracken', 'Copper', 'Drake', 'Emberly', 'Fisher', 'Gorse',
  'Heron', 'Ingle', 'Jessop', 'Kemp', 'Linden', 'Moss', 'Nightingale', 'Osgood', 'Palmer', 'Rowan', 'Sedge', 'Tolliver', 'Wheeler', 'Wynn'];
const NICK = ['the Fox', 'Knuckles', 'Quick', 'Grim', 'Nimble', 'the Crow', 'Two-Coats', 'Tally', 'the Weasel', 'Sly', 'Black', 'the Mole', 'Fingers', 'the Adder', 'Lanky', 'the Hare', 'Nine-Lives', 'Short', 'the Magpie', 'Hollow', 'the Jackal',
  'Slate', 'Flint', 'the Gull', 'Scar', 'Ragged', 'Wisp', 'the Rat', 'Dice', 'Hush'];
const SHIP_ADJ = ['Merry', 'Salty', 'Swift', 'Brave', 'Gentle', 'Golden', 'Silver', 'Lucky', 'Patient', 'Steady', 'Bright', 'Honest', 'Gallant', 'Sturdy', 'Fair', 'Proud', 'Hopeful', 'Jolly', 'Tidy', 'Faithful'];
const SHIP_NOUN = ['Gull', 'Maiden', 'Heron', 'Anchor', 'Lantern', 'Swallow', 'Otter', 'Compass', 'Pearl', 'Willow', 'Barley', 'Kestrel', 'Margaret', 'Tern', 'Harvest', 'Dolphin', 'Sparrow', 'Thistle', 'Mariner', 'Wren'];
const GRAND = ['Grand', 'Stately', 'Royal', 'Noble', 'Mighty', 'Sovereign', 'Imperial', 'Great'];
const GRAND_NOUN = ['Albatross', 'Crown', 'Fortune', 'Bounty', 'Venture', 'Concord', 'Meridian', 'Providence', 'Heritage', 'Endeavour'];
const DARK_ADJ = ['Black', 'Crimson', 'Grim', 'Wicked', 'Dread', 'Pale', 'Ragged', 'Hollow', 'Bitter', 'Sullen'];
const DARK_NOUN = ['Tide', 'Wolf', 'Widow', 'Fang', 'Raven', 'Cutlass', 'Squall', 'Reaver', 'Gallows', 'Eel'];

const RANKS = ['Novice', 'Capable', 'Seasoned', 'Veteran', 'Master'];
const XP_AT = [0, 14, 40, 90, 180];                   // Experience needed for each level.
const PEOPLE = ['wagon', 'hunter', 'warden', 'hero', 'steward'];
const ROGUES = ['bandit', 'outlaw'];
const GOOD_SHIPS = ['boat', 'fishing boat', 'whaler', 'escort', 'guard ship', 'smuggler'];
const DARK_SHIPS = ['pirate ship', 'raider', 'skiff', 'privateer'];
const TRAINED = new Set([...PEOPLE, ...ROGUES, ...GOOD_SHIPS, ...DARK_SHIPS, 'great ship']);

Object.assign(World.prototype, {
  // Everyone has a name: kept if they already have a proper one, otherwise drawn from the lists.
  called(u) {
    if (u.called || !TRAINED.has(u.type)) return u.called;
    if (u.name && !u.name.startsWith('(') && !u.name.startsWith('of ')) return (u.called = u.name);
    const taken = new Set(this.units.map(o => o.called));
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const draw = () => {
      if (ROGUES.includes(u.type)) return `${pick(FIRST)} ${pick(NICK)}`;
      if (PEOPLE.includes(u.type)) return `${pick(FIRST)} ${pick(LAST)}`;
      if (DARK_SHIPS.includes(u.type)) return `${pick(DARK_ADJ)} ${pick(DARK_NOUN)}`;
      if (u.type === 'great ship') return `${pick(GRAND)} ${pick(GRAND_NOUN)}`;
      return `${pick(SHIP_ADJ)} ${pick(SHIP_NOUN)}`;
    };
    let name = draw();
    for (let i = 0; i < 30 && taken.has(name); i++) name = draw();
    return (u.called = name);
  },
  skill(u) {
    if (!u || !TRAINED.has(u.type)) return 1;
    const xp = u.xp || 0;
    let level = 1;
    XP_AT.forEach((need, i) => { if (xp >= need) level = i + 1; });
    // The hero's health grows with his level.
    if (u.type === 'hero') MAX.hero = LIFE.hero + HERO_FIGHT.healthPerLevel[level - 1];
    return level;
  },
  rank(u) {
    return RANKS[this.skill(u) - 1];
  },
  // Progress to the next level, for the information panel.
  xpReport(u) {
    if (!TRAINED.has(u.type)) return null;
    const level = this.skill(u), xp = u.xp || 0;
    return { level, rank: RANKS[level - 1], xp: Math.floor(xp), floor: XP_AT[level - 1], next: XP_AT[level] ?? null };
  },
  train(u, n) {
    if (!u || !n || u.gone || !TRAINED.has(u.type)) return;
    const before = this.skill(u), healthBefore = MAX.hero;
    if (u.mine && this.has('yard')) n *= 1.5;
    u.xp = (u.xp || 0) + n;
    const after = this.skill(u);
    if (u.type === 'hero' && MAX.hero > healthBefore && !u.sunk) u.hull += MAX.hero - healthBefore;
    if (after > before) {
      u.goal = `has become ${RANKS[after - 1].toLowerCase()}`;
      if (u.mine && this.note) this.note(`${this.called(u)}, your ${u.type}, is now ${RANKS[after - 1]} (level ${after}).`);
    }
  },
  // What a level is worth.
  glance(u) {
    return .05 * (this.skill(u) - 1);              // The chance to shrug off a blow.
  },
  loadBonus(u) {
    return Math.floor((this.skill(u) - 1) / 2);    // Extra goods carried.
  },
  speedBonus(u) {
    return this.skill(u) >= 4 ? 1 : 0;             // A hex further each turn.
  },
  toilBonus(u) {
    return Math.floor((this.skill(u) - 1) / 2);    // Turns saved on a job, for stewards.
  },
});

(() => {
  const wound = World.prototype.wound, strike = World.prototype.strike, battle = World.prototype.battle, raid = World.prototype.raid;
  const hurtAnimal = World.prototype.hurtAnimal, pace = World.prototype.pace, loadOf = World.prototype.loadOf;
  const fish = World.prototype.fish, hunt = World.prototype.hunt, mark = World.prototype.mark, step = World.prototype.step;
  const held = u => Object.values(u.hold || {}).reduce((a, b) => a + b, 0);
  Object.assign(World.prototype, {
    // Someone is wounded: veterans sometimes shrug it off, and whoever struck learns from it.
    wound(victim, attacker) {
      if (Math.random() < this.glance(victim)) return;
      wound.call(this, victim, attacker);
      if (attacker) this.train(attacker, victim.hull <= 0 ? 3 : .5);
    },
    strike(victim, attacker) {
      const before = victim.hull;
      strike.call(this, victim, attacker);
      if (victim.hull === before && !victim.gone && Math.random() < .04 * (this.skill(attacker) - 1)) this.wound(victim, attacker);
    },
    battle(guard, pirate) {
      const mine = guard.hull, theirs = pirate.hull;
      if (Math.random() < .05 * (this.skill(guard) - 1)) pirate.hull -= 1; // A practised gun crew.
      battle.call(this, guard, pirate);
      if (guard.hull < mine && guard.hull > 0 && Math.random() < this.glance(guard)) guard.hull = mine;
      this.train(guard, pirate.sunk || pirate.gone ? 3 : .5);
      if (guard.hull < mine) this.train(pirate, .5);
    },
    raid(pirate, ship) {
      const before = ship.hull;
      raid.call(this, pirate, ship);
      if (ship.hull < before && ship.hull > 0 && Math.random() < this.glance(ship)) { ship.hull = before; ship.slow = Math.max(0, (ship.slow || 0) - 1); }
      this.train(pirate, ship.sunk ? 3 : 1);
    },
    hurtAnimal(animal, n) {
      const by = this.actor, bonus = by && (by.type === 'hunter' || by.type === 'whaler') && this.skill(by) >= 3 ? 1 : 0;
      const killed = hurtAnimal.call(this, animal, n + bonus);
      if (by) this.train(by, killed ? (animal.type === 'whale' ? 3 : 1.5) : .25);
      return killed;
    },
    pace(u, speed) {
      return pace.call(this, u, speed) + this.speedBonus(u);
    },
    loadOf(u) {
      return loadOf.call(this, u) + this.loadBonus(u);
    },
    fish(u) {
      const out = u.task === 'out';
      fish.call(this, u);
      if (out && u.task === 'home' && u.hold.fish === 6) u.hold.fish += this.loadBonus(u); // A practised net holds more.
    },
    hunt(u) {
      const rest = u.rest;
      hunt.call(this, u);
      if (u.rest === 4 && rest !== 4 && this.skill(u) >= 4) u.rest = 3;
    },
    // Each unit's turn is bracketed by mark(): what it carried before and after tells whether it made a delivery.
    mark(next) {
      const was = this.actor;
      if (was && !was.gone && !was.sunk && !was.captor && this.heldBefore != null) {
        const delta = this.heldBefore - held(was);
        if (delta > 0) this.train(was, delta >= 8 ? 2 : 1);
      }
      this.actor = next || null;
      this.heldBefore = next ? held(next) : null;
      if (next) this.called(next);
      mark.call(this, next);
    },
  });
})();
