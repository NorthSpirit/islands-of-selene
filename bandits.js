// Bandit gangs, their hideouts, and the road wardens who hunt them.
// These are added to World, which units.js defines.
const GANGS = ['Red Foxes', 'Violet Crows', 'Yellow Adders', 'Teal Stoats'];
// The gang that lives to hurt the player: a hideout on the Mansion's own island, a bigger and cheaper band,
// and a purse that fills faster the richer you are. Guards fight it like any other gang.
const RIVAL = 'Ember Jackals';
const RIVAL_BAND = { start: 5, max: 9, price: 14, rise: 5, wait: 6 };
const HOUND = { reach: 20, den: [3, 7], loot: 8, cool: 14, ward: 6, size: 4 };

// Recruiting. Three brakes stop a gang snowballing: a size limit, a price that
// rises with every member, and upkeep that makes hungry hangers-on leave.
const BAND = {
  start: 3, max: 6,
  price: 20, rise: 10, // Loot, in silver's worth: 20 for the 4th, 30 for the 5th...
  wait: 8,             // Turns between recruits.
  every: 10, upkeep: 4, // Every 10 turns, each member above three costs this.
};
// Guards against bandits. Alone, a warden beats a bandit about 7 times in 10.
// Side by side they cover each other, so 2 wardens are a match for 3 bandits.
const FIGHT = { hit: .6, covered: .3 };
// A gang that is strong, and has no warden near a town, takes what it likes from it.
const RAID = { size: 3, ward: 4, reach: 16, window: 3, cool: 8, room: 5, harm: 3 };
const WARDENS = 9; // Four pairs and one who walks alone.
const worth = store => Object.entries(store)
  .reduce((sum, [good, n]) => sum + n * (good === 'silver' ? 1 : PRICE[good] || 0), 0);

