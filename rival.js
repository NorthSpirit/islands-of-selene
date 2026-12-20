// The Ember Jackals: a gang whose hideout stands near your Mansion, and whose bandits go for you before anyone else.
Object.assign(World.prototype, {
  // Returns true if the bandit found something of yours to do.
  hound(u, den) {
    const mansion = this.mansion;
    if (!mansion) return false;
    const reach = HOUND.reach, size = this.members(u.gang).length;
    const near = p => this.distance(den, p) <= reach;
    // 1. Your people out in the open: wagons and the steward.
    const marks = this.nearest(u, this.crew().filter(m => ['wagon', 'steward', 'outlaw'].includes(m.type) && !m.sunk && !m.away
      && !this.home(m.pos) && this.distance(m.pos, mansion) > 0 && near(m.pos)));
    for (const mark of marks) {
      const close = p => this.distance(p, mark.pos) <= 1;
      if (!close(u.pos) && !this.walk(u.pos, close).length) continue;
      if (!close(u.pos)) this.march(u, close, 3);
      u.goal = `hunting your ${mark.type}`;
      if (close(u.pos)) {
        if (mark.type === 'wagon') this.rob(u, mark);
        else if (Math.random() < .6) { u.goal = 'ambushing your steward'; this.wound(mark, u); }
      }
      return true;
    }
    // 2. The Mansion itself, when nobody guards it.
    const guarded = this.alive('warden', 'hero').some(w => !w.sunk && this.distance(w.pos, mansion) <= HOUND.ward);
    if (size >= HOUND.size && !guarded && !(den.raided > this.turn) && this.distance(den, mansion) <= HOUND.den[1] + 12) {
      const close = p => this.distance(p, mansion) <= 1;
      if (close(u.pos) || this.walk(u.pos, close).length) {
        if (!close(u.pos)) { this.march(u, close, 3); u.goal = 'marching on the Mansion'; return true; }
        const purse = this.economy.at(mansion);
        const take = Math.min(this.has('strongroom') ? Math.ceil(HOUND.loot / 2) : HOUND.loot, Math.max(0, purse.silver || 0));
        purse.silver -= take;
        this.lastSilver -= take; // Booked here, so the ledger doesn't count it twice.
        this.book('theft', -take);
        if (take) u.hold.silver = (u.hold.silver || 0) + take;
        let room = 3;
        for (const good of Object.keys(purse)) if (good !== 'silver') room -= this.economy.move(purse, u.hold, good, room);
        den.raided = this.turn + HOUND.cool;
        this.note(`The ${u.gang} raided the Mansion${take ? ` and took ${take} silver` : ''}.`);
        u.goal = 'raiding the Mansion';
        return true;
      }
    }
    // 3. Anything you have built.
    const works = [...(this.levels?.values() || [])].filter(r => r.level > 0).map(r => r.at)
      .concat([...(this.made?.values() || [])].map(([a]) => a)).filter(near);
    for (const at of this.nearest(u, works.map(p => ({ pos: p })))) {
      const close = p => this.distance(p, at.pos) <= 1;
      if (!close(u.pos) && !this.walk(u.pos, close).length) continue;
      if (!close(u.pos)) this.march(u, close, 3);
      u.goal = 'wrecking your works';
      return true;
    }
    return false;
  },
  rivalReport() {
    const den = this.hideouts.find(h => h.gang === RIVAL);
    if (!den) return { gang: RIVAL, members: 0, away: null };
    return { gang: RIVAL, members: this.members(RIVAL).length, away: this.distance(den.at, this.mansion) };
  },
});

// ---- Standing in the towns ----
// You and each rival house have a name among the good folk. Whoever is better liked than the best of the others is
// paid up to a quarter more by the towns, and a party trailing the leader is paid less.
const REP = { start: 50, swing: 80, cap: .25, local: .10, global: .04, pull: .08, house: 60, home: 12 };
// Each town keeps its own opinion. What a town pays is mostly its own opinion (up to 18%), plus a smaller push
// (up to 7%) from the average of all of them. News spreads: a deed done near one town is felt a little in the others.

