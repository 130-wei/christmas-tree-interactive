import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { APP_CONFIG } from "../config";
import type { PhotoItem, SceneMode, ThemeName } from "../types";
import { createRealisticTree, type RealisticTree } from "./realisticTree";
import { FireworksEffect } from "./FireworksEffect";
import { createGlowTexture, createOrbTexture } from "./textures";

function randomGenerator(seed = 20261225) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

const smoothstep = (min: number, max: number, value: number) => {
  const x = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return x * x * (3 - 2 * x);
};

export class ChristmasScene {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(39, 1, 0.1, 120);
  private root = new THREE.Group();
  private realisticTree: RealisticTree;
  private fireworks: FireworksEffect;
  private particleGeometry = new THREE.BufferGeometry();
  private particleMaterial: THREE.ShaderMaterial;
  private particleCount: number;
  private positions: Float32Array;
  private targets: Float32Array;
  private treeTargets: Float32Array;
  private galaxyTargets: Float32Array;
  private colors: Float32Array;
  private targetColors: Float32Array;
  private treeColors: Float32Array;
  private galaxyColors: Float32Array;
  private seeds: Float32Array;
  private photoGroup = new THREE.Group();
  private photoSprites: THREE.Sprite[] = [];
  private photoTreeTargets: THREE.Vector3[] = [];
  private photoGalaxyTargets: THREE.Vector3[] = [];
  private snow: THREE.Points;
  private atmosphere: THREE.Points;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private mode: SceneMode = "tree";
  private photos: PhotoItem[] = [];
  private autoRotate = true;
  private immersive = false;
  private rootX = 2.7;
  private resumeRotateAt = 0;
  private disposed = false;
  private photoGeneration = 0;
  private dispersion = 0;
  private dispersionTarget = 0;
  private environmentTexture: THREE.Texture;
  private theme: ThemeName = "classic";
  private brightness = 1;
  private twinkle = 1;
  private cloudOffset = new THREE.Vector2();
  private cloudOffsetTarget = new THREE.Vector2();
  private cloudScale = 1;
  private cloudScaleTarget = 1;
  private baseRootScale = 1;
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
    this.treeTargets = new Float32Array(this.particleCount * 3);
    this.galaxyTargets = new Float32Array(this.particleCount * 3);
    this.colors = new Float32Array(this.particleCount * 3);
    this.targetColors = new Float32Array(this.particleCount * 3);
    this.treeColors = new Float32Array(this.particleCount * 3);
    this.galaxyColors = new Float32Array(this.particleCount * 3);
    this.seeds = new Float32Array(this.particleCount * 8);
    const random = randomGenerator();
    for (let index = 0; index < this.seeds.length; index++)
      this.seeds[index] = random();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(this.basePixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x030807);
    this.scene.fog = new THREE.FogExp2(0x030807, 0.022);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environmentTexture = pmrem.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    this.scene.environment = this.environmentTexture;
    this.scene.environmentIntensity = 0.24;
    pmrem.dispose();

    this.camera.position.set(0, 0.15, 18.6);
    this.scene.add(this.root);
    this.root.add(this.photoGroup);
    this.realisticTree = createRealisticTree(mobile);
    this.root.add(this.realisticTree.group);
    this.addCinematicLights();
    this.fireworks = new FireworksEffect(
      this.scene,
      mobile,
      this.basePixelRatio,
    );

