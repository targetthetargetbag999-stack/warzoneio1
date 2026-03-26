import * as THREE from 'three';

const GRAVITY = -0.8;
const JUMP_FORCE = 14;
const BASE_SPEED = 10;
const SPRINT_MULT = 1.6;
const TURN_SPEED = 1.8;   // radians/sec for A/D turning
const SENSITIVITY = 0.002;
const PLAYER_HEIGHT = 1.75;
const PLAYER_RADIUS = 0.4;

// Ability cooldowns in ms
const COOLDOWNS = {
  glooWall: 8000,
  landmine: 12000,
  power: 20000,
};

export class PlayerController {
  constructor(camera, scene) {
    this.camera = camera;
    this.scene = scene;

    this.pos = new THREE.Vector3(0, PLAYER_HEIGHT, 0);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.alive = true;
    this.hp = 100;
    this.shield = 0;
    this.weapon = null;
    this.ammo = 0;

    // Ability state
    this.abilities = {
      glooWall: { lastUsed: 0, cooldown: COOLDOWNS.glooWall },
      landmine: { lastUsed: 0, cooldown: COOLDOWNS.landmine },
      power:    { lastUsed: 0, cooldown: COOLDOWNS.power },
    };

    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._raycaster = new THREE.Raycaster();
  }

  respawn(x, z) {
    this.pos.set(x, PLAYER_HEIGHT, z);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.alive = true;
  }

  // Returns true if ability is ready, false if on cooldown
  canUseAbility(name) {
    const ab = this.abilities[name];
    return Date.now() - ab.lastUsed >= ab.cooldown;
  }

  useAbility(name) {
    this.abilities[name].lastUsed = Date.now();
  }

  getCooldownFraction(name) {
    const ab = this.abilities[name];
    const elapsed = Date.now() - ab.lastUsed;
    return Math.min(1, elapsed / ab.cooldown);
  }

  update(input, dt, buildings) {
    if (!this.alive) return;

    // ── Camera turning: A = turn left, D = turn right ──────────────────────
    if (input.isDown('KeyA')) this.yaw += TURN_SPEED * dt;
    if (input.isDown('KeyD')) this.yaw -= TURN_SPEED * dt;

    // Also still support mouse look for fine aiming
    const { dx, dy } = input.consumeMouse();
    this.yaw   -= dx * SENSITIVITY;
    this.pitch -= dy * SENSITIVITY;
    this.pitch = Math.max(-Math.PI / 2.5, Math.min(Math.PI / 2.5, this.pitch));

    this._euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this._euler);

    // ── Movement: Arrow keys ───────────────────────────────────────────────
    const sprint = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    const speed = BASE_SPEED * (sprint ? SPRINT_MULT : 1) * dt;

    const fwd   = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3( Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    if (input.isDown('ArrowUp'))    this.vel.addScaledVector(fwd,    speed);
    if (input.isDown('ArrowDown'))  this.vel.addScaledVector(fwd,   -speed);
    if (input.isDown('ArrowLeft'))  this.vel.addScaledVector(right, -speed);
    if (input.isDown('ArrowRight')) this.vel.addScaledVector(right,  speed);

    // Jump
    if (input.isDown('Space') && this.onGround) {
      this.vel.y = JUMP_FORCE * dt;
      this.onGround = false;
    }

    // Gravity
    this.vel.y += GRAVITY * dt;

    // Apply velocity
    this.pos.x += this.vel.x;
    this.pos.z += this.vel.z;
    this.pos.y += this.vel.y;

    // Ground
    if (this.pos.y <= PLAYER_HEIGHT) {
      this.pos.y = PLAYER_HEIGHT;
      this.vel.y = 0;
      this.onGround = true;
    }

    // Building collisions (AABB)
    for (const b of buildings) {
      const aabb = b.userData.aabb;
      if (!aabb) continue;
      const margin = PLAYER_RADIUS;
      if (this.pos.x > aabb.minX - margin && this.pos.x < aabb.maxX + margin &&
          this.pos.z > aabb.minZ - margin && this.pos.z < aabb.maxZ + margin &&
          this.pos.y < aabb.maxY + PLAYER_HEIGHT) {
        const cx = (aabb.minX + aabb.maxX) / 2;
        const cz = (aabb.minZ + aabb.maxZ) / 2;
        const dx = this.pos.x - cx;
        const dz = this.pos.z - cz;
        const hw = (aabb.maxX - aabb.minX) / 2 + margin;
        const hd = (aabb.maxZ - aabb.minZ) / 2 + margin;
        const ox = hw - Math.abs(dx);
        const oz = hd - Math.abs(dz);
        if (ox < oz) this.pos.x += dx > 0 ? ox : -ox;
        else         this.pos.z += dz > 0 ? oz : -oz;
      }
    }

    // Map bounds
    const LIMIT = 490;
    this.pos.x = Math.max(-LIMIT, Math.min(LIMIT, this.pos.x));
    this.pos.z = Math.max(-LIMIT, Math.min(LIMIT, this.pos.z));

    // Damping
    this.vel.x *= 0.7;
    this.vel.z *= 0.7;

    // Sync camera
    this.camera.position.copy(this.pos);
  }

  getShootRay() {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    return { origin: this.pos.clone(), direction: dir };
  }

  // Returns position 3 units in front of player — used for placing gloo wall / landmine
  getPlacementPos() {
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return this.pos.clone().addScaledVector(fwd, 3);
  }

  getNetworkState() {
    return {
      x: Math.round(this.pos.x * 10) / 10,
      y: Math.round(this.pos.y * 10) / 10,
      z: Math.round(this.pos.z * 10) / 10,
      rotY: Math.round(this.yaw * 1000) / 1000,
      pitch: Math.round(this.pitch * 1000) / 1000,
    };
  }
}
