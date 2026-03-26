import * as THREE from 'three';
import { createWorld, createRenderer, createCamera, updateZoneVisual, createLootMesh, createRemotePlayer } from './world.js';
import { InputController } from './input.js';
import { PlayerController } from './player.js';
import { NetworkManager } from './network.js';
import { HUD } from './hud.js';
import { Minimap } from './minimap.js';

// ── Config ─────────────────────────────────────────────────────────────────
const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

// ── DOM refs ───────────────────────────────────────────────────────────────
const canvas       = document.getElementById('canvas');
const menuScreen   = document.getElementById('menu-screen');
const playBtn      = document.getElementById('play-btn');
const usernameInput= document.getElementById('username-input');
const statusMsg    = document.getElementById('status-msg');
const endScreen    = document.getElementById('end-screen');
const endTitle     = document.getElementById('end-title');
const endStats     = document.getElementById('end-stats');
const playAgainBtn = document.getElementById('play-again-btn');

// ── Game state ─────────────────────────────────────────────────────────────
let net, input, hud, minimap;
let scene, renderer, camera, player;
let zoneRing, zoneWall, buildings;
let remotePlayers = {};   // id -> { group, username }
let lootObjects = {};     // itemId -> { mesh, light }
let gameActive = false;
let myId = null;
let zoneState = null;
let lastMoveTime = 0;
let lastShootTime = 0;
let aliveCount = 0;
let myKills = 0;

// ── Boot ───────────────────────────────────────────────────────────────────
function init() {
  renderer = createRenderer(canvas);
  camera = createCamera();
  const world = createWorld();
  scene = world.scene;
  zoneRing = world.zoneRing;
  zoneWall = world.zoneWall;
  buildings = world.buildings;

  input = new InputController();
  hud = new HUD();
  minimap = new Minimap('minimap-canvas');

  window.addEventListener('resize', onResize);

  // UI events
  playBtn.addEventListener('click', startGame);
  usernameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') startGame(); });
  playAgainBtn.addEventListener('click', () => { endScreen.classList.add('hidden'); showMenu(); });
  canvas.addEventListener('click', () => { if (gameActive && !document.pointerLockElement) input.requestLock(canvas); });

  // Show menu
  showMenu();

  // Render loop
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (gameActive) gameLoop(dt);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
}

// ── Menu ───────────────────────────────────────────────────────────────────
function showMenu() {
  menuScreen.classList.remove('hidden');
  statusMsg.style.display = 'none';
  playBtn.style.display = 'block';
  usernameInput.value = '';
}

function startGame() {
  const username = usernameInput.value.trim() || 'Player' + Math.floor(Math.random() * 9999);
  playBtn.style.display = 'none';
  statusMsg.style.display = 'block';
  statusMsg.textContent = 'CONNECTING TO SERVER...';

  net = new NetworkManager(SERVER_URL);
  setupNetworkHandlers();

  net.socket.on('connect', () => {
    statusMsg.textContent = 'FINDING MATCH...';
    net.joinGame(username);
  });
  net.socket.on('connect_error', () => {
    statusMsg.textContent = 'CONNECTION FAILED — check server URL';
  });
}

