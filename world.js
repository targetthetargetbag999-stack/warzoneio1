import * as THREE from 'three';

const MAP_HALF = 500;

export function createWorld() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0a12, 0.0018);
  scene.background = new THREE.Color(0x0a0a12);

  // Lighting
  const ambient = new THREE.AmbientLight(0x223344, 1.2);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffd0a0, 2.5);
  sun.position.set(200, 400, 100);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 1200;
  sun.shadow.camera.left = -600;
  sun.shadow.camera.right = 600;
  sun.shadow.camera.top = 600;
  sun.shadow.camera.bottom = -600;
  scene.add(sun);

  // Ground
  const groundGeo = new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2, 80, 80);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x1a2a1a });
  // Subtle height variation
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getY(i);
    const h = Math.sin(x * 0.02) * Math.cos(z * 0.015) * 2
            + Math.sin(x * 0.05 + z * 0.04) * 0.8;
    pos.setZ(i, h);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  // Grid overlay (subtle)
  const gridHelper = new THREE.GridHelper(MAP_HALF * 2, 100, 0x112211, 0x112211);
  gridHelper.position.y = 0.05;
  scene.add(gridHelper);

  // Buildings / cover
  const buildings = _spawnBuildings(scene);

  // Trees
  _spawnTrees(scene, 200);

  // Zone circle (updated at runtime)
  const zoneGeo = new THREE.RingGeometry(0.5, 1, 64);
  const zoneMat = new THREE.MeshBasicMaterial({ color: 0x00ffe0, side: THREE.DoubleSide, transparent: true, opacity: 0.5 });
  const zoneRing = new THREE.Mesh(zoneGeo, zoneMat);
  zoneRing.rotation.x = -Math.PI / 2;
  zoneRing.position.y = 0.2;
  scene.add(zoneRing);

  // Zone danger wall (cylindrical)
  const wallGeo = new THREE.CylinderGeometry(1, 1, 80, 64, 1, true);
  const wallMat = new THREE.MeshBasicMaterial({ color: 0x0066ff, side: THREE.BackSide, transparent: true, opacity: 0.08, wireframe: false });
  const zoneWall = new THREE.Mesh(wallGeo, wallMat);
  scene.add(zoneWall);

  return { scene, zoneRing, zoneWall, buildings };
}

function _spawnBuildings(scene) {
  const buildings = [];
  const positions = [];
  const count = 40;

  for (let i = 0; i < count; i++) {
    let x, z, tries = 0;
    do {
      x = (Math.random() - 0.5) * 900;
      z = (Math.random() - 0.5) * 900;
      tries++;
    } while (tries < 20 && positions.some(p => Math.abs(p.x - x) < 30 && Math.abs(p.z - z) < 30));

    positions.push({ x, z });

    const w = 8 + Math.random() * 20;
    const h = 4 + Math.random() * 20;
    const d = 8 + Math.random() * 20;

    const geo = new THREE.BoxGeometry(w, h, d);
    const hue = 0x1a1a2a + Math.floor(Math.random() * 0x101010);
    const mat = new THREE.MeshLambertMaterial({ color: hue });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { aabb: { minX: x - w/2, maxX: x + w/2, minZ: z - d/2, maxZ: z + d/2, maxY: h } };
    scene.add(mesh);
    buildings.push(mesh);
  }
  return buildings;
}

function _spawnTrees(scene, count) {
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 950;
    const z = (Math.random() - 0.5) * 950;
    const h = 4 + Math.random() * 6;

    // Trunk
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.3, h * 0.4, 6),
      new THREE.MeshLambertMaterial({ color: 0x3d2b1f })
    );
    trunk.position.set(x, h * 0.2, z);
    scene.add(trunk);

    // Canopy
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(h * 0.35, h * 0.7, 7),
      new THREE.MeshLambertMaterial({ color: 0x1a4a1a })
    );
    canopy.position.set(x, h * 0.65, z);
    scene.add(canopy);
  }
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  return renderer;
}

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1200);
  return camera;
}

export function updateZoneVisual(zoneRing, zoneWall, zoneState) {
  const { cx, cz, radius } = zoneState;

  zoneRing.scale.setScalar(radius);
  zoneRing.position.set(cx, 0.2, cz);

  zoneWall.scale.set(radius, 1, radius);
  zoneWall.position.set(cx, 40, cz);
}

export function createLootMesh(item) {
  let geo, color;
  if (item.type === 'weapon')      { geo = new THREE.BoxGeometry(0.8, 0.2, 0.2); color = 0xffd700; }
  else if (item.type === 'heal')   { geo = new THREE.SphereGeometry(0.25, 8, 8);  color = 0x2dff6e; }
  else if (item.type === 'shield') { geo = new THREE.SphereGeometry(0.25, 8, 8);  color = 0x3b9eff; }
  else                             { geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);   color = 0xff9900; }

  const mat = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.4 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(item.x, item.y || 0.5, item.z);
  mesh.userData.itemId = item.id;
  mesh.userData.itemType = item.type;
  mesh.userData.itemName = item.weapon || item.type;

  // Glow point light
  const light = new THREE.PointLight(color, 0.8, 6);
  light.position.copy(mesh.position);
  return { mesh, light };
}

export function createRemotePlayer(username) {
  const group = new THREE.Group();

  // Body
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.4, 1.0, 4, 8)
      : new THREE.CylinderGeometry(0.4, 0.4, 1.4, 8),
    new THREE.MeshLambertMaterial({ color: 0xff2d2d })
  );
  body.position.y = 0.9;
  group.add(body);

  // Head
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 8, 8),
    new THREE.MeshLambertMaterial({ color: 0xffcc88 })
  );
  head.position.y = 1.75;
  group.add(head);

  return group;
}
