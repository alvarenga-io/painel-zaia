// js/audio.js — SFX sintetizados orgânicos, sem arquivos
let ctx;
const ac = () => (ctx ??= new (window.AudioContext || window.webkitAudioContext)());

function playTone({ freq, endFreq, type = 'sine', start = 0, attack = 0.003, dur = 0.05, vol = 0.12 }) {
  const a = ac();
  const t0 = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();

  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (endFreq && endFreq !== freq) {
    o.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
  }

  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.01);
}

export const audio = {
  unlock() { ac().resume?.(); },

  // Toque tátil curto e discreto ao acionar botão ou escolher casa
  click() {
    playTone({ freq: 420, endFreq: 180, type: 'sine', attack: 0.002, dur: 0.035, vol: 0.11 });
  },

  // Som percussivo suave estilo marimba/madeira durante o embaralhamento
  tick() {
    const base = 520 + Math.random() * 160;
    playTone({ freq: base, type: 'sine', attack: 0.003, dur: 0.045, vol: 0.1 });
    playTone({ freq: base * 2, type: 'triangle', attack: 0.003, dur: 0.032, vol: 0.035 });
  },

  // Arpejo festivo e brilhante estilo sino/carrilhão na revelação
  fanfare() {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5]; // Dó5, Mi5, Sol5, Si5, Dó6
    notes.forEach((f, i) => {
      const start = i * 0.075;
      const isLast = i === notes.length - 1;
      const dur = isLast ? 0.65 : 0.42;
      playTone({ freq: f, type: 'sine', start, attack: 0.005, dur, vol: isLast ? 0.16 : 0.12 });
      playTone({ freq: f * 2, type: 'triangle', start, attack: 0.004, dur: dur * 0.75, vol: isLast ? 0.055 : 0.04 });
      if (isLast) {
        playTone({ freq: f * 3, type: 'sine', start: start + 0.01, attack: 0.004, dur: 0.35, vol: 0.025 });
      }
    });
  },
};