// ── Network ────────────────────────────────────────────────────────────────
function setupNetworkHandlers() {
  net.on('matchJoined', (data) => {
    myId = data.playerId;
    statusMsg.textContent = `LOBBY — WAITING FOR PLAYERS...`;

    // Init player at a spawn pos
    const me = data.players[myId];
    player = new PlayerController(camera, scene);
    if (me) player.respawn(me.x, me.z);

    // Populate existing remote players
    for (const [id, p] of Object.entries(data.players)) {
      if (id !== myId) addRemotePlayer(id, p);
    }

    // Loot (might be empty pre-match)
    for (const item of Object.values(data.loot || {})) addLootItem(item);

    if (data.zone) {
      zoneState = data.zone;
      updateZoneVisual(zoneRing, zoneWall, zoneState);
    }

    menuScreen.classList.add('hidden');
    hud.show();
    hud.showLobby(true);
    hud.updateLobbyPlayers(data.players);
    hud.updateAlive(Object.keys(data.players).length);
  });

  net.on('playerJoined', ({ id, username }) => {
    if (id === myId) return;
    addRemotePlayer(id, { x: 0, y: 0, z: 0, username });
    hud.updateLobbyPlayers(getRemotePlayersMap());
  });

  net.on('playerLeft', ({ id }) => {
    removeRemotePlayer(id);
    hud.updateLobbyPlayers(getRemotePlayersMap());
  });

  net.on('countdown', ({ seconds, startAt }) => {
    hud.startCountdown(seconds, startAt);
    statusMsg.textContent = '';
  });

  net.on('matchStart', (data) => {
    gameActive = true;
    hud.showLobby(false);
    hud.hideCountdown();
    aliveCount = Object.keys(data.players).length;
    hud.updateAlive(aliveCount);
    myKills = 0;

    // Add loot
    clearLoot();
    for (const item of Object.values(data.loot || {})) addLootItem(item);

    // Sync player states
    for (const [id, p] of Object.entries(data.players)) {
      if (id === myId && player) player.respawn(p.x, p.z);
      else if (remotePlayers[id]) updateRemotePlayer(id, p);
    }

    zoneState = data.zone;
    updateZoneVisual(zoneRing, zoneWall, zoneState);

    input.requestLock(canvas);
  });

  net.on('tick', (data) => {
    zoneState = data.zone;
    updateZoneVisual(zoneRing, zoneWall, zoneState);

    for (const [id, state] of Object.entries(data.updates)) {
      if (id === myId) {
        // Server-authoritative HP/shield
        if (player) {
          player.hp = state.hp;
          player.shield = state.shield;
          player.alive = state.alive;
          hud.updateVitals(state.hp, state.shield);
        }
      } else {
        updateRemotePlayer(id, state);
      }
    }

    // Minimap
    if (player) {
      const allPlayers = {};
      for (const [id, rp] of Object.entries(remotePlayers)) {
        allPlayers[id] = { x: rp.group.position.x, z: rp.group.position.z, alive: true };
      }
      minimap.update(
        { x: player.pos.x, z: player.pos.z, rotY: player.yaw },
        allPlayers, zoneState, myId
      );
    }
  });

  net.on('shotFired', (data) => {
    if (data.id === myId) return;
    // Visual tracer
    spawnTracer(data);
  });

  net.on('playerHit', (data) => {
    if (data.id === myId) {
      hud.flashHit(false);
      hud.updateVitals(data.hp, data.shield);
    } else if (data.by === myId) {
      hud.flashHit(true);
    }
  });

  net.on('playerDied', (data) => {
    aliveCount = data.aliveCount;
    hud.updateAlive(aliveCount);
    hud.addKill(data.killerId ? (remotePlayers[data.killerId]?.username || 'Unknown') : null, data.username, data.cause);

    if (data.id === myId) {
      gameActive = false;
      document.exitPointerLock();
      setTimeout(() => showDeathScreen(data), 800);
    } else {
      removeRemotePlayer(data.id);
      if (data.killerId === myId) myKills++;
    }
  });

  net.on('itemPickedUp', (data) => {
    removeLootItem(data.itemId);
    if (data.playerId === myId && player) {
      player.weapon = data.player.weapon;
      player.ammo = data.player.ammo;
      player.hp = data.player.hp;
      player.shield = data.player.shield;
      hud.updateWeapon(player.weapon, player.ammo, false);
      hud.updateVitals(player.hp, player.shield);
    }
  });

  net.on('reloading', ({ duration }) => {
    hud.updateWeapon(player?.weapon, 0, true);
    setTimeout(() => {
      if (player) hud.updateWeapon(player.weapon, player.ammo, false);
    }, duration);
  });

  net.on('matchEnd', (data) => {
    gameActive = false;
    document.exitPointerLock();
    setTimeout(() => showEndScreen(data), 1000);
  });
}

