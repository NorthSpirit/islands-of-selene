// Two kinds of bandit that are not part of a gang's headcount.
// Riders are fast and light: they ride a wagon down, snatch what they can and run for the den.
// Tollmen do no harm, but stop wagons on the road for a couple of turns.
const ROAM = {
  riderSize: 5, riderPrice: 8, riderStash: 10, riderReach: 14, riderSpeed: 4, riderLife: 3,
  jackals: { start: 2, max: 3, reach: 20 }, // Ember House's own riders and tollmen, who go after you.
  tollSize: 3, tollPrice: 5, tollStash: 6, tollLife: 2, tollNear: [3, 7], halt: 2, immune: 5, every: 5,
};

(() => {
  const gangBusiness = World.prototype.gangBusiness, bandit = World.prototype.bandit, members = World.prototype.members;
  Object.assign(World.prototype, {
    // Riders and tollmen are not counted in a gang's size, upkeep or raids.
    members(gang) {
      return members.call(this, gang).filter(u => !u.kind);
    },
    roamers(gang, kind) {
      return this.units.filter(u => u.type === 'bandit' && u.kind === kind && u.gang === gang && !u.gone);
    },
    gangBusiness() {
      gangBusiness.call(this);
      for (const den of this.hideouts) {
        const rival = den.gang === RIVAL;
        if (this.turn % ROAM.every && !(rival && !den.roamed)) continue;
        const size = this.members(den.gang).length, stash = this.economy.at(den.at);
        const fresh = (kind, life) => {
          const unit = { type: 'bandit', kind, gang: den.gang, name: `of the ${den.gang}`, slot: -1, hold: {}, pos: den.at, trail: [den.at], path: [], hull: life };
          this.units.push(unit);
        };
        if (rival) {
          // The Jackals start with two of each, paid for by the house, and can field a third for silver.
          den.roamed = true;
          for (const [kind, life, price] of [['rider', ROAM.riderLife, ROAM.riderPrice], ['toll', ROAM.tollLife, ROAM.tollPrice]]) {
            const have = this.roamers(den.gang, kind).length;
            if (have < ROAM.jackals.start) fresh(kind, life);
            else if (have < ROAM.jackals.max && worth(stash) >= price * 2) { this.spend(stash, price); fresh(kind, life); }
          }
          continue;
        }
        if (size >= ROAM.riderSize && !this.roamers(den.gang, 'rider').length && worth(stash) >= ROAM.riderStash) {
          this.spend(stash, ROAM.riderPrice);
          fresh('rider', ROAM.riderLife);
        }
        if (size >= ROAM.tollSize && this.roamers(den.gang, 'toll').length < (size >= ROAM.riderSize ? 2 : 1) && worth(stash) >= ROAM.tollStash) {
          this.spend(stash, ROAM.tollPrice);
          fresh('toll', ROAM.tollLife);
        }
      }
    },
    bandit(u) {
      if (!u.kind) return bandit.call(this, u);
      const den = this.hideoutOf(u.gang);
      if (!den) { u.gone = true; return; }
      return u.kind === 'rider' ? this.rider(u, den.at) : this.toller(u, den.at);
    },
    // Anyone who could hurt them, close by.
    menace(u) {
      return this.alive('warden', 'hero').find(w => !w.sunk && !this.home(w.pos) && this.distance(u.pos, w.pos) <= 2);
    },
    rider(u, den) {
      const atDen = u.pos.join(',') === den.join(',');
      const loot = Object.values(u.hold).some(n => n > 0);
      const toDen = () => this.march(u, p => p.join(',') === den.join(','), ROAM.riderSpeed);
      if (u.cool > 0) u.cool--;
      if (loot || u.cool > 0 || this.menace(u) || u.hull < ROAM.riderLife) {
        u.goal = loot ? 'racing home with loot' : u.cool > 0 ? 'riding home after a strike' : this.menace(u) ? 'riding clear of the wardens' : 'riding home hurt';
        toDen();
        if (u.pos.join(',') === den.join(',')) {
          for (const good of Object.keys(u.hold)) this.economy.move(u.hold, this.economy.at(den), good, u.hold[good]);
          if (u.hull < ROAM.riderLife && this.turn % 2) u.hull++;
        }
        return;
      }
      const mark = this.nearest(u, this.alive('wagon').filter(w => !w.sunk && !this.home(w.pos) && this.distance(den, w.pos) <= (u.gang === RIVAL ? ROAM.jackals.reach : ROAM.riderReach) && !(u.gang === RIVAL && !w.mine)))
        .find(w => this.walk(u.pos, p => this.distance(p, w.pos) <= 1).length || this.distance(u.pos, w.pos) <= 1);
      if (!mark) {
        u.goal = 'waiting at the den';
        if (!atDen) toDen();
        return;
      }
      if (this.distance(u.pos, mark.pos) > 1) this.march(u, p => this.distance(p, mark.pos) <= 1, ROAM.riderSpeed);
      u.goal = 'riding down a wagon';
      if (this.distance(u.pos, mark.pos) <= 1) { this.rob(u, mark); u.cool = 3; }
    },
    toller(u, den) {
      if (this.menace(u)) {
        u.goal = 'slipping away';
        this.march(u, p => p.join(',') === den.join(','), 3);
        return;
      }
      const near = u.gang === RIVAL ? [3, 12] : ROAM.tollNear;
      if (!u.post || this.home(u.post)) {
        const spots = [...this.roads.keys()].map(k => k.split(',').map(Number)).filter(p =>
          !this.wet(p) && !this.home(p) && this.distance(p, den) >= near[0] && this.distance(p, den) <= near[1]);
        if (!spots.length) { u.gone = true; return; }
        u.post = this.pick(spots);
      }
      const at = u.pos.join(',') === u.post.join(',');
      if (!at) {
        u.goal = 'taking a post on the road';
        this.march(u, p => p.join(',') === u.post.join(','), 2);
        return;
      }
      // Whoever passed this turn is stopped, wherever they got to.
      const passed = this.alive('wagon').find(w => !w.sunk && !this.home(w.pos) && !(u.gang === RIVAL && !w.mine) && !(w.halt > 0) && !(w.pass > this.turn)
        && [w.pos, ...w.trail.slice(-6)].some(p => this.distance(p, u.pos) <= 1));
      if (passed) {
        passed.halt = ROAM.halt;
        passed.pass = this.turn + ROAM.immune;
        u.goal = 'stopping a wagon';
        if (passed.mine && this.note) this.note(`${this.called ? this.called(passed) : 'Your wagon'} was stopped on the road by tollmen of the ${u.gang}.`);
      } else u.goal = 'watching the road';
    },
  });
})();
