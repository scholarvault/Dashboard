/**
 * The certificate drawn as an image (A4 portrait), front and back, for the
 * Holo Card and for anywhere a picture of it is needed. Cream and ink, Inter,
 * one amber seal. The back carries the QR and the link that checks it.
 */
import { encodeQr } from "@/components/hairline/live-qr-encode";
import type { Credential } from "@/app/public/records";
import { credentialUrl } from "@/app/public/records";

const W = 1240;
const H = 1754;
const PAPER = "#fbf8f1";
const INK = "#1d1b17";
const MUTED = "#76706a";
const RULE = "#d9d2c5";
const AMBER = "#b7791f";
const FONT = '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif';

function lines(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function frame(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(56, 56, W - 112, H - 112);
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(76, 76, W - 152, H - 152);
}

function text(ctx: CanvasRenderingContext2D, s: string, y: number, { size, weight = 400, color = INK, spacing = 0 }: { size: number; weight?: number; color?: string; spacing?: number }) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${spacing}px`;
  ctx.fillText(s, W / 2, y);
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
}

async function ready() {
  try {
    await Promise.all([document.fonts.load(`600 40px ${FONT}`), document.fonts.load(`400 40px ${FONT}`)]);
  } catch {
    /* system font it is */
  }
}

export async function certificateFront(c: Credential): Promise<string> {
  await ready();
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d")!;
  frame(ctx);

  text(ctx, c.edition.series.toUpperCase(), 250, { size: 24, weight: 500, color: MUTED, spacing: 5 });
  ctx.fillStyle = RULE;
  ctx.fillRect(W / 2 - 60, 300, 120, 2);
  text(ctx, c.kind.toUpperCase(), 420, { size: 44, weight: 600, spacing: 4 });
  text(ctx, "Awarded to", 600, { size: 30, color: MUTED });

  ctx.font = `600 92px ${FONT}`;
  const name = lines(ctx, c.recipient, W - 300);
  name.forEach((l, i) => text(ctx, l, 730 + i * 104, { size: 92, weight: 600 }));
  let y = 730 + (name.length - 1) * 104 + 110;

  ctx.font = `400 36px ${FONT}`;
  for (const l of lines(ctx, c.for, W - 340)) {
    text(ctx, l, y, { size: 36, color: "#3b3732" });
    y += 54;
  }

  text(ctx, `${c.edition.name} · ${c.edition.dates} · ${c.edition.mode}`, 1180, { size: 30, color: MUTED });

  // The seal: one amber ring, the only colour on the page.
  const cx = W / 2;
  const cy = 1380;
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, "VERIFIED", cy + 9, { size: 24, weight: 600, color: AMBER, spacing: 4 });

  ctx.font = `500 26px ${FONT}`;
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(c.number, 130, 1590);
  ctx.textAlign = "right";
  ctx.fillStyle = MUTED;
  ctx.fillText(`Issued ${new Date(c.issuedAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}`, W - 130, 1590);
  text(ctx, "Sample certificate from the ScholarVault preview. Not valid.", 1650, { size: 20, color: MUTED });
  return canvas.toDataURL("image/png");
}

export async function certificateBack(c: Credential): Promise<string> {
  await ready();
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d")!;
  frame(ctx);
  const url = `${location.origin}${credentialUrl(c.number)}`;
  text(ctx, "CHECK THIS CERTIFICATE", 300, { size: 34, weight: 600, spacing: 4 });
  text(ctx, "Scan the code, or open the link. It shows whether it's", 380, { size: 30, color: MUTED });
  text(ctx, "valid, replaced or revoked, right now.", 424, { size: 30, color: MUTED });

  const qr = encodeQr(url, "M");
  if (qr) {
    const size = 620;
    const cell = size / (qr.size + 8);
    const x0 = (W - size) / 2;
    const y0 = 520;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x0, y0, size, size);
    ctx.fillStyle = INK;
    for (let r = 0; r < qr.size; r++)
      for (let col = 0; col < qr.size; col++) if (qr.modules[r * qr.size + col]) ctx.fillRect(x0 + (col + 4) * cell, y0 + (r + 4) * cell, Math.ceil(cell), Math.ceil(cell));
  }
  text(ctx, c.number, 1260, { size: 40, weight: 600 });
  ctx.font = `400 26px ${FONT}`;
  lines(ctx, url, W - 260).forEach((l, i) => text(ctx, l, 1320 + i * 36, { size: 26, color: MUTED }));
  text(ctx, `Issued by ${c.edition.organizer}, kept by ScholarVault`, 1520, { size: 26, color: MUTED });
  return canvas.toDataURL("image/png");
}

/** A square image for Instagram and similar: the certificate on cream, its number under it. */
export async function certificatePost(c: Credential): Promise<Blob> {
  const front = await certificateFront(c);
  const img = new Image();
  img.src = front;
  await img.decode();
  const S = 1080;
  const canvas = Object.assign(document.createElement("canvas"), { width: S, height: S });
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#efe9dc";
  ctx.fillRect(0, 0, S, S);
  const h = 900;
  const w = (h * W) / H;
  const x = (S - w) / 2;
  const y = 60;
  ctx.shadowColor = "rgba(40,30,10,0.25)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  ctx.drawImage(img, x, y, w, h);
  ctx.shadowColor = "transparent";
  ctx.font = `500 24px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.textAlign = "center";
  ctx.fillText(`Check it: ${location.host}${credentialUrl(c.number)}`, S / 2, 1030);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/png"));
}
