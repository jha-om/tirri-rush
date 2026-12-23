import * as THREE from 'three';

interface PoolParticle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  scale: number;
  gravity: number;
  color: THREE.Color;
}

/** Zero-GC InstancedMesh pools: sparks, dust/mud/smoke puffs, comic cel explosion clouds & tumbling debris. */
export class VfxPoolSystem {
  readonly group = new THREE.Group();
  private readonly sparks: PoolParticle[] = [];
  private readonly puffs: PoolParticle[] = [];
  private readonly debris: PoolParticle[] = [];

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly debrisMesh: THREE.InstancedMesh;

  private readonly dummy = new THREE.Object3D();
  private sparkCursor = 0;
  private puffCursor = 0;
  private debrisCursor = 0;

  private readonly sparkGold = new THREE.Color(2.8, 1.9, 0.35);
  private readonly sparkElectric = new THREE.Color(0.95, 2.2, 3.2);
  private readonly dustOchre = new THREE.Color(0xb89c78);
  private readonly mudBrown = new THREE.Color(0x5d4a35);
  private readonly smokeGray = new THREE.Color(0xe6dccb);
  private readonly boomMarigold = new THREE.Color(2.2, 0.85, 0.12);
  private readonly boomCream = new THREE.Color(3.2, 2.6, 1.6);
  private readonly boomCharcoal = new THREE.Color(0x2a2623);
  private readonly debrisColors = [
    new THREE.Color(0x24211f), // loose tire / dark iron
    new THREE.Color(0xd63031), // painted fender shard
    new THREE.Color(0xf4c430), // yellow trim shard
    new THREE.Color(0xd8d1c5), // chrome mirror / hubcap
  ];

