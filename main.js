// Connects the components to each other.
const menu = document.querySelector('top-menu');
const field = document.querySelector('hex-field');
const info = document.querySelector('info-panel');
const dialog = document.querySelector('customize-dialog');

const actions = {
  in: () => field.zoomIn(),
  out: () => field.zoomOut(),
  home: () => field.home(),
  standing: () => { info.standingOpen = true; field.showMansion(); },
  findhero: () => { const note = field.findHero(); if (note) menu.toast(note); },
  clear: () => field.clearSelection(),
  trouble: () => menu.toast(field.trouble()),
  customize: () => dialog.show(field.customState()),
  end: () => field.endTurn(),
  manual: () => window.open('manual.html', '_blank'),
  save: () => {
    const data = field.saveGame();
    if (!data) return;
    menu.toast(keep('selene-save', data) ? `Saved at turn ${data.turn}.` : 'This browser would not keep it: use Export instead.');
    showLoadable();
  },
  load: () => {
    const data = recall('selene-save') || recall('selene-auto');
    menu.toast(data && field.loadGame(data) ? `Loaded turn ${data.turn}.` : 'Nothing to load.');
  },
  export: () => {
    const data = field.saveGame();
    if (!data) return;
    const link = Object.assign(document.createElement('a'), { download: `selene-turn-${data.turn}.json`, href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    menu.toast('File saved to your downloads.');
  },
  import: () => menu.pickFile(),
};

// The browser keeps two slots: the one you save by hand, and one that is kept up to date every turn.
function keep(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); return true; } catch (err) { return false; }
}
function recall(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch (err) { return null; }
}
function showLoadable() {
  const data = recall('selene-save') || recall('selene-auto');
  menu.loadable = data && data.turn;
}
menu.addEventListener('file', async e => {
  try {
    const data = JSON.parse(await e.detail.text());
    menu.toast(field.loadGame(data) ? `Loaded turn ${data.turn}.` : 'That file is not a save from this game.');
  } catch (err) {
    menu.toast('That file could not be read.');
  }
});

dialog.addEventListener('apply', e => {
  field.customize(e.detail);
  keep('selene-custom', field.custom);
  menu.toast('Done.');
});
info.addEventListener('build', e => field.build(e.detail));
info.addEventListener('follow', e => field.follow(e.detail));
info.addEventListener('craft', e => field.setSlot(...e.detail));
info.addEventListener('hire', e => field.hire(e.detail));
info.addEventListener('dismiss', e => field.dismiss(e.detail));
field.addEventListener('hero', e => menu.moving = e.detail);
info.addEventListener('order', e => field.setOrder(...e.detail));
menu.addEventListener('action', e => actions[e.detail]());
field.addEventListener('load', e => { info.size = e.detail; field.customize(recall('selene-custom')); });
field.addEventListener('turn', e => {
  info.sea = field.seaText ? field.seaText() : '';
  info.turn = e.detail;
  const data = field.saveGame();
  if (data && e.detail > 1) keep('selene-auto', data); // Quietly, every turn.
});
field.addEventListener('load', () => {
  showLoadable();
  const found = recall('selene-save') || recall('selene-auto');
  if (found) menu.toast(`A save from turn ${found.turn} was found: press Load to continue.`);
});
field.addEventListener('ships', e => { info.ships = e.detail; });
field.addEventListener('select', e => { info.selected = e.detail; });
field.addEventListener('purse', e => { menu.purse = e.detail; });
field.addEventListener('zoomchange', e => { info.zoom = e.detail; });
