// The right-hand panel. Set its values from outside.
const TERRAIN = {
  grass: 'Grassland', forest: 'Forest', mountain: 'Mountain',
  sand: 'Beach', pond: 'Healing spring', reef: 'Reef', rocks: 'Sea stacks', shallow: 'Shallow water', deep: 'Deep water',
};
const AFLOAT = ['whale', 'dolphin'];
const cap = word => word[0].toUpperCase() + word.slice(1);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
// A small picture of a unit, drawn by the same code as the map.
const portrait = (u, size) => {
  const dpr = window.devicePixelRatio || 1, canvas = el('canvas', 'pic');
  canvas.width = canvas.height = size * dpr;
  canvas.style.width = canvas.style.height = size + 'px';
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  if (u.ghost) g.globalAlpha = .45;
  drawUnit(g, u.type, size / 2, size * .57, size * .44, u.kind ? u.gang + '|' + u.kind : u.gang || u.name, u.afloat, u.mine, u.captor, u.rival);
  canvas.classList.add(HULL[u.type] || AFLOAT.includes(u.type) || u.afloat ? 'sea' : 'land');
  return canvas;
};
const chips = text => {
  const row = el('div', 'chips');
  const items = text.split(', ').filter(Boolean);
  for (const item of items) row.append(el('span', /^\d/.test(item) ? 'chip' : 'chip none', item));
  return row;
};

