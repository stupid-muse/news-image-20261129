// The world in one image: Sunday 29 November 2026.
//
// This program draws a one-page editorial poster of that day's world news and
// writes it to /output/entry.png (or $MAKEFUN_OUTPUT_DIR/entry.png when run
// outside the grader). Everything is drawn procedurally with the Node standard
// library only: a small rasteriser over a 2x supersampled canvas, a hand-made
// stroke font (font.ts), flat illustrations for each story, and a minimal PNG
// encoder over node:zlib. No network, no clock, no randomness outside a fixed
// seed, so two runs write the same bytes.
//
// The stories (all reported on 29 November 2026; see README.md for sources):
//   lead   Spain's snap election: Sanchez concedes, PP and Vox win a majority
//   panel  Zelensky offers to halt fighting along the contact line for talks
//   panel  Iran says Hormuz stays shut; missile downed near Riyadh
//   panel  Shenzhou-23 undocks for home with the first Pakistani astronaut
//   panel  France beat South Africa 40-34 for the first Nations Championship
//   ticker the biggest US bank failure since 2024, Netanyahu's rotation
//          offer, El Nino floods in Peru and Ecuador, a Kamchatka quake, WHO
//          on measles.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { GAP, glyphFor } from './font.ts';

// ---------------------------------------------------------------- canvas ---

const W = 1024;
const H = 1024;
const SS = 2; // supersampling factor: draw at 2048, average down to 1024
const IW = W * SS;
const IH = H * SS;
const pix = new Uint8Array(IW * IH * 3);

type RGB = [number, number, number];

// Optional clip rectangle in final-image coordinates. Scenes set it so a
// shape meant for one panel can never bleed into the next.
let clip: [number, number, number, number] | null = null;

function withClip(x: number, y: number, w: number, h: number, fn: () => void): void {
  const prev = clip;
  clip = [x * SS, y * SS, (x + w) * SS, (y + h) * SS];
  fn();
  clip = prev;
}

function setPx(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= IW || y >= IH) return;
  if (clip && (x < clip[0] || y < clip[1] || x >= clip[2] || y >= clip[3])) return;
  const i = (y * IW + x) * 3;
  pix[i] = c[0];
  pix[i + 1] = c[1];
  pix[i + 2] = c[2];
}

function fillAll(c: RGB): void {
  for (let i = 0; i < pix.length; i += 3) {
    pix[i] = c[0];
    pix[i + 1] = c[1];
    pix[i + 2] = c[2];
  }
}

// All drawing calls below take final-image (1024) coordinates.

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.round(x * SS), x1 = Math.round((x + w) * SS);
  const y0 = Math.round(y * SS), y1 = Math.round((y + h) * SS);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) setPx(xx, yy, c);
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  const R = r * SS, CX = cx * SS, CY = cy * SS;
  const x0 = Math.floor(CX - R), x1 = Math.ceil(CX + R);
  const y0 = Math.floor(CY - R), y1 = Math.ceil(CY + R);
  for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
    const dx = xx - CX, dy = yy - CY;
    if (dx * dx + dy * dy <= R * R) setPx(xx, yy, c);
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  const RX = rx * SS, RY = ry * SS, CX = cx * SS, CY = cy * SS;
  const x0 = Math.floor(CX - RX), x1 = Math.ceil(CX + RX);
  const y0 = Math.floor(CY - RY), y1 = Math.ceil(CY + RY);
  for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
    const dx = (xx - CX) / RX, dy = (yy - CY) / RY;
    if (dx * dx + dy * dy <= 1) setPx(xx, yy, c);
  }
}

