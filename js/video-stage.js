// js/video-stage.js
export function createVideoStage(idleEl, cheerEl, fadeMs) {
  let timer = 0;

  function playCheering(onEnded) {
    clearTimeout(timer);
    cheerEl.currentTime = 0;
    const handleEnd = () => onEnded?.();
    if (onEnded) cheerEl.addEventListener('ended', handleEnd, { once: true });
    cheerEl.play().catch(() => {});
    cheerEl.classList.add('on');                       // fade-in (opacity)
    timer = setTimeout(() => idleEl.pause(), fadeMs + 50); // só 1 decoder em regime
    return () => cheerEl.removeEventListener('ended', handleEnd);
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