// ── Game loop ──────────────────────────────────────────────────────────────
function gameLoop(dt) {
  if (!player || !player.alive) return;

  player.update(input, dt, buildings);

  // Send move (throttled to ~20Hz)
  const now = performance.now();
  if (now - lastMoveTime > 50) {
    net.sendMove(player.getNetworkState());
    lastMoveTime = now;
  }

  // Shooting — S key
  const wDef = getWeaponDef(player.weapon);
  if (input.isDown('KeyS') && player.weapon && now - lastShootTime > (wDef?.fireRate || 200)) {
    const ray = player.getShootRay();
    net.sendShoot({
      ox: ray.origin.x, oy: ray.origin.y, oz: ray.origin.z,
      dx: ray.direction.x, dy: ray.direction.y, dz: ray.direction.z,
    });
    lastShootTime = now;
    hud.updateWeapon(player.weapon, player.ammo, false);
  }

  // Reload — F key (since S is now shoot)
  if (input.isDown('KeyF') && !input._reloadPressed) {
    input._reloadPressed = true;
    net.sendReload();
  }
  if (!input.isDown('KeyF')) input._reloadPressed = false;

  // E — Gloo Wall
  if (input.isDown('KeyE') && !input._glooPressed) {
    input._glooPressed = true;
    if (player.canUseAbility('glooWall')) {
      player.useAbility('glooWall');
      const p = player.getPlacementPos();
      spawnGlooWall(p.x, p.y, p.z, player.yaw);
      net.socket.emit('glooWall', { x: p.x, y: p.y, z: p.z, rotY: player.yaw });
      hud.showAbilityFeedback('GLOO WALL PLACED');
    } else {
      hud.showAbilityFeedback('GLOO WALL ON COOLDOWN');
    }
  }
  if (!input.isDown('KeyE')) input._glooPressed = false;

  // W — Landmine
  if (input.isDown('KeyW') && !input._landminePressed) {
    input._landminePressed = true;
    if (player.canUseAbility('landmine')) {
      player.useAbility('landmine');
      const p = player.getPlacementPos();
      spawnLandmine(p.x, p.z);
      net.socket.emit('landmine', { x: p.x, z: p.z, ownerId: myId });
      hud.showAbilityFeedback('LANDMINE PLANTED');
    } else {
      hud.showAbilityFeedback('LANDMINE ON COOLDOWN');
    }
  }
  if (!input.isDown('KeyW')) input._landminePressed = false;

  // Q — Power (speed boost)
  if (input.isDown('KeyQ') && !input._powerPressed) {
    input._powerPressed = true;
    if (player.canUseAbility('power')) {
      player.useAbility('power');
      activatePowerBoost();
      hud.showAbilityFeedback('⚡ POWER BOOST ACTIVATED');
    } else {
      hud.showAbilityFeedback('POWER ON COOLDOWN');
    }
  }
  if (!input.isDown('KeyQ')) input._powerPressed = false;

  // Zone warning
  if (zoneState) {
    const dx = player.pos.x - zoneState.cx;
    const dz = player.pos.z - zoneState.cz;
    const dist = Math.sqrt(dx * dx + dz * dz);
    hud.showZoneWarning(dist > zoneState.radius);
  }

  // Animate loot
  const t = now * 0.001;
  for (const { mesh } of Object.values(lootObjects)) {
    mesh.rotation.y = t * 1.5;
    mesh.position.y = 0.5 + Math.sin(t * 2 + mesh.position.x) * 0.15;
  }
}

