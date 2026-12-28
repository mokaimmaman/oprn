// Input: keyboard + touch swipes. Listeners bound once at boot; handlers are
// plain function references (no closures allocated per event).
export class Input {
  constructor() {
    this.h = null; // {left,right,jump,roll,pause,debug,mute}
    this.touchX = 0;
    this.touchY = 0;
    this.touchT = 0;
  }

  init(handlers) {
    this.h = handlers;
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKeyUp);
    addEventListener('touchstart', onTouchStart, { passive: false });
    addEventListener('touchmove', onTouchMove, { passive: false });
    addEventListener('touchend', onTouchEnd, { passive: false });
    // keep refs so module-scope handlers can reach instance state
    Input.inst = this;
  }
}
Input.inst = null;

// Taps on UI (HUD buttons and overlay buttons like RUN AGAIN / RESUME)
// must be left alone: preventDefault() on touchstart suppresses the
// synthesized click, which made the game-over replay button dead on touch.
function isUI(e) {
  const t = e.target;
  return !!(t && t.closest && t.closest('.hud, .overlay, button'));
}

function onKey(e) {
  const h = Input.inst.h;
  if (!h) return;
  switch (e.code) {
    case 'ArrowLeft': case 'KeyA': h.left(); e.preventDefault(); break;
    case 'ArrowRight': case 'KeyD': h.right(); e.preventDefault(); break;
    case 'ArrowUp': case 'KeyW': case 'Space': h.jump(); e.preventDefault(); break;
    case 'ArrowDown': case 'KeyS': h.roll(); e.preventDefault(); break;
    case 'KeyP': case 'Escape': h.pause(); break;
    case 'F3': h.debug(); e.preventDefault(); break;
    case 'KeyM': h.mute(); break;
  }
}

function onKeyUp(e) {
  const h = Input.inst && Input.inst.h;
  if (!h || !h.jumpRelease) return;
  if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') h.jumpRelease();
}

function onTouchStart(e) {
  // let HUD/overlay buttons receive their taps (and the click they fire)
  if (isUI(e)) return;
  const t = e.changedTouches[0];
  const inst = Input.inst;
  inst.touchX = t.clientX;
  inst.touchY = t.clientY;
  inst.touchT = performance.now();
  e.preventDefault();
}

function onTouchMove(e) {
  if (isUI(e)) return;
  e.preventDefault();
}

function onTouchEnd(e) {
  if (isUI(e)) return;
  const inst = Input.inst;
  const h = inst.h;
  const t = e.changedTouches[0];
  const dx = t.clientX - inst.touchX;
  const dy = t.clientY - inst.touchY;
  const adx = Math.abs(dx), ady = Math.abs(dy);
  if (Math.max(adx, ady) < 24) return; // tap, not swipe
  if (adx > ady) {
    if (dx > 0) h.right(); else h.left();
  } else {
    if (dy < 0) h.jump(); else h.roll();
  }
  e.preventDefault();
}
