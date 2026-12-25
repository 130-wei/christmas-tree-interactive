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

export function createStarTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  context.translate(64, 64);
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, 58);
  glow.addColorStop(0, "rgba(255,248,205,1)");
  glow.addColorStop(0.18, "rgba(255,224,142,.85)");
  glow.addColorStop(1, "rgba(255,210,110,0)");
  context.fillStyle = glow;
  context.fillRect(-64, -64, 128, 128);
  context.fillStyle = "#fff9db";
  context.beginPath();
  for (let i = 0; i < 8; i++) {
    const radius = i % 2 === 0 ? 48 : 5;
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  context.closePath();
  context.fill();
  return canvasTexture(canvas);
}

const placeholderThemes = [
  {
    title: "初雪的心愿",
    sky: "#b7cbd0",
    ground: "#eef1e9",
    accent: "#9f3d37",
    kind: "snow",
  },
  {
    title: "一起看的晚霞",
    sky: "#d9a58f",
    ground: "#774f58",
    accent: "#f2d39b",
    kind: "sunset",
  },
  {
    title: "冬日小小旅行",
    sky: "#8ca8b2",
    ground: "#314e54",
    accent: "#e7c885",
    kind: "mountain",
  },
  {
    title: "城市里的星光",
    sky: "#263d48",
    ground: "#13282d",
    accent: "#e8c675",
    kind: "city",
  },
  {
    title: "下次一起去看海",
    sky: "#acc7c4",
    ground: "#538e92",
    accent: "#f1dfb0",
    kind: "sea",
  },
  {
    title: "平凡日子里的花",
    sky: "#e2c6b7",
    ground: "#778b6b",
    accent: "#a13f47",
    kind: "garden",
  },
  {
    title: "留住这一刻",
    sky: "#b8adbe",
    ground: "#5c5b70",
    accent: "#f0d19c",
    kind: "sunset",
  },
  {
    title: "我们的冬天",
    sky: "#bacbc4",
    ground: "#e8e7dc",
    accent: "#a4463f",
    kind: "snow",
  },
] as const;

function drawPlaceholder(
  theme: (typeof placeholderThemes)[number],
  index: number,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 540;
  const context = canvas.getContext("2d")!;
  context.fillStyle = theme.sky;
  context.fillRect(0, 0, 720, 540);
  context.fillStyle = "rgba(255,244,205,.8)";
  context.beginPath();
  context.arc(
    theme.kind === "city" ? 560 : 520,
    theme.kind === "city" ? 95 : 120,
    theme.kind === "city" ? 24 : 52,
    0,
    Math.PI * 2,
  );
  context.fill();

  if (["mountain", "snow", "sunset"].includes(theme.kind)) {
    context.fillStyle = theme.ground;
    context.beginPath();
    context.moveTo(0, 390);
    context.lineTo(170, 175);
    context.lineTo(290, 330);
    context.lineTo(430, 145);
    context.lineTo(650, 370);
    context.lineTo(720, 300);
    context.lineTo(720, 540);
    context.lineTo(0, 540);
    context.fill();
    context.fillStyle = "rgba(255,255,255,.72)";
    context.beginPath();
    context.moveTo(120, 240);
    context.lineTo(170, 175);
    context.lineTo(215, 230);
    context.lineTo(175, 215);
    context.lineTo(155, 240);
    context.moveTo(365, 220);
    context.lineTo(430, 145);
    context.lineTo(490, 215);
    context.lineTo(437, 190);
    context.lineTo(410, 224);
    context.fill();
  } else if (theme.kind === "city") {
    context.fillStyle = theme.ground;
    for (let x = 0; x < 720; x += 65) {
      const height = 120 + ((x * 7 + index * 31) % 180);
      context.fillRect(x, 420 - height, 55, height + 120);
      context.fillStyle = theme.accent;
      for (let y = 440 - height; y < 390; y += 32)
        context.fillRect(x + 12, y, 6, 9);
      context.fillStyle = theme.ground;
    }
  } else {
    context.fillStyle = theme.ground;
    context.fillRect(0, 345, 720, 195);
    context.strokeStyle = "rgba(255,255,255,.35)";
    context.lineWidth = 3;
    for (let y = 375; y < 510; y += 30) {
      context.beginPath();
      context.moveTo(0, y);
      context.bezierCurveTo(180, y - 18, 360, y + 18, 720, y - 5);
      context.stroke();
    }
  }

  if (theme.kind === "snow") {
    context.fillStyle = "rgba(255,255,255,.85)";
    for (let i = 0; i < 55; i++) {
      const x = (i * 97 + index * 23) % 720;
      const y = (i * 61 + index * 41) % 400;
      context.beginPath();
      context.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
      context.fill();
    }
  }

  context.fillStyle = "rgba(12,26,20,.68)";
  context.fillRect(0, 445, 720, 95);
  context.fillStyle = "#fff6df";
  context.font = '500 30px "Noto Serif SC", "Songti SC", serif';
  context.fillText(theme.title, 36, 494);
  context.fillStyle = theme.accent;
  context.fillRect(36, 510, 54, 3);
  return canvas.toDataURL("image/jpeg", 0.9);
}

export function createPlaceholderPhotos(): PhotoItem[] {
  return placeholderThemes.map((theme, index) => ({
    id: `memory-${index + 1}`,
    url: drawPlaceholder(theme, index),
    title: theme.title,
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
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const glow = context.createRadialGradient(128, 128, 76, 128, 128, 126);
  glow.addColorStop(0, "rgba(247,220,150,.3)");
  glow.addColorStop(0.72, "rgba(247,220,150,.15)");
  glow.addColorStop(1, "rgba(247,220,150,0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, 256, 256);
  context.save();
  context.beginPath();
  context.arc(128, 128, 94, 0, Math.PI * 2);
  context.clip();
  const scale = Math.max(188 / image.width, 188 / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.drawImage(image, 128 - width / 2, 128 - height / 2, width, height);
  context.restore();
  context.strokeStyle = "#f5d992";
  context.lineWidth = 5;
  context.beginPath();
  context.arc(128, 128, 98, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = "rgba(255,244,202,.7)";
  context.lineWidth = 1;
  context.beginPath();
  context.arc(128, 128, 106, 0, Math.PI * 2);
  context.stroke();
  return canvasTexture(canvas);
}
