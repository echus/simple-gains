// The copy of a dragged row that follows the pointer (see drag-and-drop.ts), on a card of its
// own. Styled in app.css (.drag-preview).

/** Custom properties a row takes from the list it's in, which the copy needs to look the same. */
const INHERITED = ['--cols', '--col-gap'];

export class DragPreview {
  private wrap: HTMLElement;

  /** Lifts a copy of the row off its list, with the pointer `grabX`, `grabY` into the row. */
  /** How far down the copy the pointer holds it: where the row was pressed, within the copy. */
  grabY: number;

  constructor(
    row: HTMLElement,
    private grabX: number,
    grabY: number,
    x: number,
    y: number,
    without?: string,
  ) {
    const box = row.getBoundingClientRect();
    const style = getComputedStyle(row);
    const copy = row.cloneNode(true) as HTMLElement;
    copy.style.listStyle = 'none';
    copy.style.transform = '';
    // Shaded as a held row, at once however quickly it was picked up (app.css)
    copy.classList.add('pressing', 'drag-copy');
    // Parts on their way out (the sets of a card folding) are left out: the copy shows the
    // row as it will be
    if (without) copy.querySelectorAll(without).forEach((el) => el.remove());
    // A clone has the fields' first values, not what they show now
    const fields = row.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
    copy.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach((f, i) => {
      f.value = fields[i]?.value ?? '';
      f.removeAttribute('id');
    });
    const card = document.createElement('div');
    card.className = 'drag-card';
    card.style.borderRadius = style.borderRadius === '0px' ? '' : style.borderRadius;
    card.append(copy);
    this.wrap = document.createElement('div');
    this.wrap.className = 'drag-preview';
    this.wrap.style.width = `${box.width}px`;
    for (const name of INHERITED) {
      const value = style.getPropertyValue(name);
      if (value) this.wrap.style.setProperty(name, value);
    }
    this.wrap.append(card);

    document.body.append(this.wrap);
    this.grabY = Math.min(Math.max(grabY, 8), card.offsetHeight - 8);
    // The copy grows from where it's held
    this.wrap.style.setProperty('--grab-x', `${grabX}px`);
    this.wrap.style.setProperty('--grab-y', `${this.grabY}px`);
    this.follow(x, y - grabY + this.grabY);
    void this.wrap.offsetWidth; // start from flat, so it grows into the lift
    this.wrap.classList.add('lifted');
  }

  follow(x: number, y: number) {
    this.wrap.style.transform = `translate(${x - this.grabX}px, ${y - this.grabY}px)`;
  }

  /** Moves to the pointer with a short glide, for a copy that lifted off away from it. */
  glideTo(x: number, y: number) {
    const now = this.wrap.style.transform;
    this.follow(x, y);
    if (this.wrap.style.transform === now) return;
    this.wrap.classList.add('gliding');
    setTimeout(() => this.wrap.classList.remove('gliding'), 160);
  }

  /** Glides into the gap, whose top left is at (x, y). */
  settleAt(x: number, y: number) {
    this.wrap.classList.add('settling');
    this.wrap.classList.remove('lifted');
    this.wrap.style.transform = `translate(${x}px, ${y}px)`;
  }

  remove() {
    this.wrap.remove();
  }
}
