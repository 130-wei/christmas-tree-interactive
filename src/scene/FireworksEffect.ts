import * as THREE from "three";

interface FireworkShell {
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  light: THREE.PointLight;
  startedAt: number;
  endsAt: number;
  particleCount: number;
}

interface FireworkVolley {
  shells: FireworkShell[];
}

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createFireworkGeometry(
  mobile: boolean,
  seed: number,
  palette: readonly THREE.Color[],
) {
  const random = seededRandom(seed);
  const positions: number[] = [];
  const velocities: number[] = [];
  const clocks: number[] = [];
  const styles: number[] = [];
  const colors: number[] = [];
  const range = (min: number, max: number) => min + (max - min) * random();
  const jitter = () => random() + random() - 1;

  function emit(
    velocity: THREE.Vector3,
    birth: number,
    life: number,
    drag: number,
    gravity: number,
    size: number,
    kind: number,
    color: THREE.Color,
    curl: number,
  ) {
    positions.push(jitter() * 0.015, jitter() * 0.015, jitter() * 0.015);
    velocities.push(velocity.x, velocity.y, velocity.z);
    clocks.push(birth, life, drag, gravity);
    styles.push(size, random(), kind, curl);
    colors.push(color.r, color.g, color.b);
  }

  const arms = mobile ? 28 : 42;
  const trailSteps = mobile ? 12 : 18;
  const rotation = random() * Math.PI * 2;
  for (let arm = 0; arm < arms; arm++) {
    const angle = rotation + ((arm + range(-0.24, 0.24)) / arms) * Math.PI * 2;
    const depth = range(-0.82, 0.82);
    const projection = Math.sqrt(1 - depth * depth);
    const direction = new THREE.Vector3(
      Math.cos(angle) * projection,
      Math.sin(angle) * projection - 0.1,
      depth * 0.72,
    ).normalize();
    const speed = range(2.5, 4.15);
    const curl = range(-0.075, 0.075);
    const drag = range(1.22, 1.58);
    const gravity = range(0.18, 0.34);
    const body = palette[arm % palette.length];
    const accent = palette[(arm + 1) % palette.length];
    for (let step = 0; step < trailSteps; step++) {
      const progress = step / (trailSteps - 1);
      emit(
        direction.clone().multiplyScalar(speed * (1 - progress * 0.045)),
        0.025 + progress * range(0.32, 0.54) + random() * 0.025,
        range(2.25, 3.85) - progress * 0.18,
        drag,
        gravity,
        step === 0 ? range(12, 17) : range(3.8, 8.6),
        step === 0 ? 3 : step % 7 === 2 ? 1 : 0,
        step % 6 === 0 ? accent : body,
        curl,
      );
    }

    if (!mobile && arm % 3 === 0) {
      for (let branch = 0; branch < 3; branch++) {
        const branchDirection = direction
          .clone()
          .applyAxisAngle(new THREE.Vector3(0, 0, 1), range(-0.2, 0.2))
          .multiplyScalar(speed * range(0.68, 0.9));
        for (let grain = 0; grain < 5; grain++) {
          emit(
            branchDirection,
            range(0.22, 0.62) + grain * 0.035,
            range(1.4, 2.8),
            drag,
            gravity * 1.15,
            range(2.2, 4.8),
            grain === 2 ? 1 : 0,
            body,
            curl * 1.3,
          );
        }
      }
    }
  }

  const innerArms = mobile ? 12 : 18;
  for (let arm = 0; arm < innerArms; arm++) {
    const angle = rotation + (arm / innerArms) * Math.PI * 2;
    const direction = new THREE.Vector3(
      Math.cos(angle),
      Math.sin(angle) - 0.12,
      range(-0.35, 0.35),
    ).normalize();
    for (let step = 0; step < (mobile ? 6 : 9); step++) {
      emit(
        direction.clone().multiplyScalar(range(1.1, 1.75)),
        range(0.18, 0.4) + step * 0.035,
        range(1.35, 2.35),
        1.5,
        0.16,
        range(3.2, 7.2),
        step === 0 ? 3 : 0,
        palette[(arm + 1) % palette.length],
        range(-0.04, 0.04),
      );
    }
  }

  for (let index = 0; index < (mobile ? 36 : 64); index++) {
    const direction = new THREE.Vector3(
      jitter(),
      jitter(),
      jitter(),
    ).normalize();
    emit(
      direction.multiplyScalar(range(0.35, 1.5)),
      range(0, 0.2),
      range(0.65, 1.65),
      1.8,
      0.1,
      range(5, 12),
      index % 9 === 0 ? 1 : 0,
      palette[index % palette.length],
      0,
    );
  }
  for (const [size, life] of [
    [72, 0.42],
    [128, 0.68],
    [34, 0.3],
  ]) {
    emit(new THREE.Vector3(), 0, life, 1, 0, size, 2, palette[0], 0);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute(
    "aVelocity",
    new THREE.Float32BufferAttribute(velocities, 3),
  );
  geometry.setAttribute("aClock", new THREE.Float32BufferAttribute(clocks, 4));
  geometry.setAttribute("aStyle", new THREE.Float32BufferAttribute(styles, 4));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function createShellMaterial(pixelRatio: number, startedAt: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: startedAt },
      uStart: { value: startedAt },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: `
      attribute vec3 aVelocity;
      attribute vec4 aClock;
      attribute vec4 aStyle;
      uniform float uTime;
      uniform float uStart;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      void main() {
        float age = uTime - uStart - aClock.x;
        float life = aClock.y;
        vColor = color;
        vKind = aStyle.z;
        vAlpha = 0.0;
        gl_PointSize = 0.0;
        if (age < 0.0 || age >= life) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float damp = exp(-aClock.z * age);
        float flight = (1.0 - damp) / aClock.z;
        vec3 curve = vec3(-aVelocity.y, aVelocity.x, aVelocity.z * 0.2)
          * aStyle.w * flight * flight;
        vec3 gravity = vec3(0.0, -aClock.w * age * age, 0.0);
        vec3 wobble = vec3(
          sin(aStyle.y * 19.0 + age * 2.1),
          cos(aStyle.y * 17.0 + age * 1.7),
          0.0
        ) * 0.018 * age;
        vec3 transformed = position + aVelocity * flight + curve + gravity + wobble;
        float progress = age / life;
        float fadeIn = smoothstep(0.0, 0.045, age);
        float fadeOut = 1.0 - smoothstep(0.5, 1.0, progress);
        float shimmer = 0.78 + 0.22 * sin(aStyle.y * 149.0 + age * 5.2);
        vAlpha = fadeIn * fadeOut * shimmer;
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        float shrink = 1.0 - 0.24 * smoothstep(0.58, 1.0, progress);
        gl_PointSize = min(150.0, aStyle.x * uPixelRatio * shrink * (18.0 / -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      void main() {
        if (vAlpha <= 0.001) discard;
        vec2 point = gl_PointCoord * 2.0 - 1.0;
        float radius = length(point);
        if (radius > 1.0) discard;
        float grain = exp(-9.0 * radius * radius);
        float core = exp(-52.0 * radius * radius);
        float rays = pow(max(0.0, 1.0 - abs(point.x) * 8.0), 5.0)
          + pow(max(0.0, 1.0 - abs(point.y) * 8.0), 5.0);
        rays *= exp(-3.0 * radius * radius);
        float shape = grain * 0.72 + core * 0.85;
        if (vKind > 0.5 && vKind < 1.5) shape = grain * 0.28 + core + rays * 0.65;
        if (vKind > 1.5 && vKind < 2.5) shape = exp(-3.2 * radius * radius) * 0.32;
        if (vKind > 2.5) shape = grain + core * 1.25 + rays * 0.2;
        vec3 color = vColor + vec3(1.0, 0.97, 0.9) * core * 0.75;
        gl_FragColor = vec4(color, shape * vAlpha);
      }
    `,
  });
}

