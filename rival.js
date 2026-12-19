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
        const take = Math.min(HOUND.loot, Math.max(0, purse.silver || 0));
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
// You and Ember House each have a name among the good folk. Whoever is better liked is paid up to a quarter
// more by the towns, and the other up to a quarter less.
const REP = { start: 50, swing: 60, cap: .25, local: .18, global: .07, pull: .08, house: 60 };
// Each town keeps its own opinion. What a town pays is mostly its own opinion (up to 18%), plus a smaller push
// (up to 7%) from the average of all of them. News spreads: a deed done near one town is felt a little in the others.

Object.assign(World.prototype, {
  setUpRep() {
    this.rep = { you: REP.start, rival: REP.start }; // The average of all the towns.
    // Marby has always favoured you and Aldby Ember House; opinion drifts back toward that, not toward the middle.
    const lean = { Marby: [70, 35], Aldby: [35, 70] };
    this.townRep = new Map(this.towns.map(t => {
      const [you, rival] = lean[Object.keys(lean).find(n => this.nameOf(t.at).endsWith(n))] || [REP.start, REP.start];
      return [t.at.join(','), { you, rival, base: { you, rival } }];
    }));
    this.refreshRep();
    this.repLog = [];
    if (this.rivalHouse) {
      this.economy.at(this.rivalHouse).silver = REP.house;
      this.rivalHire('wagon');
      this.rivalHire('wagon');
      this.rivalHire('boat');
    }
  },
  // Ember House runs wagons and boats of its own, and sells into the same towns, so the glut is shared.
  rivalHire(type) {
    const house = this.rivalHouse, pos = type === 'wagon' ? house : this.neighbours(house).find(p => this.isWater(p));
    if (!pos) return;
    this.units.push({ type, rival: true, name: '(Ember House)', goal: 'awaiting goods', hold: {}, pos, berth: pos, trail: [pos],
      path: [], trip: null, rest: 0, hull: MAX[type] });
  },
  rivalGrow() {
    const house = this.economy.at(this.rivalHouse), mine = t => this.units.filter(u => u.rival && u.type === t && !u.gone).length;
    if (house.silver > 120 && mine('wagon') < 3) { house.silver -= 40; this.rivalHire('wagon'); }
    else if (house.silver > 150 && mine('boat') < 2) { house.silver -= 60; this.rivalHire('boat'); }
  },
  // What a town pays Ember House, with the same market and the same glut as yours.
  rivalQuote(town, good) {
    return this.rate(town) * this.mood(town, good) * Math.max(.4, 1 - this.gluted(town, good) / GLUT) * this.repMult('rival', town);
  },
  rivalSell(u, town) {
    const store = this.economy.at(town.at), purse = this.economy.at(this.rivalHouse);
    let earned = 0;
    for (const good of Object.keys(u.hold).filter(g => g !== 'silver')) {
      const price = PRICE[good] * this.rivalQuote(town, good);
      const n = this.economy.move(u.hold, store, good, Math.floor((store.silver || 0) / price));
      this.flood(town, good, n);
      earned += this.economy.move(store, purse, 'silver', Math.round(n * price));
    }
    return earned;
  },
  rivalTrade(u) {
    const house = this.rivalHouse, stock = this.economy.at(house), wagon = u.type === 'wagon';
    const load = wagon ? HIRE.wagon.load : HIRE.boat.load;
    const next = wagon ? p => this.roadFrom(p) : p => this.water(p);
    const go = goal => {
      const route = this.path(u.pos, goal, next), speed = wagon ? 4 : this.pace(u, SPEED.boat);
      for (let i = 0; i < speed && i < route.length && !u.ford; i++) this.move(u, route[i]);
      return route.length;
    };
    const home = p => p.join(',') === u.berth.join(',');
    const harbourOf = town => this.harbours.find(h => this.townBy(h) === town);
    const arrived = town => wagon ? u.pos.join(',') === town.door.join(',') : this.distance(u.pos, harbourOf(town)) <= 1;
    if (!u.trip) {
      if (!home(u.pos)) { go(home); u.goal = 'heading back to Ember House'; return; }
      for (const good of Object.keys(u.hold)) this.economy.move(u.hold, stock, good, u.hold[good]);
      // The richest sale on offer: a town that can pay, in goods the house has.
      const towns = wagon ? this.towns.filter(t => this.network.get(t.door.join(',')) === this.network.get(house.join(',')))
        : [...new Set(this.harbours.map(h => this.townBy(h)))];
      let best = null;
      for (const town of towns) {
        for (const good of Object.keys(PRICE)) {
          const n = Math.min(load, stock[good] || 0);
          if (!n || good === 'silver') continue;
          const value = Math.min(n * PRICE[good] * this.rivalQuote(town, good), this.economy.at(town.at).silver || 0) / (1 + this.distance(u.pos, town.door) / 25);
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
  repMult(who, town) {
    if (!this.rep) return 1;
    const sign = who === 'you' ? 1 : -1, clamp = (v, c) => Math.max(-c, Math.min(c, v));
    const wide = sign * (this.rep.you - this.rep.rival) / (REP.swing / 2);
    const mine = town && this.townRep.get(town.at.join(','));
    if (!mine) return 1 + clamp(wide, REP.cap);
    return 1 + clamp(sign * (mine.you - mine.rival) / REP.swing, REP.local) + clamp(wide, REP.global);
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
    if (!this.rep || !n) return;
    const home = at ? this.townNear(at) : null;
    for (const t of this.towns) {
      const w = !home ? 1 : t === home ? 1 : Math.max(.1, .5 - this.distance(t.at, home.at) / 60);
      const r = this.townRep.get(t.at.join(','));
      // A town you are losing notices the effort more.
      const hearing = who === 'you' && n > 0 && r.you < r.rival ? 1.4 : 1;
      r[who] = Math.max(0, Math.min(100, r[who] + n * w * hearing));
    }
    this.refreshRep();
    if (Math.abs(n) >= 1) this.repLog.push({ turn: this.turn, text: `${who === 'you' ? 'You' : 'Ember House'} ${n > 0 ? '+' : '\u2212'}${Math.abs(n)}${home ? ' in ' + this.nameOf(home.at) : ''}: ${why}.` });
    if (this.repLog.length > 12) this.repLog.shift();
  },
  refreshRep() {
    for (const who of ['you', 'rival']) this.rep[who] = [...this.townRep.values()].reduce((a, r) => a + r[who], 0) / Math.max(1, this.townRep.size);
  },
  // Slaying a Jackal is public news: the guards' glory, and the house's shame.
  repOnKill(victim, attacker) {
    if (victim.gang === RIVAL) this.gain('rival', -.3, 'one of its men was taken down', victim.pos);
    // The hero is the face of it: his deeds are talked about far more than a warden's.
    if (attacker === this.hero) this.gain('you', 6, 'your hero brought a bandit to justice', attacker.pos);
    else if (attacker.mine && attacker.type === 'warden') this.gain('you', 3, 'you brought a bandit to justice', attacker.pos);
  },
  rivalTurn() {
    if (!this.rep || !this.rivalHouse) return;
    const scores = this.towns.map(t => this.economy.score(t.at));
    const prosperity = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length) / 100;
    const house = this.economy.at(this.rivalHouse);
    house.silver = (house.silver || 0) + Math.round((3 + 5 * prosperity) * this.repMult('rival')); // Other dealings, besides the wagons and boats.
    this.rivalGrow();
    // Opinion drifts back to the middle, and the house campaigns harder when it is behind.
    // It campaigns with what it can afford, harder where it is behind, and most near its own house.
    for (const t of this.towns) {
      const r = this.townRep.get(t.at.join(','));
      for (const who of ['you', 'rival']) r[who] += (r.base[who] - r[who]) * REP.pull;
    }
    // Each round it works on four towns, favouring the ones near home, with the effort of all of them.
    const near = t => Math.max(.6, 1 - this.distance(t.at, this.rivalHouse) / 100);
    const focus = this.towns.map(t => ({ t, k: Math.random() + near(t) * .5 })).sort((x, y) => y.k - x.k).slice(0, 4);
    for (const { t } of focus) {
      const r = this.townRep.get(t.at.join(','));
      r.rival = Math.min(100, r.rival + (this.towns.length / 5) * near(t) * (1 + Math.min(1.5, (house.silver || 0) / 300) + (r.rival < r.you ? .5 : 0)));
    }
    this.refreshRep();
  },
  // Roof colour for a town: grey when even, greener where you are liked more, orange where the rival is.
  roofOf(p) {
    const r = this.townRepAt && this.townRepAt(p);
    if (!r) return null;
    const d = Math.max(-1, Math.min(1, (r.you - r.rival) / 30)), mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const c = mix([154, 143, 132], d >= 0 ? [31, 176, 79] : [240, 138, 36], Math.abs(d));
    return `rgb(${c})`;
  },
  standingReport() {
    if (!this.rep) return null;
    const pct = m => Math.round((m - 1) * 100);
    return {
      you: Math.round(this.rep.you), rival: Math.round(this.rep.rival),
      youPays: pct(this.repMult('you')), rivalPays: pct(this.repMult('rival')),
      wealth: Math.round(this.economy.at(this.rivalHouse || this.mansion).silver || 0),
      leads: ['you', 'rival'].map(who => this.towns.map(t => ({ name: this.nameOf(t.at), d: this.townRep.get(t.at.join(','))[who] - this.townRep.get(t.at.join(','))[who === 'you' ? 'rival' : 'you'] }))
        .filter(x => x.d >= 3).sort((a, b) => b.d - a.d).slice(0, 3).map(x => `${x.name} (+${Math.round(x.d)})`)),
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
      if (this.rivalHouse && this.turn % 2 === 0) { // The house works its own land.
        const stock = this.economy.at(this.rivalHouse);
        for (const good of ['food', 'wood', 'ore']) stock[good] = Math.min(20, (stock[good] || 0) + 1);
      }
      if (this.turn % 10 === 0) this.rivalTurn();
      eventTick.call(this);
    },
    goodsAt(p) {
      const town = this.towns.find(t => t.hexes.some(h => h[0] === p[0] && h[1] === p[1]));
      if (town && this.townRep) {
        const lines = goodsAt.call(this, p), r = this.townRep.get(town.at.join(',')), pct = m => Math.round((m - 1) * 100);
        const sign = n => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n);
        return Array.isArray(lines)
          ? [...lines, `Standing here: you ${Math.round(r.you)}, Ember House ${Math.round(r.rival)}. This town pays you ${sign(pct(this.repMult('you', town)))}% and the rival ${sign(pct(this.repMult('rival', town)))}%.`]
          : lines;
      }
      if (this.cell(p).structure !== 'rival mansion') return goodsAt.call(this, p);
      const s = this.standingReport();
      const den = this.hideouts.find(h => h.gang === RIVAL);
      return [
        `Home of Ember House, your rival. It pays the ${RIVAL}${den ? '' : ' (who are out of hiding just now)'} to make trouble for you.`,
        `Wealth: ${s.wealth} silver. Fleet: ${this.units.filter(u => u.rival && u.type === 'wagon' && !u.gone).length} wagons, ${this.units.filter(u => u.rival && u.type === 'boat' && !u.gone).length} boats, selling into the same towns as you.`,
        `Standing in the towns: ${s.rival} against your ${s.you}. The towns pay it ${s.rivalPays >= 0 ? '+' : ''}${s.rivalPays}%.`,
      ];
    },
  });
})();