  constructor() {
    const sparkCount = 160;
    const puffCount = 220;
    const debrisCount = 96;

    this.sparkMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.44),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      sparkCount
    );
    this.puffMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.28, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.8 }),
      puffCount
    );
    this.debrisMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.28, 0.14, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.55, envMapIntensity: 1.3 }),
      debrisCount
    );

    const white = new THREE.Color(0xffffff);
    for (const [mesh, list, count] of [
      [this.sparkMesh, this.sparks, sparkCount],
      [this.puffMesh, this.puffs, puffCount],
      [this.debrisMesh, this.debris, debrisCount],
    ] as const) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      for (let i = 0; i < count; i++) {
        list.push(this.blankParticle());
        this.hideInstance(mesh, i);
        mesh.setColorAt(i, white);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
    }
  }

  private blankParticle(): PoolParticle {
    return {
      active: false,
      life: 0,
      maxLife: 0.5,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      vrx: 0,
      vry: 0,
      scale: 1,
      gravity: 12,
      color: new THREE.Color(0xffffff),
    };
  }

  private hideInstance(mesh: THREE.InstancedMesh, index: number): void {
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }

  reset(): void {
    for (const [mesh, list] of [
      [this.sparkMesh, this.sparks],
      [this.puffMesh, this.puffs],
      [this.debrisMesh, this.debris],
    ] as const) {
      for (let i = 0; i < list.length; i++) {
        list[i].active = false;
        this.hideInstance(mesh, i);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  emitSparks(x: number, y: number, z: number, count: number, electric = false): void {
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor;
      const p = this.sparks[idx];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;

      p.active = true;
      p.life = 0;
      p.maxLife = 0.22 + Math.random() * 0.24;
      p.x = x + (Math.random() - 0.5) * 0.65;
      p.y = y + Math.random() * 0.2;
      p.z = z + (Math.random() - 0.5) * 0.6;
      p.vx = (Math.random() - 0.5) * 5.8;
      p.vy = 2.4 + Math.random() * 4.8;
      p.vz = 2.2 + Math.random() * 4.2;
      p.scale = 0.7 + Math.random() * 0.8;
      p.gravity = 16;
      p.color.copy(electric ? this.sparkElectric : this.sparkGold);
      this.sparkMesh.setColorAt(idx, p.color);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  emitPuffs(x: number, y: number, z: number, count: number, style: 'dust' | 'mud' | 'smoke'): void {
    const col = style === 'mud' ? this.mudBrown : style === 'smoke' ? this.smokeGray : this.dustOchre;
    for (let i = 0; i < count; i++) {
      const idx = this.puffCursor;
      const p = this.puffs[idx];
      this.puffCursor = (this.puffCursor + 1) % this.puffs.length;

      p.active = true;
      p.life = 0;
      p.maxLife = style === 'mud' ? 0.44 + Math.random() * 0.22 : 0.48 + Math.random() * 0.3;
      p.x = x + (Math.random() - 0.5) * 0.9;
      p.y = y + 0.08;
      p.z = z + (Math.random() - 0.5) * 0.8;
      p.vx = (Math.random() - 0.5) * (style === 'mud' ? 6.5 : 3.2);
      p.vy = (style === 'mud' ? 3.5 : 1.4) + Math.random() * 2.8;
      p.vz = (Math.random() - 0.2) * 3.5;
      p.scale = style === 'mud' ? 0.55 + Math.random() * 0.55 : 0.7 + Math.random() * 0.8;
      p.gravity = style === 'mud' ? 14 : 2.2;
      p.color.copy(col);
      this.puffMesh.setColorAt(idx, p.color);
    }
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;
  }

  /** Comic cel-shaded mushroom explosion cloud + flying tires/mirrors/plastic shards! */
  emitExplosion(x: number, y: number, z: number): void {
    // 1. Puffy cel mushroom cloud (bright cream core -> marigold fireball -> dark charcoal outer puffs)
    for (let i = 0; i < 26; i++) {
      const idx = this.puffCursor;
      const p = this.puffs[idx];
      this.puffCursor = (this.puffCursor + 1) % this.puffs.length;

      const angle = Math.random() * Math.PI * 2;
      const speed = 2.0 + Math.random() * 7.2;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.55 + Math.random() * 0.45;
      p.x = x + (Math.random() - 0.5) * 0.7;
      p.y = y + 0.45 + Math.random() * 0.5;
      p.z = z + (Math.random() - 0.5) * 0.7;
      p.vx = Math.cos(angle) * speed;
      p.vy = 3.8 + Math.random() * 7.2;
      p.vz = Math.sin(angle) * speed;
      p.scale = 1.6 + Math.random() * 1.9;
      p.gravity = 5.5;
      const c = i < 6 ? this.boomCream : i < 18 ? this.boomMarigold : this.boomCharcoal;
      p.color.copy(c);
      this.puffMesh.setColorAt(idx, p.color);
    }
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;

    // 2. Tumbling loose tires, mirrors & painted body shards
    for (let i = 0; i < 18; i++) {
      const idx = this.debrisCursor;
      const d = this.debris[idx];
      this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;

      const angle = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 9.5;
      d.active = true;
      d.life = 0;
      d.maxLife = 0.95 + Math.random() * 0.65;
      d.x = x;
      d.y = y + 0.6;
      d.z = z;
      d.vx = Math.cos(angle) * spd;
      d.vy = 7.5 + Math.random() * 8.5;
      d.vz = Math.sin(angle) * spd;
      d.rx = Math.random() * 3;
      d.ry = Math.random() * 3;
      d.vrx = (Math.random() - 0.5) * 18;
      d.vry = (Math.random() - 0.5) * 18;
      d.scale = 0.8 + Math.random() * 1.1;
      d.gravity = 21;
      d.color.copy(this.debrisColors[i % this.debrisColors.length]);
      this.debrisMesh.setColorAt(idx, d.color);
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;

    this.emitSparks(x, y + 0.5, z, 24, false);
  }

  update(dt: number): void {
    this.updatePool(this.sparks, this.sparkMesh, dt, 'spark');
    this.updatePool(this.puffs, this.puffMesh, dt, 'puff');
    this.updatePool(this.debris, this.debrisMesh, dt, 'debris');
  }

  private updatePool(
    pool: PoolParticle[],
    mesh: THREE.InstancedMesh,
    dt: number,
    mode: 'spark' | 'puff' | 'debris'
  ): void {
    let dirty = false;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.hideInstance(mesh, i);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (mode === 'debris' && p.y < 0.14) {
        p.y = 0.14;
        p.vy = Math.abs(p.vy) * 0.45;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }

      const t = p.life / p.maxLife;
      const s =
        mode === 'spark'
          ? p.scale * (1 - t)
          : mode === 'puff'
            ? p.scale * (1 + t * 0.9) * (1 - t * 0.88)
            : p.scale * (1 - t * 0.45);

      this.dummy.position.set(p.x, Math.max(0.05, p.y), p.z);
      this.dummy.scale.setScalar(Math.max(0.01, s));
      if (mode === 'spark') {
        this.dummy.rotation.set(p.vy * 0.12, Math.atan2(p.vx, p.vz), 0);
      } else if (mode === 'debris') {
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        this.dummy.rotation.set(p.rx, p.ry, p.rx * 0.5);
      } else {
        this.dummy.rotation.set(p.life * 2.4, p.life * 1.7, 0);
      }
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.sparkMesh, this.puffMesh, this.debrisMesh]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
