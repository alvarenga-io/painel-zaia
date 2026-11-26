# Plano de Arquitetura e Contrato Técnico — Quiosque Interativo v2.0

> **Alvo:** TV vertical touch 1080×1920 (9:16) · Lenovo ThinkCentre (Windows 10/11) · Chrome `--kiosk`
> **Stack:** Vanilla JS (ES Modules) + HTML5 + CSS3 · sem frameworks, sem bundler · servidor local `http://localhost:8080`

---

## 0. Decisões de consistência (leia primeiro)

O briefing tinha números conflitantes. Estas são as decisões **finais** — todo código e CSS abaixo as respeita.

| Tema | Conflito no briefing | Decisão final |
|---|---|---|
| Quantidade de casas | "24 casas" × "6 casas" | **6 casas** (`01`–`06`). Onde se lia "24", leia 6. |
| Grid | "4×3" × "2×3" | **2 colunas × 3 linhas**. Cabe na faixa direita (~500 px) com casas de ~216 px (alvo de toque confortável). |
| `Blob` em memória | Reavaliar carga de vídeo | **Não usar Blob.** Dois `<video>` fixos no DOM, `preload="auto"`, servidos por HTTP local. Ver §0.1. |
| Duração do cheering | "4–6 s" × "ex.: 6 s" | **5 s** fixos (`timing.shuffleMs = 5000`). O vídeo é aparado em exatamente 5,0 s no FFmpeg. |
| "Sorteio" | Prêmio escondido × sorteio no toque | Prêmio sorteado **no toque** via `stock.draw()` (ponderado pelo estoque restante). Rodadas 100% independentes. |

### 0.1 Por que sem Blob
- Blob = arquivo inteiro na RAM do renderer. Mesmo cabendo em memória no ThinkCentre, o ganho é nulo: o Chrome já faz cache de stream e `preload="auto"` + `localhost` tem latência desprezível.
- Blob + `URL.createObjectURL` ainda dificulta *seek* e duplica buffers de mídia no decode.
- **Regra:** manter no máximo **um** vídeo decodificando em regime. Detalhe na §4 (`VideoStage`).

### 0.2 Guardas de execução (mitigações embutidas no contrato)
1. **Crossfade limpo sem decode simultâneo em regime:** o `idle` é **pausado** assim que o `cheering` está 100% opaco; só os ~400 ms de crossfade têm 2 decodes.
2. **`http.server` do Python não suporta `Range`** → seek/loop quebram no Chrome. Usar `http-server` (npm) global com suporte a `Range`.
3. **Resolução nativa `1080×1920`:** vídeos gerados e executados em `1080×1920` nativo (sem fallback 720p).
4. **Sem `backdrop-filter`**, sem `box-shadow`/`filter` animados. Só `transform` e `opacity`.

---

## 1. Estrutura de arquivos

```
painel-zaia/
├─ index.html
├─ manifest.json            # dados + tempos + textos (único lugar a editar)
├─ css/style.css
├─ js/
│  ├─ main.js               # boot, lock de instância, wiring
│  ├─ fsm.js                # máquina de estados
│  ├─ board.js              # 6 casas
│  ├─ stock.js              # estoque + draw()
│  ├─ video-stage.js        # 2 <video> + crossfade
│  └─ audio.js              # SFX Web Audio (tick, fanfarra)
├─ assets/
│  ├─ video/idle.mp4  cheering.mp4
│  ├─ icons/brinde-a.svg brinde-b.svg brinde-c.svg
│  └─ source/               # (fora do deploy) frame-ancora-A.png + brutos do Flow
├─ docs/
│  └─ deploy-windows.md     # passo a passo de configuração no ThinkCentre (Windows)
├─ scripts/
│  ├─ normalize-videos.sh
│  ├─ serve.bat             # servidor local Windows (http-server global)
│  ├─ start-kiosk.bat       # abre Chrome/Edge em --kiosk no Windows
│  ├─ serve.sh
│  └─ start-kiosk.sh
└─ plano-arquitetura-quiosque-v2.md
```

Sete módulos JS pequenos, nenhuma classe/abstração extra. Nada de event bus: o FSM chama os módulos diretamente.

---

## 2. `manifest.json`

