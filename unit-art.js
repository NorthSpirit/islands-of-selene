// Draws one unit, centred on x, y. R is the hex radius.
const GANG_LOOK = { 'Red Foxes': '#d63b2f', 'Violet Crows': '#8a3fc2', 'Yellow Adders': '#f0c419', 'Teal Stoats': '#1aa6a0', 'Ember Jackals': '#f08a24' };
// Your team colour: the main shade, a lighter one for shields and pips, and its rgb for town roofs.
const TEAM = { main: '#1f9d55', light: '#1fd15a', rgb: [31, 176, 79] };
function setTeam(hex) {
  const n = parseInt(hex.slice(1), 16), rgb = [n >> 16, (n >> 8) & 255, n & 255];
  const lift = rgb.map(v => Math.min(255, Math.round(v + (255 - v) * .3)));
  TEAM.main = hex;
  TEAM.light = '#' + lift.map(v => v.toString(16).padStart(2, '0')).join('');
  TEAM.rgb = rgb;
}
// How your hero looks: skin, hair and build. The look is chosen in the Customize pop-up.
const HERO_SKINS = { pale: '#f6dcc6', normal: '#e8b98f', olive: '#c49a62', dark: '#7b4b2e' };
const HERO_HAIR = ['#1b1b1d', '#5a3a21', '#d9b95b', '#b5461f', '#d8d8dc'];
const HERO_LOOK = { skin: 'normal', hair: '#5a3a21', build: 'male' };
function setHeroLook(look) {
  if (!look) return;
  if (HERO_SKINS[look.skin]) HERO_LOOK.skin = look.skin;
  if (/^#[0-9a-f]{6}$/i.test(look.hair || '')) HERO_LOOK.hair = look.hair;
  if (look.build === 'male' || look.build === 'female') HERO_LOOK.build = look.build;
  for (const k of Object.keys(UNIT_NUDGE)) if (k.startsWith('hero|')) delete UNIT_NUDGE[k];
}
// Whose side a unit is on, for shields and the information panel: [kind, colour].
function unitFaction(u) {
  if (u.mine || u.type === 'hero') return ['mine', TEAM.light];
  if (u.captor) return ['pirates', '#1c1c1e'];
  if (u.rival) return ['civil', typeof u.rival === 'string' ? u.rival : '#f08a24'];
  if (u.gang) return ['gang:' + u.gang, GANG_LOOK[u.gang] || '#888'];
  if (['pirate ship', 'raider', 'skiff', 'smuggler'].includes(u.type)) return ['pirates', '#1c1c1e'];
  if (['guard ship', 'escort', 'warden'].includes(u.type)) return ['guard', '#2457a6'];
  if (['wagon', 'hunter', 'boat', 'fishing boat', 'whaler', 'great ship'].includes(u.type)) return ['civil', '#59a9e8'];
  return ['other', '#8a8f98'];
}
// A darker (or, above 1, lighter) version of a colour.
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0')).join('');
}
// Every sprite is nudged so the middle of its drawing sits on the hex centre. The nudge is measured
// once per sprite, by drawing it on a scratch canvas and finding where the ink is.
const UNIT_NUDGE = {};
let measuring = false;
function unitNudge(type, name, kind, afloat) {
  const key = `${type}|${name}|${kind}|${!!afloat}`;
  if (UNIT_NUDGE[key]) return UNIT_NUDGE[key];
  let nudge = [0, 0];
  try {
    const c = document.createElement('canvas'), n = 120;
    c.width = c.height = n;
    const g = c.getContext('2d');
    measuring = true;
    drawUnit(g, type, n / 2, n / 2, 28, kind ? `${name}|${kind}` : name, afloat, false, false, false);
    measuring = false;
    const d = g.getImageData(0, 0, n, n).data;
    let x0 = n, x1 = -1, y0 = n, y1 = -1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 >= 0) nudge = [(x0 + x1 + 1) / 2 - n / 2, (y0 + y1 + 1) / 2 - n / 2];
  } catch (e) { measuring = false; }
  return (UNIT_NUDGE[key] = nudge);
}
function drawUnit(g, type, x, y, R, name, afloat, mine, captured, rival) {
  let kind = '';
  if (type === 'bandit' && String(name).includes('|')) [name, kind] = name.split('|');
  const s = R / 28;
  const shape = (color, points) => {
    g.beginPath();
    points.forEach(([a, b]) => g.lineTo(a, b));
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  const dot = (cx, cy, r, color) => {
    g.beginPath();
    g.arc(cx, cy, r, 0, 7);
    g.fillStyle = color;
    g.fill();
  };
  const line = (color, width, points) => {
    g.beginPath();
    points.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  };
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  if (!measuring) { const [nx, ny] = unitNudge(type, name, kind, afloat); g.translate(-nx, -ny); }
  g.lineCap = 'round';
  if (type === 'wagon') {
    g.beginPath();
    g.arc(0, 1, 13, Math.PI, 0);
    g.fillStyle = '#fbf3df';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#5a3a1a';
    g.stroke();
    shape('#8a5a2b', [[-15, 1], [15, 1], [13, 9], [-13, 9]]);
    dot(-9, 11, 5, '#2e1f10');
    dot(9, 11, 5, '#2e1f10');
  } else if (type === 'boat') {
    shape('#6b4323', [[-16, 5], [16, 5], [9, 13], [-9, 13]]);
    line('#2e1f10', 2, [[0, 5], [0, -16]]);
    shape('#fff', [[2, -15], [15, 2], [2, 2]]);
    shape('#e6e6e6', [[-2, -10], [-11, 2], [-2, 2]]);
  } else if (type === 'fishing boat') {
    shape('#b23a2e', [[-15, 4], [15, 4], [10, 12], [-10, 12]]);
    shape('#fff', [[-10, -5], [0, -5], [0, 4], [-10, 4]]);
    dot(-5, -1, 2.5, '#14385c');
    line('#2e1f10', 2, [[3, 4], [15, -13]]);
    line('#2e1f10', 1, [[15, -13], [16, 8]]);
  } else if (type === 'whale') {
    g.beginPath();
    g.ellipse(-2, 4, 13, 8, 0, 0, 7);
    g.fillStyle = '#22303f';
    g.fill();
    shape('#22303f', [[8, 4], [17, -5], [16, 3], [20, 8]]);
    dot(-9, 2, 1.8, '#fff');
    line('#fff', 2, [[-6, -5], [-8, -12], [-12, -13]]);
    line('#fff', 2, [[-6, -5], [-4, -13], [0, -14]]);
  } else if (type === 'great ship') {
    shape('#4a2c17', [[-23, 2], [-17, 4], [17, 4], [24, -2], [17, 15], [-16, 15]]);
    line('#e0b84c', 2, [[-18, 8], [19, 8]]);
    for (const [mx, top] of [[-12, -15], [1, -22], [14, -14]]) {
      line('#2e1f10', 2, [[mx, 4], [mx, top]]);
      shape('#fdf6e3', [[mx - 7, top + 3], [mx + 6, top + 3], [mx + 8, top + 12], [mx - 6, top + 12]]);
    }
    shape('#b23a2e', [[1, -22], [11, -25], [1, -28]]);
  } else if (type === 'pirate ship') {
    shape('#1c1c1e', [[-18, 4], [19, 2], [13, 14], [-13, 14]]);
    line('#1c1c1e', 2, [[-6, 4], [-6, -18]]);
    line('#1c1c1e', 2, [[8, 4], [8, -13]]);
    shape('#2b2b30', [[-15, -14], [2, -14], [4, -2], [-13, -2]]);
    shape('#2b2b30', [[3, -10], [15, -10], [16, 0], [4, 0]]);
    dot(-6, -9, 3, '#fff');
    shape('#c0392b', [[-6, -18], [5, -21], [-6, -24]]);
  } else if (type === 'gulls' || type === 'songbirds') {
    // A small flock, each bird a pair of raised wings.
    const gull = type === 'gulls';
    const flock = gull ? [[-9, -6, 7], [7, -12, 6], [6, 4, 5]] : [[-10, -3, 5], [1, -11, 4], [10, -2, 4.5], [-1, 5, 3.5]];
    g.scale(1.4, 1.4); // Big enough to notice when zoomed out.
    for (const [bx, by, w] of flock) {
      const wings = [[bx - w, by - w * .35], [bx - w * .45, by - w * .55], [bx, by], [bx + w * .45, by - w * .55], [bx + w, by - w * .35]];
      if (gull) line('#31455c', 3.6, wings);
      line(gull ? '#fff' : '#3b2a20', gull ? 2 : 2.2, wings);
    }
  } else if (type === 'hero' && afloat) {
    shape('#7a4a20', [[-17, 4], [17, 4], [11, 14], [-11, 14]]);
    line('#2e1f10', 2, [[0, 4], [0, -19]]);
    shape(TEAM.main, [[2, -18], [16, 1], [2, 1]]);
    shape('#ffd21f', [[-2, -15], [-13, 1], [-2, 1]]);
  } else if (type === 'hero') {
    const skin = HERO_SKINS[HERO_LOOK.skin], hair = HERO_LOOK.hair, woman = HERO_LOOK.build === 'female';
    if (woman) shape(hair, [[-5.5, -12], [-8, -1], [-5, 2], [5, 2], [8, -1], [5.5, -12]]); // Long hair falls behind the shoulders.
    line('#2b2b30', woman ? 3 : 3.8, [[-3, 6], [-5, 14]]);
    line('#2b2b30', woman ? 3 : 3.8, [[3, 6], [5, 14]]);
    shape('#12663a', woman ? [[-14, 11], [-6, -6], [2, -6], [0, 11]] : [[-14, 10], [-7, -6], [2, -6], [0, 10]]);
    // A man is broad in the shoulder and straight down; a woman is narrower at the shoulder and the tunic flares at the hem.
    shape(TEAM.main, woman ? [[-4, -7], [4, -7], [3, 1], [9.5, 10], [-9.5, 10], [-3, 1]] : [[-8, 9], [-6.5, -7], [7, -7], [9, 9]]);
    line('#ffd21f', 2, woman ? [[-3.5, 1], [4, 1]] : [[-6, 2], [7, 2]]);
    dot(0, -10.8, 5.5, hair);
    dot(0, -9.4, 4.7, skin);
    if (woman) { dot(-4.6, -9, 1.6, hair); dot(4.6, -9, 1.6, hair); } else dot(0, -13.4, 3.4, hair);
    line('#e8e8e8', 3, [[10, 8], [15, -14]]);
    line('#ffd21f', 2.5, [[8, 0], [15, 2]]);
  } else if (type === 'privateer') {
    shape('#16301f', [[-19, 3], [20, 1], [13, 14], [-13, 14]]);
    line('#2e1f10', 2.5, [[0, -17], [0, 3]]);
    shape(TEAM.main, [[2, -17], [16, 1], [2, 1]]);
    shape('#16301f', [[-2, -13], [-13, 1], [-2, 1]]);
    line('#ffd21f', 2, [[-14, 8], [14, 8]]);
    line('#2e1f10', 1.5, [[0, -17], [0, -26]]);
    shape('#16301f', [[0, -26], [10, -23], [0, -20]]);
    dot(4, -23, 1.8, '#ffd21f');
  } else if (type === 'outlaw') {
    line('#222', 3, [[-3, 6], [-5, 13]]);
    line('#222', 3, [[3, 6], [5, 13]]);
    shape('#2c3a2e', [[-8, 8], [0, -7], [8, 8]]);
    shape(TEAM.main, [[-5, -4], [5, -4], [0, 3]]);
    dot(0, -8, 5, '#e8b98f');
    shape('#222', [[-5, -8], [5, -8], [4, -5], [-4, -5]]);
    shape('#16301f', [[-8, -10], [0, -19], [8, -10]]);
    line('#c9ced4', 2, [[6, 3], [13, -5]]);
    line('#ffd21f', 1.5, [[-9, -10], [9, -10]]);
  } else if (type === 'skiff') {
    shape('#1c1c1e', [[-13, 6], [14, 4], [8, 12], [-9, 12]]);
    line('#1c1c1e', 2, [[-2, 6], [-2, -14]]);
    shape('#8e1f1f', [[0, -14], [13, 2], [0, 2]]);
    dot(4, -3, 2.2, '#fff');
  } else if (type === 'smuggler') {
    shape('#5a4a3a', [[-15, 5], [15, 5], [10, 13], [-10, 13]]);
    line('#2e1f10', 2, [[2, 5], [2, -14]]);
    shape('#6d7480', [[0, -13], [-12, 2], [0, 2]]);
    shape('#b98a4a', [[5, -2], [12, -2], [12, 5], [5, 5]]);
    line('#5a3a1a', 1, [[5, -2], [12, 5]]);
    dot(-14, 1, 2.5, '#ffd84d');
  } else if (type === 'raider') {
    // Between a skiff and a pirate ship: a black sloop with a red sail and a skull on it.
    shape('#1c1c1e', [[-18, 3], [-14, 5], [15, 5], [19, 0], [13, 14], [-12, 14]]);
    line('#8e1f1f', 2, [[-14, 9], [14, 9]]);
    line('#2e1f10', 2, [[-1, 5], [-1, -17]]);
    shape('#7a1717', [[1, -16], [16, 1], [1, 3]]);
    shape('#3a3a3d', [[-3, -11], [-13, 2], [-3, 2]]);
    dot(7, -5, 2.4, '#f4f0e6');
    shape('#1c1c1e', [[-1, -17], [-10, -19], [-1, -22]]);
  } else if (type === 'escort') {
    // A sleek pale-blue convoy ship with white sails and a blue pennant.
    shape('#4d8fd0', [[-20, 2], [-14, 5], [15, 5], [21, 0], [14, 14], [-13, 14]]);
    line('#fdf6e3', 2, [[-14, 9], [15, 9]]);
    line('#2e1f10', 2, [[-6, 5], [-6, -16]]);
    line('#2e1f10', 2, [[8, 5], [8, -18]]);
    shape('#fdf6e3', [[-5, -14], [-18, 3], [-5, 3]]);
    shape('#fdf6e3', [[9, -17], [20, 3], [9, 3]]);
    dot(-3, -4, 2.2, '#2457a6');
    shape('#2457a6', [[8, -18], [0, -21], [8, -24]]);
  } else if (type === 'whaler') {
    shape('#2f6150', [[-17, 4], [17, 4], [11, 13], [-11, 13]]);
    line('#2e1f10', 2, [[-4, 4], [-4, -16]]);
    shape('#efe3c2', [[-13, -13], [3, -13], [4, -1], [-12, -1]]);
    line('#2e1f10', 2.5, [[5, 3], [19, -9]]);
    shape('#c9ced4', [[21, -11], [14, -10], [19, -4]]);
  } else if (type === 'guard ship' && name === 'Stormward') {
    // Two masts, crimson hull and golden sails with a lightning bolt.
    shape('#8e2036', [[-21, 0], [-14, 4], [15, 4], [21, -3], [15, 14], [-14, 14]]);
    line('#e8e8e8', 2, [[-15, 8], [15, 8]]);
    line('#2e1f10', 2, [[-8, 4], [-8, -17]]);
    line('#2e1f10', 2, [[8, 4], [8, -20]]);
    shape('#f2b830', [[-16, -14], [-2, -14], [-1, -1], [-15, -1]]);
    shape('#f2b830', [[0, -18], [17, -18], [16, -1], [1, -1]]);
    shape('#1d2b53', [[11, -16], [5, -8], [9, -8], [6, -2], [14, -11], [10, -11]]);
    shape('#8e2036', [[8, -20], [-1, -23], [8, -25]]);
  } else if (type === 'guard ship' && name === 'Dawnstar') {
    // Long green hull, two white triangular sails and a golden sun.
    shape('#1f6b48', [[-22, 2], [22, 2], [14, 14], [-13, 14]]);
    line('#e0b84c', 2, [[-16, 8], [17, 8]]);
    line('#2e1f10', 2, [[-3, 4], [-3, -21]]);
    shape('#fdf6e3', [[-1, -20], [18, 0], [-1, 0]]);
    shape('#fdf6e3', [[-5, -14], [-18, 0], [-5, 0]]);
    dot(5, -5, 4.5, '#f2b830');
    shape('#f2b830', [[-3, -21], [-13, -24], [-3, -26]]);
  } else if (type === 'guard ship') {
    shape('#1f4e8c', [[-19, 3], [20, 1], [13, 14], [-13, 14]]);
    line('#e0b84c', 2, [[-15, 8], [15, 8]]);
    line('#2e1f10', 2, [[0, 4], [0, -20]]);
    shape('#fff', [[-13, -16], [13, -16], [11, 0], [-11, 0]]);
    line('#c0392b', 3, [[0, -14], [0, -2]]);
    line('#c0392b', 3, [[-7, -9], [7, -9]]);
    shape('#e0b84c', [[1, -20], [11, -23], [1, -26]]);
  } else if (type === 'dolphin') {
    g.beginPath();
    g.arc(0, 8, 13, Math.PI * 1.05, Math.PI * 1.9);
    g.strokeStyle = '#d9e8f2';
    g.lineWidth = 8;
    g.stroke();
    g.strokeStyle = '#4d6f8c';
    g.lineWidth = 6;
    g.stroke();
    shape('#4d6f8c', [[-3, -6], [1, -15], [5, -5]]);
    shape('#4d6f8c', [[-12, 3], [-18, 11], [-9, 9]]);
    shape('#4d6f8c', [[10, -1], [18, 4], [11, 5]]);
  } else if (type === 'bandit' && kind === 'rider') {
    const colour = GANG_LOOK[name];
    // A rider on a lean horse.
    line('#4a3220', 3, [[-12, 6], [-14, 14]]); line('#4a3220', 3, [[-5, 7], [-6, 14]]);
    line('#4a3220', 3, [[7, 7], [8, 14]]); line('#4a3220', 3, [[13, 6], [15, 13]]);
    shape('#7a5230', [[-15, -1], [14, -1], [14, 8], [-15, 8]]);
    shape('#7a5230', [[10, -1], [17, -9], [21, -6], [14, 2]]);
    line('#2b1d10', 2, [[-15, 1], [-20, 7]]);
    shape(colour, [[-6, -1], [-2, -11], [3, -11], [6, -1]]);
    dot(0, -14, 4.5, '#e8b98f');
    shape('#222', [[-4, -15], [4, -15], [3, -12], [-3, -12]]);
    shape(colour, [[-6, -16], [0, -22], [6, -16]]);
    line('#c9ced4', 2, [[6, -4], [14, -12]]);
  } else if (type === 'bandit' && kind === 'toll') {
    const colour = GANG_LOOK[name];
    // A tollman with a rope across the road and a purse.
    line('#222', 3, [[-3, 6], [-5, 13]]);
    line('#222', 3, [[3, 6], [5, 13]]);
    shape(colour, [[-8, 8], [-6, -5], [6, -5], [8, 8]]);
    dot(0, -9, 4.5, '#e8b98f');
    shape(colour, [[-8, -11], [0, -19], [8, -11]]);
    line('#8a6a3a', 2, [[-18, 2], [-9, -1]]);
    line('#8a6a3a', 2, [[9, -1], [18, 2]]);
    line('#8a6a3a', 3, [[-18, -8], [-18, 12]]);
    line('#8a6a3a', 3, [[18, -8], [18, 12]]);
    dot(0, 3, 3, '#e0b84c');
  } else if (type === 'bandit') {
    const colour = GANG_LOOK[name];
    line('#222', 3, [[-3, 6], [-5, 13]]);
    line('#222', 3, [[3, 6], [5, 13]]);
    shape(colour, [[-8, 8], [0, -7], [8, 8]]);
    dot(0, -8, 5, '#e8b98f');
    shape('#222', [[-5, -8], [5, -8], [4, -5], [-4, -5]]); // mask
    // Each gang wears its own headgear.
    if (name === 'Red Foxes') shape(colour, [[-6, -10], [-4, -18], [0, -12], [4, -18], [6, -10]]);
    else if (name === 'Ember Jackals') { shape(colour, [[-7, -10], [-6, -19], [-1, -11]]); shape(colour, [[7, -10], [6, -19], [1, -11]]); }
    else if (name === 'Violet Crows') shape(colour, [[-8, -9], [0, -20], [8, -9]]);
    else if (name === 'Teal Stoats') { dot(-6, -13, 3.5, colour); dot(6, -13, 3.5, colour); shape(colour, [[-6, -9], [0, -12], [6, -9]]); }
    else shape(colour, [[-10, -10], [-4, -12], [-4, -16], [4, -16], [4, -12], [10, -10]]);
    line('#c9ced4', 2, [[6, 3], [13, -5]]);
  } else if (type === 'fort guard') {
    const colour = typeof rival === 'string' ? rival : '#8e1b3a';
    line('#2b2b30', 3, [[-3, 6], [-5, 13]]);
    line('#2b2b30', 3, [[3, 6], [5, 13]]);
    shape(colour, [[-9, 8], [-5, -6], [5, -6], [9, 8]]);
    shape('#2b2b30', [[-5, 0], [5, 0], [5, 3], [-5, 3]]);
    dot(0, -9, 4.5, '#e8b98f');
    shape('#4a4f5c', [[-6, -9], [-6, -16], [6, -16], [6, -9], [3, -9], [3, -11], [-3, -11], [-3, -9]]);
    line('#6b3f1c', 2, [[10, 12], [10, -18]]);
    shape('#c9ced4', [[8, -18], [10, -24], [12, -18]]);
  } else if (type === 'tide raider' || type === 'tide skiff') {
    const colour = typeof rival === 'string' ? rival : '#2e86de', big = type === 'tide raider';
    shape('#23364d', big ? [[-18, 3], [-14, 5], [15, 5], [19, 0], [13, 14], [-12, 14]] : [[-13, 6], [14, 4], [8, 12], [-9, 12]]);
    line(colour, 2.5, big ? [[-14, 9], [14, 9]] : [[-9, 9], [9, 9]]);
    line('#2e1f10', 2, [[-1, 5], [-1, big ? -17 : -13]]);
    shape(colour, big ? [[1, -16], [16, 1], [1, 3]] : [[1, -12], [12, 2], [1, 2]]);
    shape('#f4f0e6', big ? [[-3, -11], [-13, 2], [-3, 2]] : [[-3, -8], [-9, 2], [-3, 2]]);
    if (big) shape('#23364d', [[-1, -17], [-10, -19], [-1, -22]]);
  } else if (type === 'fort cutter') {
    const colour = typeof rival === 'string' ? rival : '#8e1b3a';
    shape('#2b2b30', [[-18, 3], [19, 1], [12, 13], [-12, 13]]);
    line(colour, 2.5, [[-15, 8], [15, 8]]);
    line('#2e1f10', 2, [[0, 4], [0, -18]]);
    shape(colour, [[2, -18], [15, 0], [2, 0]]);
    shape('#c9ced4', [[-2, -17], [-11, 0], [-2, 0]]);
    shape('#4a4f5c', [[0, -18], [-9, -21], [0, -24]]);
  } else if (type === 'warden') {
    line('#2b2b30', 3, [[-3, 6], [-5, 13]]);
    line('#2b2b30', 3, [[3, 6], [5, 13]]);
    shape('#2457a6', [[-8, 8], [-4, -6], [4, -6], [8, 8]]);
    dot(0, -9, 4.5, '#e8b98f');
    shape('#c9ced4', [[-6, -10], [0, -17], [6, -10]]);
    line('#6b3f1c', 2, [[9, 12], [9, -16]]);
    shape('#c9ced4', [[6, -16], [9, -23], [12, -16]]);
    shape('#fff', [[-13, -2], [-3, -2], [-4, 6], [-8, 9], [-12, 6]]);
    line('#2457a6', 2, [[-8, -1], [-8, 7]]);
  } else if (type === 'steward') {
    line('#3a2a18', 3, [[-3, 6], [-5, 13]]);
    line('#3a2a18', 3, [[3, 6], [5, 13]]);
    shape('#8a6a3a', [[-8, 8], [-4, -6], [4, -6], [8, 8]]);
    shape('#d9d2c0', [[-4, -6], [0, -2], [4, -6]]);
    dot(0, -9, 4.5, '#e8b98f');
    shape('#f2c230', [[-6, -11], [-4, -16], [4, -16], [6, -11]]);
    line('#f2c230', 2, [[-7, -11], [7, -11]]);
    line('#6b3f1c', 2, [[9, 12], [9, -10]]);
    line('#8a8f98', 3, [[5, -10], [13, -10]]);
  } else if (type === 'hunter') {
    line('#3a2a18', 3, [[-4, 6], [-6, 13]]);
    line('#3a2a18', 3, [[2, 6], [4, 13]]);
    shape('#2f6b3a', [[-9, 8], [-2, -9], [6, 8]]);
    dot(-2, -10, 4.5, '#e8b98f');
    shape('#1f4a28', [[-8, -11], [-2, -18], [5, -12]]);
    g.beginPath();
    g.arc(6, -1, 11, -1.2, 1.2);
    g.strokeStyle = '#6b3f1c';
    g.lineWidth = 2.5;
    g.stroke();
    line('#222', 1, [[10, -11], [10, 9]]);
  } else if (type === 'sheep') {
    for (const lx of [-6, 4]) line('#3a332c', 2.5, [[lx, 4], [lx, 11]]);
    for (const [cx, cy] of [[-7, 1], [-1, -2], [5, 1], [-1, 3]]) dot(cx, cy, 6, '#fff');
    dot(10, -2, 4, '#3a332c');
  } else {
    const coat = { deer: '#a4662f', wolf: '#4b4f57', goat: '#f4f1ea' }[type];
    const edge = type === 'goat' ? '#4a443c' : coat;
    for (const lx of [-8, -4, 4, 8]) line(edge, 2.5, [[lx, 3], [lx, 12]]);
    g.beginPath();
    g.ellipse(-1, 2, 11, 6.5, 0, 0, 7);
    g.fillStyle = coat;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = edge;
    g.stroke();
    dot(10, -5, 5, coat);
    if (type === 'deer') line('#5c3514', 2, [[5, -17], [9, -9], [15, -17]]);
    if (type === 'wolf') {
      shape(coat, [[6, -8], [8, -15], [11, -9]]);
      line(coat, 4, [[-11, 0], [-17, -5]]);
    }
    if (type === 'goat') line('#4a443c', 2.5, [[9, -9], [6, -14], [1, -13]]);
  }
  // A captured ship flies the black flag.
  if (captured) {
    line('#2e1f10', 1.5, [[-2, -22], [-2, -33]]);
    shape('#111', [[-2, -33], [11, -29], [-2, -25]]);
    dot(3, -29, 1.8, '#fff');
  }
  // A rival house's traders wear its colour (Ember House's is orange).
  if (rival && !mine) {
    const ORANGE = typeof rival === 'string' ? rival : '#f08a24', DARK = typeof rival === 'string' ? shade(rival, .5) : '#7a3d00';
    if (type === 'wagon') {
      g.beginPath(); g.arc(0, 1, 13, Math.PI, 0); g.fillStyle = ORANGE; g.fill(); g.lineWidth = 2; g.strokeStyle = DARK; g.stroke();
      line('#2e1f10', 1.5, [[0, -12], [0, -21]]); shape(DARK, [[0, -21], [9, -18], [0, -15]]);
    } else if (type === 'boat') {
      shape(ORANGE, [[2, -15], [15, 2], [2, 2]]); shape('#c96a12', [[-2, -10], [-11, 2], [-2, 2]]);
      shape(DARK, [[1, -20], [11, -23], [1, -26]]);
    } else if (['hunter', 'fishing boat', 'whaler'].includes(type)) {
      // A house's own hunters, fishers and whalers fly its colour on a pennant.
      line('#2e1f10', 1.5, [[8, -4], [8, -16]]); shape(ORANGE, [[8, -16], [17, -13], [8, -10]]);
    }
  }
  // Your own units wear green and gold over the usual colours.
  if (mine) {
    const GREEN = TEAM.main, GOLD = '#f2c230';
    const pennant = (px, py) => {
      line('#2e1f10', 1.5, [[px, py], [px, py - 9]]);
      shape(GOLD, [[px, py - 9], [px + 9, py - 6], [px, py - 3]]);
    };
    if (type === 'wagon') {
      g.beginPath();
      g.arc(0, 1, 13, Math.PI, 0);
      g.fillStyle = GREEN;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = GOLD;
      g.stroke();
      line(GOLD, 2, [[0, -12], [0, 1]]);
      pennant(0, -12);
    } else if (type === 'boat') {
      shape(GREEN, [[2, -15], [15, 2], [2, 2]]);
      shape('#2c7a4b', [[-2, -10], [-11, 2], [-2, 2]]);
      line(GOLD, 2, [[-16, 7], [16, 7]]);
      pennant(0, -16);
    } else if (type === 'smuggler') {
      shape(GREEN, [[0, -13], [-12, 2], [0, 2]]);
      line(GOLD, 2, [[-15, 7], [15, 7]]);
      pennant(2, -14);
    } else if (type === 'steward') {
      shape(GREEN, [[-8, 8], [-4, -6], [4, -6], [8, 8]]);
      line(GOLD, 2, [[-6, 2], [6, 2]]);
      shape(GOLD, [[-6, -11], [-4, -16], [4, -16], [6, -11]]);
      line(GREEN, 2, [[-7, -11], [7, -11]]);
    } else if (type === 'warden') {
      shape(GREEN, [[-8, 8], [-4, -6], [4, -6], [8, 8]]);
      line(GOLD, 2, [[-6, 1], [6, 1]]);
      shape(GREEN, [[-3, -16], [3, -16], [6, -24], [0, -21]]);
      shape(GOLD, [[-13, -2], [-3, -2], [-4, 6], [-8, 9], [-12, 6]]);
      line(GREEN, 2.5, [[-8, -1], [-8, 7]]);
    } else if (type === 'guard ship') {
      shape(GREEN, [[-19, 3], [20, 1], [13, 14], [-13, 14]]);
      line(GOLD, 2, [[-15, 8], [15, 8]]);
      line(GREEN, 3, [[0, -14], [0, -2]]);
      line(GREEN, 3, [[-7, -9], [7, -9]]);
      shape(GREEN, [[1, -20], [11, -23], [1, -26]]);
    }
  }
  g.restore();
}
