// The manual: a library of what is on the map and how the game fits together.
// The pictures come from the game's own drawing code.
(async () => {
  const map = await (await fetch('map.json')).json();
  const field = document.querySelector('hex-field');
  for (let i = 0; i < 60 && !(field.tilePicture && field.tilePicture([0, 0], 8)); i++) await new Promise(r => setTimeout(r, 100));
  const css = getComputedStyle(document.documentElement);
  const settled = new Set(map.settlements.flat().map(p => p.join(',')));
  const onRoad = new Set(map.roads.flat().map(p => p.join(',')));
  const riverHex = new Set((map.rivers || []).flatMap(r => r.path.map(p => p.join(','))));
  const cell = (test) => map.cells.find(test);
  const at = c => c && [c.col, c.row];
  const plain = c => !c.structure && !settled.has(c.col + ',' + c.row) && !onRoad.has(c.col + ',' + c.row) && !riverHex.has(c.col + ',' + c.row);

  const tile = p => {
    const cv = p && field.tilePicture(p, 72);
    return cv || document.createElement('canvas');
  };
  const drawn = (type, opts = {}) => {
    const cv = document.createElement('canvas'), d = devicePixelRatio || 1;
    cv.width = cv.height = 72 * d;
    const g = cv.getContext('2d');
    g.scale(d, d);
    g.fillStyle = opts.bg || css.getPropertyValue('--grass');
    g.fillRect(0, 0, 72, 72);
    drawUnit(g, type, 36, 42, 26, opts.name || '', !!opts.afloat, !!opts.mine, false, opts.rival || false);
    return cv;
  };
  const sea = css.getPropertyValue('--shallow');
  const glyph = (ch, bg) => {
    const cv = document.createElement('canvas'), d = devicePixelRatio || 1;
    cv.width = cv.height = 72 * d;
    const g = cv.getContext('2d');
    g.scale(d, d);
    g.fillStyle = bg;
    g.fillRect(0, 0, 72, 72);
    g.font = '36px system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 36, 38);
    return cv;
  };

  const root = document.getElementById('manual'), nav = document.getElementById('contents');
  root.textContent = '';
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const section = (id, title, intro) => {
    nav.append(Object.assign(el('a', null, title), { href: '#' + id }));
    root.append(Object.assign(el('h2', null, title), { id }));
    if (intro) root.append(el('p', 'muted', intro));
  };
  const group = title => root.append(el('h3', null, title));
  const entry = (pic, name, text, tag, tagClass) => {
    const e = el('div', 'entry'), p = el('div', 'pic');
    p.append(pic);
    const body = el('div');
    body.append(el('h4', null, name + (tag ? `<span class="tag ${tagClass || ''}">${tag}</span>` : '')));
    for (const t of [].concat(text)) body.append(el('p', null, t));
    e.append(p, body);
    root.append(e);
  };
  const concept = (title, ...paras) => {
    const c = el('div', 'concept');
    c.append(el('h4', null, title));
    for (const p of paras) c.append(p.startsWith('<ul>') ? el('div', null, p) : el('p', null, p));
    root.append(c);
  };

  // ---- Start here ----
  section('start', 'Start here');
  concept('The idea',
    'A world of five islands: a great crescent-shaped continent wrapped around a bay, and four islands beyond it. The map is eighty hexagons wide and tall. Towns trade, ships sail, bandits and pirates raid, and rival houses compete with you. You run a Mansion on the coast: you make and carry goods, hire a few helpers, and try to be better liked than Ember House.',
    'Everything moves when you press <b>End turn</b>. Nothing here is on a timer.');
  concept('Controls',
    '<ul><li><b>Drag</b> the map to slide it, scroll or use the buttons to zoom.</li><li><b>Tap a hexagon</b> to see what is there. Tap it again to follow the unit standing on it.</li><li>Your <b>hero</b> is the one unit you steer: tap his hexagon twice, then tap where he should go. Tap him again to let go.</li><li>Everything else takes a simple <b>order</b> from the dropdown on its card.</li><li>The top bar always shows your silver, your crew (used/limit) and your standing against the rival.</li></ul>');
  concept('Held places',
    '<ul><li>A gang with at least three men and some loot in its stash can <b>take over</b> a farm, mine, lumber camp, pasture, amber pit or harbour that no warden is watching. It pays 20 from its stash.</li><li>Two bandits stay behind as a <b>garrison</b>. They do not move and never heal. They fight anyone who comes alongside and rob passing wagons.</li><li>A held place <b>makes nothing</b> and flies the gang\'s colours. Each one lets the gang grow by one more member (at most two places per gang).</li><li>Wardens and your hero can free it by beating the garrison. Left alone, the gang drifts home after about 14 turns.</li></ul>');
  concept('Names and experience',
    '<ul><li>Every wagon, ship, soldier and outlaw has a <b>name</b>, drawn from lists (people for crews on land, ship names for vessels, nicknames for rogues). Click a unit to see it.</li><li>Work earns <b>experience</b>: hauling and fishing for carriers, whaling and hunting for whalers and hunters, blows and kills for soldiers, guards, pirates and bandits, finished works for stewards.</li><li>There are five levels: Novice, Capable, Seasoned, Veteran and Master. Your own units show a gold pip under them for each level above the first, and you are told when one improves.</li><li>Levels help a little: veterans carry more, shrug off some blows, strike harder, and from level 4 move a hex further. <b>Enemies learn too</b>, so an old pirate is a real danger.</li></ul>');
  concept('Saving and loading',
    '<ul><li><b>Save</b> keeps the game in this browser. <b>Load</b> brings it back (the button shows which turn). If there is no hand save, it loads the autosave, which is kept up to date every turn.</li><li><b>Export</b> downloads the game as a JSON file; <b>Import</b> loads one. Use these to keep several saves or move a game to another computer.</li><li>Everything is saved: units, goods, standing, roads you built, weather and your view. Saves belong to this version of the game and may not load after big changes.</li></ul>');
  concept('What you are doing, in short',
    '<ul><li>Earn silver by carrying goods to the towns that need them.</li><li>Spend it on crew and upgrades, and keep your helpers paid.</li><li>Keep the roads and seas safe, or at least safe for you.</li><li>Win the towns over: well-liked, you are paid more and the rival less, and the other way round.</li></ul>');

  // ---- Terrain ----
  section('terrain', 'Terrain', 'The ground and water the whole map is made of.');
  const t = n => at(cell(c => c.terrain === n && plain(c)));
  entry(tile(t('deep')), 'Deep water', 'Open sea. Ships sail it; whales live here. Great ships and pirates use it as their roads, and storms and currents are found here.');
  entry(tile(t('shallow')), 'Shallow water', ['Coastal sea. Ships sail it, dolphins and gulls like it, and fishing spots and harbours sit in it.', 'At low tide ships here sail 1 hex short, and the shallows beside the shore show as bare sand.']);
  entry(tile(t('sand')), 'Beach', 'Dry sand on the coast. Walkable, and a good place for harbours, lighthouses, amber pits and your Mansion. Gulls come here.');
  entry(tile(t('grass')), 'Grassland', 'Farms, pastures and most roads. Flowers grow on it for looks, and deer graze. The colour follows the season: fresh green in spring and summer, gold in autumn, frosty in winter.');
  entry(tile(t('forest')), 'Forest', 'Trees. Lumber mills stand here, and deer and wolves live in the woods. Songbirds like it.');
  entry(tile(t('mountain')), 'Mountains', 'Rock and snow. Mines are cut into them and goats live on them. Peaks are capped with snow in winter.');
  entry(tile(t('rocks')), 'Rocks', 'Rocks standing out of the sea. Ships cannot sail through them, and the pirates have built their caverns in some.');
  entry(tile(t('reef')), 'Reef', 'A shoal just under the waves. Ships cannot enter it, so it splits up the sea lanes. Gulls rest on it.');
  entry(tile(t('pond')), 'Pond', 'Anyone hurt beside a pond, people and animals alike, heals 1 each turn.');
  entry(tile(at(cell(c => riverHex.has(c.col + ',' + c.row) && !c.structure && !settled.has(c.col + ',' + c.row) && c.terrain !== 'shallow' && c.terrain !== 'deep'))), 'River',
    'Walkers who wade in end their move and lose the next turn crossing. A bridge avoids that, so people and wagons prefer bridges.');
  entry(tile(at(cell(c => onRoad.has(c.col + ',' + c.row) && !c.structure && !settled.has(c.col + ',' + c.row) && c.terrain === 'grass'))), 'Road',
    'A brown track joining towns and producers. Wagons travel mostly by road, 4 hexes a turn. Your steward can build new ones; vandals may cut them.');

  // ---- Structures ----
  section('structures', 'Map structures', 'Fixed places on the map, and what they do.');
  const s = n => at(cell(c => c.structure === n));
  group('Producers');
  entry(tile(s('farm')), 'Farm', 'Makes <b>food</b>. Extra food if sheep graze within 6 hexes (they fertilise it).');
  entry(tile(s('pasture')), 'Pasture', 'Makes <b>wool</b>. A sheep lives here: if it is killed, there is no wool until it returns.');
  entry(tile(s('mine')), 'Mine', 'Makes <b>ore</b>.');
  entry(tile(s('lumber mill')), 'Lumber mill', 'Makes <b>wood</b>.');
  entry(tile(s('harbour')), 'Harbour', 'A quay, a boathouse and a jetty. It makes <b>fish</b> and is where ships dock. Great ships call at the harbour towns, so exports leave from here.');
  entry(tile(s('fishing spot')), 'Fishing spot', 'Fishing boats sail out here, fish for a while and bring the catch to a harbour.');
  entry(tile(s('amber pit')), 'Amber pit', 'Makes <b>amber</b>, the most valuable thing on the map. The Mainland and the city want it.');
  group('Landmarks');
  entry(tile(s('lighthouse')), 'Lighthouse', ['Friendly ships within 5 hexes sail 1 faster. Skiffs and smugglers keep out of its light.', 'Your steward can raise a lighthouse: each level adds 2 hexes of reach.']);
  entry(tile(s('bridge')), 'Bridge', 'Lets walkers and wagons cross a river without wading.');
  entry(tile(s('pirate cavern')), 'Pirate cavern', 'A pirate base built in the rocks. It keeps loot and builds a small, fast skiff. If its skiff is sunk, a new one costs the cavern silver. Smugglers deal here.');
  entry(tile(s('mansion')), 'Your Mansion', ['Your base. Its store holds your goods (20 of each, 40 with a warehouse) and its two production slots make goods every 2 turns. Hire crew and buy upgrades from its card.', 'It stands by the water with forest nearby, which is why it can make anything on the map.']);
  const houseTile = id => tile(at(cell(c => c.house === id)));
  entry(houseTile('ember'), 'Ember House', 'A bandit house, orange-roofed. It makes its own goods, runs wagons and boats into the same towns as yours, and pays the Ember Jackals (and their riders and tollmen) to make trouble for you.');
  entry(houseTile('tide'), 'Tidewater House', 'A house of the sea, blue-roofed, on the south-west coast. It runs mostly boats, which are faster than others, carrying fish and oil to every harbour, and campaigns hardest in the harbour towns. Two raiders lie off the harbours nearest your Mansion to stop your boats, and a skiff harasses your ships.');
  entry(houseTile('fair'), 'Fairhand House', 'A house that deals fairly, golden-roofed, in the north-east. Its sales do not flood the markets and leave each town a little better off, so the folk love it, most of all near home. It never raids. It keeps its own hunter, fisher and whaler, with gold pennants, to feed the towns, and it spends silver every few turns on bread and help for the hungriest or poorest town in reach.');
  entry(houseTile('keep'), 'Greywall Keep', 'A closed fortress house on the bay island, crimson-bannered. The town beside it is theirs for good: it takes no part in the standing race. Its guards on land and its cutters at sea drive off you, your hero and your crew, the other houses, and bandits and pirates alike.');
  entry(glyph('\u26FA', css.getPropertyValue('--sand')), 'Bandit hideout', 'A camp of bandits on land, shown with a flag in the gang\'s colour. Gangs recruit with the silver they steal. Wipe the whole gang out and the hideout is cleared (and its stash is yours), but the gang will try to regroup elsewhere.');
  group('Settlements');
  const size = n => map.settlements.find(x => x.length === n)?.[0];
  entry(tile(size(1)), 'Village (1 hex)', 'Gathers from the land and has no workshops. Wants food, fish, wool.');
  entry(tile(size(2)), 'Town (2 hexes)', 'Makes <b>cloth</b> (2 wool) and <b>tools</b> (wood + ore). Wants raw goods for its workshops.');
  entry(tile(size(3)), 'City (3 hexes)', 'Ulby. Its market pays half again, it craves amber and luxuries, and it pays 30 silver in taxes every 6 turns. Wardens and guard ships are hired here.');
  root.append(el('p', 'muted', 'Every town has a <b>prosperity</b> from 0 to 100 (destitute, getting by, comfortable, thriving). Hungry people, raids and famine pull it down; good supply pushes it up. The roof colour shows who is better liked: green for you, orange for Ember House, grey when it is even.'));

  // ---- Figurines ----
  section('figures', 'Figurines', 'Every unit on the map. A green outline marks yours; each rival house wears its own colour (orange, blue, gold, crimson).');
  group('Yours');
  entry(drawn('hero', { mine: true }), 'Hero', 'The one unit you steer. He fights bandits next to him, and fights pirate ships when he is at sea. The red rings on the map show whom he will fight. Kills pay a bounty of 15 silver. He starts no stronger than a warden. As he gains experience he hits more often, has more health (5 up to 8), and from level 3 strikes twice a turn. He has 5 moves a turn; a road hex costs half. From a harbour, tap a hex beside a far harbour and a hired cutter takes him there for 3 silver. The <b>Nearest trouble</b> button in the top bar rides him towards the closest bandit, held post or wreck. The <b>Customize</b> button opens a pop-up where you can rename your hero and your Mansion and pick your team colour.', 'yours', 'you');
  entry(drawn('wagon', { mine: true }), 'Wagon', 'Carries up to 8 goods along roads and sells where it pays best, or the good you tell it to carry. Bandits rob wagons.', 'yours', 'you');
  entry(drawn('boat', { mine: true, afloat: true, bg: sea }), 'Trade boat', 'Carries up to 10 goods between harbours. Pirates attack it, and a dock makes it sail 1 faster.', 'yours', 'you');
  entry(drawn('smuggler', { mine: true, afloat: true, bg: sea }), 'Smuggler', 'Carries goods to pirate caverns and sells them there. Guard ships will take their cargo and remove them if they catch one. Feeding pirates costs you standing.', 'yours', 'you');
  entry(drawn('warden', { mine: true }), 'Warden', 'A soldier. Told to hunt, he goes after bandits; he can escort wagons or guard a town. Costs upkeep every 10 turns.', 'yours', 'you');
  entry(drawn('guard ship', { mine: true, afloat: true, bg: sea, name: 'Vigil' }), 'Guard ship', 'Your own warship: hunts pirates or escorts boats. Expensive, and costs upkeep.', 'yours', 'you');
  entry(drawn('steward', { mine: true }), 'Steward', 'An improver. Sent to a place, he builds roads, raises lighthouse levels or makes a producer yield more. Vandals like to wreck what he improves, so guard it.', 'yours', 'you');
  entry(drawn('privateer', { mine: true, afloat: true, bg: sea }), 'Privateer', 'A medium pirate-style ship in your pay. It raids only the rival houses\' boats, or sails for shipwrecks. The good folk hunt it on sight; your guards ignore it.', 'outlaw', 'you');
  entry(drawn('outlaw', { mine: true }), 'Outlaw', 'A bandit in your pay. It robs only the rival houses\' wagons, or the nearest house itself. Wardens and guard ships will hunt it; your guards ignore it.', 'outlaw', 'you');
  group('Good folk');
  entry(drawn('warden'), 'Town warden', 'Guards the roads and hunts bandits. They keep wagons and towns safe, and hunt your outlaws too if they see them.', 'ally', 'ally');
  entry(drawn('hunter'), 'Hunter', 'Goes out from a town after deer, goats and wolves and brings back food and pelts.', 'ally', 'ally');
  entry(drawn('wagon'), 'Town wagon', 'Carries goods between towns, producers and harbours, and brings the Mansion\'s neighbours what they are short of.', 'ally', 'ally');
  entry(drawn('guard ship', { afloat: true, bg: sea, name: 'Vigil' }), 'Guard ships', 'Four guardians sail the seas: Vigil, Stormward, Dawnstar and Evenfall. They hunt pirates, return fire, and take cargo off smugglers. They repair at port when hurt.', 'ally', 'ally');
  entry(drawn('great ship', { afloat: true, bg: sea }), 'Great ship', 'The big trading ships that sail to and from the Mainland: exports (amber, pelts) go out, luxuries (spice, wine, glass) come in. They are tough (20 hull), and pirates want them.', 'ally', 'ally');
  entry(drawn('escort', { afloat: true, bg: sea }), 'Escort', 'Guards a great ship on its way. It is slowed by pirate blows (unlike the guard ships) but fights back.', 'ally', 'ally');
  entry(drawn('fishing boat', { afloat: true, bg: sea }), 'Fishing boat', 'Fishes at fishing spots and brings fish to the harbours. Small and slow.', 'ally', 'ally');
  entry(drawn('whaler', { afloat: true, bg: sea }), 'Whaler', 'Hunts whales for oil. Whales it kills come back after a while as ghosts and then return.', 'ally', 'ally');
  group('Bandits and pirates');
  entry(drawn('bandit', { name: 'Red Foxes' }), 'Bandits', ['They live in hideouts, spend what they steal on new recruits, rob wagons, and raid towns when a gang is big enough. Wardens and your hero fight them.', 'There are four gangs besides the rival\'s: Red Foxes (red), Violet Crows (purple), Yellow Adders (yellow) and Teal Stoats (teal).'], 'foe', 'foe');
  entry(drawn('bandit', { name: 'Violet Crows|rider' }), 'Rider', 'A fast, light bandit on a horse, sent out by a gang of five or more. He rides a wagon down, grabs what he can and races back to the den, fleeing from wardens and your hero. Weak: three blows bring him down.', 'foe', 'foe');
  entry(drawn('bandit', { name: 'Teal Stoats|toll' }), 'Tollman', 'Does no harm, but stands on a road near the den and stops any wagon that passes, for two turns. Weak, and runs from wardens. Kill him and the road is open again.', 'foe', 'foe');
  entry(drawn('pirate ship', { afloat: true, bg: sea }), 'Pirate ship', 'Strong sea raider. Each blow on a non-guardian ship costs that ship 1 speed for a turn. Pirates are sent from caverns and rest after a fight.', 'foe', 'foe');
  entry(drawn('raider', { afloat: true, bg: sea }), 'Raider', 'A smaller pirate that lies in wait off the harbours (Sea Wolf, Black Gull, Red Tide and Grey Reaver).', 'foe', 'foe');
  entry(drawn('skiff', { afloat: true, bg: sea }), 'Skiff', 'A small, fast boat from a pirate cavern. It cannot sink ships; it damages and steals. Skiffs are afraid of big ships and of lighthouses, and try to go around them.', 'foe', 'foe');
  group('Rival');
  entry(drawn('wagon', { rival: '#f08a24' }), 'Ember wagon', 'Ember House\'s trade, in orange. It sells into the same towns, and floods them in the same way yours do.', 'rival', 'rival');
  entry(drawn('wagon', { rival: '#d4a017' }), 'Fairhand wagon', 'Fairhand House\'s trade, in gold. It floods markets only half as much and leaves the town more prosperous.', 'rival', 'rival');
  entry(drawn('boat', { rival: '#f08a24', afloat: true, bg: sea }), 'Ember boat', 'Ember House\'s trade boat. Your privateer raids these.', 'rival', 'rival');
  entry(drawn('boat', { rival: '#2e86de', afloat: true, bg: sea }), 'Tidewater boat', 'Tidewater House\'s trade boat, blue and a fifth faster than the others. Your privateer raids these too.', 'rival', 'rival');
  entry(drawn('hunter', { rival: '#d4a017' }), 'Fairhand hunter', 'A hunter of Fairhand House, with a gold pennant. He brings game and pelts to the nearest town, and harms no one but wolves and bandits.');
  entry(drawn('fishing boat', { rival: '#d4a017', afloat: true, bg: sea }), 'Fairhand fisher', 'Fairhand House\'s fishing boat. It fishes at the nearest spot and feeds the harbour town.');
  entry(drawn('whaler', { rival: '#d4a017', afloat: true, bg: sea }), 'Fairhand whaler', 'Fairhand House\'s whaler. It brings whale meat and oil to the harbour town.');
  entry(drawn('tide raider', { rival: '#2e86de', afloat: true, bg: sea }), 'Tidewater raider', 'A blue-sailed sloop that lies off the harbours nearest your Mansion. It stops your boats as they pass, so they lose 2 turns, then lets them go for a while. Nobody is hurt, and it leaves everyone else alone, but the guardians, your guard ships and your hero all hunt it.', 'foe', 'foe');
  entry(drawn('tide skiff', { rival: '#2e86de', afloat: true, bg: sea }), 'Tidewater skiff', 'A fast little skiff of Tidewater House that harasses your ships near its harbour. It runs home to mend when hurt, and the guardians hunt it down. An escort beaten by a Tidewater raider is not sold off: it joins Tidewater as a skiff (up to three).', 'foe', 'foe');
  entry(drawn('fort guard', { rival: '#8e1b3a' }), 'Greywall guard', 'A soldier of Greywall Keep. He drives off anyone who comes near the keep, and falls back to heal. Dangerous to your hero.', 'foe', 'foe');
  entry(drawn('fort cutter', { rival: '#8e1b3a', afloat: true, bg: sea }), 'Greywall cutter', 'A cutter of Greywall Keep, patrolling the bay. It fires on every ship that is not the keep\'s.', 'foe', 'foe');
  entry(drawn('bandit', { name: 'Ember Jackals' }), 'Ember Jackals', 'The rival\'s own gang, in orange with jackal ears. They act like other bandits but go after you first: your wagons, steward and outlaws, your Mansion when it is unguarded, and your improvements. Ember House also keeps two riders and two tollmen (three at most of each) that go only after your wagons.', 'rival', 'rival');
  group('Wildlife');
  entry(drawn('deer'), 'Deer', 'Hunted for food and pelts. Wolves hunt them.');
  entry(drawn('wolf'), 'Wolf', 'Lives in woods and follows deer. Its pelt is worth the most to a hunter.');
  entry(drawn('goat'), 'Goat', 'A mountain animal, hunted for food and pelts.');
  entry(drawn('sheep'), 'Sheep', 'Stays by its pasture and makes wool, and fertilises the farms around it.');
  entry(drawn('whale', { afloat: true, bg: css.getPropertyValue('--deep') }), 'Whale', 'Swims in deep water. Whalers hunt them for oil. More come in warm months.');
  entry(drawn('dolphin', { afloat: true, bg: sea }), 'Dolphin', 'Plays in the shallows and loves ships. A dolphin that takes a liking to a ship will keep it company and guide it through storms and fog, any ship, yours or not.');
  entry(drawn('gulls', { afloat: true, bg: sea }), 'Gulls', 'Wheel over the coast. They gather over shipwrecks, so a flock far out at sea means something is floating there.');
  entry(drawn('songbirds'), 'Songbirds', 'Live in meadows and woods. Near a town they make a happy event (a festival or bumper harvest) a little likelier.');
  root.append(el('p', 'muted', 'Animals are not set in number: they breed and die with the seasons, within limits. A killed animal comes back as a ghost that drifts back to somewhere it can live.'));

  // ---- Concepts ----
  section('concepts', 'Game concepts');
  concept('Goods and silver',
    'Silver is how you keep score and pay for everything. Goods are carried from where they are made to where they are wanted: food, fish, wool, wood, ore, cloth, tools, pelts, oil and amber. Spice, wine and glass come only from the Mainland.',
    'A town pays its normal rate, less what has recently been dumped on it (the <b>glut</b>, which fades over time), times its mood (events, seasons) and its <b>standing</b> with you. Selling the same thing to the same town again and again pays less, so look for the next best town.');
  concept('Your crew and money',
    'Your crew is limited (6 slots, up to 10 with a barracks). Each unit takes up 1 to 3 slots. Wardens, guard ships, outlaws, privateers and stewards want pay every 10 turns, and stop working if you cannot pay.',
    'Mansion upgrades: <b>Workshop</b> (a third production slot), <b>Warehouse</b> (double store, bigger loads), <b>Dock</b> (ships 1 faster), <b>Barracks</b> in three levels (2, then 1, then 1 more crew: 10 in all, and wardens heal 1, 2 and 3 a turn here; hire wardens here), <b>Great hall</b> (your standing gains count 40% more), <b>Training yard</b> (crew learns half as fast again), <b>Strongroom</b> (thieves take half as much), <b>Watchtower</b> (shows bandits and pirates within 10 hexes).',
    'The Mansion\'s ledger card shows where silver comes from and goes, per unit.');
  concept('Standing (reputation)',
    'You and each of the three rival houses (Ember, Tidewater and Fairhand) have a separate name in every town. A town pays a party more where it is better liked than the best of the others, and less where it trails. Greywall Keep stands apart: its own town is closed to everyone else. A town\'s own opinion counts most (up to ±18%), and the average of all towns adds up to ±7%. Roofs show it on the map: green where you lead, and the colour of the strongest house where one does.',
    '<ul><li><b>Up:</b> honest trade, supplying a town in need, bringing a bandit to justice, building roads, improving land, saving sailors.</li><li><b>Down:</b> a smuggler feeding the pirates, outlaws seen near a town.</li><li>Opinion drifts back toward where each town started: Marby leans to you and Aldby to Ember House, and each house is liked a little more in the town beside its own door. Fairhand earns a little standing with every fair sale.</li></ul>');
  concept('The rival houses',
    'Four houses share the map, each with its own theme. <b>Ember House</b> is a bandit house with its own gang. <b>Tidewater</b> lives by the sea, with raiders and a skiff that trouble your boats. <b>Fairhand</b> trades fairly, feeds hungry towns and keeps a hunter, fisher and whaler. <b>Greywall Keep</b> is a closed fortress. Each runs wagons and boats, campaigns for the towns\' favour (mostly near its own house, using its wealth) and has its own standing. When Ember\'s gang is wiped out, its hideout cleared (worst if you did it) or its men plunder a town, its name suffers. In Customize you can switch any house off.',
    'You can hurt a house by taking away its standing, its goods and its gang. None can be destroyed, only outdone.');
  concept('Bandits and hideouts',
    'Bandits live in hideouts and rob wagons, and big gangs raid towns, which causes a raid event and lowers prosperity. Wardens, your hero and soldiers hunt them. When a gang is wiped out, its stash goes to the victor and it tries to regroup.');
  concept('Pirates and smugglers',
    'Pirates sail out of caverns in the rocks. Skiffs harass, raiders ambush near harbours, pirate ships fight. Guard ships hunt them and escorts protect great ships. Smugglers sail to caverns with goods (from you); a guard ship that catches one takes its cargo.');
  concept('Allies, guards and good folk',
    'The good folk are the towns, their wardens, hunters and wagons, the four guard ships and the great ships and escorts. They fight bandits, pirates and, if they see them, your outlaws. They never fight you or Ember House openly.');
  concept('Outlaws',
    'Privateers and Outlaws are yours but wanted. They only attack the rival houses: their boats, wagons, and the houses themselves (never the keep). They are hunted by wardens, guard ships and escorts when seen, though your own guards ignore them. They are costly and often sunk, so use them to hurt the rival rather than to earn silver.');
  concept('The steward\'s works',
    'Roads (4 silver per hex) join places that are far apart by road. Lighthouse levels (60, 100 silver) extend the light by 2 hexes each. Producer levels (50, 90 silver) add 1 to what a farm, pasture, mine, mill or pit makes each time. Anything improved is a target: vandals may strike when nothing guards it.');
  concept('Seasons',
    'Twelve turns each. <b>Spring:</b> nothing unusual. <b>Summer:</b> wine, spice and glass fetch 15% more, fish 10% less. <b>Autumn:</b> the harvest is in, food is 20% cheaper. <b>Winter:</b> food, wood and cloth fetch a quarter more, and storms are common. The terrain changes colour with the season.');
  concept('Storms, fog, wind, currents and tides',
    '<ul><li><b>Storms</b> roll in from beyond the map edge, cross it and leave. Ships in one sail 1 hex short.</li><li><b>Fog</b> gathers off the coasts. Ships in it sail 1 short, and other people\'s ships in it are hidden unless something of yours is within 2 hexes.</li><li><b>Wind</b> follows the season. A ship with the wind behind it gains 1 hex; against it, loses 1. Waves and sails show the direction.</li><li><b>Currents</b> are three lanes of white chevrons: with the current gains 1, against loses 1.</li><li><b>Tides</b> flip every 3 turns. At low tide ships in shallow water sail 1 short and the shore flats show as sand.</li><li>A <b>dolphin</b> guiding a ship cancels storm and fog slowdowns for it.</li></ul>',
    'Ships plan their routes by all of this: they favour following winds and currents and steer around storms and fog when it is cheap.');
  concept('Events',
    'Every few turns something happens in a town. <b>Famine</b>: food scarce, pays double. <b>Festival</b>: pays half again for cloth and luxuries. <b>Bumper harvest</b>: lots of food to buy. <b>Mine collapse</b>: the workshops pay half again for tools and ore. <b>Under raid</b>: bandits are plundering. Towns short of something send for it and pay more.');
  concept('Shipwrecks',
    'A sunk ship may leave a wreck that floats for 14 turns, with gulls wheeling over it. Bring one of your ships alongside (or your hero, if he is afloat) to save the sailors (+3 standing) or haul in the cargo (goods to your Mansion). Your Privateer has an order to sail for wrecks.');
  concept('Sinking and ghosts',
    'A ship that is sunk is out for 10 turns and returns at its berth, without its cargo. Hurt guard ships and others go home to repair. Land units and animals killed come back as ghosts after a while.');

  field.remove();
})();