Object.assign(World.prototype, {
  setUpRep() {
    const keys = this.partyKeys();
    this.rep = Object.fromEntries(keys.map(k => [k, REP.start])); // The average of all the towns.
    // Marby has always favoured you and Aldby Ember House; opinion drifts back toward that, not toward the middle.
    const lean = { Marby: { you: 70, rival: 35 }, Aldby: { you: 35, rival: 70 } };
    this.townRep = new Map(this.towns.map(t => {
      const named = lean[Object.keys(lean).find(n => this.nameOf(t.at).endsWith(n))];
      const r = {};
      for (const k of keys) r[k] = named && named[k] !== undefined ? named[k] : REP.start;
      // A house is a little better liked in the town nearest its door.
      if (!named) for (const h of this.liveHouses()) if (this.townNear(h.at) === t) r[HOUSES[h.id].key] += REP.home;
      r.base = { ...r };
      return [t.at.join(','), r];
    }));
    // A closed house holds the town beside it for good.
    for (const h of this.houses) if (HOUSES[h.id].closed) {
      const r = this.townRep.get(this.townNear(h.at).at.join(','));
      r.closed = h.id;
    }
    this.refreshRep();
    this.repLog = [];
    for (const h of this.houses) this.houseStart(h);
  },
  houseStart(h) {
    const cfg = HOUSES[h.id];
    this.economy.at(h.at).silver = REP.house;
    for (let i = 0; i < cfg.wagons; i++) this.rivalHire('wagon', h);
    for (let i = 0; i < cfg.boats; i++) this.rivalHire('boat', h);
    if (cfg.closed && this.keepGarrison) this.keepGarrison(h);
    if (cfg.raiders && this.tideFleet) this.tideFleet(h);
    if (cfg.gatherers) this.fairGatherers(h);
  },
  // A house runs wagons and boats of its own, and sells into the same towns, so the glut is shared.
  rivalHire(type, house) {
    const cfg = HOUSES[house.id], pos = type === 'wagon' ? house.at : this.neighbours(house.at).find(p => this.isWater(p));
    if (!pos) return;
    this.units.push({ type, rival: true, house: house.id, name: `(${cfg.name})`, goal: 'awaiting goods', hold: {}, pos, berth: pos, trail: [pos],
      path: [], trip: null, rest: 0, hull: MAX[type] });
  },
  // Fairhand's own hunter, fisher and whaler: they feed the nearest town and harbour, and never harm anyone.
  fairGatherers(h) {
    const mark = () => ({ rival: true, house: 'fair', hold: {}, path: [] }); // Fresh cargo and route for each unit.
    const town = [...this.towns].sort((a, b) => this.distance(a.at, h.at) - this.distance(b.at, h.at))[0];
    if (town) this.units.push({ ...mark(), type: 'hunter', name: '(Fairhand hunter)', town, pos: town.door, trail: [town.door], rest: 2, hull: MAX.hunter });
    const port = [...this.harbours].sort((a, b) => this.distance(a, h.at) - this.distance(b, h.at))[0];
    const water = port && this.neighbours(port).find(p => this.isWater(p));
    if (!water) return;
    this.units.push({ ...mark(), type: 'fishing boat', name: '(Fairhand fisher)', home: port, berth: water, pos: water, trail: [water], task: 'out', wait: 0, hull: MAX['fishing boat'] });
    this.units.push({ ...mark(), type: 'whaler', name: '(Fairhand whaler)', home: port, berth: water, pos: water, trail: [water], rest: 3, hull: MAX.whaler });
  },
  // Fairhand does not raid: it feeds the hungry. Every few turns it pays for bread for the neediest town in reach.
  fairRelief(house) {
    const stock = this.economy.at(house.at);
    if (this.turn % 3 || (stock.silver || 0) < FAIR.cost) return;
    const near = this.towns.filter(t => !this.closedTown(t) && this.distance(t.at, house.at) <= FAIR.reach);
    const hungry = near.filter(t => this.economy.hungry.has(t.at.join(','))).sort((a, b) => this.distance(a.at, house.at) - this.distance(b.at, house.at));
    // The hungry first; failing that, the town doing worst.
    const poor = near.filter(t => this.economy.score(t.at) < FAIR.poor).sort((a, b) => this.economy.score(a.at) - this.economy.score(b.at));
    const needy = hungry[0] || poor[0];
    if (!needy) return;
    stock.silver -= FAIR.cost;
    const store = this.economy.at(needy.at);
    store.food = Math.min(20, (store.food || 0) + FAIR.food);
    this.economy.prosper(needy.at, 2);
    this.gain(HOUSES.fair.key, 1, hungry[0] ? 'it sent bread to the hungry' : 'it helped a struggling town', needy.at);
  },
  rivalGrow(house) {
    const cfg = HOUSES[house.id], stock = this.economy.at(house.at);
    const mine = t => this.units.filter(u => u.house === house.id && u.type === t && !u.gone).length;
    if (stock.silver > 120 && mine('wagon') < cfg.wagonMax) { stock.silver -= 40; this.rivalHire('wagon', house); }
    else if (stock.silver > 150 && mine('boat') < cfg.boatMax) { stock.silver -= 60; this.rivalHire('boat', house); }
  },
  // What a town pays a house, with the same market and the same glut as yours.
  rivalQuote(town, good, house) {
    return this.rate(town) * this.mood(town, good) * Math.max(.4, 1 - this.gluted(town, good) / GLUT) * this.repMult(HOUSES[house.id].key, town);
  },
  rivalSell(u, town) {
    const house = this.houseOf(u), cfg = HOUSES[house.id];
    const store = this.economy.at(town.at), purse = this.economy.at(house.at);
    let earned = 0, sold = 0;
    for (const good of Object.keys(u.hold).filter(g => g !== 'silver')) {
      const price = PRICE[good] * this.rivalQuote(town, good, house);
      const n = this.economy.move(u.hold, store, good, Math.floor((store.silver || 0) / price));
      this.flood(town, good, cfg.fair ? n / 2 : n); // A fair trader does not flood the market.
      earned += this.economy.move(store, purse, 'silver', Math.round(n * price));
      sold += n;
    }
    // Fair trade lifts the town and is remembered for it.
    if (cfg.fair && sold) {
      this.economy.prosper(town.at, 1);
      this.gain(cfg.key, .3, 'fair dealing', town.at);
    }
    return earned;
  },
  rivalTrade(u) {
    const house = this.houseOf(u), cfg = HOUSES[house.id], stock = this.economy.at(house.at), wagon = u.type === 'wagon';
    const hat = house.at;
    const load = wagon ? HIRE.wagon.load : HIRE.boat.load;
    const next = wagon ? p => this.roadFrom(p) : p => this.water(p);
    const go = goal => {
      const route = this.path(u.pos, goal, next), speed = wagon ? 4 : this.pace(u, SPEED.boat) + (cfg.fast || 0);
      for (let i = 0; i < speed && i < route.length && !u.ford; i++) this.move(u, route[i]);
      return route.length;
    };
    const home = p => p.join(',') === u.berth.join(',');
    const harbourOf = town => this.harbours.find(h => this.townBy(h) === town);
    const arrived = town => wagon ? u.pos.join(',') === town.door.join(',') : this.distance(u.pos, harbourOf(town)) <= 1;
    if (!u.trip) {
      if (!home(u.pos)) { go(home); u.goal = `heading back to ${cfg.name}`; return; }
      for (const good of Object.keys(u.hold)) this.economy.move(u.hold, stock, good, u.hold[good]);
      // The richest sale on offer: a town that can pay, in goods the house has. A closed house sells only to its own town;
      // the others keep out of the closed town.
      const open = t => cfg.closed ? this.closedTown(t) : !this.closedTown(t);
      const towns = (wagon ? this.towns.filter(t => this.network.get(t.door.join(',')) === this.network.get(hat.join(',')))
        : [...new Set(this.harbours.map(h => this.townBy(h)))]).filter(open);
      let best = null;
      for (const town of towns) {
        for (const good of Object.keys(PRICE)) {
          const n = Math.min(load, stock[good] || 0);
          if (!n || good === 'silver') continue;
          const value = Math.min(n * PRICE[good] * this.rivalQuote(town, good, house), this.economy.at(town.at).silver || 0) / (1 + this.distance(u.pos, town.door) / 25);
          if (!best || value > best.value) best = { town, good, n, value };
        }
      }
      if (!best || best.value < 4) { u.goal = 'waiting for goods or a buyer'; return; }
      this.economy.move(stock, u.hold, best.good, best.n);
      u.trip = { town: best.town };
      u.goal = `taking ${best.good} to ${this.nameOf(best.town.at)}`;
    }
    const town = u.trip.town;
    if (arrived(town)) {
      u.goal = `sold for ${this.rivalSell(u, town)} silver`;
      u.trip = null;
      return;
    }
    if (!go(wagon ? p => p.join(',') === town.door.join(',') : p => this.distance(p, harbourOf(town)) <= 1)) u.trip = null;
  },

  // 1 is usual; 1.2 means the towns pay a fifth more. With a town: its own opinion plus the wider one.
  // Each party is measured against the best of the others.
  repMult(who, town) {
    const keys = this.rep ? this.partyKeys() : [];
    if (keys.length < 2 || !keys.includes(who)) return 1;
    const clamp = (v, c) => Math.max(-c, Math.min(c, v));
    // The others, weighted towards the strongest of them.
    const rest = src => { const o = keys.filter(k => k !== who).map(k => src[k]); return Math.max(...o) * .3 + o.reduce((a, b) => a + b, 0) / o.length * .7; };
    const wide = (this.rep[who] - rest(this.rep)) / (REP.swing / 2);
    const mine = town && this.townRep.get(town.at.join(','));
    if (mine && mine.closed) return 1;
    if (!mine) return 1 + clamp(wide, REP.cap);
    return 1 + clamp((mine[who] - rest(mine)) / REP.swing, REP.local) + clamp(wide, REP.global);
  },
  townNear(p) {
    let best = null, d = 1e9;
    for (const t of this.towns) for (const h of t.hexes) {
      const k = this.distance(p, h);
      if (k < d) { d = k; best = t; }
    }
    return best;
  },
  townRepAt(p) {
    const t = this.townNear(p);
    return t && this.townRep.get(t.at.join(','));
  },
  // A deed at a place: the nearest town feels all of it, the rest a fading share. No place: every town alike.
  gain(who, n, why, at) {
    if (!this.rep || !n || !this.partyKeys().includes(who)) return;
    if (who === 'you' && n > 0 && this.has && this.has('hall')) n *= 1.4; // The Great Hall carries your name further.
    const home = at ? this.townNear(at) : null;
    const keys = this.partyKeys();
    for (const t of this.towns) {
      const r = this.townRep.get(t.at.join(','));
      if (r.closed) continue;
      const w = !home ? 1 : t === home ? 1 : Math.max(.1, .5 - this.distance(t.at, home.at) / 60);
      // A town you are losing notices the effort more.
      const behind = who === 'you' && keys.some(k => k !== 'you' && r[k] > r.you);
      r[who] = Math.max(0, Math.min(100, r[who] + n * w * (n > 0 && behind ? 1.2 : 1)));
    }
    this.refreshRep();
    if (Math.abs(n) >= 1) this.repLog.push({ turn: this.turn, text: `${this.partyName(who)} ${n > 0 ? '+' : '\u2212'}${Math.abs(n)}${home ? ' in ' + this.nameOf(home.at) : ''}: ${why}.` });
    if (this.repLog.length > 12) this.repLog.shift();
  },
  refreshRep() {
    const open = [...this.townRep.values()].filter(r => !r.closed);
    for (const k of Object.keys(this.rep)) this.rep[k] = open.reduce((a, r) => a + (r[k] ?? REP.start), 0) / Math.max(1, open.length);
    // The strongest house, for the top bar.
    const best = this.liveHouses().map(h => [HOUSES[h.id].key, this.rep[HOUSES[h.id].key]]).sort((a, b) => b[1] - a[1])[0];
    this.rep.best = best ? best[1] : 0;
    this.rep.leader = best ? this.partyName(best[0]) : '';
  },
  // Slaying a Jackal is public news: the guards' glory, and the house's shame.
  repOnKill(victim, attacker) {
    if (victim.gang === RIVAL) this.gain('rival', -.3, 'one of its men was taken down', victim.pos);
    // The hero is the face of it: his deeds are talked about far more than a warden's.
    if (attacker === this.hero) this.gain('you', 6, 'your hero brought a bandit to justice', attacker.pos);
    else if (attacker.mine && attacker.type === 'warden') this.gain('you', 2, 'you brought a bandit to justice', attacker.pos);
  },
  rivalTurn() {
    if (!this.rep || !this.houses.length) return;
    const keys = this.partyKeys();
    const scores = this.towns.map(t => this.economy.score(t.at));
    const prosperity = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length) / 100;
    // Opinion drifts back to the middle.
    for (const t of this.towns) {
      const r = this.townRep.get(t.at.join(','));
      if (r.closed) continue;
      for (const k of keys) r[k] += ((r.base[k] ?? REP.start) - r[k]) * REP.pull;
    }
    for (const house of this.houses) {
      if (!house.on) continue;
      const cfg = HOUSES[house.id], stock = this.economy.at(house.at);
      // Other dealings, besides the wagons and boats.
      stock.silver = (stock.silver || 0) + Math.round((3 + 5 * prosperity) * (cfg.closed ? 1 : this.repMult(cfg.key)));
      this.rivalGrow(house);
      if (cfg.fair) {
        this.fairRelief(house);
        if (this.turn % 6 === 0 && this.units.some(u => u.house === 'fair' && ['hunter', 'fishing boat', 'whaler'].includes(u.type) && !u.gone && !u.sunk)) {
          this.gain(cfg.key, .5, 'its hunter, fisher and whaler feed the towns', house.at);
        }
      }
      if (cfg.closed) continue;
      // It campaigns with what it can afford, harder where it is behind, and most near its own house;
      // each house favours the towns that suit its theme.
      const near = t => Math.max(.6, 1 - this.distance(t.at, house.at) / 100);
      const theme = t => (cfg.coastal && this.harbours.some(h => this.townBy(h) === t) ? .6 : 0) + (cfg.fair && this.economy.hungry.has(t.at.join(',')) ? .8 : 0);
      const focus = this.towns.filter(t => !this.closedTown(t)).map(t => ({ t, k: Math.random() + near(t) * .5 + theme(t) })).sort((x, y) => y.k - x.k).slice(0, cfg.focus);
      for (const { t } of focus) {
        const r = this.townRep.get(t.at.join(','));
        r[cfg.key] = Math.min(100, r[cfg.key] + cfg.scale * (this.towns.length / 5) * near(t) * (1 + Math.min(1.5, (stock.silver || 0) / 300) + (r[cfg.key] < r.you ? .5 : 0)));
      }
    }
    this.refreshRep();
  },
  // Roof colour for a town: grey when even, greener where you are liked more, in a house's colour where it leads.
  roofOf(p) {
    const r = this.townRepAt && this.townRepAt(p);
    if (!r) return null;
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    if (r.closed) return `rgb(${rgbOf(HOUSES[r.closed].colour)})`;
    const rivals = this.liveHouses().map(h => [HOUSES[h.id].key, HOUSES[h.id].colour]);
    const top = rivals.sort((a, b) => r[b[0]] - r[a[0]])[0];
    const d = Math.max(-1, Math.min(1, (r.you - (top ? r[top[0]] : 0)) / 30));
    const c = mix([154, 143, 132], d >= 0 ? (typeof TEAM !== 'undefined' ? TEAM.rgb : [31, 176, 79]) : rgbOf(top[1]), Math.abs(d));
    return `rgb(${c})`;
  },
  standingReport() {
    if (!this.rep) return null;
    const keys = this.partyKeys(), open = this.towns.filter(t => !this.closedTown(t));
    // What the towns pay a party on average: the mean of each town's own multiplier.
    const pays = key => Math.round((open.reduce((a, t) => a + this.repMult(key, t), 0) / Math.max(1, open.length) - 1) * 100);
    const leads = key => open.map(t => {
      const r = this.townRep.get(t.at.join(','));
      return { name: this.nameOf(t.at), d: r[key] - Math.max(...keys.filter(k => k !== key).map(k => r[k])) };
    }).filter(x => x.d >= 3).sort((a, b) => b.d - a.d).slice(0, 3).map(x => `${x.name} (+${Math.round(x.d)})`);
    const parties = [
      { key: 'you', name: 'You', colour: typeof TEAM !== 'undefined' ? TEAM.light : '#1fd15a', score: Math.round(this.rep.you), pays: pays('you'), leads: leads('you') },
      ...this.liveHouses().map(h => ({ key: HOUSES[h.id].key, name: HOUSES[h.id].name, colour: HOUSES[h.id].colour, score: Math.round(this.rep[HOUSES[h.id].key]),
        pays: pays(HOUSES[h.id].key), leads: leads(HOUSES[h.id].key), wealth: Math.round(this.economy.at(h.at).silver || 0) })),
    ];
    return {
      you: parties[0].score, rival: Math.round(this.rep.best), leader: this.rep.leader,
      parties,
      log: this.repLog.slice(-4).reverse().map(l => `Turn ${l.turn}: ${l.text}`),
    };
  },
});

