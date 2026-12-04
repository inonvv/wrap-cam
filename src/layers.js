// The "On the car" row: one chip for each thing the user put on the car.
// A tap on a chip picks that piece. The cross takes it off.

const row = document.getElementById('layers');

// items: [{ name, remove(), select() or nothing }]
export function showLayers(items) {
  row.hidden = items.length === 0;
  const title = document.createElement('span');
  title.className = 'layers-title';
  title.textContent = 'On the car';
  const chips = items.map((item) => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'chip-name';
    name.textContent = item.name;
    if (item.select) name.addEventListener('click', item.select);
    const cross = document.createElement('button');
    cross.type = 'button';
    cross.className = 'chip-remove';
    cross.setAttribute('aria-label', 'Remove ' + item.name);
    cross.textContent = '×';
    cross.addEventListener('click', item.remove);
    chip.append(name, cross);
    return chip;
  });
  row.replaceChildren(title, ...chips);
}
