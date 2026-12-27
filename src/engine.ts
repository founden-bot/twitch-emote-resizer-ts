/**
 * Pure TypeScript Twitch, Discord, YouTube, Kick, 7TV & CHZZK Emote & Sub-Badge Engine
 * (100% browser-side, zero uploads).
 *
 * Takes any character PNG/WebP/JPG (or a 12-expression Look-First Cast) and produces:
 * - Smart alpha-trimmed framing (close-up face for 28px chat readability, upper bust, or full silhouette)
 * - Optional edge flood-fill background removal for opaque JPEGs
 * - Crisp chat-visibility sticker outline (white, dark, gold, or none) via fast radial alpha dilation
 * - Multi-step progressive downsampling so 28x28 emotes and 18x18 sub badges stay razor-sharp
 * - Exact platform-compliant PNGs & organized ZIP bundle:
 *   * Twitch Emotes: 112x112, 56x56, 28x28 + 1000x1000 Auto-Resize
 *   * Twitch Sub / Bit Badges: 72x72, 36x36, 18x18
 *   * Discord Custom Emojis: 128x128 (<256 KB) + 320x320 Sticker
 *   * YouTube Channel Membership: 48x48
 *   * Kick / BTTV / 7TV / CHZZK: 112x112 & 128x128
 */

import { strToU8, zipSync } from "fflate";

export type EmoteFraming = "closeup" | "upper" | "full";
export type EmoteOutline = "white" | "dark" | "gold" | "none";
export type EmotePlatformPack = "all" | "twitch" | "badges" | "discord" | "youtube" | "chzzk";

export interface EmoteConfig {
  framing: EmoteFraming;
  outline: EmoteOutline;
  outlineWidth: number; // 0 to 16 px on a 512 px working canvas
  paddingPct: number; // 2 to 14 % margin
  platform: EmotePlatformPack;
  removeBg: boolean;
  shortcode: string;
}

export const DEFAULT_EMOTE_CONFIG: EmoteConfig = {
  framing: "closeup",
  outline: "white",
  outlineWidth: 10,
  paddingPct: 5,
  platform: "all",
  removeBg: false,
  shortcode: "emote",
};

export interface EmoteSizeSpec {
  id: string;
  folder: string;
  label: string;
  size: number;
  maxKb: number;
  packs: readonly EmotePlatformPack[];
}

export const EMOTE_SIZE_SPECS: readonly EmoteSizeSpec[] = [
  { id: "twitch-1000", folder: "twitch-auto-resize", label: "Twitch Auto-Resize (1000x1000)", size: 1000, maxKb: 1024, packs: ["all", "twitch"] },
  { id: "twitch-112", folder: "twitch-emotes", label: "Twitch Large (112x112)", size: 112, maxKb: 1024, packs: ["all", "twitch"] },
  { id: "twitch-56", folder: "twitch-emotes", label: "Twitch Medium (56x56)", size: 56, maxKb: 1024, packs: ["all", "twitch"] },
  { id: "twitch-28", folder: "twitch-emotes", label: "Twitch Chat (28x28)", size: 28, maxKb: 1024, packs: ["all", "twitch"] },
  { id: "badge-72", folder: "twitch-badges", label: "Twitch Badge Large (72x72)", size: 72, maxKb: 25, packs: ["all", "badges"] },
  { id: "badge-36", folder: "twitch-badges", label: "Twitch Badge Medium (36x36)", size: 36, maxKb: 25, packs: ["all", "badges"] },
  { id: "badge-18", folder: "twitch-badges", label: "Twitch Badge Chat (18x18)", size: 18, maxKb: 25, packs: ["all", "badges"] },
  { id: "discord-128", folder: "discord", label: "Discord Emoji (128x128)", size: 128, maxKb: 256, packs: ["all", "discord"] },
  { id: "discord-320", folder: "discord", label: "Discord Sticker (320x320)", size: 320, maxKb: 512, packs: ["all", "discord"] },
  { id: "youtube-48", folder: "youtube", label: "YouTube Membership (48x48)", size: 48, maxKb: 1024, packs: ["all", "youtube"] },
  { id: "chzzk-112", folder: "chzzk-kick-7tv", label: "CHZZK / Kick / 7TV / BTTV (112x112)", size: 112, maxKb: 1024, packs: ["all", "chzzk"] },
];

const OUTLINE_RGBA: Record<Exclude<EmoteOutline, "none">, [number, number, number]> = {
  white: [255, 255, 255],
  dark: [24, 24, 27],
  gold: [245, 197, 66],
};

