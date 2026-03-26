const MAP_SIZE = 1000;
const CANVAS_SIZE = 160;
const SCALE = CANVAS_SIZE / MAP_SIZE;

export class Minimap {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.zone = null;
    this.players = {};
    this.myId = null;
    this.myPos = { x: 0, z: 0 };
  }

  worldToMap(x, z) {
    return {
      mx: (x + MAP_SIZE / 2) * SCALE,
      mz: (z + MAP_SIZE / 2) * SCALE,
    };
  }

  update(myPos, players, zone, myId) {
    this.myPos = myPos;
    this.players = players;
    this.zone = zone;
    this.myId = myId;
    this._draw();
  }

  _draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Background
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Zone
    if (this.zone) {
      const { mx, mz } = this.worldToMap(this.zone.cx, this.zone.cz);
      const r = this.zone.radius * SCALE;

      // Safe zone fill
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, mz, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,255,224,0.06)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,255,224,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Next zone
      if (!this.zone.shrinking && this.zone.targetRadius !== this.zone.radius) {
        const { mx: nx, mz: nz } = this.worldToMap(this.zone.nextCx, this.zone.nextCz);
        const nr = this.zone.targetRadius * SCALE;
        ctx.save();
        ctx.beginPath();
        ctx.arc(nx, nz, nr, 0, Math.PI * 2);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(255,255,255,0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Remote players
    for (const [id, p] of Object.entries(this.players)) {
      if (id === this.myId || !p.alive) continue;
      const { mx, mz } = this.worldToMap(p.x, p.z);
      ctx.fillStyle = '#ff2d2d';
      ctx.beginPath();
      ctx.arc(mx, mz, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Local player (center)
    const { mx, mz } = this.worldToMap(this.myPos.x, this.myPos.z);
    ctx.fillStyle = '#00ffe0';
    ctx.beginPath();
    ctx.arc(mx, mz, 4, 0, Math.PI * 2);
    ctx.fill();

    // Direction indicator
    if (this.myPos.rotY !== undefined) {
      const angle = -this.myPos.rotY - Math.PI / 2;
      ctx.strokeStyle = '#00ffe0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(mx, mz);
      ctx.lineTo(mx + Math.cos(angle) * 8, mz + Math.sin(angle) * 8);
      ctx.stroke();
    }
  }
}
