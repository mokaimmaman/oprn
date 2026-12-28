// HUD + overlays. DOM is touched only when a displayed value changes, so
// long sessions never thrash layout.
//
// Every setter is null-guarded: if an element is ever missing (e.g. a
// stale cached JS running against a newer index.html after a deploy),
// the game must keep booting instead of dying on a textContent write.
export class UI {
  constructor() {
    this.$ = (id) => document.getElementById(id);
    this.el = {
      score: this.$('score'), mult: this.$('mult'), coins: this.$('coins'),
      keys: this.$('keys'),
      puWrap: this.$('puWrap'), puIcon: this.$('puIcon'), puBar: this.$('puBar'),
      menu: this.$('menu'), over: this.$('over'), pauseOv: this.$('pauseOv'),
      debug: this.$('debug'), loading: this.$('loading'),
      finalScore: this.$('finalScore'), finalBest: this.$('finalBest'),
      reviveBtn: this.$('reviveBtn'), runBtn: this.$('runBtn'),
      restartBtn: this.$('restartBtn'), resumeBtn: this.$('resumeBtn'),
      pauseBtn: this.$('btnPause'), muteBtn: this.$('btnMute'),
    };
    this.cache = { score: -1, mult: -1, coins: -1, keys: -1, pu: '' };
  }

  setLoading(p) {
    if (this.el.loading) {
      this.el.loading.textContent = `loading… ${Math.round(p * 100)}%`;
    }
  }
  hideLoading() { if (this.el.loading) this.el.loading.style.display = 'none'; }

  setScore(v) {
    if (v === this.cache.score || !this.el.score) return;
    this.cache.score = v;
    this.el.score.textContent = String(v).padStart(6, '0');
  }
  setMult(v) {
    if (v === this.cache.mult || !this.el.mult) return;
    this.cache.mult = v;
    this.el.mult.textContent = 'x' + v;
  }
  setCoins(v) {
    if (v === this.cache.coins || !this.el.coins) return;
    this.cache.coins = v;
    this.el.coins.textContent = v;
  }
  setKeys(v) {
    if (v === this.cache.keys || !this.el.keys) return;
    this.cache.keys = v;
    this.el.keys.textContent = v;
  }
  setPower(type, remaining, total) {
    const key = type ? type + Math.ceil(remaining * 4) : '';
    if (key === this.cache.pu || !this.el.puWrap) return;
    this.cache.pu = key;
    if (!type) {
      this.el.puWrap.style.display = 'none';
      return;
    }
    this.el.puWrap.style.display = 'flex';
    const icons = { magnet: '🧲', sneakers: '👟', x2: '✨' };
    if (this.el.puIcon) this.el.puIcon.textContent = icons[type] || '?';
    if (this.el.puBar) {
      this.el.puBar.style.width = Math.max(0, remaining / total * 100) + '%';
    }
  }

  showMenu() {
    if (this.el.menu) this.el.menu.style.display = 'flex';
    if (this.el.over) this.el.over.style.display = 'none';
    if (this.el.pauseOv) this.el.pauseOv.style.display = 'none';
  }
  showOver(score, best, keys) {
    if (this.el.menu) this.el.menu.style.display = 'none';
    if (this.el.over) this.el.over.style.display = 'flex';
    if (this.el.pauseOv) this.el.pauseOv.style.display = 'none';
    if (this.el.finalScore) this.el.finalScore.textContent = score;
    if (this.el.finalBest) this.el.finalBest.textContent = best;
    if (this.el.reviveBtn) {
      this.el.reviveBtn.style.display = keys > 0 ? 'inline-block' : 'none';
    }
  }
  showPause(on) {
    if (this.el.pauseOv) this.el.pauseOv.style.display = on ? 'flex' : 'none';
  }
  hideMenus() {
    if (this.el.menu) this.el.menu.style.display = 'none';
    if (this.el.over) this.el.over.style.display = 'none';
    if (this.el.pauseOv) this.el.pauseOv.style.display = 'none';
  }

  setDebug(on) { if (this.el.debug) this.el.debug.style.display = on ? 'block' : 'none'; }
  setDebugText(t) { if (this.el.debug) this.el.debug.textContent = t; }
}