// ── Pickup ─────────────────────────────────────────────────────────────────
let _pickupTarget = null;
function checkPickup() {
  if (!player) return;
  let closest = null, closestDist = 5;
  for (const [id, { mesh }] of Object.entries(lootObjects)) {
    const dx = player.pos.x - mesh.position.x;
    const dz = player.pos.z - mesh.position.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < closestDist) { closest = { id, mesh }; closestDist = d; }
  }

  _pickupTarget = closest ? closest.id : null;
  if (closest) {
    const name = closest.mesh.userData.itemName?.toUpperCase() || 'ITEM';
    hud.showPickupPrompt(`[F] PICK UP ${name}`);
  } else {
    hud.showPickupPrompt(null);
  }

  if (closest && input.isDown('KeyF') && !input._pickupPressed) {
    input._pickupPressed = true;
    net.sendPickup(closest.id);
  }
  if (!input.isDown('KeyF')) input._pickupPressed = false;
}

// ── Remote players ─────────────────────────────────────────────────────────
function addRemotePlayer(id, data) {
  if (remotePlayers[id]) return;
  const group = createRemotePlayer(data.username || 'Player');
  group.position.set(data.x || 0, data.y || 0, data.z || 0);
  scene.add(group);
  remotePlayers[id] = { group, username: data.username };
}

function updateRemotePlayer(id, state) {
  const rp = remotePlayers[id];
  if (!rp) return;
  if (!state.alive) { removeRemotePlayer(id); return; }
  // Smooth lerp
  rp.group.position.x += (state.x - rp.group.position.x) * 0.4;
  rp.group.position.y = state.y || 0;
  rp.group.position.z += (state.z - rp.group.position.z) * 0.4;
  if (state.rotY !== undefined) rp.group.rotation.y = state.rotY;
}

function removeRemotePlayer(id) {
  const rp = remotePlayers[id];
  if (rp) { scene.remove(rp.group); delete remotePlayers[id]; }
}

function getRemotePlayersMap() {
  return Object.fromEntries(Object.entries(remotePlayers).map(([id, rp]) => [id, { username: rp.username }]));
}

// ── Loot ───────────────────────────────────────────────────────────────────
function addLootItem(item) {
  if (lootObjects[item.id]) return;
  const { mesh, light } = createLootMesh(item);
  scene.add(mesh);
  scene.add(light);
  lootObjects[item.id] = { mesh, light };
}

function removeLootItem(id) {
  const obj = lootObjects[id];
  if (obj) {
    scene.remove(obj.mesh);
    scene.remove(obj.light);
    delete lootObjects[id];
  }
}

function clearLoot() {
  for (const id of Object.keys(lootObjects)) removeLootItem(id);
}