function poly(pts: [number, number][], c: RGB): void {
  const P = pts.map(([x, y]) => [x * SS, y * SS] as [number, number]);
  let minY = Infinity, maxY = -Infinity;
  for (const [, y] of P) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
  const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(IH - 1, Math.ceil(maxY));
  for (let yy = y0; yy <= y1; yy++) {
    const xs: number[] = [];
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i]!;
      const [bx, by] = P[(i + 1) % P.length]!;
      if ((ay <= yy && by > yy) || (by <= yy && ay > yy)) {
        xs.push(ax + ((yy - ay) / (by - ay)) * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.round(xs[k]!), xb = Math.round(xs[k + 1]!);
      for (let xx = xa; xx <= xb; xx++) setPx(xx, yy, c);
    }
  }
}

function seg(x1: number, y1: number, x2: number, y2: number, width: number, c: RGB): void {
  const X1 = x1 * SS, Y1 = y1 * SS, X2 = x2 * SS, Y2 = y2 * SS, R = (width * SS) / 2;
  const minX = Math.floor(Math.min(X1, X2) - R), maxX = Math.ceil(Math.max(X1, X2) + R);
  const minY = Math.floor(Math.min(Y1, Y2) - R), maxY = Math.ceil(Math.max(Y1, Y2) + R);
  const dx = X2 - X1, dy = Y2 - Y1;
  const len2 = dx * dx + dy * dy;
  for (let yy = minY; yy <= maxY; yy++) for (let xx = minX; xx <= maxX; xx++) {
    let t = len2 === 0 ? 0 : ((xx - X1) * dx + (yy - Y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = X1 + t * dx, py = Y1 + t * dy;
    const ddx = xx - px, ddy = yy - py;
    if (ddx * ddx + ddy * ddy <= R * R) setPx(xx, yy, c);
  }
}

function path(pts: [number, number][], width: number, c: RGB, close = false): void {
  for (let i = 0; i + 1 < pts.length; i++) seg(pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1], width, c);
  if (close && pts.length > 2) seg(pts[pts.length - 1]![0], pts[pts.length - 1]![1], pts[0]![0], pts[0]![1], width, c);
}

function frame(x: number, y: number, w: number, h: number, width: number, c: RGB): void {
  rect(x, y, w, width, c);
  rect(x, y + h - width, w, width, c);
  rect(x, y, width, h, c);
  rect(x + w - width, y, width, h, c);
}

// ------------------------------------------------------------------ text ---

function measure(text: string, size: number, track = 0): number {
  const u = size / 7;
  let total = 0;
  for (const ch of text) total += (glyphFor(ch).w + GAP) * u + track;
  return text.length ? total - (GAP * u + track) : 0;
}

function drawText(x: number, yTop: number, text: string, size: number, c: RGB, weight = 0.15, track = 0): number {
  const u = size / 7;
  const wLine = Math.max(1.4, size * weight);
  let cx = x;
  for (const ch of text) {
    const g = glyphFor(ch);
    for (const stroke of g.s) {
      const pts = stroke.map(([gx, gy]) => [cx + gx * u, yTop + gy * u] as [number, number]);
      for (let i = 0; i + 1 < pts.length; i++) seg(pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1], wLine, c);
      if (pts.length === 1) circle(pts[0]![0], pts[0]![1], wLine / 2, c);
    }
    cx += (g.w + GAP) * u + track;
  }
  return cx - x;
}

function drawTextC(cx: number, yTop: number, text: string, size: number, c: RGB, weight = 0.15, track = 0): void {
  drawText(cx - measure(text, size, track) / 2, yTop, text, size, c, weight, track);
}

// Largest size not exceeding `size` at which the text fits `maxW`.
function fitSize(text: string, maxW: number, size: number, track = 0): number {
  let s = size;
  while (s > 8 && measure(text, s, track) > maxW) s -= 1;
  return s;
}

function drawTextFit(x: number, yTop: number, text: string, maxW: number, size: number, c: RGB, weight = 0.15): number {
  const s = fitSize(text, maxW, size);
  drawText(x, yTop, text, s, c, weight);
  return s;
}