export class FireworksEffect {
  private volleys: FireworkVolley[] = [];
  private sequence = 0;
  private lastTriggeredAt = 0;

  constructor(
    private parent: THREE.Scene,
    private mobile: boolean,
    private pixelRatio: number,
  ) {}

  trigger(originX: number) {
    const now = performance.now() / 1000;
    this.lastTriggeredAt = now;
    this.sequence += 1;
    const spread = this.mobile ? 2.05 : 3.75;
    const top = this.mobile ? 4.1 : 4.55;
    const scale = this.mobile ? 0.74 : 1;
    const recipes = [
      {
        x: originX,
        y: top,
        z: 1.2,
        delay: 0,
        scale,
        colors: ["#fff3cf", "#ffc875", "#fff9e9"],
      },
      {
        x: originX - spread,
        y: top - 0.85,
        z: 0.8,
        delay: 0.28,
        scale: scale * 0.78,
        colors: ["#ffd2df", "#ff91b6", "#fff0d6"],
      },
      {
        x: originX + spread,
        y: top - 0.65,
        z: 1,
        delay: 0.56,
        scale: scale * 0.84,
        colors: ["#d9efff", "#8fc8ff", "#fff7db"],
      },
    ];
    const shells = recipes.map((recipe, index) => {
      const startedAt = now + recipe.delay;
      const geometry = createFireworkGeometry(
        this.mobile,
        7919 + this.sequence * 101 + index * 17,
        recipe.colors.map((color) => new THREE.Color(color)),
      );
      geometry.scale(recipe.scale, recipe.scale, recipe.scale);
      // Trajectories are generated in the shader, so scale their velocities too.
      const velocities = geometry.getAttribute("aVelocity");
      for (let vertex = 0; vertex < velocities.count; vertex++) {
        velocities.setXYZ(
          vertex,
          velocities.getX(vertex) * recipe.scale,
          velocities.getY(vertex) * recipe.scale,
          velocities.getZ(vertex) * recipe.scale,
        );
      }
      const material = createShellMaterial(this.pixelRatio, startedAt);
      const points = new THREE.Points(geometry, material);
      points.position.set(recipe.x, recipe.y, recipe.z);
      points.frustumCulled = false;
      const light = new THREE.PointLight(recipe.colors[0], 0, 13, 2);
      light.position.copy(points.position);
      this.parent.add(points, light);
      return {
        points,
        light,
        startedAt,
        endsAt: startedAt + 4.7,
        particleCount: geometry.getAttribute("position").count,
      };
    });
    this.volleys.push({ shells });
    while (this.volleys.length > 2) {
      const oldest = this.volleys.shift();
      oldest?.shells.forEach((shell) => this.removeShell(shell));
    }
  }

