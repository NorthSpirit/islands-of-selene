# Islands of Selene

A living world of five islands, drawn on a hex map: a crescent-shaped continent, four islands beyond it, towns that trade, ships, pirates, bandits and a rival house. You run a Mansion, hire a crew and try to come out on top.

Plain HTML and JavaScript, no build step.

## Run it

Open the folder with a local web server (the game loads `map.json`, so opening `index.html` straight from disk will not work). With VS Code, use Live Server. Or:

    python3 -m http.server

and visit http://localhost:8000.

## Host it

Push the folder to a GitHub repository and turn on GitHub Pages for the main branch. All paths are relative, so it works from `yourname.github.io/repo-name`.

## Saving

Save and Load use your browser's storage (and the game saves itself every turn). Export and Import write and read a `.json` file. Saves belong to a version of the game and a map.

The Manual button opens a library of every terrain, figure and idea in the game.
