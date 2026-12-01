// js/fsm.js — máquina de estados do quiosque
export const S = Object.freeze({
  IDLE: 'IDLE',
  SHUFFLING: 'SHUFFLING',
  AWAITING_PICK: 'AWAITING_PICK',
  REVEALED: 'REVEALED',
  OUT: 'OUT_OF_STOCK_ALERT',
});

// estado -> { evento: próximoEstado }
const TRANSITIONS = {
  [S.IDLE]:          { SHUFFLE: S.SHUFFLING },
  [S.SHUFFLING]:     { SHUFFLE_DONE: S.AWAITING_PICK },
  [S.AWAITING_PICK]: { PICK: S.REVEALED, TIMEOUT: S.IDLE },
  [S.REVEALED]:      { RESET: S.IDLE, TIMEOUT: S.IDLE },
  [S.OUT]:           {},
};

export function createFsm({ manifest, stock, video, board, audio, ui, confetti }) {
  const { timing, texts } = manifest;
  let state = null;
  let cleanup = null;

  const ENTER = {
    [S.IDLE]() {
      video.showIdle();
      board.reset();
      ui.set(texts.idle, texts.btnIdle, true);
    },

    [S.SHUFFLING]() {
      const cancelVideoEnd = video.playCheering(() => send('SHUFFLE_DONE'));
      board.startBlink(timing.blinkIntervalMs, audio.tick);
      ui.set(texts.shuffling, texts.btnShuffling, false);
      const t = setTimeout(() => send('SHUFFLE_DONE'), timing.shuffleMs + 1500);
      return () => {
        cancelVideoEnd?.();
        clearTimeout(t);
        board.stopBlink();
      };
    },

    [S.AWAITING_PICK]() {
      video.showIdle();
      board.enablePick((i) => { audio.click(); send('PICK', i); });
      ui.set(texts.pick, texts.btnPick, false);
      const t = setTimeout(() => send('TIMEOUT'), timing.pickTimeoutMs);
      return () => { clearTimeout(t); board.disablePick(); };
    },

    [S.REVEALED](index) {
      const prize = stock.draw();               // commit atômico síncrono
      if (!prize) { queueMicrotask(() => send('TIMEOUT')); return; } // defesa
      const cellEl = board.reveal(index, prize);
      audio.fanfare();
      confetti?.burst(cellEl);
      ui.set(texts.won.replace('{name}', prize.name), texts.btnNew, true);
      const t = setTimeout(() => send('TIMEOUT'), timing.revealResetMs);
      return () => { clearTimeout(t); confetti?.stop(); };
    },

    [S.OUT]() {
      video.showIdle();
      ui.set(texts.soldOut, '', false);
    },
  };

  function go(next, payload) {
    if (next === S.IDLE && stock.total() === 0) next = S.OUT;
    if (cleanup) { cleanup(); cleanup = null; }
    state = next;
    document.body.dataset.state = next;          // CSS reage via [data-state]
    cleanup = ENTER[next](payload) || null;
  }

  /** Único ponto de entrada. Evento inválido para o estado atual é ignorado. */
  function send(event, payload) {
    const next = TRANSITIONS[state]?.[event];
    if (!next) return false;
    go(next, payload);
    return true;
  }

  // Botão principal: um único handler, evento depende do estado.
  ui.onButton(() => {
    if (state === S.IDLE) { audio.click(); send('SHUFFLE'); }
    else if (state === S.REVEALED) { audio.click(); send('RESET'); }
  });

  return { start: () => go(S.IDLE), send, get state() { return state; } };
}

