import * as THREE from "three";
import type { PhotoItem } from "../types";

function canvasTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "rgba(255,255,255,1)");
  glow.addColorStop(0.15, "rgba(255,255,255,.95)");
  glow.addColorStop(0.45, "rgba(255,255,255,.3)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, 64, 64);
  return canvasTexture(canvas);
}

const placeholderPhotos = [
  ["winter-forest", "冬日初晴"],
  ["christmas-lights", "为你亮的灯"],
  ["holiday-ornaments", "节日的颜色"],
  ["warm-gifts", "想送给你的礼物"],
  ["winter-cabin", "想去的地方"],
  ["city-night", "一起走过的夜"],
  ["winter-forest", "下一场雪，也一起"],
] as const;

export function createPlaceholderPhotos(): PhotoItem[] {
  return placeholderPhotos.map(([file, title], index) => ({
    id: `memory-${index + 1}`,
    url: `${import.meta.env.BASE_URL}photos/${file}.jpg`,
    title,
    isPlaceholder: true,
  }));
}

export async function createOrbTexture(photo: PhotoItem) {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error(`Unable to load ${photo.title}`));
    element.src = photo.url;
  });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 384;
  const context = canvas.getContext("2d")!;
  const glow = context.createRadialGradient(192, 192, 114, 192, 192, 190);
  glow.addColorStop(0, "rgba(247,220,150,.22)");
  glow.addColorStop(0.72, "rgba(247,220,150,.12)");
  glow.addColorStop(1, "rgba(247,220,150,0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, 384, 384);
  context.save();
  context.beginPath();
  context.arc(192, 192, 147, 0, Math.PI * 2);
  context.clip();
  const scale = Math.max(294 / image.width, 294 / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.drawImage(image, 192 - width / 2, 192 - height / 2, width, height);
  context.restore();
  context.strokeStyle = "#c8a96a";
  context.lineWidth = 4;
  context.beginPath();
  context.arc(192, 192, 153, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = "rgba(255,244,202,.48)";
  context.lineWidth = 1;
  context.beginPath();
  context.arc(192, 192, 162, 0, Math.PI * 2);
  context.stroke();
  return canvasTexture(canvas);
}
