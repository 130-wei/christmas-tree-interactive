import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createFireworkGeometry } from "../src/scene/FireworksEffect";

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
});