    const sizes = new Float32Array(this.particleCount);
    for (let index = 0; index < this.particleCount; index++)
      sizes[index] = 0.55 + this.seeds[index * 8 + 7] * 1.55;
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
        uOpacity: { value: 1 },
        uTwinkle: { value: 1 },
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
          vTwinkle = 0.7 + 0.3 * sin(uTime * (1.2 + aSize * 0.3) + position.x * 3.0 + position.y);
          gl_PointSize = min(11.0, aSize * uPixelRatio * (40.0 / -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vTwinkle;
        uniform float uOpacity;
        uniform float uTwinkle;
        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float d = length(p);
          if (d > 0.5) discard;
          float halo = smoothstep(0.5, 0.03, d);
          float core = smoothstep(0.1, 0.0, d);
          float rays = pow(max(0.0, 1.0 - abs(p.x) * 12.0), 5.0) + pow(max(0.0, 1.0 - abs(p.y) * 12.0), 5.0);
          rays *= smoothstep(0.5, 0.04, d) * 0.22;
          float twinkle = mix(1.0, vTwinkle, uTwinkle);
          gl_FragColor = vec4(vColor + core * 0.35, (halo * 0.52 + core * 0.55 + rays) * twinkle * uOpacity);
        }
      `,
    });
    this.root.add(
      new THREE.Points(this.particleGeometry, this.particleMaterial),
    );

    this.snow = this.createSnow();
    this.atmosphere = this.createAtmosphere();
    this.scene.add(this.snow, this.atmosphere);
    this.computeParticleTargets();
    this.positions.set(this.treeTargets);
    this.targets.set(this.treeTargets);
    this.colors.set(this.treeColors);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      0.46,
      0.48,
      1.05,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  private addCinematicLights() {
    this.scene.add(new THREE.HemisphereLight(0xb9cad1, 0x07110c, 0.72));
    const key = new THREE.DirectionalLight(0xffdfb0, 1.45);
    key.position.set(-5, 8, 7);
    key.castShadow = false;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -7;
    key.shadow.bias = -0.0008;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9ab7c2, 1.1);
    rim.position.set(6, 4, -5);
    this.scene.add(rim);
    const fill = new THREE.PointLight(0xffc878, 5, 18, 2);
    fill.position.set(1.5, 0.5, 5);
    this.scene.add(fill);
  }

  private createAtmosphere() {
    const count = 720;
    const positions = new Float32Array(count * 3);
    const random = randomGenerator(77123);
    for (let index = 0; index < count; index++) {
      positions[index * 3] = (random() - 0.5) * 52;
      positions[index * 3 + 1] = (random() - 0.5) * 31;
      positions[index * 3 + 2] = -8 - random() * 30;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: 0xb8c9c1,
        size: 0.055,
        transparent: true,
        opacity: 0.34,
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
    for (let index = 0; index < count; index++) {
      positions[index * 3] = (random() - 0.5) * 27;
      positions[index * 3 + 1] = (random() - 0.5) * 19;
      positions[index * 3 + 2] = -3 - random() * 11;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: 0xdde5df,
        size: 0.035,
        transparent: true,
        opacity: 0.32,
        map: createGlowTexture(),
        depthWrite: false,
      }),
    );
  }

  private computeParticleTargets() {
    const palette = APP_CONFIG.themes[this.theme];
    const treePalette = palette.treeColors.map(
      (color) => new THREE.Color(color),
    );
    const galaxyPalette = palette.galaxyColors.map(
      (color) => new THREE.Color(color),
    );
    for (let index = 0; index < this.particleCount; index++) {
      const offset = index * 8;
      const a = this.seeds[offset];
      const b = this.seeds[offset + 1];
      const c = this.seeds[offset + 2];
      const d = this.seeds[offset + 3];
      const t = a;
      const angle = b * Math.PI * 2 + t * 9;
      const surface = index % 5 !== 0;
      const radius =
        (0.04 + (1 - t) * 3.42) *
        (surface ? 0.84 + c * 0.18 : Math.sqrt(c) * 0.78);
      this.treeTargets[index * 3] = Math.cos(angle) * radius;
      this.treeTargets[index * 3 + 1] =
        -4.28 + t * 8.55 + (this.seeds[offset + 5] - 0.5) * 0.11;
      this.treeTargets[index * 3 + 2] = Math.sin(angle) * radius;

      const galaxyAngle = a * Math.PI * 2;
      const galaxyRadius = 2.4 + Math.pow(b, 0.72) * 7.4;
      this.galaxyTargets[index * 3] = Math.cos(galaxyAngle) * galaxyRadius;
      this.galaxyTargets[index * 3 + 1] =
        (c - 0.5) * 8.6 + Math.sin(galaxyAngle * 3) * 0.28;
      this.galaxyTargets[index * 3 + 2] =
        Math.sin(galaxyAngle) * galaxyRadius * 0.68 + (d - 0.5) * 2.8;

      const ribbon = index % 9 === 0;
      const treeColor = ribbon
        ? treePalette[1]
        : d < 0.62
          ? treePalette[3 + Math.floor(this.seeds[offset + 6] * 2)]
          : d > 0.94
            ? treePalette[6]
            : treePalette[Math.floor(d * 3)];
      const galaxyColor =
        galaxyPalette[
          Math.floor(this.seeds[offset + 4] * galaxyPalette.length)
        ];
      this.treeColors.set([treeColor.r, treeColor.g, treeColor.b], index * 3);
      this.galaxyColors.set(
        [galaxyColor.r, galaxyColor.g, galaxyColor.b],
        index * 3,
      );
    }
  }

  private computePhotoTargets() {
    const count = this.photos.length;
    this.photoTreeTargets = this.photos.map((_, index) => {
      const t = count <= 1 ? 0.45 : index / Math.max(1, count - 1);
      const angle = index * 2.39996 + 0.5;
      const radius = 3.15 * Math.pow(1 - (0.12 + t * 0.7), 0.76);
      return new THREE.Vector3(
        Math.cos(angle) * radius,
        -3.45 + t * 6.9,
        Math.sin(angle) * radius,
      );
    });
    this.photoGalaxyTargets = this.photos.map((_, index) => {
      const angle = index * 2.39996;
      const radius = 3.7 + (index % 3) * 1.45;
      return new THREE.Vector3(
        Math.cos(angle) * radius,
        ((index % 5) - 2) * 1.35,
        Math.sin(angle) * 2.7,
      );
    });
  }

  setMode(mode: SceneMode) {
    this.mode = mode;
    this.dispersionTarget = mode === "tree" ? 0 : mode === "scatter" ? 0.5 : 1;
    if (mode === "tree") {
      this.cloudOffsetTarget.set(0, 0);
      this.cloudScaleTarget = 1;
    }
  }

  setCloudPointer(x: number | null, y: number | null) {
    if (x === null || y === null) return;
    this.cloudOffsetTarget.set(x * 3.2, y * 2.2);
  }

  setCloudScale(scale: number) {
    this.cloudScaleTarget = THREE.MathUtils.clamp(scale, 0.55, 1.6);
  }

  setTheme(theme: ThemeName) {
    this.theme = theme;
    this.scene.background = new THREE.Color(
      APP_CONFIG.themes[theme].background,
    );
    this.scene.fog = new THREE.FogExp2(
      APP_CONFIG.themes[theme].background,
      0.022,
    );
    this.computeParticleTargets();
  }

  setBrightness(value: number) {
    this.brightness = THREE.MathUtils.clamp(value, 0.5, 1.7);
  }

  setGlow(value: number) {
    this.bloomPass.strength = THREE.MathUtils.clamp(value, 0, 1.5) * 0.46;
  }

  setTwinkle(value: number) {
    this.twinkle = THREE.MathUtils.clamp(value, 0, 1.3);
  }

  setDispersion(value: number) {
    this.dispersionTarget = THREE.MathUtils.clamp(value, 0, 1);
    this.mode = value < 0.14 ? "tree" : value > 0.78 ? "galaxy" : "scatter";
  }

  setImmersive(immersive: boolean) {
    this.immersive = immersive;
    this.resize();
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
      sprite.scale.setScalar(0.55);
      this.photoGroup.add(sprite);
      return sprite;
    });
    this.computePhotoTargets();
    this.photoSprites.forEach((sprite, index) => {
      if (this.photoTreeTargets[index])
        sprite.position.copy(this.photoTreeTargets[index]);
    });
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
      dispersion: this.dispersion,
      cloudScale: this.cloudScale,
    };
  }

  triggerFireworks() {
    this.fireworks.trigger(this.root.position.x);
  }

  getFireworkState() {
    return this.fireworks.getState();
  }

  rotate(deltaX: number, deltaY: number) {
    this.root.rotation.y += deltaX * 0.005;
    this.root.rotation.x = THREE.MathUtils.clamp(
      this.root.rotation.x + deltaY * 0.002,
      -0.18,
      0.18,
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
    this.composer?.setSize(width, height);
    this.rootX = this.immersive ? 0 : width > 900 ? 2.7 : width > 640 ? 1.5 : 0;
    this.root.position.y =
      width <= 640 ? (this.immersive ? -0.85 : -1.65) : -0.05;
    this.baseRootScale = width <= 640 ? (this.immersive ? 0.78 : 0.56) : 1;
    this.root.scale.setScalar(this.baseRootScale);
  }

  setPerformanceScale(scale: number) {
    const ratio = Math.max(0.8, this.basePixelRatio * scale);
    this.renderer.setPixelRatio(ratio);
    this.composer.setPixelRatio(ratio);
    this.particleMaterial.uniforms.uPixelRatio.value = ratio;
    this.fireworks.setPixelRatio(ratio);
    this.resize();
  }

  update(delta: number, elapsed: number) {
    const blend = 1 - Math.exp(-delta * APP_CONFIG.scene.transitionSpeed);
    const dispersionBlend =
      1 - Math.exp(-delta * APP_CONFIG.scene.dispersionSmoothing);
    this.dispersion +=
      (this.dispersionTarget - this.dispersion) * dispersionBlend;
    const dispersion = smoothstep(0, 1, this.dispersion);
    this.cloudOffset.lerp(this.cloudOffsetTarget, dispersionBlend);
    this.cloudScale +=
      (this.cloudScaleTarget - this.cloudScale) * dispersionBlend;
    this.root.scale.setScalar(
      this.baseRootScale * THREE.MathUtils.lerp(1, this.cloudScale, dispersion),
    );

    for (let index = 0; index < this.positions.length; index++) {
      this.targets[index] = THREE.MathUtils.lerp(
        this.treeTargets[index],
        this.galaxyTargets[index],
        dispersion,
      );
      if (index % 3 === 0)
        this.targets[index] += this.cloudOffset.x * dispersion;
      else if (index % 3 === 1)
        this.targets[index] += this.cloudOffset.y * dispersion;
      this.targetColors[index] = THREE.MathUtils.lerp(
        this.treeColors[index],
        this.galaxyColors[index],
        dispersion,
      );
      this.positions[index] +=
        (this.targets[index] - this.positions[index]) * blend;
      this.colors[index] +=
        (this.targetColors[index] - this.colors[index]) * blend;
    }
    this.particleGeometry.attributes.position.needsUpdate = true;
    this.particleGeometry.attributes.color.needsUpdate = true;
    this.particleMaterial.uniforms.uTime.value = elapsed;
    this.particleMaterial.uniforms.uOpacity.value = this.brightness;
    this.particleMaterial.uniforms.uTwinkle.value = this.twinkle;
    this.realisticTree.setOpacity(1 - smoothstep(0.08, 0.66, dispersion));
    this.realisticTree.update(elapsed);

    this.root.position.x +=
      (this.rootX + this.cloudOffset.x * dispersion - this.root.position.x) *
      blend;
    this.root.position.z = -this.cloudOffset.y * dispersion * 0.25;
    if (this.autoRotate && performance.now() > this.resumeRotateAt)
      this.root.rotation.y +=
        delta * APP_CONFIG.scene.autoRotateSpeed * (1 - dispersion * 0.6);

    this.photoSprites.forEach((sprite, index) => {
      const treeTarget = this.photoTreeTargets[index];
      const galaxyTarget = this.photoGalaxyTargets[index];
      if (!treeTarget || !galaxyTarget) return;
      const target = treeTarget.clone().lerp(galaxyTarget, dispersion);
      target.x += this.cloudOffset.x * dispersion;
      target.y +=
        Math.sin(elapsed * 0.55 + index * 1.7) * 0.09 * dispersion +
        this.cloudOffset.y * dispersion;
      sprite.position.lerp(target, blend);
      const base = THREE.MathUtils.lerp(0.78, 1.18, dispersion);
      sprite.scale.setScalar(base * (1 + Math.sin(elapsed + index) * 0.025));
      sprite.material.opacity +=
        (THREE.MathUtils.lerp(0.72, 1, dispersion) - sprite.material.opacity) *
        blend;
    });

    const snowPositions = this.snow.geometry.attributes.position;
    for (let index = 0; index < snowPositions.count; index++) {
      let y = snowPositions.getY(index) - delta * (0.13 + (index % 7) * 0.018);
      if (y < -10) y = 10;
      snowPositions.setY(index, y);
    }
    snowPositions.needsUpdate = true;
    this.atmosphere.rotation.y = elapsed * 0.002;
    this.fireworks.update(elapsed);
    this.composer.render();
  }

  dispose() {
    this.disposed = true;
    this.photoGeneration += 1;
    this.particleGeometry.dispose();
    this.particleMaterial.dispose();
    this.realisticTree.dispose();
    this.fireworks.dispose();
    this.photoSprites.forEach((sprite) => {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    });
    for (const points of [this.snow, this.atmosphere]) {
      points.geometry.dispose();
      const material = points.material as THREE.PointsMaterial;
      material.map?.dispose();
      material.dispose();
    }
    this.environmentTexture.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
