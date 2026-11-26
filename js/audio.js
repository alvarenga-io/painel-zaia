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