(() => {
  const eventTick = World.prototype.eventTick, goodsAt = World.prototype.goodsAt, setUpPlayer = World.prototype.setUpPlayer;
  const haul = World.prototype.haul, sail = World.prototype.sail;
  Object.assign(World.prototype, {
    setUpPlayer() {
      setUpPlayer.call(this);
      this.setUpRep();
    },
    haul(u) {
      return u.rival ? this.rivalTrade(u) : haul.call(this, u);
    },
    sail(u) {
      return u.rival ? this.rivalTrade(u) : sail.call(this, u);
    },
    eventTick() {
      if (this.turn % 2 === 0) { // The houses work their own land.
        for (const h of this.houses) {
          if (!h.on) continue;
          const stock = this.economy.at(h.at);
          for (const good of HOUSES[h.id].goods) stock[good] = Math.min(20, (stock[good] || 0) + 1);
        }
      }
      if (this.turn % 10 === 0) this.rivalTurn();
      eventTick.call(this);
    },
    goodsAt(p) {
      const town = this.towns.find(t => t.hexes.some(h => h[0] === p[0] && h[1] === p[1]));
      if (town && this.townRep) {
        const lines = goodsAt.call(this, p), r = this.townRep.get(town.at.join(',')), pct = m => Math.round((m - 1) * 100);
        const sign = n => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n);
        if (!Array.isArray(lines)) return lines;
        if (r.closed) return [...lines, `Closed town: held by ${HOUSES[r.closed].name}. Its guards turn away every other house and you.`];
        const who = ['you', ...this.liveHouses().map(h => HOUSES[h.id].key)];
        const text = who.map(k => `${k === 'you' ? 'you' : HOUSES[this.houseByKey(k).id].short} ${Math.round(r[k])}`).join(', ');
        return [...lines, `Standing here: ${text}. This town pays you ${sign(pct(this.repMult('you', town)))}%.`];
      }
      if (this.cell(p).structure !== 'rival mansion') return goodsAt.call(this, p);
      const house = this.houses.find(h => h.at[0] === p[0] && h.at[1] === p[1]);
      if (!house) return goodsAt.call(this, p);
      const cfg = HOUSES[house.id], stock = this.economy.at(house.at);
      const fleet = `${this.units.filter(u => u.house === house.id && u.type === 'wagon' && !u.gone).length} wagons, ${this.units.filter(u => u.house === house.id && u.type === 'boat' && !u.gone).length} boats`;
      const lines = [];
      if (!house.on) return [`Home of ${cfg.name}, which is out of the game.`];
      if (house.id === 'ember') {
        const den = this.hideouts.find(h => h.gang === RIVAL);
        lines.push(`Home of Ember House, your rival. It pays the ${RIVAL}${den ? '' : ' (who are out of hiding just now)'} to make trouble for you.`);
      } else if (house.id === 'tide') lines.push('Home of Tidewater House, a house of the sea. Its fast boats carry fish and oil to every harbour.');
      else if (house.id === 'fair') lines.push('Home of Fairhand House. It deals fairly: its sales do not flood the markets and leave a town better off, and the folk love it for that.');
      else lines.push('Greywall Keep. It holds the town beside it for itself, and its guards, on land and sea, drive off other houses and you alike.');
      lines.push(`Wealth: ${Math.round(stock.silver || 0)} silver. Fleet: ${fleet}.`);
      if (!cfg.closed) {
        const s = this.standingReport(), mine = s.parties.find(x => x.key === cfg.key);
        lines.push(`Standing in the towns: ${mine.score} against your ${s.you}. The towns pay it ${mine.pays >= 0 ? '+' : ''}${mine.pays}%.`);
      }
      return lines;
    },
  });
})();