```json
{
  "version": 2,
  "videos": {
    "idle":     { "src": "assets/video/idle.mp4",     "loop": true,  "audio": false },
    "cheering": { "src": "assets/video/cheering.mp4", "loop": false, "audio": true, "durationMs": 5000 }
  },
  "products": [
    { "id": "a", "name": "Brinde A", "icon": "assets/icons/brinde-a.svg", "color": "#e63946", "stock": 20 },
    { "id": "b", "name": "Brinde B", "icon": "assets/icons/brinde-b.svg", "color": "#2a9d8f", "stock": 20 },
    { "id": "c", "name": "Brinde C", "icon": "assets/icons/brinde-c.svg", "color": "#f4a261", "stock": 20 }
  ],
  "board": { "cells": 6, "columns": 2, "rows": 3 },
  "timing": {
    "shuffleMs": 5000,
    "blinkIntervalMs": 180,
    "crossfadeMs": 400,
    "pickTimeoutMs": 45000,
    "revealResetMs": 15000,
    "preloadTimeoutMs": 8000
  },
  "texts": {
    "title": "Escolha uma casa",
    "idle": "Pressione Embaralhar para começar.",
    "shuffling": "As casas estão piscando. Boa sorte!",
    "pick": "Agora toque em uma casa para revelar seu brinde.",
    "won": "Você ganhou: {name}!",
    "soldOut": "Brindes esgotados. Obrigado por participar!",
    "btnIdle": "Embaralhar",
    "btnShuffling": "Girando...",
    "btnPick": "Escolha uma casa",
    "btnNew": "Novo sorteio"
  }
}
```

Regras: `shuffleMs` deve ser **igual** a `videos.cheering.durationMs` (e à duração real do arquivo). O estoque em runtime fica em `localStorage` (`quiosque-v2-stock`); `http://localhost:8080/?resetStock=1` recarrega os valores do manifest.

---

## 3. FSM

### 3.1 Diagrama

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> SHUFFLING: SHUFFLE (pointerup "Embaralhar")
    SHUFFLING --> AWAITING_PICK: SHUFFLE_DONE (timer = shuffleMs)
    AWAITING_PICK --> REVEALED: PICK(i) (toque numa casa)
    AWAITING_PICK --> IDLE: TIMEOUT (45 s)
    REVEALED --> IDLE: RESET (botão) / TIMEOUT (15 s)
    IDLE --> OUT_OF_STOCK_ALERT: estoque total = 0
    REVEALED --> OUT_OF_STOCK_ALERT: RESET/TIMEOUT com estoque total = 0
    OUT_OF_STOCK_ALERT --> [*]
```

### 3.2 Tabela de estados

| Estado | Vídeo | Painel | Status | Botão | Saída |
|---|---|---|---|---|---|
| `IDLE` | idle em loop | 6 fechadas, travadas | `texts.idle` | **Embaralhar** (ativo) | `SHUFFLE` |
| `SHUFFLING` | crossfade → cheering | casas piscam + tick | `texts.shuffling` | **Girando...** (off) | timer `shuffleMs` → `SHUFFLE_DONE` |
| `AWAITING_PICK` | crossfade → idle | casas tocáveis, destaque sutil | `texts.pick` | **Escolha uma casa** (off) | `PICK` ou 45 s → `TIMEOUT` |
| `REVEALED` | idle | só a casa tocada vira (flip); demais travadas/opacas | `texts.won` | **Novo sorteio** (ativo) | `RESET` ou 15 s → `TIMEOUT` |
| `OUT_OF_STOCK_ALERT` | idle | painel oculto, tela neutra | `texts.soldOut` | sem botão | terminal |

### 3.3 Garantias

- **Proteção contra multi-toque:** as transições são **síncronas**. O primeiro `send('SHUFFLE')` muda `state` na mesma tarefa; o segundo toque encontra `state ≠ IDLE` e é descartado pela tabela. Não há flag extra nem debounce.
- **Um único `pointerup`** no botão; o evento enviado depende do estado atual.
- **Cada estado devolve um `cleanup`** (limpa timers/intervalos). Nunca há timer órfão.
- `stock.draw()` roda **apenas** em `REVEALED` (commit síncrono + `localStorage`).
- Se o estoque zera no sorteio atual, o participante **vê o prêmio** em `REVEALED`; o `OUT_OF_STOCK_ALERT` vem no reset seguinte.

### 3.4 Código completo — `js/fsm.js`

```js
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

