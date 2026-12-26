import * as THREE from "three";
import { createGlowTexture } from "./textures";

export interface RealisticTree {
  group: THREE.Group;
  setOpacity: (opacity: number) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function randomGenerator(seed = 1225) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

/** Decorative objects stay independent from gestures and particle targets. */
export function createRealisticTree(mobile: boolean): RealisticTree {
  const group = new THREE.Group();
  const random = randomGenerator();
  const materials = new Map<THREE.Material, number>();
  const animated: THREE.Object3D[] = [];
  const register = <T extends THREE.Material>(material: T) => {
    materials.set(material, material.opacity);
    return material;
  };
  const gold = register(
    new THREE.MeshStandardMaterial({
      color: 0xd8b86c,
      emissive: 0x5c3508,
      emissiveIntensity: 0.25,
      metalness: 0.76,
      roughness: 0.24,
    }),
  );
  const red = register(
    new THREE.MeshStandardMaterial({
      color: 0xa9182c,
      emissive: 0x350008,
      emissiveIntensity: 0.16,
      metalness: 0.35,
      roughness: 0.25,
    }),
  );
  const green = register(
    new THREE.MeshStandardMaterial({
      color: 0x19563b,
      emissive: 0x062c17,
      emissiveIntensity: 0.16,
      metalness: 0.4,
      roughness: 0.25,
    }),
  );
  const pearl = register(
    new THREE.MeshStandardMaterial({
      color: 0xffecc1,
      emissive: 0x745423,
      emissiveIntensity: 0.2,
      metalness: 0.5,
      roughness: 0.2,
    }),
  );
  const crystal = register(
    new THREE.MeshStandardMaterial({
      color: 0xc9eff0,
      emissive: 0x5a9b9c,
      emissiveIntensity: 0.25,
      metalness: 0.15,
      roughness: 0.08,
      transparent: true,
      opacity: 0.82,
    }),
  );
  const decorationMaterials = [red, gold, green, pearl];
  const sphereGeometry = new THREE.SphereGeometry(1, 18, 14);
  const capGeometry = new THREE.CylinderGeometry(0.045, 0.06, 0.08, 8);
  const count = mobile ? 14 : 21;
  const treePoint = (t: number, angle: number, inset = 0.94) =>
    new THREE.Vector3(
      Math.cos(angle) * 3.35 * Math.pow(1 - t, 0.82) * inset,
      -4.15 + t * 8.3,
      Math.sin(angle) * 3.35 * Math.pow(1 - t, 0.82) * inset,
    );

  for (let index = 0; index < count; index++) {
    const t = 0.1 + (index / count) * 0.76;
    const angle = index * 2.39996 + 0.35;
    const size = 0.14 + random() * 0.13;
    const ornament = new THREE.Mesh(
      sphereGeometry,
      decorationMaterials[index % decorationMaterials.length],
    );
    ornament.position.copy(treePoint(t, angle, 1.02));
    ornament.scale.setScalar(size);
    group.add(ornament);
    const cap = new THREE.Mesh(capGeometry, gold);
    cap.position.copy(ornament.position);
    cap.position.y += size;
    group.add(cap);
    if (index % 4 === 0) animated.push(ornament);
  }

  const bellGeometry = new THREE.CylinderGeometry(
    0.07,
    0.22,
    0.34,
    16,
    1,
    true,
  );
  const clapperGeometry = new THREE.SphereGeometry(0.06, 10, 8);
  for (let index = 0; index < 7; index++) {
    const bell = new THREE.Group();
    bell.add(
      new THREE.Mesh(bellGeometry, gold),
      new THREE.Mesh(clapperGeometry, gold),
    );
    bell.children[1].position.y = -0.19;
    bell.position.copy(treePoint(0.14 + index * 0.1, index * 2.7 + 1.2, 1.08));
    bell.rotation.z = (random() - 0.5) * 0.28;
    group.add(bell);
    animated.push(bell);
  }

  const createBow = (position: THREE.Vector3, scale: number) => {
    const bow = new THREE.Group();
    for (const direction of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), red);
      loop.scale.set(1.3, 0.64, 0.38);
      loop.position.x = direction * 0.23;
      loop.rotation.z = direction * 0.35;
      bow.add(loop);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.48, 4), red);
      tail.position.set(direction * 0.12, -0.3, 0);
      tail.rotation.z = direction * -0.22;
      bow.add(tail);
    }
    bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), red));
    bow.position.copy(position);
    bow.scale.setScalar(scale);
    group.add(bow);
  };
  createBow(treePoint(0.26, Math.PI * 0.53, 1.14), 1.15);
  createBow(treePoint(0.58, Math.PI * 0.46, 1.16), 0.9);
  createBow(treePoint(0.78, Math.PI * 0.57, 1.17), 0.7);

  const giftRibbon = new THREE.BoxGeometry(0.065, 0.43, 0.42);
  for (let index = 0; index < 8; index++) {
    const t = 0.08 + (index % 4) * 0.16;
    const gift = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.4, 0.4),
      index % 2 ? red : green,
    );
    const ribbonA = new THREE.Mesh(giftRibbon, gold);
    const ribbonB = ribbonA.clone();
    ribbonB.rotation.y = Math.PI / 2;
    gift.add(box, ribbonA, ribbonB);
    gift.position.copy(treePoint(t, index * 2.15 + 0.8, 1.1));
    gift.rotation.y = index * 0.7;
    gift.scale.setScalar(0.55 + random() * 0.25);
    group.add(gift);
  }

  for (let index = 0; index < 9; index++) {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), crystal);
    gem.scale.y = 1.8;
    gem.position.copy(treePoint(0.1 + index * 0.085, index * 2.7, 1.15));
    group.add(gem);
    animated.push(gem);
  }

  const starPoints: THREE.Vector3[] = [];
  for (let index = 0; index <= 10; index++) {
    const radius = index % 2 === 0 ? 0.62 : 0.27;
    const angle = (index * Math.PI) / 5 + Math.PI / 2;
    starPoints.push(
      new THREE.Vector3(
        Math.cos(angle) * radius,
        4.66 + Math.sin(angle) * radius,
        0,
      ),
    );
  }
  const starGeometry = new THREE.BufferGeometry().setFromPoints(starPoints);
  const starMaterial = register(
    new THREE.LineBasicMaterial({ color: 0xffe6a6, transparent: true }),
  );
  group.add(new THREE.Line(starGeometry, starMaterial));
  const starDustGeometry = new THREE.BufferGeometry();
  const starDust: number[] = [];
  for (let edge = 0; edge < starPoints.length - 1; edge++) {
    for (let step = 0; step < 14; step++) {
      const point = starPoints[edge]
        .clone()
        .lerp(starPoints[edge + 1], step / 14);
      starDust.push(
        point.x + (random() - 0.5) * 0.045,
        point.y + (random() - 0.5) * 0.045,
        (random() - 0.5) * 0.06,
      );
    }
  }
  starDustGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(starDust, 3),
  );
  const starDustMaterial = register(
    new THREE.PointsMaterial({
      color: 0xffedb8,
      size: 0.14,
      map: createGlowTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  group.add(new THREE.Points(starDustGeometry, starDustMaterial));
  const glowMaterial = register(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0xffd57e,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const glow = new THREE.Sprite(glowMaterial);
  glow.position.set(0, 4.7, -0.12);
  glow.scale.setScalar(2.4);
  group.add(glow);

  const ringMaterial = register(
    new THREE.MeshBasicMaterial({
      color: 0xb8995d,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  for (const radius of [3.6, 4.05, 4.45]) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius, radius + 0.012, 128),
      ringMaterial,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -4.48;
    group.add(ring);
  }
  const spiral: number[] = [];
  for (let index = 0; index < 700; index++) {
    const t = index / 700;
    const angle = t * Math.PI * 10;
    const radius = 0.35 + t * 4.45;
    spiral.push(
      Math.cos(angle) * radius,
      -4.44 + Math.sin(t * 35) * 0.012,
      Math.sin(angle) * radius,
    );
  }
  const spiralGeometry = new THREE.BufferGeometry();
  spiralGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(spiral, 3),
  );
  const spiralMaterial = register(
    new THREE.PointsMaterial({
      color: 0xffd88c,
      size: 0.1,
      map: createGlowTexture(),
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  group.add(new THREE.Points(spiralGeometry, spiralMaterial));

  return {
    group,
    setOpacity(opacity) {
      group.visible = opacity > 0.01;
      materials.forEach((base, material) => {
        material.opacity = base * opacity;
        material.transparent = true;
        material.depthWrite = opacity > 0.65 && material !== crystal;
      });
    },
    update(elapsed) {
      glowMaterial.opacity =
        (materials.get(glowMaterial) ?? 0.42) *
        (0.88 + Math.sin(elapsed * 1.7) * 0.12);
      animated.forEach((object, index) => {
        object.rotation.y = Math.sin(elapsed * 0.55 + index) * 0.16;
      });
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>();
      const textures = new Set<THREE.Texture>();
      group.traverse((object) => {
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.Points ||
          object instanceof THREE.Line
        )
          geometries.add(object.geometry);
        if ("material" in object) {
          const objectMaterials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          objectMaterials.forEach((material) => {
            if ("map" in material && material.map instanceof THREE.Texture)
              textures.add(material.map);
          });
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((_, material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
    },
  };
}
