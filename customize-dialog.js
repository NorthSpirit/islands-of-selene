// A pop-up for the little personal touches: the hero's name, the Mansion's name and your colour.
class CustomizeDialog extends HTMLElement {
  connectedCallback() {
    const swatches = ['#1f9d55', '#2f6fd0', '#7a3fb8', '#c23b7a', '#0f9fa8', '#6b4a2b', '#e0c020', '#444a55'];
    this.innerHTML = `<dialog class="customize"><form method="dialog">
      <h2>Your house</h2>
      <canvas class="preview" width="260" height="70"></canvas>
      <label>Hero's name<input name="hero" maxlength="24" autocomplete="off"></label>
      <label>Mansion's name<input name="mansion" maxlength="24" autocomplete="off"></label>
      <div class="colours"><span>Team colour</span>
        ${swatches.map(c => `<button type="button" class="swatch" data-colour="${c}" style="background:${c}" title="${c}"></button>`).join('')}
        <input type="color" name="colour" title="Pick any colour"></div>
      <fieldset class="houses"><legend>Rival houses</legend><div class="boxes"></div>
        <small>Switch a house off and its wagons, boats, guards and bandits leave the game.</small></fieldset>
      <menu><button value="cancel" type="submit">Cancel</button><button type="button" class="reset">Back to green</button><button value="ok" type="submit" class="ok">Apply</button></menu>
    </form></dialog>`;
    this.dialog = this.querySelector('dialog');
    this.form = this.querySelector('form');
    this.preview = this.querySelector('canvas.preview');
    this.form.elements.colour.oninput = () => this.tint(this.form.elements.colour.value);
    for (const b of this.querySelectorAll('.swatch')) b.onclick = () => this.tint(b.dataset.colour);
    this.querySelector('.reset').onclick = () => this.tint('#1f9d55');
    this.dialog.addEventListener('close', () => {
      if (this.dialog.returnValue === 'ok') {
        const f = this.form.elements;
        const houses = {};
        for (const box of this.querySelectorAll('.boxes input')) houses[box.dataset.house] = box.checked;
        this.dispatchEvent(new CustomEvent('apply', { detail: { hero: f.hero.value.trim(), mansion: f.mansion.value.trim(), colour: f.colour.value, houses } }));
      } else setTeam(this.before); // Cancelled: put the colour back.
    });
  }
  tint(colour) {
    this.form.elements.colour.value = colour;
    setTeam(colour);
    this.draw();
  }
  // Your hero, wagon, boat and warden, as the colour will make them look.
  draw() {
    const cv = this.preview, d = devicePixelRatio || 1, g = cv.getContext('2d');
    cv.width = 260 * d; cv.height = 70 * d;
    cv.style.width = '260px'; cv.style.height = '70px';
    g.setTransform(d, 0, 0, d, 0, 0);
    const css = getComputedStyle(document.documentElement);
    g.fillStyle = css.getPropertyValue('--grass'); g.fillRect(0, 0, 195, 70);
    g.fillStyle = css.getPropertyValue('--shallow'); g.fillRect(195, 0, 65, 70);
    drawUnit(g, 'hero', 34, 46, 26, '', false, true);
    drawUnit(g, 'warden', 86, 46, 26, '', false, true);
    drawUnit(g, 'wagon', 140, 46, 26, '', false, true);
    drawUnit(g, 'boat', 228, 46, 26, '', true, true);
  }
  show(state) {
    const f = this.form.elements;
    this.before = TEAM.main;
    f.hero.value = state.hero; f.mansion.value = state.mansion; f.colour.value = state.colour;
    const boxes = this.querySelector('.boxes');
    boxes.replaceChildren();
    for (const h of state.houses || []) {
      const label = document.createElement('label'), box = document.createElement('input');
      box.type = 'checkbox'; box.checked = h.on; box.dataset.house = h.id;
      const dot = document.createElement('i'); dot.style.background = h.colour;
      label.append(box, dot, `${h.name} (${h.theme})`);
      boxes.append(label);
    }
    this.draw();
    this.dialog.returnValue = '';
    this.dialog.showModal();
  }
}
customElements.define('customize-dialog', CustomizeDialog);
