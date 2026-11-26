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

