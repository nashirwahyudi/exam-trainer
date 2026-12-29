// Plays the Lottie illustrations. The player loads only when a screen has one,
// and every screen still works if it can't load.
const still = matchMedia('(prefers-reduced-motion: reduce)');
let playing = [];

export function stopArt() {
  playing.forEach((a) => a.destroy());
  playing = [];
}

export function playArt() {
  document.querySelectorAll('[data-art]').forEach(async (el) => {
    try { await import('./vendor/lottie_light.min.js'); } catch { return; }
    if (!el.isConnected) return; // the user has already moved on
    const name = el.dataset.art;
    const anim = globalThis.lottie.loadAnimation({ container: el, path: `art/${name}.json`, loop: name === 'study', autoplay: !still.matches });
    if (still.matches) anim.addEventListener('DOMLoaded', () => anim.goToAndStop(anim.totalFrames * 0.6, true));
    playing.push(anim);
  });
}
