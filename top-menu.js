// The button bar. It only reports what was pressed.
class TopMenu extends HTMLElement {
  connectedCallback() {
    const buttons = { in: 'Zoom in', out: 'Zoom out', home: 'Back to start', clear: 'Clear selection', save: 'Save', load: 'Load', export: 'Export', import: 'Import', manual: 'Manual', end: 'End turn' };
    this.innerHTML = Object.entries(buttons)
      .map(([action, label]) => `<button data-action="${action}">${label}</button>`)
      .join('');
    // Silver and crew places are always in view, just before End turn.
    const end = this.querySelector('[data-action=end]'), right = document.createElement('span');
    right.className = 'right';
    right.innerHTML = '<span class="toast"></span><span class="purse"></span>';
    this.file = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json', hidden: true });
    this.append(this.file);
    this.file.onchange = () => { const f = this.file.files[0]; this.file.value = ''; if (f) this.dispatchEvent(new CustomEvent('file', { detail: f })); };
    end.replaceWith(right);
    right.append(end);
    this.onclick = e => {
      const action = e.target.dataset.action;
      if (action) this.dispatchEvent(new CustomEvent('action', { detail: action }));
    };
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
    this.querySelector('.purse').textContent = `Silver: ${silver} · Crew: ${used}/${cap}` + (rep ? ` · Standing: ${rep.you} v ${rep.rival}` : '');
  }
}
customElements.define('top-menu', TopMenu);