/** Optional edge flood-fill background removal for opaque JPG/PNG uploads. */
function stripCornerBackground(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  if (!ctx) return src;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  let r0 = 0, g0 = 0, b0 = 0, count = 0;
  for (const idx of corners) {
    if (d[idx + 3] > 200) {
      r0 += d[idx];
      g0 += d[idx + 1];
      b0 += d[idx + 2];
      count++;
    }
  }
  if (count === 0) return out;
  r0 /= count;
  g0 /= count;
  b0 /= count;

  const visited = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    const i = p * 4;
    if (d[i + 3] < 20) {
      visited[p] = 1;
      stack.push(p);
      return;
    }
    const dist = Math.hypot(d[i] - r0, d[i + 1] - g0, d[i + 2] - b0);
    if (dist < 42) {
      visited[p] = 1;
      stack.push(p);
    }
  };

  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }

  while (stack.length > 0) {
    const p = stack.pop()!;
    d[p * 4 + 3] = 0;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(x - 1, y);
    if (x + 1 < w) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y + 1 < h) push(x, y + 1);
  }

  ctx.putImageData(img, 0, 0);
  return out;
}

/** Trim transparent borders, then apply face/upper/full framing crop. */
function trimAndFrame(src: HTMLCanvasElement, framing: EmoteFraming, removeBg: boolean): HTMLCanvasElement {
  const clean = removeBg ? stripCornerBackground(src) : src;
  const w = clean.width;
  const h = clean.height;
  const ctx = clean.getContext("2d");
  if (!ctx) return clean;
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return clean;

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;

  let cropH = bh;
  if (framing === "closeup" && bh > bw * 1.1) {
    cropH = Math.max(1, Math.round(Math.min(bh, bw * 1.05)));
  } else if (framing === "upper" && bh > bw * 1.4) {
    cropH = Math.max(1, Math.round(Math.min(bh, bw * 1.38)));
  }

  // Re-tighten horizontal bounds inside the cropped vertical slice so head stays perfectly centered
  let hMinX = maxX, hMaxX = minX;
  for (let y = minY; y < minY + cropH; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (data[(y * w + x) * 4 + 3] > 20) {
        if (x < hMinX) hMinX = x;
        if (x > hMaxX) hMaxX = x;
      }
    }
  }
  if (hMaxX < hMinX) {
    hMinX = minX;
    hMaxX = maxX;
  }

  const outW = hMaxX - hMinX + 1;
  const out = document.createElement("canvas");
  out.width = outW;
  out.height = cropH;
  const octx = out.getContext("2d");
  if (!octx) return clean;
  octx.drawImage(clean, hMinX, minY, outW, cropH, 0, 0, outW, cropH);
  return out;
}

/** Draw a smooth radial alpha-dilated sticker outline around the opaque artwork on a square working canvas. */
function renderMasterSquare(src: HTMLCanvasElement, cfg: EmoteConfig, workSize = 512): HTMLCanvasElement {
  const framed = trimAndFrame(src, cfg.framing, cfg.removeBg);
  const pad = Math.round((workSize * Math.max(2, Math.min(16, cfg.paddingPct))) / 100);
  const stroke = cfg.outline === "none" ? 0 : Math.round((cfg.outlineWidth * workSize) / 512);
  const inner = Math.max(16, workSize - 2 * (pad + stroke));

  const scale = Math.min(inner / framed.width, inner / framed.height);
  const dw = Math.max(1, Math.round(framed.width * scale));
  const dh = Math.max(1, Math.round(framed.height * scale));
  const ox = Math.round((workSize - dw) / 2);
  const oy = Math.round((workSize - dh) / 2);

  const out = document.createElement("canvas");
  out.width = workSize;
  out.height = workSize;
  const ctx = out.getContext("2d");
  if (!ctx) return out;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (stroke > 0 && cfg.outline !== "none") {
    const [r, g, b] = OUTLINE_RGBA[cfg.outline];
    // Create solid colored silhouette mask of the framed art
    const sil = document.createElement("canvas");
    sil.width = dw;
    sil.height = dh;
    const sctx = sil.getContext("2d");
    if (sctx) {
      sctx.drawImage(framed, 0, 0, dw, dh);
      sctx.globalCompositeOperation = "source-in";
      sctx.fillStyle = `rgb(${r},${g},${b})`;
      sctx.fillRect(0, 0, dw, dh);

      // Stamp silhouette around radial ring for smooth rounded sticker border
      const steps = Math.max(16, Math.min(36, stroke * 3));
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        ctx.drawImage(sil, ox + Math.cos(angle) * stroke, oy + Math.sin(angle) * stroke);
      }
      // Mid-ring fill for thick outlines
      if (stroke > 5) {
        const mid = stroke * 0.5;
        for (let i = 0; i < 12; i++) {
          const angle = (i / 12) * Math.PI * 2;
          ctx.drawImage(sil, ox + Math.cos(angle) * mid, oy + Math.sin(angle) * mid);
        }
      }
    }
  }

  ctx.drawImage(framed, ox, oy, dw, dh);
  return out;
}

