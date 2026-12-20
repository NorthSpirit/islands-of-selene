// The button bar. It only reports what was pressed.
class TopMenu extends HTMLElement {
  connectedCallback() {
    const btn = (action, label, title) => `<button data-action="${action}"${title ? ` title="${title}" aria-label="${title}"` : ''}>${label}</button>`;
    // The everyday buttons stay out; the rest fold away behind Menu.
    this.innerHTML = `<span class="zoom">${btn('in', '+', 'Zoom in')}${btn('out', '\u2212', 'Zoom out')}</span>`
      + btn('home', 'Back to start').replace('<button', '<button class="wide"') + btn('clear', 'Clear selection').replace('<button', '<button class="wide"') + btn('findhero', '<i>Find hero</i><b>\u265E</b>', 'Find hero') + btn('trouble', '<i>Nearest trouble</i><b>\u2694</b>', 'Nearest trouble')
      + `<span class="menu"><button class="toggle" aria-haspopup="true" title="Menu"><i>Menu </i>\u2630</button><span class="drop" hidden>`
      + [['home', 'Back to start', 'only-small'], ['clear', 'Clear selection', 'only-small'], ['customize', 'Customize'], ['save', 'Save'], ['load', 'Load'], ['export', 'Export'], ['import', 'Import'], ['manual', 'Manual']].map(([a, l, c]) => btn(a, l).replace('<button', `<button${c ? ' class="' + c + '"' : ''}`)).join('')
      + `</span></span>` + btn('end', 'End turn');
    // Silver and crew places are always in view, just before End turn.
    const end = this.querySelector('[data-action=end]'), right = document.createElement('span');
    right.className = 'right';
    right.innerHTML = '<span class="toast"></span><span class="purse"></span>';
    this.file = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json', hidden: true });
    this.append(this.file);
    this.file.onchange = () => { const f = this.file.files[0]; this.file.value = ''; if (f) this.dispatchEvent(new CustomEvent('file', { detail: f })); };
    end.replaceWith(right);
    right.append(end);
    const drop = this.querySelector('.drop');
    const close = () => { drop.hidden = true; };
    this.onclick = e => {
      if (e.target.closest('.toggle')) { drop.hidden = !drop.hidden; return; }
      const hit = e.target.closest('[data-action]'), action = hit && hit.dataset.action;
      if (action) {
        if (drop.contains(hit)) close();
        this.dispatchEvent(new CustomEvent('action', { detail: action }));
      }
    };
    // Tapping anywhere else, or pressing Escape, folds the menu away.
    document.addEventListener('click', e => { if (!this.querySelector('.menu').contains(e.target)) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  }
  // A short message beside the purse, for saving and loading.
  toast(text) {
    const t = this.querySelector('.toast');
    t.textContent = text;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { t.textContent = ''; }, 5000);
  }
  pickFile() {
    this.file.click();
  }
  // What a Load would bring back, if anything.
  set loadable(turn) {
    const b = this.querySelector('[data-action=load]');
    b.disabled = !turn;
    b.textContent = turn ? `Load (turn ${turn})` : 'Load';
  }
  set moving(on) {
    const button = this.querySelector('[data-action=hero]'); // No button now: tap the hero instead.
    if (!button) return;
    button.classList.toggle('on', on);
    button.textContent = on ? 'Stop moving hero' : 'Move hero';
  }
  set purse({ silver, used, cap, rep }) {
    const p = this.querySelector('.purse');
    p.innerHTML = `<span title="Silver">\u{1FA99} ${silver}</span><span title="Crew">\u{1F465} ${used}/${cap}</span>`
      + (rep ? `<span data-action="standing" class="stand" role="button" title="Tap for every house's standing. You ${rep.you}, best rival ${rep.rival}${rep.leader ? ' (' + rep.leader + ')' : ''}">\u2696 ${rep.you}/${rep.rival}</span>` : '');
  }
}
customElements.define('top-menu', TopMenu);
