import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  createFireworkGeometry,
  FireworksEffect,
} from "../src/scene/FireworksEffect";

const palette = ["#fff3cf", "#ffc875", "#fff9e9"].map(
  (color) => new THREE.Color(color),
);

describe("firework particle geometry", () => {
  it("creates layered trails with finite lifetimes and GPU animation data", () => {
    const geometry = createFireworkGeometry(false, 42, palette);
    const count = geometry.getAttribute("position").count;
    const clocks = geometry.getAttribute("aClock");
    const styles = geometry.getAttribute("aStyle");
    expect(count).toBeGreaterThan(1000);
    expect(geometry.getAttribute("aVelocity").count).toBe(count);
    expect(styles.count).toBe(count);
    for (let index = 0; index < count; index++) {
      expect(clocks.getX(index)).toBeGreaterThanOrEqual(0);
      expect(clocks.getY(index)).toBeGreaterThan(0);
      expect(Number.isFinite(styles.getX(index))).toBe(true);
    }
    geometry.dispose();
  });

  it("uses a lighter particle budget on mobile", () => {
    const desktop = createFireworkGeometry(false, 42, palette);
    const mobile = createFireworkGeometry(true, 42, palette);
    expect(mobile.getAttribute("position").count).toBeLessThan(
      desktop.getAttribute("position").count / 2,
    );
    desktop.dispose();
    mobile.dispose();
  });

  it("starts every shell at its trigger time instead of the page age", () => {
    const scene = new THREE.Scene();
    const fireworks = new FireworksEffect(scene, true, 1);
    const now = vi.spyOn(performance, "now").mockReturnValue(120_000);
    try {
      fireworks.trigger(0);
      fireworks.update(120.5);
      const shells = scene.children.filter(
        (
          child,
        ): child is THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> =>
          child instanceof THREE.Points,
      );
      expect(shells).toHaveLength(3);
      expect(shells[0].material.uniforms.uTime.value).toBe(120.5);
      expect(shells[0].material.uniforms.uStart.value).toBe(120);
      expect(shells[0].material.vertexShader).toContain(
        "uTime - uStart - aClock.x",
      );
    } finally {
      fireworks.dispose();
      now.mockRestore();
    }
    expect(scene.children).toHaveLength(0);
  });
});
