export class HUD {
  constructor() {
    this.hud = document.getElementById('hud');
    this.hpFill = document.getElementById('hp-fill');
    this.shieldFill = document.getElementById('shield-fill');
    this.weaponName = document.getElementById('weapon-name');
    this.ammoCount = document.getElementById('ammo-count');
    this.reloadIndicator = document.getElementById('reload-indicator');
    this.aliveNumber = document.getElementById('alive-number');
    this.killfeed = document.getElementById('killfeed');
    this.zoneWarning = document.getElementById('zone-warning');
    this.countdownOverlay = document.getElementById('countdown-overlay');
    this.countdownNumber = document.getElementById('countdown-number');
    this.pickupPrompt = document.getElementById('pickup-prompt');
    this.lobbyPlayers = document.getElementById('lobby-players');
    this.lobbyPlayerList = document.getElementById('lobby-player-list');
    this.crosshair = document.getElementById('crosshair');
    this._countdownInterval = null;
  }

  show() { this.hud.classList.remove('hidden'); }
  hide() { this.hud.classList.add('hidden'); }

  updateVitals(hp, shield) {
    this.hpFill.style.width = Math.max(0, hp) + '%';
    this.shieldFill.style.width = Math.max(0, shield) + '%';
    // Color shifts
    const hpColor = hp > 60 ? '#2dff6e' : hp > 30 ? '#ffd700' : '#ff2d2d';
    this.hpFill.style.background = hpColor;
  }

  updateWeapon(weapon, ammo, reloading) {
    const names = { AR: 'ASSAULT RIFLE', SHOTGUN: 'SHOTGUN', SNIPER: 'SNIPER RIFLE', PISTOL: 'PISTOL' };
    this.weaponName.textContent = weapon ? (names[weapon] || weapon) : 'NO WEAPON';
    this.ammoCount.textContent = weapon ? ammo : '—';
    this.reloadIndicator.style.display = reloading ? 'block' : 'none';
  }

  updateAlive(count) {
    this.aliveNumber.textContent = count;
  }

  addKill(killerName, victimName, cause) {
    const el = document.createElement('div');
    el.className = 'kf-entry';
    if (cause === 'zone') {
      el.innerHTML = `<span class="kf-victim">${victimName}</span> <span class="kf-zone">died in zone</span>`;
    } else {
      el.innerHTML = `<span class="kf-killer">${killerName || '?'}</span> killed <span class="kf-victim">${victimName}</span>`;
    }
    this.killfeed.appendChild(el);
    setTimeout(() => el.remove(), 4200);
    // Keep max 5
    while (this.killfeed.children.length > 5) this.killfeed.removeChild(this.killfeed.firstChild);
  }

  showZoneWarning(show) {
    if (show) this.zoneWarning.classList.add('show');
    else this.zoneWarning.classList.remove('show');
  }

  startCountdown(seconds, startAt) {
    this.countdownOverlay.style.display = 'block';
    const update = () => {
      const remaining = Math.max(0, Math.ceil((startAt - Date.now()) / 1000));
      this.countdownNumber.textContent = remaining;
      if (remaining <= 0) {
        clearInterval(this._countdownInterval);
        this.countdownOverlay.style.display = 'none';
      }
    };
    update();
    this._countdownInterval = setInterval(update, 200);
  }

  hideCountdown() {
    clearInterval(this._countdownInterval);
    this.countdownOverlay.style.display = 'none';
  }

  updateLobbyPlayers(players) {
    this.lobbyPlayerList.innerHTML = Object.values(players)
      .map(p => `<div>${p.username}</div>`).join('');
  }

  showLobby(show) {
    this.lobbyPlayers.style.display = show ? 'block' : 'none';
  }

  showPickupPrompt(text) {
    if (text) {
      this.pickupPrompt.textContent = text;
      this.pickupPrompt.style.display = 'block';
    } else {
      this.pickupPrompt.style.display = 'none';
    }
  }

  flashHit(isEnemy) {
    // Flash crosshair red on hit
    this.crosshair.classList.add('hit');
    setTimeout(() => this.crosshair.classList.remove('hit'), 100);

    if (!isEnemy) {
      // Flash screen red (we were hit)
      const flash = document.createElement('div');
      flash.style.cssText = 'position:fixed;inset:0;background:rgba(255,0,0,0.15);pointer-events:none;z-index:20;animation:kfFade 0.3s forwards';
      document.body.appendChild(flash);
      setTimeout(() => flash.remove(), 350);
    }
  }

  showAbilityFeedback(text) {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;top:38%;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.7);border:1px solid rgba(0,255,224,0.4);color:#00ffe0;font-family:Orbitron,sans-serif;font-size:0.85rem;letter-spacing:0.2em;padding:8px 20px;pointer-events:none;z-index:30;animation:kfFade 2s forwards';
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2100);
  }
}