/** Progressive halving downsample so 28x28 emotes and 18x18 badges stay sharp and anti-aliased. */
export function resizeSharp(master: HTMLCanvasElement, targetSize: number): HTMLCanvasElement {
  let cur = master;
  while (cur.width / 2 >= targetSize * 1.15) {
    const nextW = Math.max(targetSize, Math.round(cur.width / 2));
    const step = document.createElement("canvas");
    step.width = nextW;
    step.height = nextW;
    const sctx = step.getContext("2d");
    if (!sctx) break;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(cur, 0, 0, nextW, nextW);
    cur = step;
  }
  if (cur.width === targetSize) return cur;
  const final = document.createElement("canvas");
  final.width = targetSize;
  final.height = targetSize;
  const fctx = final.getContext("2d");
  if (!fctx) return final;
  fctx.imageSmoothingEnabled = true;
  fctx.imageSmoothingQuality = "high";
  fctx.drawImage(cur, 0, 0, targetSize, targetSize);
  return final;
}

export interface RenderedEmotePreview {
  master: HTMLCanvasElement;
  url112: string;
  url56: string;
  url28: string;
  url18: string;
}

export function renderEmotePreview(src: HTMLCanvasElement, cfg: EmoteConfig): RenderedEmotePreview {
  const master = renderMasterSquare(src, cfg, 512);
  return {
    master,
    url112: resizeSharp(master, 112).toDataURL("image/png"),
    url56: resizeSharp(master, 56).toDataURL("image/png"),
    url28: resizeSharp(master, 28).toDataURL("image/png"),
    url18: resizeSharp(master, 18).toDataURL("image/png"),
  };
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error("PNG encode failed"));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, "image/png");
  });
}

function safeSlug(raw: string): string {
  return (raw || "emote").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "emote";
}

export async function buildEmotePng(src: HTMLCanvasElement, cfg: EmoteConfig, size: number): Promise<Uint8Array> {
  const work = size > 512 ? 1000 : 512;
  const master = renderMasterSquare(src, cfg, work);
  return canvasToPngBytes(resizeSharp(master, size));
}

/** Build a complete, platform-organized ZIP for one emote or a full 12-expression cast. */
export async function buildEmoteZip(
  items: { name: string; canvas: HTMLCanvasElement }[],
  cfg: EmoteConfig,
): Promise<{ bytes: Uint8Array; fileCount: number }> {
  const specs = EMOTE_SIZE_SPECS.filter((s) => s.packs.includes(cfg.platform));
  const files: Record<string, Uint8Array> = {};
  const needs1000 = specs.some((s) => s.size > 512);
  let fileCount = 0;

  for (const item of items) {
    const slug = safeSlug(item.name);
    const master512 = renderMasterSquare(item.canvas, cfg, 512);
    const master1000 = needs1000 ? renderMasterSquare(item.canvas, cfg, 1000) : null;

    for (const spec of specs) {
      const base = spec.size > 512 && master1000 ? master1000 : master512;
      const resized = resizeSharp(base, spec.size);
      const png = await canvasToPngBytes(resized);
      const path = `${spec.folder}/${slug}-${spec.size}px.png`;
      files[path] = png;
      fileCount++;
    }
  }

  const readme = [
    "Almighty Emote & Sub-Badge Export Pack",
    "======================================",
    "",
    `Items included: ${items.map((i) => safeSlug(i.name)).join(", ")}`,
    `Total PNG files: ${fileCount}`,
    "",
    "Upload folders:",
    "- twitch-auto-resize/: 1000x1000 PNG for Twitch Auto-Resize upload",
    "- twitch-emotes/: 112x112, 56x56, and 28x28 PNGs for Twitch manual upload",
    "- twitch-badges/: 72x72, 36x36, and 18x18 PNGs for Twitch Subscriber & Bit Badges",
    "- discord/: 128x128 Custom Emoji (<256 KB) and 320x320 Sticker PNGs",
    "- youtube/: 48x48 YouTube Channel Membership Emoji & Badge PNGs",
    "- chzzk-kick-7tv/: 112x112 PNGs for CHZZK, Kick, 7TV, and BetterTTV",
    "",
    "Made with https://almighty.you/image-to-twitch-emote",
  ].join("\n");

  files["README.txt"] = strToU8(readme);
  return { bytes: zipSync(files, { level: 6 }), fileCount };
}