export function createFsm({ manifest, stock, video, board, audio, ui }) {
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
      video.playCheering();
      board.startBlink(timing.blinkIntervalMs, audio.tick);
      ui.set(texts.shuffling, texts.btnShuffling, false);
      const t = setTimeout(() => send('SHUFFLE_DONE'), timing.shuffleMs);
      return () => { clearTimeout(t); board.stopBlink(); };
    },

    [S.AWAITING_PICK]() {
      video.showIdle();
      board.enablePick((i) => send('PICK', i));
      ui.set(texts.pick, texts.btnPick, false);
      const t = setTimeout(() => send('TIMEOUT'), timing.pickTimeoutMs);
      return () => { clearTimeout(t); board.disablePick(); };
    },

    [S.REVEALED](index) {
      const prize = stock.draw();               // commit atômico síncrono
      if (!prize) { queueMicrotask(() => send('TIMEOUT')); return; } // defesa
      board.reveal(index, prize);
      audio.fanfare();
      ui.set(texts.won.replace('{name}', prize.name), texts.btnNew, true);
      const t = setTimeout(() => send('TIMEOUT'), timing.revealResetMs);
      return () => clearTimeout(t);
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
    if (state === S.IDLE) send('SHUFFLE');
    else if (state === S.REVEALED) send('RESET');
  });

  return { start: () => go(S.IDLE), send, get state() { return state; } };
}
```

---

## 4. Módulos de apoio

### 4.1 `js/stock.js`

```js
// js/stock.js — estoque ponderado, persistido de forma síncrona
const KEY = 'quiosque-v2-stock';

export function createStock(products) {
  const initial = Object.fromEntries(products.map((p) => [p.id, p.stock]));
  if (new URLSearchParams(location.search).has('resetStock')) localStorage.removeItem(KEY);

  let qty = initial;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && products.every((p) => Number.isInteger(saved[p.id]))) qty = saved;
  } catch {}
  const save = () => localStorage.setItem(KEY, JSON.stringify(qty));
  save();

  const total = () => products.reduce((n, p) => n + qty[p.id], 0);

  function draw() {
    const t = total();
    if (t <= 0) return null;
    let r = Math.random() * t;
    for (const p of products) {
      r -= qty[p.id];
      if (r < 0 && qty[p.id] > 0) { qty[p.id]--; save(); return p; }
    }
    const p = products.find((x) => qty[x.id] > 0);  // salvaguarda de arredondamento
    qty[p.id]--; save(); return p;
  }

  return { draw, total, remaining: () => ({ ...qty }) };
}
```

### 4.2 `js/audio.js`

```js
// js/audio.js — SFX sintetizados, sem arquivos
let ctx;
const ac = () => (ctx ??= new (window.AudioContext || window.webkitAudioContext)());

function beep(freq, start, dur, vol = 0.15, type = 'square') {
  const a = ac(), o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, a.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + start + dur);
  o.connect(g).connect(a.destination);
  o.start(a.currentTime + start); o.stop(a.currentTime + start + dur);
}

export const audio = {
  unlock() { ac().resume?.(); },
  tick()    { beep(880 + Math.random() * 200, 0, 0.05); },
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => beep(f, i * 0.12, 0.25, 0.2, 'triangle')); },
};
```

### 4.3 `js/video-stage.js` — crossfade sem tela preta

Princípio: `idle` fica **embaixo, sempre opaco** (nunca há preto); `cheering` fica **em cima** e só varia `opacity`. Ao voltar, `idle` reinicia em `currentTime = 0` (= Frame Âncora A) antes de o `cheering` sumir.

```js
// js/video-stage.js
export function createVideoStage(idleEl, cheerEl, fadeMs) {
  let timer = 0;

  async function playCheering() {
    clearTimeout(timer);
    cheerEl.currentTime = 0;
    try { await cheerEl.play(); } catch {}
    cheerEl.classList.add('on');                       // fade-in (opacity)
    timer = setTimeout(() => idleEl.pause(), fadeMs + 50); // só 1 decoder em regime
  }

  async function showIdle() {
    clearTimeout(timer);
    if (!cheerEl.classList.contains('on')) {
      if (idleEl.paused) idleEl.play().catch(() => {});
      return;
    }
    idleEl.currentTime = 0;                            // pose A
    try { await idleEl.play(); } catch {}
    cheerEl.classList.remove('on');                    // fade-out revela idle
    timer = setTimeout(() => { cheerEl.pause(); cheerEl.currentTime = 0; }, fadeMs + 50);
  }

  /** Aguarda ambos prontos (ou timeout) — substitui o preload por Blob. */
  function whenReady(timeoutMs) {
    const ready = (el) => el.readyState >= 4 ? Promise.resolve()
      : new Promise((r) => el.addEventListener('canplaythrough', r, { once: true }));
    return Promise.race([
      Promise.all([ready(idleEl), ready(cheerEl)]),
      new Promise((r) => setTimeout(r, timeoutMs)),
    ]);
  }

  return { playCheering, showIdle, whenReady };
}
```

### 4.4 `js/main.js`

```js
// js/main.js — boot
import { createFsm } from './fsm.js';
import { createBoard } from './board.js';
import { createStock } from './stock.js';
import { createVideoStage } from './video-stage.js';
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
  const fsm = createFsm({ manifest, stock: createStock(products), video, board, audio, ui });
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
```

---

## 5. `js/board.js` — o painel das 6 casas

**Responsabilidade:** desenhar as casas e expor operações simples. **Não conhece FSM nem estoque**; recebe `prize` pronto.

| Método | Efeito |
|---|---|
| `reset()` | Todas fechadas; remove `lit/revealed/dim`; `pickable` off |
| `startBlink(ms, onTick)` | A cada `ms`, acende 1 casa aleatória (≠ anterior) e chama `onTick` |
| `stopBlink()` | Para o intervalo e apaga tudo |
| `enablePick(cb)` | Ativa classe `pickable`; 1º `pointerup` numa casa chama `cb(index)` **uma única vez** (anti-duplo-toque síncrono) |
| `disablePick()` | Remove `pickable`, anula `cb` |
| `reveal(i, prize)` | Preenche o verso da casa `i` (ícone, nome, cor), aplica `revealed` (flip) e `dim` nas demais |

```js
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
  }

  return { reset, startBlink, stopBlink, enablePick, disablePick, reveal };
}
```

---

## 6. `index.html`

```html
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=1080, height=1920, user-scalable=no">
  <title>Quiosque</title>
  <link rel="stylesheet" href="css/style.css">