Object.assign(World.prototype, {
  members(gang) {
    return this.units.filter(u => u.type === 'bandit' && u.gang === gang && !u.gone);
  },
  band(gang) {
    return gang === RIVAL ? { ...BAND, ...RIVAL_BAND } : BAND;
  },
  recruitPrice(size, gang) {
    const b = this.band(gang);
    return b.price + b.rise * Math.max(0, size - b.start);
  },
  // Take goods from a stash until the bill is covered.
  spend(store, bill) {
    for (const good of Object.keys(store)) {
      const value = good === 'silver' ? 1 : PRICE[good] || 0;
      if (!value || bill <= 0) continue;
      const n = Math.min(store[good], Math.ceil(bill / value));
      store[good] -= n;
      bill -= n * value;
    }
  },
  enlist(gang, at) {
    const taken = new Set(this.members(gang).map(b => b.slot));
    let slot = 0;
    while (taken.has(slot)) slot++;
    this.units.push({ type: 'bandit', gang, name: `of the ${gang}`, slot, hold: {}, pos: at, trail: [at], path: [], hull: LIFE.bandit });
  },
  gangBusiness() {
    for (const den of this.hideouts) {
      const stash = this.economy.at(den.at);
      const size = this.members(den.gang).length;
      if (den.wait > 0) den.wait--;
      if (den.cool > 0) den.cool--;
      const band = this.band(den.gang);
      if (den.gang === RIVAL && this.turn % BAND.every === 0) {
        // Ember House pays them to make trouble for you, and pays more the richer you get, if it can afford it.
        const house = this.economy.at(this.rivalHouse || this.mansion);
        const pay = Math.min(Math.max(0, house.silver || 0), Math.round((6 + Math.min(14, Math.floor(this.silver() / 40))) * this.repMult('rival') * Math.min(2.5, 1 + (house.silver || 0) / 200)));
        house.silver = (house.silver || 0) - pay;
        stash.silver = (stash.silver || 0) + pay;
      }
      if (this.turn % BAND.every === 0 && size > band.start) {
        const bill = BAND.upkeep * (size - band.start);
        if (worth(stash) >= bill) this.spend(stash, bill);
        else {
          // Can't feed them all: one walks away.
          const leaver = this.members(den.gang).pop();
          for (const good of Object.keys(leaver.hold)) this.economy.move(leaver.hold, stash, good, leaver.hold[good]);
          leaver.gone = true;
          continue;
        }
      }
      const price = this.recruitPrice(size, den.gang);
      if (size < band.max && !den.wait && worth(stash) >= price) {
        this.spend(stash, price);
        this.enlist(den.gang, den.at);
        den.wait = band.wait;
      }
    }
  },
  // What the panel says about a hideout.
  denReport(p) {
    const den = this.hideoutAt(p);
    const size = this.members(den.gang).length;
    const stash = this.economy.at(p);
    return [
      ...(den.gang === RIVAL ? ['Paid by Ember House to make trouble for you: your wagons, your steward, your works and the Mansion.'] : []),
      `Gang: ${size} of at most ${this.band(den.gang).max}`,
      `Stash: ${listGoods(stash) || 'empty'} (worth ${worth(stash)} silver)`,
      ...(size < this.band(den.gang).max ? [`Next recruit costs ${this.recruitPrice(size, den.gang)}`] : []),
    ];
  },

  setUpBandits() {
    this.hideouts = [];
    this.regroup = []; // Cleared gangs waiting to come back.
    if (this.mansion) this.found(RIVAL); // First, so the others keep clear of the one place it can go.
    for (const gang of GANGS) this.found(gang);
    // Wardens walk in pairs, each pair based at a different town.
    for (let i = 0; i < WARDENS; i++) {
      const pair = Math.floor(i / 2);
      const town = this.towns[[0, 2, 4, 6, 5][pair] ?? 1] || this.towns[1];
      if (!town) continue;
      this.units.push({ type: 'warden', pair, follows: i % 2 === 1, hold: {}, pos: town.door, berth: town.door,
        trail: [town.door], path: [], hull: LIFE.warden });
    }
  },

  partner(u) {
    return this.units.find(o => o !== u && o.type === 'warden' && o.pair === u.pair && !o.sunk);
  },
  // A blow between a warden and a bandit can miss.
  strike(victim, attacker) {
    const covered = victim.type !== 'bandit' && this.alive('warden', 'hero')
      .some(w => w !== victim && !w.sunk && this.distance(w.pos, victim.pos) <= 1);
    if (Math.random() < (covered ? FIGHT.covered : FIGHT.hit)) this.wound(victim, attacker);
  },

  // A new hideout in a forest near a road. After a wipe-out, near the old one.
  found(gang, near) {
    const rival = gang === RIVAL;
    const roads = [...this.roads.keys()].map(k => k.split(',').map(Number));
    const spots = this.map.cells.map(c => [c.col, c.row]).filter(p =>
      this.terrain(p) === 'forest' && !this.cell(p).structure && !this.roads.has(p.join(',')) &&
      !this.wet(p) &&
      roads.some(r => this.distance(p, r) <= 3) &&
      this.towns.every(t => t.hexes.every(h => this.distance(p, h) >= 3)) &&
      (!this.mansion || (rival && this.rivalHouse ? this.distance(p, this.rivalHouse) >= HOUND.den[0] && this.distance(p, this.rivalHouse) <= HOUND.den[1] + (near ? 4 : 0)
        && this.distance(p, this.mansion) >= 6 && this.islandOf(p) === this.islandOf(this.rivalHouse)
        : this.distance(p, this.mansion) >= 4)) && // Not on the player's doorstep.
      this.hideouts.every(h => this.distance(p, h.at) >= 8) &&
      (!near || (this.distance(p, near) >= 3 && this.distance(p, near) <= 10)));
    if (!spots.length) return false;
    const at = this.pick(spots);
    this.hideouts.push({ gang, at });
    for (let i = 0; i < this.band(gang).start; i++) this.enlist(gang, at);
    return true;
  },

  hideoutOf(gang) {
    return this.hideouts.find(h => h.gang === gang);
  },
  hideoutAt(p) {
    return this.hideouts.find(h => h.at.join(',') === p.join(','));
  },

  // Walk up to n hexes towards the goal. A river stops the walk.
  march(u, goal, n) {
    const route = this.walk(u.pos, goal);
    for (let i = 0; i < n && i < route.length && !u.ford; i++) this.move(u, route[i]);
  },
  nearest(u, others) {
    return [...others].sort((a, b) => this.distance(u.pos, a.pos) - this.distance(u.pos, b.pos));
  },

  bandit(u) {
    const den = this.hideoutOf(u.gang).at;
    const loot = Object.values(u.hold).some(n => n > 0);
    const atDen = u.pos.join(',') === den.join(',');
    // Rival gangs fight on sight, and a warden within reach gets the same.
    const [rival] = this.nearest(u, this.alive('bandit').filter(b =>
      b.gang !== u.gang && !b.gone && this.distance(u.pos, b.pos) <= 4));
    const warden = this.alive('warden', 'hero').find(w => !w.sunk && !this.home(w.pos) && this.distance(u.pos, w.pos) <= 1);
    if (warden) {
      u.goal = 'fighting off a warden';
      this.strike(warden, u);
      return;
    }
    if (rival) {
      if (this.distance(u.pos, rival.pos) > 1) this.march(u, p => this.distance(p, rival.pos) <= 1, 2);
      u.goal = `brawling with the ${rival.gang}`;
      if (this.distance(u.pos, rival.pos) <= 1) this.wound(rival, u);
      return;
    }
    // The Jackals care about one thing.
    if (u.gang === RIVAL && !(u.hull <= 1) && !Object.values(u.hold).some(n => n > 0) && this.hound(u, den)) return;
    // On its last legs, a bandit limps to a spring if one is close.
    if (u.hull <= 1) {
      const spring = this.springs.some(s => this.distance(u.pos, s) <= 10);
      if (this.bySpring(u.pos) || (spring && this.walk(u.pos, p => this.bySpring(p)).length)) {
        if (!this.bySpring(u.pos)) this.march(u, p => this.bySpring(p), 2);
        u.goal = this.bySpring(u.pos) ? 'healing at a spring' : 'limping to a spring';
        return;
      }
    }
    if (loot) {
      this.march(u, p => p.join(',') === den.join(','), 2);
      u.goal = 'sneaking the loot home';
      if (u.pos.join(',') === den.join(',')) {
        for (const good of Object.keys(u.hold)) this.economy.move(u.hold, this.economy.at(den), good, u.hold[good]);
      }
      return;
    }
    // Wagons in town are safe, and bandits don't stray far from the den.
    // Hunters are fair game when they carry the spoils of a hunt.
    const marks = this.nearest(u, this.alive('wagon', 'hunter').filter(w =>
      !w.sunk && !this.home(w.pos) && this.distance(den, w.pos) <= 8 && !(u.gang === RIVAL && w.rival) &&
      (w.type === 'wagon' || Object.values(w.hold).some(n => n > 0))));
    for (const mark of marks) {
      const close = p => this.distance(p, mark.pos) <= 1;
      if (!close(u.pos) && !this.walk(u.pos, close).length) continue;
      if (!close(u.pos)) this.march(u, close, 2);
      u.goal = `stalking a ${mark.type}`;
      if (close(u.pos)) mark.type === 'hunter' ? this.ambush(u, mark) : this.rob(u, mark);
      return;
    }
    // A strong gang takes what it wants from a town that no warden is watching.
    const town = this.raidTarget(u);
    if (town) {
      const at = p => p.join(',') === town.door.join(',');
      if (!at(u.pos)) {
        this.march(u, at, 2);
        u.goal = `marching on ${this.nameOf(town.at)}`;
      } else this.plunder(u, town);
      return;
    }
    if (!atDen && this.distance(u.pos, den) > 3) {
      this.march(u, p => this.distance(p, den) <= 1, 2);
    } else {
      const open = this.neighbours(u.pos).filter(p => this.isLand(p) && this.distance(p, den) <= 3 && !this.home(p));
      if (open.length && Math.random() < 0.5) this.move(u, this.pick(open));
    }
    u.goal = 'lurking';
  },

  // The nearest small town in reach with no warden near it, if the gang is strong enough.
  raidTarget(u) {
    const den = this.hideoutOf(u.gang);
    if (this.members(u.gang).length < RAID.size || (den.cool > 0 && !(this.turn <= den.raidUntil))) return null;
    const wardens = this.alive('warden', 'hero').filter(w => !w.sunk);
    return this.towns
      .filter(t => t.size < CITY && this.distance(den.at, t.door) <= RAID.reach
        && !wardens.some(w => this.distance(w.pos, t.door) <= RAID.ward))
      .sort((a, b) => this.distance(den.at, a.door) - this.distance(den.at, b.door))
      .find(t => u.pos.join(',') === t.door.join(',') || this.walk(u.pos, p => p.join(',') === t.door.join(',')).length);
  },
  plunder(u, town) {
    const den = this.hideoutOf(u.gang), store = this.economy.at(town.at);
    if (!(this.turn <= den.raidUntil)) {
      den.raidUntil = this.turn + RAID.window;
      den.cool = RAID.cool;
      this.note(`The ${u.gang} are plundering ${this.nameOf(town.at)}.`);
    }
    let room = RAID.room;
    for (const good of Object.keys(store)) room -= this.economy.move(store, u.hold, good, room);
    if (den.drained !== this.turn) {
      den.drained = this.turn;
      if (u.gang === RIVAL) this.gain('rival', -3, `its men plundered ${this.nameOf(town.at)}`, town.at);
      this.economy.prosper(town.at, -RAID.harm);
    }
    // Show it on the map and in the panel for a few turns.
    this.events = this.events || [];
    const shown = this.eventAt(town);
    if (!shown) this.events.push({ town, kind: 'raid', until: this.turn + 4 });
    else if (shown.kind === 'raid') shown.until = this.turn + 4;
    u.goal = `plundering ${this.nameOf(town.at)}`;
  },

  rob(bandit, wagon) {
    let room = 3;
    for (const good of Object.keys(wagon.hold)) room -= this.economy.move(wagon.hold, bandit.hold, good, room);
    bandit.goal = 'robbing a wagon';
    this.wound(wagon, bandit);
  },

  // A hunter loses his catch, and is knocked about, but never killed.
  ambush(bandit, hunter) {
    let room = 3;
    for (const good of Object.keys(hunter.hold)) room -= this.economy.move(hunter.hold, bandit.hold, good, room);
    hunter.hold = {};
    hunter.hull = Math.max(1, hunter.hull - 1);
    bandit.goal = 'robbing a hunter';
    hunter.goal = `robbed by the ${bandit.gang}`;
  },

  // One point of damage to anyone on foot or on wheels.
  wound(victim, attacker) {
    victim.hull--;
    if (victim.hull > 0) return;
    if (victim.type !== 'bandit') {
      // Beating a house's armed men is remembered, by that house's friends at least.
      const owner = victim.house && (attacker.mine || attacker === this.hero) && HOUSES[victim.house];
      if (owner && !owner.closed) this.gain(owner.key, -3, `its ${victim.type.replace('tide ', '').replace('fort ', '')} was beaten by your side`, victim.pos);
      this.sink(victim); // Wagons and wardens set out again from home later.
      victim.job = null;
      return;
    }
    victim.gone = true;
    this.repOnKill(victim, attacker);
    if (attacker === this.hero || (attacker.mine && attacker.type === 'warden')) {
      const purse = this.economy.at(this.mansion);
      purse.silver = (purse.silver || 0) + BOUNTY;
      attacker.goal = `claimed a bounty of ${BOUNTY} silver`;
    }
    for (const good of Object.keys(victim.hold)) this.economy.move(victim.hold, attacker.hold, good, victim.hold[good]);
    if (victim.kind || this.alive('bandit').some(b => b.gang === victim.gang && !b.gone && !b.kind)) return;
    // The whole gang is gone: clear the hideout and take what was stashed.
    const den = this.hideoutOf(victim.gang);
    const stash = this.economy.at(den.at);
    for (const good of Object.keys(stash)) this.economy.move(stash, attacker.hold, good, stash[good]);
    this.hideouts = this.hideouts.filter(h => h !== den);
    const yoursToo = attacker.mine || attacker === this.hero;
    if (victim.gang !== RIVAL && yoursToo) this.gain('you', attacker === this.hero ? 6 : 2, `the ${victim.gang} were wiped out`, den.at);
    if (victim.gang === RIVAL) {
      // The hideout is cleared and what was found there is talked about: worst of all when it was your doing.
      const yours = attacker.mine || attacker === this.hero;
      this.gain('rival', yours ? -10 : -6, yours ? 'its hideout was cleared and the proof found' : 'its hideout was cleared by the wardens', den.at);
      if (yours) this.gain('rival', -3, 'word of the Jackals spread');
    }
    this.regroup.push({ gang: victim.gang, near: den.at, wait: 5 + Math.floor(Math.random() * 5) });
  },

  warden(u) {
    if (u.mine) return this.soldier(u);
    if (this.home(u.pos)) {
      const store = this.economy.at(this.home(u.pos));
      for (const good of Object.keys(u.hold)) this.economy.move(u.hold, store, good, u.hold[good]);
      if (u.hull < LIFE.warden) {
        u.hull++;
        if (u.hull < 4) {
          u.goal = 'having wounds dressed';
          return;
        }
      }
    }
    // Once badly hurt, a warden rests until nearly whole.
    if (u.hull <= 2) u.hurt = true;
    if (u.hull >= 4) u.hurt = false;
    if (u.hurt) {
      // Whichever is quicker to reach: a bed in town, or a spring with no bandits about.
      const safe = p => this.bySpring(p) &&
        !this.alive('bandit').some(b => !b.gone && this.distance(b.pos, p) <= 3);
      const refuge = p => this.home(p) || safe(p);
      if (!refuge(u.pos)) this.march(u, refuge, 3);
      u.goal = this.bySpring(u.pos) ? 'healing at a spring' : 'wounded, looking for help';
      return;
    }
    // Your own outlaws are hunted too, if they are seen: the guards of the towns do not know whose they are.
    for (const foe of this.nearest(u, [...this.alive('bandit'), ...this.wanted().filter(w => w.type === 'outlaw')].filter(b => !b.gone && this.distance(u.pos, b.pos) <= (b.garrison ? 12 : 7)))) { // A held place draws wardens from further off.
      const close = p => this.distance(p, foe.pos) <= 1;
      if (!close(u.pos) && !this.walk(u.pos, close).length) continue;
      if (!close(u.pos)) this.march(u, close, 3);
      u.goal = `hunting the ${foe.gang || 'outlaws'}`;
      if (close(u.pos)) {
        u.goal = `fighting the ${foe.gang || 'outlaws'}`;
        this.strike(foe, u);
      }
      return;
    }
    const mate = this.partner(u);
    if (mate && !mate.hurt) {
      const gap = this.distance(u.pos, mate.pos);
      // One leads and the other keeps up.
      if (u.follows && gap <= 20) {
        this.march(u, p => this.distance(p, mate.pos) === 0, 3);
        u.goal = 'on patrol with a comrade';
        return;
      }
      if (!u.follows && gap > 1 && gap <= 6) {
        u.goal = 'waiting for a comrade';
        return;
      }
    }
    // Otherwise escort: walk towards a wagon somewhere on this island.
    if (!u.path.length) {
      for (const wagon of [...this.alive('wagon')].sort(() => Math.random() - 0.5)) {
        const route = this.walk(u.pos, p => this.distance(p, wagon.pos) <= 1);
        if (route.length) {
          u.path = route;
          break;
        }
      }
    }
    for (let i = 0; i < 3 && u.path.length && !u.ford; i++) this.move(u, u.path.shift());
    u.goal = 'on patrol';
  },

  // A damaged wagon makes for the nearest town and mends there.
  mend(u) {
    const home = this.home(u.pos);
    u.job = null;
    if (home) {
      // Your own wagon sells rather than gives away.
      if (u.mine) this.sellTo(u, this.townBy(home));
      else for (const good of Object.keys(u.hold)) this.economy.move(u.hold, this.economy.at(home), good, u.hold[good]);
      u.trip = null;
      u.hull++;
      u.goal = 'being mended';
      return;
    }
    const route = this.path(u.pos, p => this.home(p), p => this.roadFrom(p));
    for (let i = 0; i < 4 && i < route.length && !u.ford; i++) this.move(u, route[i]);
    u.goal = 'damaged, making for town';
  },
});
