# Islands of Selene: design notes for the real project

A reflection on the browser prototype, written to be read before starting the proper version. It is not a spec for the prototype, and it is not meant to be built as written. It says what the prototype contains, what worked, what did not, and how the same ideas would be organised if started again from scratch, in C# or Go, with a different setting.

The prototype is about 6,800 lines of plain JavaScript in 35 files (HTML, JS, CSS and one JSON map). All numbers quoted below come from that code and are first guesses, not tested balance.

---

## 1. What the prototype is

A turn-based hex-map trading simulation on an 80 x 80 map: one crescent-shaped continent plus four islands, 18 settlements, roads, harbours, mines, farms and lumber mills. You run a Mansion with a small crew (wagons, boats, wardens, a hero, a steward, outlaws and privateers). The world around you runs on its own: town economies, ships, pirates, four bandit gangs, wildlife, weather, seasons, tides and fog.

Later additions: a shared standing (reputation) system, four rival houses with their own units, save and load, customisation, a manual page, and a parchment-style interface that works on a tablet.

---

## 2. What worked, and what did not

**Worked**

- **Systems that feed each other.** Prices, hunger, prosperity, bandit gangs and standing all affect one another, so events in one place ripple outwards. This is the part worth keeping.
- **Small tuning tables at the top of each file.** Almost every behaviour is a handful of named numbers (`BAND`, `RAID`, `REP`, `HERO_FIGHT`). Changing a rule rarely meant changing logic.
- **Per-town standing.** Each town having its own opinion made reputation feel local rather than a single score.
- **A manual generated from the same drawing code and tables as the game.** It stayed consistent with the game almost for free.
- **Automated headless tests of whole games.** Running 200 to 300 turns and checking for errors found most bugs before the player did.

**Did not work**