</head>
<body data-state="IDLE">
  <main id="stage">
    <video id="v-idle"  class="vid" muted loop playsinline preload="auto"></video>
    <video id="v-cheer" class="vid" playsinline preload="auto"></video>

    <section id="panel" aria-live="polite">
      <h1 id="title"></h1>
      <div id="grid"></div>
      <p id="status"></p>
      <button id="btn" type="button" disabled></button>
    </section>

    <section id="end"><p id="end-msg"></p></section>
  </main>
  <script type="module" src="js/main.js"></script>
</body>
</html>
```

---

## 7. `css/style.css` — layout 1080×1920

Geometria: painel à direita `x = 540 → 1040` (500 px de largura, margem direita 40 px). Avatar ocupa a faixa esquerda (~0–520 px). Casa = (500 − 2·24 padding − 20 gap) / 2 = **216 × 216 px**.

```css
/* ===== Base / touch ===== */
:root { --fade: 400ms; }
* { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
html, body {
  width: 100%; height: 100%; overflow: hidden; background: #000; color: #fff;
  font-family: system-ui, "Segoe UI", Roboto, sans-serif;
  touch-action: manipulation;         /* sem zoom por duplo toque/pinça */
  overscroll-behavior: none;
  user-select: none; -webkit-user-select: none;
  cursor: none;
}
button { font: inherit; color: inherit; border: 0; background: none; touch-action: manipulation; }

/* ===== Palco 1080x1920 ===== */
#stage { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: #000; }

.vid { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
#v-idle  { z-index: 0; }                                   /* sempre opaco: nunca há preto */
#v-cheer { z-index: 1; opacity: 0; transition: opacity var(--fade) linear; }
#v-cheer.on { opacity: 1; }

/* ===== Painel direito (sem backdrop-filter) ===== */
#panel {
  position: absolute; z-index: 2;
  right: 40px; top: 50%; transform: translateY(-50%);
  width: 500px; padding: 28px 24px 24px;
  background: rgba(12, 16, 44, .84);                       /* cor sólida translúcida: barato na GPU */
  border: 2px solid rgba(255, 255, 255, .18);
  border-radius: 32px;
  display: flex; flex-direction: column; gap: 22px;
}
#title  { font-size: 44px; line-height: 1.1; text-align: center; font-weight: 800; }
#status { font-size: 32px; line-height: 1.25; text-align: center; min-height: 80px;
          display: flex; align-items: center; justify-content: center; }

#btn {
  height: 128px; border-radius: 24px;
  font-size: 40px; font-weight: 800; letter-spacing: .5px;
  background: #ffcc33; color: #1a1a1a;
  transition: transform .12s ease, opacity .2s ease;
}
#btn:active:not(:disabled) { transform: scale(.97); }
#btn:disabled { opacity: .45; }