class InfoPanel extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <h2><span class="turn">Turn 1</span> <span class="zoom">Zoom: 100%</span></h2>
      <p class="ships muted"></p>
      <div class="sel"></div>
      <p class="muted hint">Drag to slide. Tap a hexagon to select it, and tap it again to follow its unit. Tap your hero twice to move him.</p>
      <p class="size muted">Field: loading</p>`;
    this.selected = null;
  }
  set size([wide, tall]) {
    this.querySelector('.size').textContent = `Field: ${wide} wide, ${tall} tall`;
  }
  set turn(n) {
    this.querySelector('.turn').textContent = `Turn ${n} \u00B7 ${seasonOf(n).name}` + (this.seaText ? ` \u00B7 ${this.seaText}` : '');
  }
  set sea(text) {
    this.seaText = text;
  }
  set ships(text) {
    this.querySelector('.ships').textContent = text;
  }
  set zoom(z) {
    this.querySelector('.zoom').textContent = `Zoom: ${Math.round(z * 100)}%`;
  }
  set selected(hex) {
    const box = this.querySelector('.sel');
    if (!hex) {
      box.replaceChildren(el('div', 'card empty', 'Nothing selected'));
      return;
    }
    const parts = [];
    // Where: the terrain, and what stands on it.
    const place = el('div', 'card place');
    const swatch = hex.tile || el('span', 'swatch');
    swatch.classList.add('tile');
    const label = el('div');
    const title = hex.name || (hex.feature ? cap(hex.feature) : TERRAIN[hex.terrain] || hex.terrain);
    const facts = [
      hex.name && hex.feature && !hex.name.includes(cap(hex.feature)) ? cap(hex.feature) : null,
      title === (TERRAIN[hex.terrain] || hex.terrain) ? null : TERRAIN[hex.terrain] || hex.terrain,
      hex.size > 1 ? `${hex.size} hexes` : null,
      hex.road ? 'road' : null,
      hex.river ? `river ${hex.river}` : null,
    ].filter(Boolean);
    label.append(el('strong', null, title), el('small', null, facts.join(' · ')),
      el('small', null, `Column ${hex.col + 1}, row ${hex.row + 1}`));
    place.append(swatch, label);
    parts.push(place);
    if (hex.hero) parts.push(el('div', 'note hero', hex.hero));

    // What is known about the place itself.
    const notes = [];
    for (const line of hex.goods || []) {
      const prosperity = line.match(/^Prosperity: (\d+) \((.+)\)$/);
      const stock = line.match(/^(Inventory|Store|Loot): (.*)$/);
      if (prosperity) {
        const score = +prosperity[1], bar = el('div', 'meter'), fill = el('i');
        fill.style.width = score + '%';
        fill.style.background = score >= 75 ? '#1d9e75' : score >= 50 ? '#7cb342' : score >= 25 ? '#e0a020' : '#d04030';
        bar.append(fill);
        const head = el('div', 'row', null);
        head.append(el('span', null, 'Prosperity'), el('span', null, `${score} · ${prosperity[2]}`));
        notes.push(head, bar);
      } else if (/ turns? left: /.test(line)) {
        notes.push(el('div', 'event', line));
      } else if (stock) {
        notes.push(el('div', 'muted small', stock[1] === 'Loot' ? 'Loot' : stock[1] === 'Store' ? 'In store' : 'Holds'),
          chips(stock[2]));
      } else if (line.startsWith('The people are hungry')) {
        notes.push(el('div', 'event hungry', line));
      } else {
        notes.push(el('div', 'note', line));
      }
    }
    // The Mansion's two production slots.
    if (hex.slots) {
      notes.push(el('div', 'muted small', 'Mansion slots'));
      hex.slots.forEach((chosen, i) => {
        const row = el('label', 'slot', `Slot ${i + 1} makes `);
        const list = document.createElement('select');
        list.append(...hex.choices.map(good => new Option(good, good, false, good === chosen)));
        list.onchange = () => this.dispatchEvent(new CustomEvent('craft', { detail: [i, list.value] }));
        row.append(list);
        notes.push(row);
      });
    }
    if (hex.mansion?.sights != null) notes.push(el('div', hex.mansion.sights ? 'event hungry' : 'note', hex.mansion.sights
      ? `Watchtower: ${hex.mansion.sights} bandit or pirate ${hex.mansion.sights === 1 ? 'ship' : 'ships'} in sight, ringed in red.` : 'Watchtower: all quiet.'));
    if (notes.length) {
      const card = el('div', 'card');
      card.append(...notes);
      parts.push(card);
    }
    if (hex.mansion) parts.push(...this.mansionRows(hex.mansion));

    // The units here, each with its picture.
    for (const u of hex.units) {
      const [, colour] = unitFaction(u);
      const card = el('div', 'card unit');
      card.style.setProperty('--faction', colour);
      const body = el('div', 'body');
      const name = el('div', 'name');
      name.append(el('strong', null, u.called || cap(u.kind === 'toll' ? 'tollman' : u.kind || u.type)), el('small', null, u.called ? `${cap(u.kind === 'toll' ? 'tollman' : u.kind || u.type)}${u.exp ? ' \u00B7 ' + u.exp.rank : ''}` : (u.name || '')));
      const pin = el('button', 'small pin' + (u.following ? ' on' : ''), u.following ? 'Following' : 'Follow');
      pin.onclick = () => this.dispatchEvent(new CustomEvent('follow', { detail: u.unit }));
      name.append(pin);
      body.append(name);
      if (u.following) card.classList.add('following');
      if (u.goal) body.append(el('div', 'goal', cap(u.goal)));
      if (u.exp) {
        const bar = el('div', 'meter xp'), fill = el('i');
        fill.style.width = (u.exp.next ? 100 * (u.exp.xp - u.exp.floor) / (u.exp.next - u.exp.floor) : 100) + '%';
        fill.style.background = '#d4a017';
        bar.append(fill);
        const row = el('div', 'row');
        row.append(el('span', null, `Level ${u.exp.level}`), el('span', null, u.exp.next ? `${u.exp.xp}/${u.exp.next} xp` : 'at the top'));
        body.append(row, bar);
      }
      if (u.hull) {
        const bar = el('div', 'meter hull'), fill = el('i');
        fill.style.width = (100 * u.now / u.max) + '%';
        fill.style.background = u.now > u.max / 2 ? '#4caf50' : '#e0503c';
        bar.append(fill);
        const row = el('div', 'row');
        row.append(el('span', null, u.label), el('span', null, u.hull));
        body.append(row, bar);
      }
      if (u.carries) body.append(chips(u.carries));
      card.append(portrait(u, 64), body);
      parts.push(card);
    }
    if (hex.crew) parts.push(...this.crewRows(hex.crew));
    box.replaceChildren(...parts);
  }
  // Buildings to buy, and the books, shown when the Mansion is selected.
  mansionRows({ upgrades, ledger, works, rival, standing }) {
    const send = (name, detail) => this.dispatchEvent(new CustomEvent(name, { detail }));
    const sign = n => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n);
    const shop = el('div', 'card');
    shop.append(el('strong', null, 'Upgrades'));
    for (const b of upgrades) {
      const row = el('div', 'upgrade' + (b.built ? ' built' : ''));
      const text = el('div');
      text.append(el('div', 'name', b.label), el('small', null, b.note));
      const button = el('button', 'small', b.built ? 'Built' : `Build ${b.cost}`);
      button.disabled = b.built || !b.ok;
      button.onclick = () => send('build', b.key);
      row.append(text, button);
      shop.append(row);
    }
    const books = el('div', 'card');
    const line = (label, value, cls) => {
      const row = el('div', 'row' + (cls ? ' ' + cls : ''));
      row.append(el('span', null, label), el('span', null, value));
      return row;
    };
    books.append(el('strong', null, 'Ledger'),
      line('Last 10 turns', `${sign(ledger.in10)} in, ${sign(-ledger.out10)} out`),
      line(`Last ${ledger.span} ${ledger.span === 1 ? 'turn' : 'turns'}`, `${sign(ledger.net50)} (${sign(ledger.rate)} per 10)`),
      line('Upkeep', `${ledger.upkeep} per 10 turns`));
    for (const u of ledger.crew) books.append(line(u.title, `${sign(u.recent)} lately, ${sign(u.total)} in all`, u.recent < 0 ? 'loss' : ''));
    if (works && (works.roads || works.lights || works.yields || works.notices.length)) {
      books.append(line('Roads built', `${works.roads} hexes`), line('Improved', `${works.lights + works.yields} places`),
        line('Spent on works', works.spent));
      for (const n of works.notices) books.append(el('div', 'muted small', n));
    }
    if (standing) {
      // Standing is long, so it folds away behind a heading that still shows where you stand.
      const sign = n => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n);
      const fold = el('details', 'standing');
      fold.open = !!this.standingOpen;
      fold.addEventListener('toggle', () => { this.standingOpen = fold.open; });
      fold.append(el('summary', null, `Standing: you ${standing.you} v ${standing.rival}${standing.leader ? ' (' + standing.leader.replace(/ (House|Keep)$/, '') + ')' : ''}`));
      for (const party of standing.parties) {
        const row = el('div', 'party'), head = el('div', 'row'), dot = el('i', 'dot'), meter = el('div', 'meter'), fill = el('i');
        dot.style.background = party.colour;
        const name = el('span', null, party.name);
        name.prepend(dot);
        head.append(name, el('span', party.key === 'you' && party.pays < 0 ? 'loss' : null, `${party.score} \u00B7 paid ${sign(party.pays)}%`));
        fill.style.width = party.score + '%';
        fill.style.background = party.colour;
        meter.append(fill);
        row.append(head, meter);
        const bits = [party.leads.length ? `leads in ${party.leads.join(', ')}` : 'leads nowhere yet'];
        if (party.wealth != null) bits.push(`wealth ${party.wealth}`);
        row.append(el('div', 'muted small', bits.join(' \u00B7 ')));
        fold.append(row);
      }
      for (const n of standing.log) fold.append(el('div', 'muted small', n));
      books.prepend(fold);
    }
    if (rival) books.append(line(rival.gang, rival.away == null ? 'no hideout now' : `${rival.members} members, den ${rival.away} hexes away`, rival.away != null && rival.members >= 4 ? 'loss' : ''));
    books.append(el('div', 'muted small', `Spent so far: crew ${ledger.spentCrew}, buildings ${ledger.spentBuilding}, wages ${ledger.wages}, stolen ${ledger.stolen}.`));
    return [shop, books];
  }
  // Hiring and orders, shown when the Mansion or the city is selected.
  crewRows({ hire, units }) {
    const send = (name, detail) => this.dispatchEvent(new CustomEvent(name, { detail }));
    const rows = [el('h2', null, 'Your crew')];
    const shop = el('div', 'shop');
    for (const h of hire) {
      const button = el('button', 'hire');
      button.append(portrait({ type: h.type, mine: true }, 40),
        el('span', null, `${h.label}`), el('small', null, `${h.cost}${h.upkeep ? ` + ${h.upkeep}/10 turns` : ''}`));
      button.disabled = !h.ok;
      button.onclick = () => send('hire', h.type);
      shop.append(button);
    }
    rows.push(shop);
    for (const u of units) {
      const card = el('div', 'card unit');
      card.style.setProperty('--faction', TEAM.light);
      const list = document.createElement('select');
      list.append(...u.options.map(([value, label]) => new Option(label, value, false, value === u.order)));
      list.onchange = () => send('order', [u.id, list.value]);
      const bye = el('button', 'small', 'Dismiss');
      bye.onclick = () => send('dismiss', u.id);
      const body = el('div', 'body');
      body.append(el('strong', null, u.title), el('div', 'goal', u.status), list, bye);
      card.append(portrait({ type: u.type, mine: true }, 64), body);
      rows.push(card);
    }
    return rows;
  }
}
customElements.define('info-panel', InfoPanel);
