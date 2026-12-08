import type { Recording } from "./types";

export const WIDTH = 1200;
export const HEIGHT = 560;

const FONT = '"Geist Sans", system-ui, sans-serif';
const MONO = '"Geist Mono", ui-monospace, monospace';
const COLORS = {
  bg: "#0a0a0a",
  panel: "#111111",
  border: "#262626",
  grid: "#1f1f1f",
  axis: "#525252",
  text: "#ededed",
  muted: "#a1a1a1",
  link: "#ededed",
  joint: "#0a0a0a",
  trail: "#3b82f6",
  payload: "#f59e0b",
  drawn: "#737373",
};
const SERIES_COLORS = ["#3b82f6", "#f43f5e", "#22c55e", "#f59e0b", "#a855f7", "#06b6d4"];

type Box = { x: number; y: number; w: number; h: number };

export function duration(rec: Recording): number {
  let end = rec.end;
  for (const s of rec.series) end = Math.max(end, s.points.at(-1)?.[0] ?? 0);
  return end;
}

/** The pose at time t: the last recorded frame at or before t. */
function poseAt(rec: Recording, t: number): [number, number] {
  const frames = rec.frames;
  // Before the first recorded frame the arm is still in its starting pose.
  if (frames.length === 0 || t < frames[0][0]) return [0, 0];
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  return [frames[lo][1], frames[lo][2]];
}

/** Forward kinematics (A-1): joint angles in degrees to elbow and tip positions. */
function joints(rec: Recording, theta1: number, theta2: number) {
  const t1 = (theta1 * Math.PI) / 180;
  const t12 = ((theta1 + theta2) * Math.PI) / 180;
  const elbow = { x: rec.L1 * Math.cos(t1), y: rec.L1 * Math.sin(t1) };
  const tip = { x: elbow.x + rec.L2 * Math.cos(t12), y: elbow.y + rec.L2 * Math.sin(t12) };
  return { elbow, tip };
}

/** A round tick spacing (1, 2, or 5 times a power of ten) giving about `count` ticks. */
function niceStep(span: number, count: number): number {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit < 1.5 ? 1 : unit < 3.5 ? 2 : unit < 7.5 ? 5 : 10) * power;
}

function formatTick(value: number, step: number): string {
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  // Round-off can leave a tiny negative number at zero, which would print as "-0.0".
  return (Math.abs(value) < step / 1e6 ? 0 : value).toFixed(decimals);
}

