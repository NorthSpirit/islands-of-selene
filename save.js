// Saving and loading. The whole world is flattened into plain JSON (shared references kept, so two things
// that point at the same unit or hex still do afterwards) and rebuilt the same way.
const SAVE_FORMAT = 3; // 3: four rival houses (2: the larger map)
const SAVE_CLASSES = { World, Economy };

function packWorld(world) {
  const ids = new Map(), nodes = [];
  const enc = v => {
    if (v === undefined || typeof v === 'function' || typeof v === 'symbol') return undefined;
    if (v === null || typeof v !== 'object') return typeof v === 'number' && !isFinite(v) ? { $n: String(v) } : v;
    if (v === world.map) return { $map: 1 }; // The map comes back from map.json (plus the roads, kept apart).
    if (ids.has(v)) return { $r: ids.get(v) };
    const id = nodes.length;
    ids.set(v, id);
    nodes.push(null);
    let node;
    if (Array.isArray(v)) node = { t: 'a', v: Array.from(v, x => { const e = enc(x); return e === undefined ? null : e; }) };
    else if (v instanceof Map) node = { t: 'm', v: [...v].map(([k, x]) => [enc(k), enc(x)]) };
    else if (v instanceof Set) node = { t: 's', v: [...v].map(x => enc(x)) };
    else {
      const name = v.constructor && v.constructor !== Object ? v.constructor.name : null;
      node = { t: 'o', c: name, v: {} };
      for (const k of Object.keys(v)) {
        const e = enc(v[k]);
        if (e !== undefined) node.v[k] = e;
      }
    }
    nodes[id] = node;
    return { $r: id };
  };
  const root = enc(world);
  return { root, nodes };
}

function unpackWorld(packed, map) {
  const { root, nodes } = packed;
  const objs = nodes.map(n => n.t === 'a' ? [] : n.t === 'm' ? new Map() : n.t === 's' ? new Set()
    : Object.create(n.c && SAVE_CLASSES[n.c] ? SAVE_CLASSES[n.c].prototype : Object.prototype));
  const dec = v => {
    if (v === null || typeof v !== 'object') return v;
    if (v.$r !== undefined) return objs[v.$r];
    if (v.$map) return map;
    if (v.$n !== undefined) return Number(v.$n);
    return v;
  };
  nodes.forEach((n, i) => {
    const o = objs[i];
    if (n.t === 'a') for (const x of n.v) o.push(dec(x));
    else if (n.t === 'm') for (const [k, x] of n.v) o.set(dec(k), dec(x));
    else if (n.t === 's') for (const x of n.v) o.add(dec(x));
    else for (const k of Object.keys(n.v)) o[k] = dec(n.v[k]);
  });
  const world = dec(root);
  restoreGoals(world);
  return world;
}

// A trip's destination test is a function, which JSON cannot hold: it is rebuilt from where the trip is going.
function restoreGoals(world) {
  for (const u of world.units) {
    for (const trip of [u.trip, u.trip && u.trip.buy]) {
      if (!trip || !trip.at || typeof trip.goal === 'function') continue;
      const at = trip.at;
      trip.goal = u.type === 'wagon' ? p => p.join(',') === at.join(',') : p => world.distance(p, at) === 1;
    }
  }
}
