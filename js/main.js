// js/main.js — boot
import { createFsm } from './fsm.js';
import { createBoard } from './board.js';
import { createStock } from './stock.js';
import { createVideoStage } from './video-stage.js';
import { createConfetti } from './confetti.js';
import { audio } from './audio.js';

const $ = (id) => document.getElementById(id);

async function boot() {
  const manifest = await (await fetch('manifest.json', { cache: 'no-store' })).json();
  const { videos, products, timing, board: bcfg } = manifest;

  // vídeos (elementos já no DOM; só atribuímos src)
  const idleEl = $('v-idle'), cheerEl = $('v-cheer');
  idleEl.src = videos.idle.src;
  cheerEl.src = videos.cheering.src;
  document.documentElement.style.setProperty('--fade', timing.crossfadeMs + 'ms');
  const video = createVideoStage(idleEl, cheerEl, timing.crossfadeMs);
  await video.whenReady(timing.preloadTimeoutMs);
  idleEl.play().catch(() => {});

  // textos fixos
  $('title').textContent = manifest.texts.title;
  $('end-msg').textContent = manifest.texts.soldOut;

  const btn = $('btn'), status = $('status');
  const ui = {
    set(text, label, enabled) {
      status.textContent = text;
      btn.textContent = label;
      btn.disabled = !enabled;
    },
    onButton(fn) { btn.addEventListener('pointerup', () => { audio.unlock(); fn(); }); },
  };

  const board = createBoard($('grid'), bcfg.cells);
  const confetti = createConfetti($('confetti'), $('panel'));
  const fsm = createFsm({ manifest, stock: createStock(products), video, board, audio, ui, confetti });
  $('grid').addEventListener('pointerup', audio.unlock, { once: true });
  fsm.start();
}

// Instância única: segunda aba/janela vê aviso e não inicia.
if (navigator.locks) {
  navigator.locks.request('quiosque-v2', { ifAvailable: true }, (lock) => {
    if (!lock) { document.body.textContent = 'Quiosque já aberto em outra janela.'; return; }
    boot();
    return new Promise(() => {});          // segura o lock até o processo fechar
  });
} else {
  boot();
}

document.addEventListener('contextmenu', (e) => e.preventDefault());