/** Smallest and largest value. A loop, because Math.min(...big) overflows the stack. */
function extent(values: number[]): [number, number] {
  let lo = values[0];
  let hi = values[0];
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

export type Scene = {
  rec: Recording;
  end: number;
  arm: Box;
  plot: Box | null;
  world: { minX: number; minY: number; scale: number };
  trail: { t: number; x: number; y: number }[];
  yRange: [number, number];
};

/** Work out everything that stays the same for every frame. */
export function prepare(rec: Recording): Scene {
  const hasPlot = rec.series.some((s) => s.points.length > 0);
  const pad = 16;
  const arm: Box = hasPlot
    ? { x: pad, y: pad, w: WIDTH * 0.5 - pad * 1.5, h: HEIGHT - pad * 2 }
    : { x: pad, y: pad, w: WIDTH - pad * 2, h: HEIGHT - pad * 2 };
  const plot: Box | null = hasPlot
    ? { x: WIDTH * 0.5 + pad / 2, y: pad, w: WIDTH * 0.5 - pad * 1.5, h: HEIGHT - pad * 2 }
    : null;

  // Fit the world so the whole motion stays in view, with equal x and y scales.
  const xs = [0];
  const ys = [0];
  const trail = rec.frames.map(([t, a, b]) => {
    const { elbow, tip } = joints(rec, a, b);
    xs.push(elbow.x, tip.x);
    ys.push(elbow.y, tip.y);
    return { t, ...tip };
  });
  if (rec.frames.length === 0) {
    xs.push(rec.L1 + rec.L2);
    ys.push(1);
  }
  for (const [x0, y0, x1, y1] of rec.lines) {
    xs.push(x0, x1);
    ys.push(y0, y1);
  }
  for (const [x, y] of rec.points) {
    xs.push(x);
    ys.push(y);
  }
  const area = innerArm(arm);
  let [minX, maxX] = extent(xs);
  let [minY, maxY] = extent(ys);
  const span = Math.max(maxX - minX, maxY - minY, 4);
  const margin = span * 0.08;
  minX -= margin;
  maxX += margin;
  minY -= margin;
  maxY += margin;
  const scale = Math.min(area.w / (maxX - minX), area.h / (maxY - minY));
  // Centre the fitted world in the drawing area.
  minX -= (area.w / scale - (maxX - minX)) / 2;
  minY -= (area.h / scale - (maxY - minY)) / 2;

  const values = rec.series.flatMap((s) => s.points.map(([, v]) => v));
  let [lo, hi] = values.length ? extent(values) : [-1, 1];
  if (hi - lo < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const yPad = (hi - lo) * 0.08;

  return {
    rec,
    end: duration(rec),
    arm,
    plot,
    world: { minX, minY, scale },
    trail,
    yRange: [lo - yPad, hi + yPad],
  };
}

// Leave room below for tick labels, the axis label, and the arm's readout line.
const innerArm = (b: Box): Box => ({ x: b.x + 56, y: b.y + 44, w: b.w - 72, h: b.h - 116 });
const innerPlot = (b: Box): Box => ({ x: b.x + 64, y: b.y + 44, w: b.w - 80, h: b.h - 116 });

function panel(ctx: CanvasRenderingContext2D, b: Box, title: string) {
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = COLORS.text;
  ctx.font = `600 17px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(title, b.x + 16, b.y + 22, b.w - 32);
}

function axisLabels(ctx: CanvasRenderingContext2D, area: Box, xLabel: string, yLabel: string) {
  ctx.fillStyle = COLORS.muted;
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(xLabel, area.x + area.w / 2, area.y + area.h + 26);
  ctx.save();
  ctx.translate(area.x - 46, area.y + area.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textBaseline = "middle";
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}

function drawArm(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  const { rec, world } = scene;
  const box = scene.arm;
  const area = innerArm(box);
  panel(ctx, box, rec.titles.arm);
  const sx = (x: number) => area.x + (x - world.minX) * world.scale;
  const sy = (y: number) => area.y + area.h - (y - world.minY) * world.scale;
  const maxX = world.minX + area.w / world.scale;
  const maxY = world.minY + area.h / world.scale;

  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.w, area.h);
  ctx.clip();

  // Grid, one line per metre-ish tick.
  const step = niceStep(Math.max(maxX - world.minX, maxY - world.minY), 8);
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.ceil(world.minX / step) * step; x <= maxX; x += step) {
    ctx.moveTo(Math.round(sx(x)) + 0.5, area.y);
    ctx.lineTo(Math.round(sx(x)) + 0.5, area.y + area.h);
  }
  for (let y = Math.ceil(world.minY / step) * step; y <= maxY; y += step) {
    ctx.moveTo(area.x, Math.round(sy(y)) + 0.5);
    ctx.lineTo(area.x + area.w, Math.round(sy(y)) + 0.5);
  }
  ctx.stroke();
  ctx.strokeStyle = COLORS.axis;
  ctx.beginPath();
  ctx.moveTo(sx(0), area.y);
  ctx.lineTo(sx(0), area.y + area.h);
  ctx.moveTo(area.x, sy(0));
  ctx.lineTo(area.x + area.w, sy(0));
  ctx.stroke();

  // Reach circle: the tip can never leave it.
  ctx.setLineDash([4, 6]);
  ctx.strokeStyle = COLORS.border;
  ctx.beginPath();
  ctx.arc(sx(0), sy(0), (rec.L1 + rec.L2) * world.scale, 0, Math.PI * 2);
  ctx.stroke();

  // Things the program drew.
  ctx.strokeStyle = COLORS.drawn;
  ctx.lineWidth = 2;
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  for (const [x0, y0, x1, y1, label] of rec.lines) {
    ctx.beginPath();
    ctx.moveTo(sx(x0), sy(y0));
    ctx.lineTo(sx(x1), sy(y1));
    ctx.stroke();
    if (label) {
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(label, sx((x0 + x1) / 2) + 6, sy((y0 + y1) / 2) - 6);
    }
  }
  ctx.setLineDash([]);
  for (const [x, y, label] of rec.points) {
    ctx.fillStyle = COLORS.muted;
    ctx.beginPath();
    ctx.arc(sx(x), sy(y), 4, 0, Math.PI * 2);
    ctx.fill();
    if (label) ctx.fillText(label, sx(x) + 8, sy(y) - 6);
  }

  // Trail of where the tip has been.
  ctx.strokeStyle = COLORS.trail;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  let started = false;
  for (const p of scene.trail) {
    if (p.t > t) break;
    if (started) ctx.lineTo(sx(p.x), sy(p.y));
    else ctx.moveTo(sx(p.x), sy(p.y));
    started = true;
  }
  ctx.stroke();

  // The arm itself.
  const [theta1, theta2] = poseAt(rec, t);
  const { elbow, tip } = joints(rec, theta1, theta2);
  ctx.fillStyle = COLORS.axis;
  ctx.beginPath();
  ctx.moveTo(sx(0) - 14, sy(0) + 16);
  ctx.lineTo(sx(0) + 14, sy(0) + 16);
  ctx.lineTo(sx(0), sy(0));
  ctx.fill();
  ctx.lineCap = "round";
  ctx.strokeStyle = COLORS.link;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(sx(0), sy(0));
  ctx.lineTo(sx(elbow.x), sy(elbow.y));
  ctx.lineTo(sx(tip.x), sy(tip.y));
  ctx.stroke();
  for (const j of [{ x: 0, y: 0 }, elbow]) {
    ctx.fillStyle = COLORS.joint;
    ctx.strokeStyle = COLORS.link;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sx(j.x), sy(j.y), 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = COLORS.payload;
  ctx.fillRect(sx(tip.x) - 8, sy(tip.y) - 8, 16, 16);
  ctx.restore();

  // Tick labels.
  ctx.fillStyle = COLORS.muted;
  ctx.font = `12px ${MONO}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let x = Math.ceil(world.minX / step) * step; x <= maxX; x += step) {
    ctx.fillText(formatTick(x, step), sx(x), area.y + area.h + 6);
  }
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let y = Math.ceil(world.minY / step) * step; y <= maxY; y += step) {
    ctx.fillText(formatTick(y, step), area.x - 6, sy(y));
  }
  axisLabels(ctx, area, "x (m)", "y (m)");

  // Readout in the top-right corner.
  ctx.font = `12px ${MONO}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.muted;
  const readout = `t=${t.toFixed(1)} s  θ1=${theta1.toFixed(2)}°  θ2=${theta2.toFixed(2)}°  tip=(${tip.x.toFixed(2)}, ${tip.y.toFixed(2)}) m`;
  ctx.fillText(readout, box.x + box.w - 16, box.y + box.h - 14, box.w - 32);
}

/** Value of a series at time t, by straight-line interpolation between points. */
function valueAt(points: [number, number][], t: number): number | null {
  if (points.length === 0 || t < points[0][0]) return null;
  for (let i = 1; i < points.length; i++) {
    const [t1, v1] = points[i];
    if (t1 >= t) {
      const [t0, v0] = points[i - 1];
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return points.at(-1)?.[1] ?? null;
}

function drawPlot(ctx: CanvasRenderingContext2D, scene: Scene, box: Box, t: number) {
  const { rec, end } = scene;
  const area = innerPlot(box);
  panel(ctx, box, rec.titles.plot);
  const tEnd = end > 0 ? end : 1;
  const [lo, hi] = scene.yRange;
  const px = (time: number) => area.x + (time / tEnd) * area.w;
  const py = (v: number) => area.y + area.h - ((v - lo) / (hi - lo)) * area.h;

  const xStep = niceStep(tEnd, 6);
  const yStep = niceStep(hi - lo, 6);
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= tEnd + 1e-9; x += xStep) {
    ctx.moveTo(Math.round(px(x)) + 0.5, area.y);
    ctx.lineTo(Math.round(px(x)) + 0.5, area.y + area.h);
  }
  for (let y = Math.ceil(lo / yStep) * yStep; y <= hi; y += yStep) {
    ctx.moveTo(area.x, Math.round(py(y)) + 0.5);
    ctx.lineTo(area.x + area.w, Math.round(py(y)) + 0.5);
  }
  ctx.stroke();
  if (lo < 0 && hi > 0) {
    ctx.strokeStyle = COLORS.axis;
    ctx.beginPath();
    ctx.moveTo(area.x, py(0));
    ctx.lineTo(area.x + area.w, py(0));
    ctx.stroke();
  }

  ctx.fillStyle = COLORS.muted;
  ctx.font = `12px ${MONO}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let x = 0; x <= tEnd + 1e-9; x += xStep) ctx.fillText(formatTick(x, xStep), px(x), area.y + area.h + 6);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let y = Math.ceil(lo / yStep) * yStep; y <= hi; y += yStep) {
    ctx.fillText(formatTick(y, yStep), area.x - 6, py(y));
  }
  const units = [...new Set(rec.series.map((s) => s.unit).filter(Boolean))];
  axisLabels(ctx, area, "time (s)", units.length ? `value (${units.join(", ")})` : "value");

  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.w, area.h);
  ctx.clip();
  rec.series.forEach((s, i) => {
    ctx.strokeStyle = SERIES_COLORS[i % SERIES_COLORS.length];
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [j, [time, v]] of s.points.entries()) {
      if (j) ctx.lineTo(px(time), py(v));
      else ctx.moveTo(px(time), py(v));
    }
    ctx.stroke();
  });
  // Marker that moves with the arm.
  ctx.strokeStyle = COLORS.muted;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(px(t), area.y);
  ctx.lineTo(px(t), area.y + area.h);
  ctx.stroke();
  ctx.setLineDash([]);
  rec.series.forEach((s, i) => {
    const v = valueAt(s.points, t);
    if (v === null) return;
    ctx.fillStyle = SERIES_COLORS[i % SERIES_COLORS.length];
    ctx.strokeStyle = COLORS.panel;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px(t), py(v), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();

  // Legend in the top-right of the chart, with each series' value at the marker.
  ctx.font = `13px ${MONO}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const labels = rec.series.map((s) => {
    const v = valueAt(s.points, t);
    return `${s.name}${v === null ? "" : ` = ${v.toFixed(3)}${s.unit ? ` ${s.unit}` : ""}`}`;
  });
  const legendW = Math.max(...labels.map((text) => ctx.measureText(text).width)) + 40;
  const legendX = area.x + area.w - legendW - 8;
  ctx.fillStyle = "rgba(17, 17, 17, 0.85)";
  ctx.strokeStyle = COLORS.border;
  ctx.beginPath();
  ctx.roundRect(legendX, area.y + 8, legendW, labels.length * 20 + 12, 6);
  ctx.fill();
  ctx.stroke();
  labels.forEach((text, i) => {
    const y = area.y + 24 + i * 20;
    ctx.fillStyle = SERIES_COLORS[i % SERIES_COLORS.length];
    ctx.fillRect(legendX + 10, y - 2, 14, 4);
    ctx.fillStyle = COLORS.text;
    ctx.fillText(text, legendX + 32, y);
  });
}

export function render(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawArm(ctx, scene, t);
  if (scene.plot) drawPlot(ctx, scene, scene.plot, t);
}
