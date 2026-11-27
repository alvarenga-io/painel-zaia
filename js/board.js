// js/board.js
export function createBoard(grid, count) {
  const cells = [];
  let onPick = null, blink = 0, last = -1;

  for (let i = 0; i < count; i++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.dataset.i = i;
    cell.setAttribute('aria-label', `Casa ${i + 1}`);
    cell.innerHTML =
      `<span class="card">` +
        `<span class="face front"><b>${String(i + 1).padStart(2, '0')}</b></span>` +
        `<span class="face back"><img alt="" draggable="false"><em></em></span>` +
      `</span>`;
    grid.appendChild(cell);
    cells.push(cell);
  }

  // Um único listener delegado; só age se há callback armado.
  grid.addEventListener('pointerup', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || !onPick) return;
    const fn = onPick;
    onPick = null;                       // consome já: segundo toque é ignorado
    fn(Number(cell.dataset.i));
  });

  function reset() {
    onPick = null;
    grid.classList.remove('pickable');
    cells.forEach((c) => c.classList.remove('lit', 'revealed', 'dim'));
  }

  function startBlink(ms, onTick) {
    stopBlink();
    const step = () => {
      let n;
      do { n = Math.floor(Math.random() * cells.length); } while (n === last);
      if (last >= 0) cells[last].classList.remove('lit');
      cells[n].classList.add('lit');
      last = n;
      onTick?.();
    };
    step();
    blink = setInterval(step, ms);
  }

  function stopBlink() {
    clearInterval(blink);
    blink = 0; last = -1;
    cells.forEach((c) => c.classList.remove('lit'));
  }

  function enablePick(cb) {
    onPick = cb;
    grid.classList.add('pickable');
  }

  function disablePick() {
    onPick = null;
    grid.classList.remove('pickable');
  }

  function reveal(i, prize) {
    const cell = cells[i];
    cell.querySelector('img').src = prize.icon;
    cell.querySelector('em').textContent = prize.name;
    cell.style.setProperty('--prize', prize.color);
    cells.forEach((c, k) => c.classList.toggle('dim', k !== i));
    cell.classList.add('revealed');
    return cell;
  }

  return { reset, startBlink, stopBlink, enablePick, disablePick, reveal };
}