// ── Tracer ─────────────────────────────────────────────────────────────────
function spawnTracer(data) {
  const mat = new THREE.LineBasicMaterial({ color: 0xffdd00, transparent: true, opacity: 0.6 });
  const len = 20;
  const pts = [
    new THREE.Vector3(data.ox, data.oy, data.oz),
    new THREE.Vector3(data.ox + data.dx * len, data.oy + data.dy * len, data.oz + data.dz * len),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  setTimeout(() => scene.remove(line), 150);
}

// ── Screens ────────────────────────────────────────────────────────────────
function showDeathScreen(data) {
  endTitle.textContent = 'ELIMINATED';
  endTitle.className = 'lose';
  endStats.innerHTML = `Kills: ${myKills}<br>Eliminated by: ${data.killerId ? (remotePlayers[data.killerId]?.username || 'Unknown') : 'the zone'}`;
  endScreen.classList.remove('hidden');
}

function showEndScreen(data) {
  if (data.winner && data.winner.id === myId) {
    endTitle.textContent = '🏆 VICTORY ROYALE';
    endTitle.className = 'win';
  } else {
    endTitle.textContent = 'MATCH OVER';
    endTitle.className = 'lose';
  }
  const winner = data.winner ? data.winner.username : 'No winner';
  const top = (data.results || []).sort((a, b) => b.kills - a.kills).slice(0, 5)
    .map(r => `${r.username}: ${r.kills} kills`).join('<br>');
  endStats.innerHTML = `Winner: ${winner}<br><br>Top Players:<br>${top}`;
  endScreen.classList.remove('hidden');
}

function getWeaponDef(weapon) {
  const defs = { AR: { fireRate: 120 }, SHOTGUN: { fireRate: 800 }, SNIPER: { fireRate: 1500 }, PISTOL: { fireRate: 400 } };
  return defs[weapon] || null;
}


// ── Gloo Wall ──────────────────────────────────────────────────────────────
const glooWalls = [];
function spawnGlooWall(x, y, z, rotY) {
  const geo = new THREE.BoxGeometry(3, 3, 0.3);
  const mat = new THREE.MeshLambertMaterial({ color: 0x00ccff, transparent: true, opacity: 0.7, emissive: 0x004466, emissiveIntensity: 0.3 });
  const wall = new THREE.Mesh(geo, mat);
  wall.position.set(x, y + 1.5, z);
  wall.rotation.y = rotY;
  wall.castShadow = true;
  scene.add(wall);
  glooWalls.push(wall);
  setTimeout(() => {
    scene.remove(wall);
    const i = glooWalls.indexOf(wall);
    if (i !== -1) glooWalls.splice(i, 1);
  }, 15000);
}

// ── Landmine ───────────────────────────────────────────────────────────────
const landmines = [];
function spawnLandmine(x, z) {
  const geo = new THREE.CylinderGeometry(0.4, 0.4, 0.15, 12);
  const mat = new THREE.MeshLambertMaterial({ color: 0xff4400, emissive: 0xff2200, emissiveIntensity: 0.5 });
  const mine = new THREE.Mesh(geo, mat);
  mine.position.set(x, 0.08, z);
  mine.userData = { x, z, ownerId: myId, triggered: false };
  scene.add(mine);
  landmines.push(mine);
  const light = new THREE.PointLight(0xff4400, 1.5, 4);
  light.position.copy(mine.position);
  scene.add(light);
  let blink = true;
  const blinkInterval = setInterval(() => { light.intensity = blink ? 1.5 : 0; blink = !blink; }, 600);
  const triggerCheck = setInterval(() => {
    if (mine.userData.triggered) return;
    for (const rp of Object.values(remotePlayers)) {
      const dx = rp.group.position.x - x;
      const dz = rp.group.position.z - z;
      if (Math.sqrt(dx * dx + dz * dz) < 2.5) {
        mine.userData.triggered = true;
        clearInterval(triggerCheck); clearInterval(blinkInterval);
        const flashGeo = new THREE.SphereGeometry(3, 8, 8);
        const flashMat = new THREE.MeshBasicMaterial({ color: 0xff6600, transparent: true, opacity: 0.8 });
        const flash = new THREE.Mesh(flashGeo, flashMat);
        flash.position.copy(mine.position);
        scene.add(flash);
        setTimeout(() => { scene.remove(flash); scene.remove(mine); scene.remove(light); }, 400);
        hud.showAbilityFeedback('LANDMINE TRIGGERED!');
        break;
      }
    }
  }, 500);
  setTimeout(() => {
    mine.userData.triggered = true;
    clearInterval(triggerCheck); clearInterval(blinkInterval);
    scene.remove(mine); scene.remove(light);
  }, 45000);
}

// ── Power Boost ────────────────────────────────────────────────────────────
let _powerBoostActive = false;
function activatePowerBoost() {
  if (_powerBoostActive) return;
  _powerBoostActive = true;
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,255,224,0.08);pointer-events:none;z-index:15;transition:opacity 1s';
  document.body.appendChild(overlay);
  player._powerBoost = true;
  setTimeout(() => {
    player._powerBoost = false;
    _powerBoostActive = false;
    overlay.style.opacity = '0';
    setTimeout(() => overlay.remove(), 1000);
    hud.showAbilityFeedback('POWER BOOST ENDED');
  }, 8000);
}

// ── Resize ─────────────────────────────────────────────────────────────────
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

// ── Go ─────────────────────────────────────────────────────────────────────
init();