- **Units are plain objects with a `type` string.** One long `if / else` chain in `step()` picks what each does. Adding a unit meant touching: the chain, `LIFE` or `HULL`, `SPEED`, sprite drawing, panel labels and manual text. Missing one gave quiet bugs (the hero could not attack Tidewater raiders because the hero's target list did not know about them; a raider that beat an escort crashed the game because it had no cavern to take it to).
- **One huge `World` class extended file by file** with `Object.assign(World.prototype, ...)`, and some files wrapping earlier methods. The order of script tags matters and is invisible. This was fast to grow and hard to reason about.
- **Position stored in several places.** Units carry `pos` and `trail`; the map has cell lookups; some systems keep their own caches. They mostly agree, but nothing enforces it.
- **Rival AI and balance took most of the effort** and gave the least. Four rival houses needed separate standing, wagons, boats, guards and hostile units, and each addition raised the chance of bad behaviour. For a game played alone, this is the part to cut.
- **Everything redraws every frame**, which is fine at 80 x 80 and would not be at 512 x 512.

---

## 3. Proposed architecture

C#-flavoured, but nothing here depends on the language. The principle is simple: each thing owns its own data and behaviour, and one place owns each fact.

### 3.1 Coordinates

One `Hex` value type (axial coordinates `q, r`) used everywhere. Convert to and from offset or pixel coordinates only at the edges: loading and saving map data, and drawing. Never pass raw column and row numbers around, since mixing formats is how off-by-one and "different things used different" bugs start.

```csharp
readonly record struct Hex(int Q, int R) {
    public IEnumerable<Hex> Neighbours();
    public int DistanceTo(Hex other);
}
```

### 3.2 Who owns position

**The unit owns its position. The world keeps a derived index, and only one method changes both.**

```csharp
class Unit  { public Hex Pos { get; internal set; } ... }

class World {
    public void MoveUnit(Unit u, Hex to) {   // the only place Pos changes
        index.Remove(u, u.Pos);
        u.Pos = to;
        index.Add(u, to);
    }
    public IEnumerable<Unit> UnitsNear(Hex centre, int radius);   // uses the index
}
```

The setter is `internal`, so nothing outside the world can change it directly. The index is the spatial hash grid: cells of roughly 16 x 16 hexes, each holding a list of units. "Who is near this wagon?", "nearest trouble" and "any bandit in reach" all go through it.

### 3.3 The map

One `HexMap` class is the only thing that knows the grid.

```csharp
class HexMap {
    int Width, Height;
    Terrain[] terrain;       // flat arrays indexed by hex, not objects per hex
    byte[]    road;          // bit flags for the six sides
    Structure?[] structure;  // farm, mine, harbour, lighthouse ...
    short[]   owner;         // settlement or faction id
    public Terrain TerrainAt(Hex h);
    public bool IsWater(Hex h);
    public IEnumerable<Hex> Path(Hex from, Hex to, MovementProfile who);
}
```

- Flat typed arrays: 512 x 512 is about 262,000 hexes, a few MB in total.
- A `MovementProfile` says what a mover may cross and what it costs (road, river, shallow water, mountains), so pathfinding is written once. The prototype had separate variants for walkers, ships and the hero.
- A precomputed **road graph** between settlements for long-distance routing, with A* only for the local legs.

### 3.4 Units

A base class with the common data and a `Step` method that subclasses override. Reusable behaviours are small helper classes or components, not copied code.

```csharp
abstract class Unit {
    public Hex Pos { get; internal set; }
    public Faction Owner;
    public int Health, MaxHealth;
    public abstract void Step(World w);
    public virtual void OnWounded(Unit attacker, World w) { ... }
}

abstract class Mover : Unit { MovementProfile Profile; Path route; void Advance(World w, int steps); }

class Wagon   : Mover { Cargo Hold; TradeOrder Order; }
class Boat    : Mover { Cargo Hold; ... }
class Hero    : Mover { int Level, Xp; ... }          // fights, levels, can board ships
class Warden  : Mover { ... }
class Raider  : Mover { Hex Berth; ... }              // a pirate or a faction's ship
class Wildlife: Mover { Species Kind; ... }           // deer, wolves, whales, dolphins
```

Each class carries its own stats (life, speed, load) as fields or a small static record. That removes the parallel lookup tables (`LIFE`, `HULL`, `SPEED`, `WALKERS`, sprite and label tables), which are where the prototype's omissions crept in.

Combat is one rule written once: `Combat.Strike(attacker, target)`, with the hit chance and damage coming from the two units, not from per-type `if` statements.

### 3.5 Factions

```csharp
class Faction { Id, Name, Colour, Stance toward each other faction, Standing, Treasury, List<Unit> Units, FactionAI Brain }
```

Kingdoms, a bandit gang, a pirate crew and the player are all `Faction`s. What differs is the `Brain` (how its units are told what to do) and the data in its config, not the class. In the prototype, "a house" and "a gang" were separate special cases with their own code.

### 3.6 Systems

Each system does one job, takes the `World`, and runs in a fixed, written-down order each turn.

1. Season and weather
2. Economy (production, consumption, price update)
3. Units step (grouped by faction)
4. Standing and events
5. Cleanup (removed units, respawns)

```csharp
interface ISystem { void Run(World w); }
```

Keeping the order in one list means "who runs before whom" is visible, instead of depending on how methods were wrapped.

### 3.7 Rules as data

Goods, recipes, prices, wants, upgrades, unit stats and event definitions live in data files (JSON, YAML, or Godot resources), loaded at start. Balance changes then need no code change. This is also where new content, such as magic items or spells, can be added by writing data first.

### 3.8 UI boundary

The UI only reads the world and sends commands (`HireWagon`, `SetTradeOrder`, `MoveHero`, `EndTurn`). It never changes world state directly.

This matters twice: it makes the game testable without a window, and it is exactly the seam multiplayer needs (section 8).

### 3.9 Saving

Serialise the map, the factions, the units and the RNG state. Because turns are deterministic from a seed plus commands, a save can also be "seed + command log". Version the format (the prototype's `SAVE_FORMAT` counter was a good habit and caught several old-save problems).

---

## 4. Prototype systems and what to do with them

| Prototype part | What it does | Carry over? | Note |
|---|---|---|---|
| Hex map and terrain | Grass, forest, mountain, beach, shallow, deep, rocks, reef, pond, river | Yes, in `HexMap` | Add more terrain. Rivers as edges, not whole hexes, if possible |
| Roads and bridges | Roads cost half to walk; bridges avoid river wading | Yes | Make road quality a level, not on/off |
| Settlements (village, town, city) | 1, 2 and 3 hexes; towns have workshops | Yes | Add more types and specialisations |
| Economy | Goods, recipes, wants, prices, glut | Yes, expanded | See section 5 |
| Wagons and boats | Carry goods between towns, auto-trade | Yes | Replace manual moving with orders (section 5) |
| Ships, tides, wind, currents, fog | Sea movement and hazards | Optional | Keep a reduced version for sea routes only |
| Weather and seasons | 12-turn seasons, storms, terrain colour | Yes | Tie into production and travel cost |
| Wildlife | Deer, wolves, goats, whales, dolphins, birds | Partly | Keep land animals; whales and dolphins are decoration at sea |
| Bandit gangs | Dens, recruits, raids, riders and tollmen | Yes, simplified | These are the "threat" content for a solo game |
| Pirates | Caverns, skiffs, captured prizes | Optional | Depends on how much sea there is |
| Hero and wardens | Fight, level up, guard | Yes | The hero as a levelling character worked well |
| Standing | Per-town opinion, price modifier, per-faction | Yes, reworked | The central mechanic for a hated protagonist (section 7) |
| Rival houses | Four AI traders with their own units | **No** | Replace with kingdoms; no competing player-like AI |
| Mansion upgrades | Workshop, warehouse, dock, barracks I to III, yard, hall, strongroom, watchtower | Yes | Good progression structure |
| Events | Famine, festival, harvest, raid, collapse | Yes | Add dark-fantasy events |
| Save, load, customise, manual | Local save, hero look, in-game manual | Yes | Keep the manual generated from data |

---

## 5. Economy for the real version

The prototype's economy is simple: each town produces a raw good, workshops turn two raw goods into one product, a town wants a set quantity of each good, and the price follows what it is short of. A trade run lowers the price at the destination (glut), and the glut fades.

What the next version should add, taking your goals directly:

**Longer chains**
- Grain to flour to bread; ore plus charcoal to iron to tools; wool to cloth to clothing. Each step in a different type of settlement, so a town's value depends on what it receives.
- Keep it to about 12 to 20 goods at first. More makes the numbers unreadable.

**Proper supply and demand**
- Each town keeps stock, production and consumption per good. Price is a function of stock against need, not a fixed number.
- Prices settle through trade, so a run narrows the gap it exploited. That naturally punishes repeating one route.
- Distance, road quality and danger add to the cost of moving goods, so remote towns stay expensive and roads matter.
- Shortage has consequences (hunger, unrest, production stops), and surplus needs outlets.

**Control of transport instead of manual play**
- The player sets routes and standing orders, builds roads, warehouses and escorts. Wagons carry them out.
- Cutting a link in someone's chain (a raid, a blockade, a toll) is how you hurt a settlement or a kingdom's economy. You do not need to attack the end product.

**Off-world trade**
- Harbours are import and export nodes with prices set from outside, not full ship simulation.

**Risks to test early**
- Price simulations can oscillate or collapse. Write a small headless test (a handful of towns, three chains, simple traders) and check the behaviour before building on it.
- With less direct control, the interface needs strong feedback: route profit, bottlenecks, "why is this town starving".

---

## 6. Prototype tuning reference

First guesses; none of these are balanced. They show the scale the prototype used.

**Economy**
- Start: 60 silver and one wagon.
- Prices (silver): amber 5, oil 4, pelts 3, tools 3, spice 3, wine 3, glass 3, cloth 2, food 1, fish 1, wool 1, ore 1, wood 1.
- Recipes: cloth = 2 wool; tools = 1 wood + 1 ore.
- Sales glut: a town's price drops by n / 14 after you sell it n of a good, and the glut fades by 7% a turn.
- Buying a surplus costs 0.6 of the usual price in the town that has it.
- The city pays 1.5 times and gives 30 silver in taxes every 6 turns.

**Crew and upkeep**
- Wagon 40, trade boat 60, smuggler 60, outlaw 60 (upkeep 3), steward 70 (upkeep 4), privateer 90 (2 crew, upkeep 4), warden 80 (2 crew, upkeep 5), guard ship 150 (3 crew, upkeep 12). Soldiers are hired in the city. Upkeep is paid every 10 turns.
- Crew limit 6, rising to 10 with barracks (+2, +1, +1).

**Mansion upgrades (silver)**
- Workshop 120, warehouse 100, dock 90, barracks 150 / 250 / 400, training yard 140, great hall 220, strongroom 110, watchtower 80.

**Hero**
- 10 movement points a turn: a hex costs 2, a road hex 1, boarding or leaving a ship 4.
- Hit chance 60% at level 1, +5% per level; two blows a turn from level 3. Health 5, rising to 8 at level 5.
- Levels at 0, 14, 40, 90 and 180 experience.
- A hired cutter between distant harbours costs 3 silver.

**Bandits**
- Gang size 3 to 6, recruiting every 8 turns; the fourth member costs 20 loot and each later one 10 more.
- A warden beats a bandit about 7 times in 10; two wardens side by side match three bandits.
- Bounty: 15 silver for each bandit taken down by your wardens or hero.

**Standing**
- Everyone starts at 50. Each town has its own opinion of you and of each house. A trading player ended about 3 points behind the best rival in tests.
- Prices move by up to about 14%: up to 10% from a town's own opinion and up to 4% from the wider one. (A comment in the code still says 18%, which is out of date.)
- Gains from your own actions (per event): trade +1, supplying a town in need +3, roads and land improvements +1.5, a warden's wipe-out of a gang +2, a hero's wipe-out of a gang +6, hero rescuing shipwrecked sailors +8. The great hall makes gains 40% larger.

**Time**
- A season is 12 turns. Tides alternate three turns high and three low. Events have about a 35% chance every 4 turns, at most 3 at once.

---

## 7. A hated protagonist: reputation as the core mechanic

This is the biggest design change. The prototype's standing was a bonus you competed for. For a player who is a dark elf in a human world, it should be the main constraint and the main source of play.

- **Trust per region, not one score.** Start hostile or suspicious nearly everywhere. Trust is earned region by region, through deeds, bribes, protection offered or secrets kept.
- **Disguise and exposure.** Some merchants, agents or fronts act for you, so you can trade where you cannot walk in. Being recognised has real consequences (refused service, bounties, guards).
- **Notoriety versus respect as separate values.** You can be feared without being liked, and each opens different doors. The prototype's single "standing" could not express this.
- **Human feuds as levers.** Kingdoms that dislike each other create openings: supply one side, spread rumours, play them off.
- **Magic and mana.** An extra resource with sources, storage and upkeep. Spells and magical routes (a teleport link, a ward over a road) are data entries with a mana cost and a range. They also raise suspicion, which ties magic back into the reputation mechanic.
- **No competing houses.** Kingdoms provide the social and political backdrop. They do not need to out-trade you, so their AI can be simple rules and scripted events rather than a player-like opponent.

Questions to settle before building: what does the player want (power, safety, wealth, revenge, acceptance); what happens at maximum notoriety; and can trust ever be fully repaired.

---

## 8. Scale and multiplayer

**Map size.** 512 x 512 is about 40 times the prototype's 6,400 hexes. Storage is no problem; time per turn is.

- Spatial hash for unit queries (section 3.2).
- Shared route data: one Dijkstra map per popular destination, plus the road graph, not a fresh search per unit.
- Simulate coarsely far from the player and in detail near them, or give each faction a time budget per turn.
- Draw only the visible chunks, with the unchanged ones cached to textures.

**Multiplayer (1 to 4 players).** Turn-based makes it much simpler.

- Make the simulation deterministic (seeded random numbers, fixed system order).
- Clients send commands. The server (or one host) applies them in order and sends results, or shares the command log.
- Keep the rules library in one place and share it between client and server, so they cannot disagree. A C# server with a C# client (Godot or Unity) does this naturally; Go gives a leaner server but the rules would then live only there.

**Maps.** Semi-random, with hand-placed anchors (capitals, key harbours, special sites) and the rest generated from a seed. A premade map is then just a seed plus anchors.

---

## 9. Lessons from the prototype's bugs

Each of these cost time and each points at a rule for the new version.

1. **A new unit type that one system does not know about.** (Hero could not attack Tidewater raiders; guardians ignored them; escorts were captured by something with no cavern.) Rule: behaviour lives on the unit class, and shared lists such as "who is hostile" come from one place, not from copied arrays of type names.
2. **Two units sharing one list or object by accident.** Fairhand's hunter, fisher and whaler were created from one shared template, so they shared their cargo and route arrays. One unit's route emptying crashed another. Rule: construct each unit fresh.
3. **A unit with no home or berth after being sunk.** It respawned with no position. Rule: required fields are required by the constructor, not hoped for.
4. **A stylesheet variable defined in one file but not in the second page's file.** Manual tiles came out black. Rule: share one stylesheet or one list of design tokens.
5. **A click target that was an inner element.** Icon buttons ignored taps because the handler read the attribute off the clicked child. Rule: always resolve the clicked control with a closest-ancestor lookup.
6. **A name collision in global scope.** Two constants named `TIDE` silently broke one file. Rule: modules or namespaces, not globals.
7. **Drawing offsets measured by eye.** Some sprites sat half a hex off. The fix was to measure each sprite's drawn extent and centre it by calculation. Rule: derive layout from data where possible.
8. **Balance that depended on a long random run.** Several fixes were only visible after 200 or more turns. Rule: keep a headless simulation harness from the start, and run it as a test.

---

## 10. Suggested first milestones

1. **Core library, no graphics.** `Hex`, `HexMap`, `World` with a spatial index, `Unit`, `Mover`, pathfinding and the turn loop. A console or test harness that runs 300 turns.
2. **Economy on its own.** Towns, goods, chains, prices, a few automated traders. Check that prices settle and do not oscillate.
3. **Orders and transport.** The player sets routes; wagons and boats follow them; roads change costs.
4. **Reputation.** Per-region trust, notoriety and respect, plus disguise or fronts.
5. **Threats and events.** Bandits and a small set of events; kingdoms as stance and feud rules, not AI traders.
6. **Interface and map generation.** A viewer with chunked drawing, then semi-random maps with anchors.
7. **Magic.** Mana as a resource and a first handful of spells, once the rest is stable.
8. **Multiplayer.** Only after the single-player rules are deterministic and the UI sends commands.

---

## 11. Summary

Keep the interlocking systems, the data-driven tuning tables, the per-town opinion and the habit of running whole games in tests. Replace the string-typed unit chain with real unit classes, make one class own the map and one method own movement, remove the rival-AI houses, and let a hated protagonist's reputation be the thing the game is about.