/* ===== Grid 2 colunas x 3 linhas ===== */
#grid {
  display: grid;
  grid-template-columns: repeat(2, 216px);
  grid-template-rows: repeat(3, 216px);
  gap: 20px;
  justify-content: center;
}
.cell {
  position: relative; width: 216px; height: 216px;
  perspective: 900px;
  pointer-events: none;                                    /* travada por padrão */
  transition: opacity .4s ease;
}
#grid.pickable .cell { pointer-events: auto; }

.card {
  position: absolute; inset: 0; display: block;
  transform-style: preserve-3d;
  transition: transform 700ms cubic-bezier(.2, .7, .2, 1);
}
.cell.revealed .card { transform: rotateY(180deg); will-change: transform; }

.face {
  position: absolute; inset: 0; border-radius: 24px;
  backface-visibility: hidden; -webkit-backface-visibility: hidden;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
}
.front { background: linear-gradient(145deg, #3b4cca, #1f2a80); border: 3px solid rgba(255, 255, 255, .35); }
.front b { font-size: 84px; font-weight: 900; letter-spacing: 2px; }

.back { transform: rotateY(180deg); background: var(--prize, #888); border: 4px solid #fff; gap: 8px; }
.back img { width: 110px; height: 110px; object-fit: contain; pointer-events: none; }
.back em { font-style: normal; font-size: 28px; font-weight: 800; text-align: center; padding: 0 8px; text-shadow: 0 2px 4px rgba(0, 0, 0, .4); }

/* Piscar: só opacity (overlay branco). Sem box-shadow/filter animado. */
.cell::after {
  content: ""; position: absolute; inset: 0; z-index: 2;
  border-radius: 24px; pointer-events: none;
  background: radial-gradient(circle, rgba(255, 245, 160, .95), rgba(255, 204, 51, .75));
  opacity: 0; transition: opacity 90ms linear;
}
.cell.lit::after { opacity: 1; }

/* Destaque sutil quando tocável (opacity-only) */
#grid.pickable .cell::after { animation: hint 1.6s ease-in-out infinite; }
#grid.pickable .cell:nth-child(2n)::after { animation-delay: .4s; }
#grid.pickable .cell:nth-child(3n)::after { animation-delay: .8s; }
@keyframes hint { 0%, 100% { opacity: 0; } 50% { opacity: .28; } }
.cell.lit::after { animation: none !important; }

.cell.revealed::after { display: none; }
.cell.dim { opacity: .3; }

/* ===== Esgotado: tela neutra ===== */
#end {
  display: none; position: absolute; inset: 0; z-index: 3;
  background: #10142e; align-items: center; justify-content: center; text-align: center; padding: 120px;
}
#end p { font-size: 64px; font-weight: 800; line-height: 1.2; }
body[data-state="OUT_OF_STOCK_ALERT"] #end { display: flex; }
body[data-state="OUT_OF_STOCK_ALERT"] #panel { display: none; }
```

> Nota: se a TV for 1080×1920 nativa, `#stage` em px fixos funciona. Se o Chrome reportar outro viewport, usar `--force-device-scale-factor=1` (já em `start-kiosk.sh`).

---

## 8. Geração de mídia (Google Flow)

### 8.1 Regras de ouro
1. **Frame Âncora A** é a imagem-mestre; é usado como *first frame* de `idle` **e** `cheering`, e como *last frame* de ambos (para loop do idle e retorno limpo do cheering).
2. Câmera **100 % estática**, sem zoom/pan/dolly. Fundo idêntico nos dois vídeos.
3. Avatar na **faixa esquerda** (≈ x 3 %–48 %); **metade direita livre** e sem elementos relevantes (o painel cobre ali).
4. Sem texto, logos ou legendas na imagem.

### 8.2 Prompt — Frame Âncora A (imagem, 9:16)

```
Vertical 9:16 portrait composition, 1080x1920, full-body shot of [DESCREVA O AVATAR:
idade aparente, cabelo, roupa/uniforme, cores da marca], standing in a relaxed neutral
waiting pose, friendly smile, looking toward the camera, hands relaxed at sides.
The character is positioned in the LEFT third-to-half of the frame (occupying roughly
the left 45% of the width), feet visible, head with comfortable headroom.
The RIGHT half of the frame is calm, uncluttered background (soft gradient / out-of-focus
[AMBIENTE: ex. cenário de loja moderna]) with no characters, no text, no props of interest.
Eye-level camera, static, soft even studio lighting, high detail, clean edges.
Consistent color palette: [CORES DA MARCA].
Negative: text, logos, watermark, extra people, cropped limbs, character centered or on the right,
busy right side, fisheye distortion.
```

### 8.3 Prompt — `idle.mp4` (Flow: *Frames to Video*, first = last = Âncora A)

```
Using the provided frame as both first and last frame. Locked-off static camera, no zoom,
no pan. The character stays in the same position on the LEFT of the frame, in a neutral
waiting pose: subtle breathing, occasional natural blink, tiny weight shift, gentle friendly
smile. Movements are very small and slow. The animation loops seamlessly and returns exactly
to the starting pose at the final frame. Background and lighting remain identical and
unchanging. The right half of the frame stays empty and static. Duration 8 seconds.
No audio, no speech, no music.
Negative: camera movement, scene change, character walking away, hands raised, large gestures,
text, captions, lighting flicker.
```

### 8.4 Prompt — `cheering.mp4` (first = last = Âncora A)

```
Using the provided frame as the first frame and also the last frame. Locked-off static camera.
The character, staying in the LEFT half of the frame without leaving its position, starts in the
neutral pose, then cheers excitedly: raises both arms, fist pumps, jumps slightly, big happy
smile, celebrating encouragement ("good luck!"), energetic and joyful. In the last 0.7 seconds
the character calms down and returns smoothly to the exact neutral starting pose.
Background, lighting and framing identical to the first frame. The right half of the frame stays
empty and unchanged. Duration 5-6 seconds.
Audio: short cheerful applause and a happy "Yay! Good luck!" voice [em PT-BR: "Boa sorte!"],
no music, no background noise.
Negative: camera movement, zoom, cut, scene change, character moving to the center or right,
text, captions, other people.
```

> Se o Flow não aceitar *last frame*, gere sem e use `-t` no FFmpeg + confirme visualmente que o final ≈ pose A; repita até obter retorno limpo.

### 8.5 `scripts/normalize-videos.sh`

Entrada: `assets/source/idle.raw.mp4` e `cheering.raw.mp4`. Saída: `assets/video/` em **1080×1920 nativo**.

```bash
#!/usr/bin/env bash
# Normaliza vídeos do Flow para 1080x1920 nativo (H.264 30 fps) para o quiosque.
# Uso: ./scripts/normalize-videos.sh
set -euo pipefail

RES="${RES:-1080x1920}"; W="${RES%x*}"; H="${RES#*x}"
SRC="assets/source"; OUT="assets/video"
FPS=30
mkdir -p "$OUT"

VF="scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${FPS}"
V_OPTS=(-c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p
        -preset slow -crf 24 -maxrate 3500k -bufsize 7000k
        -g 30 -keyint_min 30 -sc_threshold 0 -movflags +faststart)

# idle: sem áudio, ~8 s, loop
ffmpeg -y -i "$SRC/idle.raw.mp4" -vf "$VF" "${V_OPTS[@]}" -an -t 8 "$OUT/idle.mp4"

# cheering: com áudio, exatamente 5.0 s (= manifest.timing.shuffleMs)
ffmpeg -y -i "$SRC/cheering.raw.mp4" -vf "$VF" "${V_OPTS[@]}" \
       -c:a aac -b:a 128k -ar 44100 -ac 2 -af "loudnorm=I=-16:TP=-1.5:LRA=11,apad" \
       -t 5 "$OUT/cheering.mp4"

echo "--- Verificação ---"
for f in idle cheering; do
  ffprobe -v error -select_streams v:0 \
    -show_entries stream=width,height,codec_name,r_frame_rate,duration \
    -of default=nw=1 "$OUT/$f.mp4"
  ls -lh "$OUT/$f.mp4" | awk '{print "tamanho:", $5}'
done
echo "Meta: idle <= 8 MB, cheering <= 6 MB, 1080x1920 H.264."
```

Se `cheering.raw` for **mais curto que 5 s**, o `-t 5` não alonga o vídeo: gere um novo clipe ou ajuste `durationMs` **e** `shuffleMs` no manifest para a duração real.

---

## 9. Infraestrutura de execução

### 9.1 Windows — Lenovo ThinkCentre (alvo principal)

Guia completo de rotação, autostart e energia em `docs/deploy-windows.md`. Pré-requisito único: `npm install -g http-server` (para rodar 100% offline).

#### `scripts/serve.bat`
```bat
@echo off
setlocal
REM Precisa de suporte a HTTP Range (python -m http.server NAO serve).
cd /d "%~dp0.."

where http-server >nul 2>&1
if errorlevel 1 (
  echo [ERRO] http-server global nao encontrado. Instale com: npm install -g http-server
  exit /b 1
)

REM Inicia o servidor minimizado em segundo plano para nao bloquear o chamador
start "Quiosque HTTP Server" /min cmd /c "http-server . -p 8080 -a 127.0.0.1 -c-1 --silent"
exit /b 0
```

#### `scripts/start-kiosk.bat`
Aguarda `http://localhost:8080/manifest.json` responder via `curl.exe`, detecta Google Chrome (com fallback para Microsoft Edge) e abre em `--kiosk` com perfil dedicado (`--user-data-dir="%LOCALAPPDATA%\QuiosqueChromeProfile"`), garantindo isolamento caso outro Chrome esteja aberto, além das flags `--autoplay-policy=no-user-gesture-required`, `--force-device-scale-factor=1`, `--disable-pinch`, `--overscroll-history-navigation=0`, `--noerrdialogs` e `--disable-infobars`.

### 9.2 Linux / POSIX (scripts legados preservados)

#### `scripts/serve.sh`
```bash
#!/usr/bin/env bash
# Precisa de suporte a HTTP Range (python -m http.server NÃO serve).
cd "$(dirname "$0")/.."
exec npx --yes http-server . -p 8080 -a 127.0.0.1 -c-1 --silent
```

#### `scripts/start-kiosk.sh`
```bash
#!/usr/bin/env bash
# Espera o servidor subir e abre o Chromium em kiosk.
until curl -sf http://localhost:8080/manifest.json >/dev/null; do sleep 1; done
exec chromium-browser \
  --kiosk --noerrdialogs --disable-infobars --no-first-run \
  --autoplay-policy=no-user-gesture-required \
  --force-device-scale-factor=1 \
  --overscroll-history-navigation=0 --disable-pinch \
  --disable-features=Translate,TouchpadOverscrollHistoryNavigation \
  --check-for-update-interval=31536000 \
  http://localhost:8080
```
Cursor oculto via CSS; rotação da tela (portrait `1080×1920`) configurada no SO.

---

## 10. Roteiro de execução para o AntiGravity (6 fases)

> **Convenção e Regras de Autonomia:**
> - **Sem overengineering:** Não adicionar bibliotecas, bundlers, frameworks ou abstrações fora do contrato.
> - **Autonomia para defaults e assets:** Nunca deixe arquivos, `src` ou mídia vazios por falta de input. Se faltar um asset (vídeo, áudio, ícone), gere um placeholder funcional via terminal (FFmpeg, SVG, Web Audio) mantendo os caminhos do `manifest.json`. Se alguma configuração de conteúdo (ex: nomes de produtos) estiver genérica, proponha defaults realistas ou pergunte antes de implementar.
> - **Critério de aceite obrigatório:** Ao final de **toda** fase, suba o servidor local, abra o navegador/preview em `1080×1920` (ou rode os testes de console exigidos) e valide cada item do aceite. Não encerre a resposta sem evidenciar que o critério foi testado.

### Fase 1 — Esqueleto, manifest e layout estático
**Prompt:**
```
Leia plano-arquitetura-quiosque-v2.md (§0, §1, §2, §6, §7). Crie a estrutura de pastas da §1,
manifest.json (§2), index.html (§6) e css/style.css (§7) exatamente como especificado.
Crie 3 ícones SVG simples (brinde-a/b/c.svg, 110x110, formas distintas) em assets/icons.
Crie js/main.js apenas com um stub que lê o manifest e gera 6 casas "01".."06" por createBoard
(pode criar board.js completo da §5 agora). Crie scripts/serve.sh e start-kiosk.sh (§9).
Use vídeos placeholder (copie qualquer mp4 curto 9:16 ou deixe src vazio). Sem frameworks.
```
**Aceite:** `localhost:8080` mostra painel à direita (x 540–1040), grid 2×3 com casas de 216 px, botão e status visíveis; sem rolagem; viewport 1080×1920.

### Fase 2 — Estoque, áudio e VideoStage
**Prompt:**
```
Implemente js/stock.js (§4.1), js/audio.js (§4.2) e js/video-stage.js (§4.3) exatamente como no
plano. Adicione temporariamente em main.js botões de debug (remover ao fim da fase) para: playCheering,
showIdle e stock.draw() x1000 imprimindo a distribuição no console. Não use Blob nem fetch de vídeo.
```
**Aceite:** crossfade idle↔cheering sem frame preto (gravar/observar); com `idle` pausado após o fade; 1000 draws com estoque 20/20/20 nunca ultrapassam 60 itens e retornam `null` depois de zerar; reload mantém estoque; `?resetStock=1` restaura.

### Fase 3 — FSM e ligação completa
**Prompt:**
```
Implemente js/fsm.js (§3.4) e finalize js/main.js (§4.4) conforme o plano: lock navigator.locks,
preload via video.whenReady, ui.set/onButton, createFsm(...).start(). Remova botões de debug.
Garanta: botão usa pointerup; transições síncronas; cada estado devolve cleanup; textos vêm do manifest.
Valide a tabela de estados da §3.2 manualmente e liste no final cada linha com OK/FALHA.
```
**Aceite:** fluxo IDLE→SHUFFLING(5 s)→AWAITING_PICK→REVEALED→IDLE funciona; duplo toque rápido em "Embaralhar" dispara um único ciclo; duplo toque em casa revela um único brinde e consome 1 unidade; 45 s sem toque → IDLE; 15 s após revelar → IDLE; estoque zerado → `OUT_OF_STOCK_ALERT`; segunda aba mostra aviso de instância única.

### Fase 4 — Assets de IA e normalização
**Prompt:**
```
Crie docs/prompts-flow.md copiando §8.2–8.4
com os campos [ENTRE COLCHETES] preenchidos com a identidade da marca que eu fornecer. Não gere vídeo;
eu gero no Flow e coloco em assets/source/. Ao receber os arquivos, rode o script, confira ffprobe
(1080x1920, h264, idle sem áudio, cheering = 5.0 s) e ajuste manifest se a duração real diferir.
```
**Aceite:** `idle.mp4` ≤ 8 MB sem áudio; `cheering.mp4` ≤ 6 MB com áudio, 5,0 s; primeiro/último frame de ambos ≈ Âncora A; avatar sempre na faixa esquerda.

### Fase 5 — Deploy e Kiosk no Lenovo ThinkCentre (Windows)
**Prompt:**
```
Prepare o deploy no Lenovo ThinkCentre com Windows: instalar http-server global (npm install -g http-server),
validar scripts/serve.bat e scripts/start-kiosk.bat, configurar tela em Retrato 1080x1920 (escala 100%),
autostart (shell:startup ou Agendador de Tarefas) e desativar suspensão de tela/energia e notificações
conforme docs/deploy-windows.md. Rode os vídeos em 1080x1920 nativo (sem fallback 720p) e valide 10 ciclos
completos no Chrome --kiosk. Não altere a arquitetura web (§1 a §7).
```
**Aceite:** vídeos em 1080×1920 nativo sem engasgo nem frame preto em 10 ciclos; toque responde < 150 ms; sem suspensão de tela nem popups/notificações; boot automático até `IDLE` sem intervenção.

### Fase 6 — QA final e endurecimento
**Prompt:**
```
Execute o checklist de aceite do §11 do plano, reporte cada item OK/FALHA com evidência, corrija
apenas falhas (mudanças mínimas) e rode uma soak test de 2 horas com ciclos automáticos (script de
teste que dispara cliques via console, fora do bundle de produção) verificando memória estável.
```
**Aceite:** todos os itens do §11 OK.

---

## 11. Checklist de aceite final

- [ ] Viewport 1080×1920; vídeo `cover`; avatar à esquerda; painel à direita sem cobrir o avatar.
- [ ] Exatamente **6 casas** `01–06`, grid 2×3, casas ≥ 216 px.
- [ ] Nenhum `backdrop-filter`; animações só `transform`/`opacity`.
- [ ] Nenhum frame preto em idle→cheering→idle (10 ciclos).
- [ ] `cheering` toca apenas durante `SHUFFLING`; duração independe do tempo de escolha.
- [ ] Prêmio sorteado só em `REVEALED`; novo ciclo fecha todas as casas.
- [ ] Duplo toque em "Embaralhar" / numa casa → um único efeito.
- [ ] Timeouts: 45 s (`AWAITING_PICK`) e 15 s (`REVEALED`) retornam a `IDLE`.
- [ ] Estoque persiste a reload; 3 produtos zerados → tela de encerramento sem botão.
- [ ] Instância única via `navigator.locks`.
- [ ] Sem zoom/gestos indesejados (`touch-action: manipulation`, `--disable-pinch`).
- [ ] Estabilidade em 2 h no ThinkCentre (Windows, 1080×1920 nativo, sem suspensão ou notificações).

## 12. Fora de escopo (anti-overengineering)
Sem frameworks, bundlers, TypeScript, event bus, service workers, backend de estoque, painel admin ou analytics. Se alguma dessas coisas parecer necessária, é uma **v3**.