function drawTextFitC(cx: number, yTop: number, text: string, maxW: number, size: number, c: RGB, weight = 0.15, track = 0): number {
  const s = fitSize(text, maxW, size, track);
  drawTextC(cx, yTop, text, s, c, weight, track);
  return s;
}

function wrap(text: string, size: number, maxW: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (measure(next, size) <= maxW || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

function drawPara(x: number, yTop: number, text: string, size: number, c: RGB, maxW: number, lh: number): number {
  const lines = wrap(text, size, maxW);
  lines.forEach((ln, i) => drawText(x, yTop + i * lh, ln, size, c, 0.13));
  return yTop + lines.length * lh;
}

// ---------------------------------------------------------------- palette ---

const PAPER: RGB = [246, 241, 231];
const CARD: RGB = [255, 253, 247];
const INK: RGB = [23, 32, 43];
const RED: RGB = [196, 50, 38];
const GOLD: RGB = [212, 160, 32];
const GREY: RGB = [110, 112, 118];
const ES_RED: RGB = [170, 21, 27];
const ES_YEL: RGB = [241, 191, 0];
const UA_BLU: RGB = [42, 111, 190];
const UA_YEL: RGB = [242, 197, 0];
const RU_BLU: RGB = [42, 77, 155];
const RU_RED: RGB = [210, 59, 46];
const WHITE: RGB = [250, 250, 248];
const SEA: RGB = [46, 110, 142];
const SAND: RGB = [226, 198, 128];
const NAVY: RGB = [16, 34, 58];
const STAR: RGB = [255, 244, 200];
const PITCH: RGB = [46, 125, 70];
const SKIN: RGB = [240, 226, 196];

// ----------------------------------------------------------------- scenes ---

// Spain: a flag card over a ballot box with a ballot sliding in.
function sceneSpain(x: number, y: number, w: number, h: number): void {
  const fx = x + 6, fy = y + 4, fw = w - 12, fh = h * 0.46;
  rect(fx, fy, fw, fh, ES_RED);
  rect(fx, fy + fh * 0.25, fw, fh * 0.5, ES_YEL);
  frame(fx, fy, fw, fh, 2.5, INK);
  // a small shield where the arms sit on the real flag
  const shx = fx + fw * 0.30, shy = fy + fh * 0.5;
  poly([[shx - 8, shy - 10], [shx + 8, shy - 10], [shx + 8, shy + 2], [shx, shy + 11], [shx - 8, shy + 2]], ES_RED);
  circle(shx, shy - 2, 3.2, ES_YEL);
  // ballot box
  const bw = w * 0.52, bh = h * 0.30, bx = x + (w - bw) / 2, by = y + h * 0.62;
  rect(bx, by, bw, bh, INK);
  rect(bx + bw * 0.18, by + bh * 0.16, bw * 0.64, 5, PAPER);
  // ballot paper above the slot, tilted, with a red cross
  const cxp = x + w / 2, cyp = by - h * 0.02;
  poly([[cxp - 34, cyp - 44], [cxp + 22, cyp - 52], [cxp + 30, cyp + 6], [cxp - 26, cyp + 14]], WHITE);
  path([[cxp - 34, cyp - 44], [cxp + 22, cyp - 52], [cxp + 30, cyp + 6], [cxp - 26, cyp + 14]], 2, INK, true);
  seg(cxp - 14, cyp - 30, cxp + 8, cyp - 8, 4.5, RED);
  seg(cxp + 8, cyp - 32, cxp - 14, cyp - 10, 4.5, RED);
}

// Ukraine: two flag cards face to face over a dashed line, an olive branch below.
function sceneUkraine(x: number, y: number, w: number, h: number): void {
  const cw = w * 0.34, ch = h * 0.62, cy = y + 2;
  const lx = x + 4, rx = x + w - cw - 4;
  rect(lx, cy, cw, ch / 2, UA_BLU);
  rect(lx, cy + ch / 2, cw, ch / 2, UA_YEL);
  frame(lx, cy, cw, ch, 2, INK);
  rect(rx, cy, cw, ch / 3, WHITE);
  rect(rx, cy + ch / 3, cw, ch / 3, RU_BLU);
  rect(rx, cy + (2 * ch) / 3, cw, ch / 3, RU_RED);
  frame(rx, cy, cw, ch, 2, INK);
  // dashed line between them
  const mx = x + w / 2;
  for (let yy = cy + 2; yy < cy + ch - 4; yy += 9) seg(mx, yy, mx, yy + 5, 2.4, INK);
  // olive branch
  const by = y + h * 0.82;
  path([[mx - 34, by + 9], [mx - 8, by - 2], [mx + 30, by - 10]], 3, PITCH);
  for (const [lx2, ly2] of [[-22, 4], [-8, -3], [6, -7], [20, -10]] as const) {
    ellipse(mx + lx2, by + ly2, 10, 4.6, PITCH);
  }
  circle(mx + 33, by - 10, 3.6, PITCH);
}

// The Gulf: two sand shores, a narrow strait, a tanker, a red barrier bar.
function sceneGulf(x: number, y: number, w: number, h: number): void {
  rect(x + 2, y + 2, w - 4, h - 4, SEA);
  poly([[x + 2, y + 2], [x + w * 0.40, y + 2], [x + w * 0.35, y + h * 0.52], [x + w * 0.42, y + h - 2], [x + 2, y + h - 2]], SAND);
  poly([[x + w - 2, y + 2], [x + w * 0.62, y + 2], [x + w * 0.67, y + h * 0.48], [x + w * 0.60, y + h - 2], [x + w - 2, y + h - 2]], SAND);
  // tanker in the strait
  const tx = x + w / 2, ty = y + h * 0.60;
  poly([[tx - 34, ty], [tx + 34, ty], [tx + 24, ty + 13], [tx - 24, ty + 13]], INK);
  rect(tx + 12, ty - 10, 14, 10, WHITE);
  rect(tx - 26, ty - 5, 34, 5, RU_RED);
  // barrier across the strait mouth
  const by = y + h * 0.26;
  rect(tx - 40, by - 4, 80, 8, RED);
  for (let i = -3; i < 4; i++) {
    poly([[tx + i * 12 - 3, by + 4], [tx + i * 12 + 3, by - 4], [tx + i * 12 + 7, by - 4], [tx + i * 12 + 1, by + 4]], WHITE);
  }
  circle(tx - 44, by, 4, INK);
  circle(tx + 44, by, 4, INK);
}

// Space: a station, a capsule under a parachute, stars, the Earth's curve.
function sceneSpace(x: number, y: number, w: number, h: number): void {
  rect(x + 2, y + 2, w - 4, h - 4, NAVY);
  // deterministic stars from a fixed seed
  let seed = 987654321;
  const rnd = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 34; i++) {
    const sx = x + 8 + rnd() * (w - 16), sy = y + 6 + rnd() * (h * 0.6);
    circle(sx, sy, rnd() > 0.8 ? 2.2 : 1.3, STAR);
  }
  // station: truss, two panel wings, a module
  const sx = x + w * 0.60, sy = y + h * 0.34;
  seg(sx - 74, sy, sx + 74, sy, 3, WHITE);
  rect(sx - 74, sy - 11, 44, 22, UA_BLU);
  rect(sx + 30, sy - 11, 44, 22, UA_BLU);
  rect(sx - 13, sy - 9, 26, 18, WHITE);
  circle(sx, sy + 16, 6, GOLD);
  // capsule and parachute
  const cxp = x + w * 0.24, cyp = y + h * 0.66;
  poly([[cxp - 30, cyp - 16], [cxp + 30, cyp - 16], [cxp + 16, cyp + 2], [cxp - 16, cyp + 2]], [232, 120, 40]);
  seg(cxp - 26, cyp - 18, cxp - 12, cyp - 44, 1.8, WHITE);
  seg(cxp, cyp - 18, cxp, cyp - 48, 1.8, WHITE);
  seg(cxp + 26, cyp - 18, cxp + 12, cyp - 44, 1.8, WHITE);
  poly([[cxp - 34, cyp - 44], [cxp + 34, cyp - 44], [cxp + 20, cyp - 62], [cxp - 20, cyp - 62]], RED);
  // earth curve along the bottom of the strip (the scene clip keeps the
  // rest of the planet out of the panel)
  ellipse(x + w / 2, y + h * 1.30, w * 0.70, h * 0.55, [84, 148, 196]);
}

// Rugby: a gold cup beside a striped ball on a pitch band.
function sceneRugby(x: number, y: number, w: number, h: number): void {
  rect(x + 2, y + 2, w - 4, h - 4, [206, 230, 244]);
  rect(x + 2, y + h * 0.70, w - 4, h * 0.28, PITCH);
  // cup
  const cxp = x + w * 0.28, cy = y + h * 0.14, cw = w * 0.26, chh = h * 0.40;
  poly([[cxp - cw / 2, cy], [cxp + cw / 2, cy], [cxp + cw * 0.30, cy + chh], [cxp - cw * 0.30, cy + chh]], GOLD);
  path([[cxp - cw / 2, cy + 3], [cxp - cw * 0.76, cy + chh * 0.42], [cxp - cw * 0.33, cy + chh * 0.74]], 3.6, GOLD);
  path([[cxp + cw / 2, cy + 3], [cxp + cw * 0.76, cy + chh * 0.42], [cxp + cw * 0.33, cy + chh * 0.74]], 3.6, GOLD);
  rect(cxp - 4, cy + chh, 8, h * 0.11, GOLD);
  rect(cxp - cw * 0.30, cy + chh + h * 0.11, cw * 0.60, 5, GOLD);
  // ball
  const bx = x + w * 0.74, by = y + h * 0.46;
  ellipse(bx, by, Math.min(w * 0.115, 36), h * 0.27, [146, 84, 44]);
  seg(bx - 13, by - 6, bx + 13, by + 6, 3, WHITE);
  seg(bx - 4, by - 2, bx - 1, by + 1, 2.6, WHITE);
  seg(bx + 2, by + 2, bx + 5, by + 5, 2.6, WHITE);
}

// ---------------------------------------------------------------- compose ---

fillAll(PAPER);
frame(16, 16, W - 32, H - 32, 3, INK);

// masthead
drawTextFitC(W / 2, 36, 'THE WORLD IN ONE IMAGE', 700, 27, RED, 0.17, 6);
seg(190, 78, 834, 78, 2, INK);
drawTextFitC(W / 2, 92, '29 NOVEMBER 2026', 952, 118, INK, 0.19);
seg(150, 216, 420, 216, 2, INK);
seg(604, 216, 874, 216, 2, INK);
drawTextC(W / 2, 202, 'SUNDAY', 30, RED, 0.17, 4);

// lead panel: Spain
{
  const px = 28, py = 240, pw = W - 56, ph = 272;
  rect(px, py, pw, ph, CARD);
  frame(px, py, pw, ph, 2.5, INK);
  withClip(px + 22, py + 20, 296, ph - 40, () => sceneSpain(px + 22, py + 20, 296, ph - 40));
  const tx = px + 344;
  drawText(tx, py + 22, 'EUROPE — ELECTION DAY', 21, RED, 0.16);
  drawText(tx, py + 56, 'SPAIN SWINGS', 64, INK, 0.18);
  drawText(tx, py + 130, 'RIGHT', 64, INK, 0.18);
  drawPara(tx, py + 212, "PM SANCHEZ CONCEDES DEFEAT AS PP AND VOX WIN A MAJORITY IN THE SNAP ELECTION", 22, INK, pw - 344 - 26, 30);
}

// row 2: Ukraine | the Gulf
{
  const py = 522, ph = 184, pw = (W - 56 - 16) / 2;
  for (const [px, scene, kicker, head, sub] of [
    [28, sceneUkraine, 'UKRAINE WAR', 'ZELENSKY OFFERS FRONT-LINE HALT', 'KYIV READY TO HALT FIGHTING ALONG THE CONTACT LINE TO OPEN TALKS'],
    [28 + pw + 16, sceneGulf, 'MIDDLE EAST', 'IRAN: HORMUZ STAYS SHUT', 'MISSILE DOWNED NEAR RIYADH; PAKISTAN SENDS TROOPS TO SAUDI ARABIA'],
  ] as const) {
    rect(px, py, pw, ph, CARD);
    frame(px, py, pw, ph, 2.5, INK);
    withClip(px + 12, py + 10, pw - 24, 56, () => scene(px + 12, py + 10, pw - 24, 56));
    drawText(px + 14, py + 76, kicker, 15.5, RED, 0.16);
    drawTextFit(px + 14, py + 97, head, pw - 28, 27, INK, 0.17);
    drawPara(px + 14, py + 133, sub, 17, INK, pw - 28, 22);
  }
}

// row 3: Shenzhou | rugby
{
  const py = 716, ph = 172;
  const cases: [number, number, (x: number, y: number, w: number, h: number) => void, string, string][] = [
    [28, 520, sceneSpace, 'SHENZHOU-23 HEADS HOME', "FIRST PAKISTANI ASTRONAUT LEAVES CHINA'S SPACE STATION AFTER FIVE DAYS"],
    [564, 432, sceneRugby, 'FRANCE 40-34 SOUTH AFRICA', 'INAUGURAL NATIONS CHAMPIONSHIP TITLE AT TWICKENHAM'],
  ];
  for (const [px, pw, scene, head, sub] of cases) {
    rect(px, py, pw, ph, CARD);
    frame(px, py, pw, ph, 2.5, INK);
    withClip(px + 12, py + 10, pw - 24, 54, () => scene(px + 12, py + 10, pw - 24, 54));
    drawTextFit(px + 14, py + 76, head, pw - 28, 32, INK, 0.17);
    drawPara(px + 14, py + 118, sub, 17, INK, pw - 28, 22);
  }
}

// footer ticker
{
  const fy = 900, fh = 100;
  rect(28, fy, W - 56, fh, INK);
  drawText(46, fy + 10, 'ALSO TODAY', 18, GOLD, 0.17, 2);
  drawTextFit(46, fy + 37, 'BIGGEST US BANK FAILURE SINCE 2024 — UNITED FIDELITY SEIZED BY REGULATORS', W - 56 - 36, 16, PAPER, 0.13);
  drawTextFit(46, fy + 59, 'NETANYAHU OFFERS RIVAL EISENKOT A ROTATING PREMIERSHIP IN ISRAEL', W - 56 - 36, 16, PAPER, 0.13);
  drawTextFit(46, fy + 81, "EL NINO FLOODS PERU + ECUADOR · M6.2 QUAKE OFF KAMCHATKA · WHO: MEASLES 'IS BACK'", W - 56 - 36, 16, PAPER, 0.13);
}

void SKIN;

// ------------------------------------------------------------- PNG output ---

const CRC_TABLE = ((): Int32Array => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(): Buffer {
  // average the 2x2 supersampled blocks down to the final pixels
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    const rowAt = y * (W * 3 + 1);
    raw[rowAt] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
        const i = ((y * SS + dy) * IW + (x * SS + dx)) * 3;
        r += pix[i]!; g += pix[i + 1]!; b += pix[i + 2]!;
      }
      const o = rowAt + 1 + x * 3, n = SS * SS;
      raw[o] = Math.round(r / n);
      raw[o + 1] = Math.round(g / n);
      raw[o + 2] = Math.round(b / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const png = encodePng();
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`entry.png: ${png.length} bytes, ${W}x${H}`);
