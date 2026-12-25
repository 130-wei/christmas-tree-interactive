import * as THREE from "three";
import { createGlowTexture } from "./textures";

function seededRandom(seed = 20261225) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

export interface RealisticTree {
  group: THREE.Group;
  setOpacity: (opacity: number) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function createRealisticTree(mobile: boolean): RealisticTree {
  const group = new THREE.Group();
  let currentOpacity = 1;
  const random = seededRandom();
  const materials = new Map<
    THREE.Material,
    { opacity: number; transparent: boolean; depthWrite: boolean }
  >();
  const register = <T extends THREE.Material>(material: T) => {
    if (!materials.has(material))
      materials.set(material, {
        opacity: material.opacity,
        transparent: material.transparent,
        depthWrite: material.depthWrite,
      });
    return material;
  };

  const barkMaterial = register(
    new THREE.MeshStandardMaterial({
      color: 0x34261c,
      roughness: 0.96,
      metalness: 0,
    }),
  );
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.24, 8.9, 10),
    barkMaterial,
  );
  trunk.position.y = -0.1;
  trunk.castShadow = !mobile;
  group.add(trunk);

  const positions: number[] = [];
  const colors: number[] = [];
  const branchMatrices: THREE.Matrix4[] = [];
  const foliageColors = [
    new THREE.Color(0x173629),
    new THREE.Color(0x214634),
    new THREE.Color(0x2d533b),
    new THREE.Color(0x3a6143),
    new THREE.Color(0x496d4b),
  ];

  const addBranch = (
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
  ) => {
    const direction = end.clone().sub(start);
    const length = direction.length();
    if (length < 0.001) return;
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      UP,
      direction.normalize(),
    );
    matrix.compose(
      start.clone().add(end).multiplyScalar(0.5),
      quaternion,
      new THREE.Vector3(radius, length, radius),
    );
    branchMatrices.push(matrix);
  };

  const addNeedle = (
    base: THREE.Vector3,
    direction: THREE.Vector3,
    length: number,
    width: number,
    color: THREE.Color,
  ) => {
    const dir = direction.clone().normalize();
    const reference = Math.abs(dir.y) > 0.82 ? X_AXIS : UP;
    const side = new THREE.Vector3().crossVectors(dir, reference).normalize();
    const cross = new THREE.Vector3().crossVectors(dir, side).normalize();
    const tip = base.clone().addScaledVector(dir, length);
    for (const axis of [side, cross]) {
      const left = base.clone().addScaledVector(axis, width);
      const right = base.clone().addScaledVector(axis, -width);
      for (const point of [left, right, tip]) {
        positions.push(point.x, point.y, point.z);
        colors.push(color.r, color.g, color.b);
      }
    }
  };

  const levels = mobile ? 15 : 18;
  for (let level = 0; level < levels; level++) {
    const t = level / (levels - 1);
    const y = -4.15 + t * 8.35;
    const levelRadius = 3.32 * Math.pow(1 - t, 0.76) * (0.93 + random() * 0.13);
    const branchCount = (mobile ? 7 : 9) + (level % 2);
    for (let branch = 0; branch < branchCount; branch++) {
      const angle =
        (branch / branchCount) * Math.PI * 2 +
        level * 2.37 +
        (random() - 0.5) * 0.24;
      const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const tangent = new THREE.Vector3(-radial.z, 0.04, radial.x);
      const length = levelRadius * (0.86 + random() * 0.22);
      const start = new THREE.Vector3(0, y, 0);
      const mainTip = radial
        .clone()
        .multiplyScalar(length)
        .add(new THREE.Vector3(0, y + 0.1 - (1 - t) * 0.24, 0));
      addBranch(start, mainTip, 0.027 * (1 - t * 0.65));

      const segments = mobile ? 6 : 7;
      for (let segment = 1; segment <= segments; segment++) {
        const s = segment / (segments + 1);
        const center = radial.clone().multiplyScalar(length * s);
        center.y =
          y -
          Math.sin(s * Math.PI) * (1 - t) * 0.27 +
          s * (0.1 - (1 - t) * 0.24);
        const twigLength = length * (0.26 - s * 0.12);
        for (const side of [-1, 1]) {
          const twigDirection = radial
            .clone()
            .multiplyScalar(0.58)
            .addScaledVector(tangent, side * 0.82)
            .add(new THREE.Vector3(0, 0.12, 0))
            .normalize();
          const twigEnd = center
            .clone()
            .addScaledVector(twigDirection, twigLength);
          addBranch(center, twigEnd, 0.009 * (1 - t * 0.55));

          const needlePairs = mobile ? 4 : 5;
          for (let needle = 1; needle <= needlePairs; needle++) {
            const u = needle / (needlePairs + 0.5);
            const needleBase = center.clone().lerp(twigEnd, u);
            for (const needleSide of [-1, 1]) {
              const direction = twigDirection
                .clone()
                .multiplyScalar(0.58)
                .addScaledVector(tangent, needleSide * (0.45 + random() * 0.3))
                .add(
                  new THREE.Vector3(
                    (random() - 0.5) * 0.25,
                    0.15 + random() * 0.45,
                    (random() - 0.5) * 0.25,
                  ),
                );
              const color =
                foliageColors[Math.floor(random() * foliageColors.length)];
              addNeedle(
                needleBase,
                direction,
                (0.16 + random() * 0.12) * (1 - t * 0.2),
                0.012 + random() * 0.009,
                color,
              );
            }
          }
        }
      }
    }
  }

  const branchGeometry = new THREE.CylinderGeometry(1, 1, 1, 5);
  const branches = new THREE.InstancedMesh(
    branchGeometry,
    barkMaterial,
    branchMatrices.length,
  );
  branchMatrices.forEach((matrix, index) =>
    branches.setMatrixAt(index, matrix),
  );
  branches.instanceMatrix.needsUpdate = true;
  group.add(branches);

  const foliageGeometry = new THREE.BufferGeometry();
  foliageGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  foliageGeometry.setAttribute(
    "color",
    new THREE.Float32BufferAttribute(colors, 3),
  );
  foliageGeometry.computeVertexNormals();
  const foliageMaterial = register(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
  foliage.castShadow = !mobile;
  foliage.receiveShadow = !mobile;
  group.add(foliage);

  const innerNeedles = mobile ? 6200 : 10500;
  for (let index = 0; index < innerNeedles; index++) {
    const t = random();
    const angle = random() * Math.PI * 2;
    const radius = 3.15 * Math.pow(1 - t, 0.76) * Math.sqrt(random()) * 0.9;
    const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const base = radial.clone().multiplyScalar(radius);
    base.y = -4.15 + t * 8.35 + (random() - 0.5) * 0.18;
    const direction = radial
      .clone()
      .multiplyScalar(0.35 + random() * 0.55)
      .add(
        new THREE.Vector3(
          (random() - 0.5) * 0.8,
          (random() - 0.25) * 0.9,
          (random() - 0.5) * 0.8,
        ),
      );
    addNeedle(
      base,
      direction,
      0.19 + random() * 0.17,
      0.014 + random() * 0.012,
      foliageColors[Math.floor(random() * foliageColors.length)],
    );
  }

  const goldMaterial = register(
    new THREE.MeshPhysicalMaterial({
      color: 0xb99755,
      metalness: 0.9,
      roughness: 0.24,
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
    }),
  );
  const ornamentMaterials = [
    [0x6e171c, 0.68, 0.2],
    [0xb18a43, 0.88, 0.2],
    [0x173d32, 0.72, 0.18],
    [0xe0d3b4, 0.55, 0.25],
  ].map(([color, metalness, roughness]) =>
    register(
      new THREE.MeshPhysicalMaterial({
        color,
        metalness,
        roughness,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
      }),
    ),
  );
  const ornamentGeometry = new THREE.SphereGeometry(1, 24, 18);
  const capGeometry = new THREE.CylinderGeometry(0.045, 0.055, 0.07, 10);
  const ornamentCount = mobile ? 20 : 28;
  for (let index = 0; index < ornamentCount; index++) {
    const t = 0.1 + (index / ornamentCount) * 0.72 + random() * 0.035;
    const angle = index * 2.39996 + random() * 0.35;
    const radius = 3.28 * Math.pow(1 - t, 0.76) * (0.82 + random() * 0.08);
    const size = 0.12 + random() * 0.11;
    const ornament = new THREE.Mesh(
      ornamentGeometry,
      ornamentMaterials[index % ornamentMaterials.length],
    );
    ornament.position.set(
      Math.cos(angle) * radius,
      -4.12 + t * 8.3,
      Math.sin(angle) * radius,
    );
    ornament.scale.setScalar(size);
    ornament.castShadow = !mobile;
    group.add(ornament);
    const cap = new THREE.Mesh(capGeometry, goldMaterial);
    cap.position.copy(ornament.position);
    cap.position.y += size * 0.94;
    group.add(cap);
  }

  const garlandPoints: THREE.Vector3[] = [];
  const bulbPositions: number[] = [];
  const turns = 5.25;
  const garlandSegments = 420;
  for (let index = 0; index <= garlandSegments; index++) {
    const t = index / garlandSegments;
    const angle = t * Math.PI * 2 * turns + 0.4 + Math.sin(t * 19) * 0.035;
    const radius =
      3.36 * Math.pow(1 - t, 0.76) * (0.96 + Math.sin(t * 37) * 0.025);
    const point = new THREE.Vector3(
      Math.cos(angle) * radius,
      -4.08 + t * 8.25 + Math.sin(angle * 2.1) * 0.055,
      Math.sin(angle) * radius,
    );
    garlandPoints.push(point);
    if (index % 3 === 0) bulbPositions.push(point.x, point.y, point.z);
  }
  const cordMaterial = register(
    new THREE.MeshStandardMaterial({
      color: 0x57482d,
      metalness: 0.45,
      roughness: 0.62,
    }),
  );
  const garland = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(garlandPoints),
      garlandSegments,
      0.008,
      5,
      false,
    ),
    cordMaterial,
  );
  group.add(garland);

  const bulbGeometry = new THREE.BufferGeometry();
  bulbGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(bulbPositions, 3),
  );
  const bulbMaterial = register(
    new THREE.PointsMaterial({
      color: 0xffd99a,
      size: 0.34,
      map: createGlowTexture(),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  const bulbs = new THREE.Points(bulbGeometry, bulbMaterial);
  group.add(bulbs);

  const starShape = new THREE.Shape();
  for (let index = 0; index < 10; index++) {
    const radius = index % 2 === 0 ? 0.43 : 0.17;
    const angle = (index * Math.PI) / 5 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const starMaterial = register(
    new THREE.MeshPhysicalMaterial({
      color: 0xe4c37c,
      emissive: 0xffb857,
      emissiveIntensity: 1.35,
      metalness: 0.82,
      roughness: 0.2,
      clearcoat: 1,
    }),
  );
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(starShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.035,
      bevelThickness: 0.035,
    }),
    starMaterial,
  );
  star.position.set(0, 4.72, -0.045);
  group.add(star);
  const starGlowMaterial = register(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0xffd38a,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const starGlow = new THREE.Sprite(starGlowMaterial);
  starGlow.position.set(0, 4.72, -0.1);
  starGlow.scale.setScalar(1.8);
  group.add(starGlow);

  const groundCanvas = document.createElement("canvas");
  groundCanvas.width = groundCanvas.height = 256;
  const groundContext = groundCanvas.getContext("2d")!;
  const groundGradient = groundContext.createRadialGradient(
    128,
    128,
    5,
    128,
    128,
    126,
  );
  groundGradient.addColorStop(0, "rgba(190,205,196,.22)");
  groundGradient.addColorStop(0.42, "rgba(160,180,169,.09)");
  groundGradient.addColorStop(1, "rgba(120,150,132,0)");
  groundContext.fillStyle = groundGradient;
  groundContext.fillRect(0, 0, 256, 256);
  const groundTexture = new THREE.CanvasTexture(groundCanvas);
  const snowMaterial = register(
    new THREE.MeshBasicMaterial({
      map: groundTexture,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    }),
  );
  const snow = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), snowMaterial);
  snow.rotation.x = -Math.PI / 2;
  snow.position.y = -4.55;
  snow.receiveShadow = !mobile;
  group.add(snow);

  const giftColors = [0x5c191d, 0x243f33, 0xa88a58];
  const giftPositions = [
    [-1.35, 0.1, 0.7, 0.72],
    [1.2, 0.2, 0.45, 0.58],
    [0.65, -0.1, 1.25, 0.45],
    [-0.5, 0, 1.45, 0.4],
  ] as const;
  giftPositions.forEach(([x, , z, size], index) => {
    const gift = new THREE.Group();
    const paper = register(
      new THREE.MeshStandardMaterial({
        color: giftColors[index % giftColors.length],
        roughness: 0.72,
      }),
    );
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 0.78, 0.9), paper);
    box.castShadow = !mobile;
    gift.add(box);
    const ribbonA = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.8, 0.92),
      goldMaterial,
    );
    const ribbonB = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 0.8, 0.11),
      goldMaterial,
    );
    gift.add(ribbonA, ribbonB);
    gift.scale.setScalar(size);
    gift.position.set(x, -4.48 + size * 0.39, z);
    gift.rotation.y = index * 0.63 - 0.4;
    group.add(gift);
  });

  return {
    group,
    setOpacity(opacity) {
      currentOpacity = opacity;
      group.visible = opacity > 0.012;
      materials.forEach((base, material) => {
        material.opacity = base.opacity * opacity;
        material.transparent = base.transparent || opacity < 0.995;
        material.depthWrite = opacity > 0.7 ? base.depthWrite : false;
      });
    },
    update(elapsed) {
      bulbMaterial.opacity =
        (materials.get(bulbMaterial)?.opacity ?? 0.95) *
        currentOpacity *
        (0.86 + Math.sin(elapsed * 1.15) * 0.08);
      star.rotation.y = Math.sin(elapsed * 0.25) * 0.18;
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>();
      const textures = new Set<THREE.Texture>();
      group.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          geometries.add(object.geometry);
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
