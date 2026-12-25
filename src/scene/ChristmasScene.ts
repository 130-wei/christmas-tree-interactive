import * as THREE from "three";
import { APP_CONFIG } from "../config";
import type { PhotoItem, SceneMode } from "../types";
import {
  createGlowTexture,
  createOrbTexture,
  createStarTexture,
} from "./textures";

const PALETTES = {
  tree: ["#7cab76", "#b7ce8d", "#376d50", "#f4d187", "#fff1bd", "#b84e42"],
  galaxy: ["#f6d58c", "#fff0bc", "#d9b976", "#d6e3ce", "#91b8aa"],
  wreath: ["#477a50", "#7d9d58", "#b8413b", "#e3c277", "#f6e7b0"],
} as const;

function randomGenerator(seed = 20261225) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

export class ChristmasScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
  private root = new THREE.Group();
  private particleGeometry = new THREE.BufferGeometry();
  private particleMaterial: THREE.ShaderMaterial;
  private particleCount: number;
  private positions: Float32Array;
  private targets: Float32Array;
  private colors: Float32Array;
  private targetColors: Float32Array;
  private seeds: Float32Array;
  private photoGroup = new THREE.Group();
  private photoSprites: THREE.Sprite[] = [];
  private photoTargets: THREE.Vector3[] = [];
  private star: THREE.Sprite;
  private snow: THREE.Points;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private mode: SceneMode = "tree";
  private photos: PhotoItem[] = [];
  private autoRotate = true;
  private resumeRotateAt = 0;
  private disposed = false;
  private photoGeneration = 0;
  private basePixelRatio = Math.min(
    window.devicePixelRatio || 1,
    APP_CONFIG.scene.maxPixelRatio,
  );

  constructor(private container: HTMLElement) {
    const mobile = window.innerWidth < 640;
    this.particleCount = mobile
      ? APP_CONFIG.scene.mobileParticleCount
      : APP_CONFIG.scene.particleCount;
    this.positions = new Float32Array(this.particleCount * 3);
    this.targets = new Float32Array(this.particleCount * 3);
    this.colors = new Float32Array(this.particleCount * 3);
    this.targetColors = new Float32Array(this.particleCount * 3);
    this.seeds = new Float32Array(this.particleCount * 8);
    const random = randomGenerator();
    for (let i = 0; i < this.seeds.length; i++) this.seeds[i] = random();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(this.basePixelRatio);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    container.appendChild(this.renderer.domElement);

    this.camera.position.set(0, 0.25, 18.5);
    this.scene.add(this.root);
    this.root.add(this.photoGroup);

    const sizes = new Float32Array(this.particleCount);
    for (let i = 0; i < this.particleCount; i++)
      sizes[i] = 1.2 + this.seeds[i * 8 + 7] * 3.2;
    this.particleGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(this.positions, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.particleGeometry.setAttribute(
      "color",
      new THREE.BufferAttribute(this.colors, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.particleGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(sizes, 1),
    );
    this.particleMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.basePixelRatio },
        uOpacity: { value: 0.92 },
      },
      vertexShader: `
        attribute float aSize;
        varying vec3 vColor;
        varying float vTwinkle;
        uniform float uTime;
        uniform float uPixelRatio;
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vTwinkle = 0.82 + 0.18 * sin(uTime * 1.7 + position.x * 4.0 + position.y * 2.0);
          gl_PointSize = min(18.0, aSize * uPixelRatio * (44.0 / -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vTwinkle;
        uniform float uOpacity;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float halo = smoothstep(0.5, 0.02, d);
          float core = smoothstep(0.17, 0.0, d);
          gl_FragColor = vec4(vColor + core * 0.35, (halo * 0.68 + core * 0.5) * vTwinkle * uOpacity);
        }
      `,
    });
    this.root.add(
      new THREE.Points(this.particleGeometry, this.particleMaterial),
    );

    const starMaterial = new THREE.SpriteMaterial({
      map: createStarTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.star = new THREE.Sprite(starMaterial);
    this.star.position.set(0, 5.25, 0);
    this.star.scale.setScalar(1.65);
    this.root.add(this.star);

    this.snow = this.createSnow();
    this.scene.add(this.snow);
    this.scene.add(this.createStarField());
    this.computeTargets("tree");
    this.positions.set(this.targets);
    this.colors.set(this.targetColors);
    this.resize();
  }

  private createStarField() {
    const count = 950;
    const positions = new Float32Array(count * 3);
    const random = randomGenerator(77123);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (random() - 0.5) * 55;
      positions[i * 3 + 1] = (random() - 0.5) * 34;
      positions[i * 3 + 2] = -10 - random() * 30;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: 0xc8d6c4,
        size: 0.065,
        transparent: true,
        opacity: 0.5,
        map: createGlowTexture(),
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
  }

  private createSnow() {
    const count = APP_CONFIG.scene.snowCount;
    const positions = new Float32Array(count * 3);
    const random = randomGenerator(1225);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (random() - 0.5) * 28;
      positions[i * 3 + 1] = (random() - 0.5) * 20;
      positions[i * 3 + 2] = -2 - random() * 12;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: 0xe8f0df,
        size: 0.045,
        transparent: true,
        opacity: 0.45,
        map: createGlowTexture(),
        depthWrite: false,
      }),
    );
  }

  private particleTarget(index: number, mode: SceneMode, output: number[]) {
    const s = this.seeds;
    const o = index * 8;
    const randomA = s[o];
    const randomB = s[o + 1];
    const randomC = s[o + 2];
    const randomD = s[o + 3];
    let x = 0,
      y = 0,
      z = 0;

    if (mode === "galaxy") {
      const theta = randomA * Math.PI * 2;
      const radius = 2.8 + Math.pow(randomB, 0.7) * 6.2;
      const vertical = (randomC - 0.5) * 7.2;
      x = Math.cos(theta) * radius;
      y = vertical + Math.sin(theta * 3) * 0.35;
      z = Math.sin(theta) * radius * 0.65 + (randomD - 0.5) * 2;
    } else if (mode === "wreath") {
      const theta = randomA * Math.PI * 2;
      const tubeAngle = randomB * Math.PI * 2;
      const tube = Math.sqrt(randomC) * 0.95;
      const radius = 3.05 + tube * Math.cos(tubeAngle);
      x = Math.cos(theta) * radius;
      y = Math.sin(theta) * radius + 0.25;
      z = tube * Math.sin(tubeAngle) * 1.2;
    } else {
      const t = randomA;
      const angle =
        index % 5 === 0 ? t * Math.PI * 13 : randomB * Math.PI * 2 + t * 3;
      const coneRadius = 0.12 + (1 - t) * 3.55;
      const radius =
        index % 5 === 0
          ? coneRadius * (0.88 + randomC * 0.16)
          : coneRadius * Math.sqrt(randomC);
      x = Math.cos(angle) * radius;
      y = -4.55 + t * 9.15;
      z = Math.sin(angle) * radius;
      if (mode === "scatter") {
        x = x * 1.65 + (randomD - 0.5) * 0.8;
        y = y * 0.9 + (randomB - 0.5) * 1.3;
        z = z * 1.65 + (randomC - 0.5) * 0.8;
      }
    }
    output[0] = x;
    output[1] = y;
    output[2] = z;
  }

  private computeTargets(mode: SceneMode) {
    const paletteName =
      mode === "galaxy" ? "galaxy" : mode === "wreath" ? "wreath" : "tree";
    const palette = PALETTES[paletteName].map(
      (value) => new THREE.Color(value),
    );
    const point: number[] = [0, 0, 0];
    for (let i = 0; i < this.particleCount; i++) {
      this.particleTarget(i, mode, point);
      this.targets.set(point, i * 3);
      const selector = this.seeds[i * 8 + 4];
      let colorIndex = Math.floor(selector * palette.length);
      if (mode === "tree" && i % 5 === 0) colorIndex = 3 + (i % 2);
      if (mode === "wreath" && i % 7 === 0) colorIndex = 2;
      const color = palette[colorIndex % palette.length];
      this.targetColors[i * 3] = color.r;
      this.targetColors[i * 3 + 1] = color.g;
      this.targetColors[i * 3 + 2] = color.b;
    }
    this.computePhotoTargets(mode);
  }

  private computePhotoTargets(mode: SceneMode) {
    const count = this.photos.length;
    this.photoTargets = this.photos.map((_, index) => {
      const t = count <= 1 ? 0.5 : index / (count - 1);
      if (mode === "galaxy") {
        const angle = index * 2.39996;
        const radius = 4.2 + (index % 3) * 1.2;
        return new THREE.Vector3(
          Math.cos(angle) * radius,
          ((index % 5) - 2) * 1.25,
          Math.sin(angle) * 2.5,
        );
      }
      if (mode === "wreath") {
        const angle = t * Math.PI * 2 - Math.PI / 2;
        return new THREE.Vector3(
          Math.cos(angle) * 3.15,
          Math.sin(angle) * 3.15 + 0.25,
          0.7,
        );
      }
      const angle = index * 2.4 + 0.5;
      const radius = (1 - t) * 2.7 + 0.75;
      const vector = new THREE.Vector3(
        Math.cos(angle) * radius,
        -3.75 + t * 7.3,
        Math.sin(angle) * radius,
      );
      if (mode === "scatter") vector.multiplyScalar(1.45);
      return vector;
    });
  }

  setMode(mode: SceneMode) {
    this.mode = mode;
    this.computeTargets(mode);
  }

  getMode() {
    return this.mode;
  }

  async setPhotos(photos: PhotoItem[]) {
    const generation = ++this.photoGeneration;
    const textures = await Promise.all(photos.map(createOrbTexture));
    if (this.disposed || generation !== this.photoGeneration) {
      textures.forEach((texture) => texture.dispose());
      return;
    }
    this.photos = photos;
    for (const sprite of this.photoSprites) {
      this.photoGroup.remove(sprite);
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
    this.photoSprites = photos.map((photo, index) => {
      const material = new THREE.SpriteMaterial({
        map: textures[index],
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.userData.photoId = photo.id;
      sprite.scale.setScalar(0.75);
      this.photoGroup.add(sprite);
      return sprite;
    });
    this.computePhotoTargets(this.mode);
    this.photoSprites.forEach((sprite, index) =>
      sprite.position.copy(this.photoTargets[index]),
    );
  }

  pickPhoto(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return this.pickPhotoNormalized(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  pickPhotoNormalized(x: number, y: number) {
    this.pointer.set(x, y);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.photoSprites, false)[0];
    return hit?.object.userData.photoId as string | undefined;
  }

  getPhotoScreenPositions() {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return this.photoSprites.map((sprite) => {
      const projected = sprite
        .getWorldPosition(new THREE.Vector3())
        .project(this.camera);
      return {
        id: sprite.userData.photoId as string,
        x: rect.left + ((projected.x + 1) * rect.width) / 2,
        y: rect.top + ((1 - projected.y) * rect.height) / 2,
      };
    });
  }

  getInteractionState() {
    return {
      rotationX: this.root.rotation.x,
      rotationY: this.root.rotation.y,
      distance: this.camera.position.z,
    };
  }

  rotate(deltaX: number, deltaY: number) {
    this.root.rotation.y += deltaX * 0.005;
    this.root.rotation.x = THREE.MathUtils.clamp(
      this.root.rotation.x + deltaY * 0.002,
      -0.22,
      0.22,
    );
  }

  zoom(delta: number) {
    this.camera.position.z = THREE.MathUtils.clamp(
      this.camera.position.z + delta,
      APP_CONFIG.scene.minDistance,
      APP_CONFIG.scene.maxDistance,
    );
  }

  pauseAutoRotate() {
    this.resumeRotateAt =
      performance.now() + APP_CONFIG.scene.resumeAutoRotateMs;
  }

  setAutoRotate(enabled: boolean) {
    this.autoRotate = enabled;
  }

  resize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.root.position.x = width > 900 ? 2.7 : width > 640 ? 1.6 : 0;
    this.root.position.y = width <= 640 ? -0.65 : 0;
    const scale = width <= 640 ? 0.83 : 1;
    this.root.scale.setScalar(scale);
  }

  setPerformanceScale(scale: number) {
    const ratio = Math.max(0.8, this.basePixelRatio * scale);
    this.renderer.setPixelRatio(ratio);
    this.particleMaterial.uniforms.uPixelRatio.value = ratio;
    this.resize();
  }

  update(delta: number, elapsed: number) {
    const blend = 1 - Math.exp(-delta * APP_CONFIG.scene.transitionSpeed);
    for (let i = 0; i < this.positions.length; i++) {
      this.positions[i] += (this.targets[i] - this.positions[i]) * blend;
      this.colors[i] += (this.targetColors[i] - this.colors[i]) * blend;
    }
    this.particleGeometry.attributes.position.needsUpdate = true;
    this.particleGeometry.attributes.color.needsUpdate = true;
    this.particleMaterial.uniforms.uTime.value = elapsed;

    if (this.autoRotate && performance.now() > this.resumeRotateAt)
      this.root.rotation.y += delta * APP_CONFIG.scene.autoRotateSpeed;
    this.star.rotation.z = Math.sin(elapsed * 0.45) * 0.08;
    const starTarget = this.mode === "tree" || this.mode === "scatter" ? 1 : 0;
    this.star.material.opacity +=
      (starTarget - this.star.material.opacity) * blend;
    this.star.scale.setScalar(1.55 + Math.sin(elapsed * 1.6) * 0.13);

    this.photoSprites.forEach((sprite, index) => {
      const target = this.photoTargets[index];
      if (target) sprite.position.lerp(target, blend);
      const base = this.mode === "galaxy" ? 1.1 : 0.72;
      const pulse = 1 + Math.sin(elapsed * 1.3 + index) * 0.06;
      sprite.scale.setScalar(base * pulse);
      sprite.material.opacity += (1 - sprite.material.opacity) * blend;
    });

    const snowPositions = this.snow.geometry.attributes.position;
    for (let i = 0; i < snowPositions.count; i++) {
      let y = snowPositions.getY(i) - delta * (0.18 + (i % 7) * 0.025);
      if (y < -10) y = 10;
      snowPositions.setY(i, y);
      snowPositions.setX(
        i,
        snowPositions.getX(i) + Math.sin(elapsed * 0.25 + i) * delta * 0.006,
      );
    }
    snowPositions.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.photoGeneration += 1;
    this.particleGeometry.dispose();
    this.particleMaterial.dispose();
    this.photoSprites.forEach((sprite) => {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    });
    this.snow.geometry.dispose();
    (this.snow.material as THREE.Material).dispose();
    this.star.material.map?.dispose();
    this.star.material.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