  update(elapsed: number) {
    for (const volley of this.volleys) {
      for (const shell of volley.shells) {
        shell.points.material.uniforms.uTime.value = elapsed;
        const age = elapsed - shell.startedAt;
        shell.light.intensity =
          age >= 0 && age < 1.25 ? 9 * Math.exp(-age * 3.8) : 0;
      }
    }
    const active = this.volleys
      .map((volley) => ({
        shells: volley.shells.filter((shell) => {
          if (elapsed < shell.endsAt) return true;
          this.removeShell(shell);
          return false;
        }),
      }))
      .filter((volley) => volley.shells.length > 0);
    this.volleys = active;
  }

  setPixelRatio(pixelRatio: number) {
    this.pixelRatio = pixelRatio;
    for (const volley of this.volleys)
      for (const shell of volley.shells)
        shell.points.material.uniforms.uPixelRatio.value = pixelRatio;
  }

  getState() {
    const shells = this.volleys.flatMap((volley) => volley.shells);
    return {
      activeShells: shells.length,
      activeParticles: shells.reduce(
        (sum, shell) => sum + shell.particleCount,
        0,
      ),
      volleys: this.volleys.length,
      lastTriggeredAt: this.lastTriggeredAt,
    };
  }

  private removeShell(shell: FireworkShell) {
    this.parent.remove(shell.points, shell.light);
    shell.points.geometry.dispose();
    shell.points.material.dispose();
    shell.light.dispose();
  }

  dispose() {
    for (const volley of this.volleys)
      for (const shell of volley.shells) this.removeShell(shell);
    this.volleys = [];
  }
}
