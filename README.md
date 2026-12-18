# Islands of Selene

> **A prototype.** This is a plain HTML and JavaScript sketch I use to bounce ideas around, not a finished game. It is where I try out mechanics, systems and feel before building anything more serious. Expect rough edges, odd balance and things that change from one day to the next.

## What it is

A living world of five islands on a hex map: a crescent-shaped continent, four islands beyond it, towns that trade, ships, pirates, bandits and a rival house. You run a Mansion, hire a crew and try to come out ahead.

It is a testbed for ideas such as:

- an economy that moves on its own (prices, seasons, goods carried between towns)
- weather, wind, currents, tides and fog that change how ships travel
- people and ships with names and experience
- a rival, standing with each town, and a few kinds of trouble (bandits, pirates, shipwrecks)
- saving and loading a whole simulation to a file

Some of it is deliberately simple. If an idea works here, it may be rebuilt properly somewhere else.

## Host it

Push the folder to a GitHub repository and turn on GitHub Pages for the main branch. All paths are relative, so it works from `yourname.github.io/repo-name`.

## Saving

Save and Load use the browser's storage, and the game saves itself each turn. Export and Import write and read a `.json` file. A save belongs to one version of the game and one map, so an update may make old saves unusable.

## Playing

Click a hexagon to see what is there. Click a unit twice to follow it. End turn moves the world on. The Manual button opens a library of every terrain, figure and idea in the game.

## Layout

Each file holds one system: `units.js` (the world and its turn), `economy.js`, `sea.js` (wind, tides, routes), `bandits.js`, `rival.js`, `xp.js` (names and experience), `save.js`, and so on. `map.json` is the whole map: terrain, structures, roads and rivers. The parts are only loosely tidy, because this is a sketchpad.
