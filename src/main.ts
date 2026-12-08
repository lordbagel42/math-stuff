import "@fontsource/geist-sans/400.css";
import "@fontsource/geist-sans/600.css";
import "@fontsource/geist-mono/400.css";
import "./style.css";
import { python } from "@codemirror/lang-python";
import { oneDark } from "@codemirror/theme-one-dark";
import { keymap } from "@codemirror/view";
import { basicSetup, EditorView } from "codemirror";
import { examples } from "./examples";
import { recordGif } from "./gif";
import { HEIGHT, prepare, render, type Scene, WIDTH } from "./render";
import type { Recording, WorkerMessage } from "./types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const STORAGE_KEY = "arm-sim:code";

const ui = {
  run: $<HTMLButtonElement>("run"),
  stop: $<HTMLButtonElement>("stop"),
  status: $("status"),
  examples: $<HTMLSelectElement>("examples"),
  output: $("output"),
  clear: $<HTMLButtonElement>("clear"),
  canvas: $<HTMLCanvasElement>("canvas"),
  play: $<HTMLButtonElement>("play"),
  scrub: $<HTMLInputElement>("scrub"),
  clock: $("clock"),
  speed: $<HTMLSelectElement>("speed"),
  record: $<HTMLButtonElement>("record"),
  gifLength: $<HTMLSelectElement>("gif-length"),
  gifFps: $<HTMLSelectElement>("gif-fps"),
  gifWidth: $<HTMLSelectElement>("gif-width"),
  gifProgress: $<HTMLProgressElement>("gif-progress"),
  gifResult: $("gif-result"),
  gifPreview: $<HTMLImageElement>("gif-preview"),
  gifDownload: $<HTMLButtonElement>("gif-download"),
};

// ---- Editor ---------------------------------------------------------------

for (const [i, example] of examples.entries()) ui.examples.add(new Option(example.name, String(i)));
const saved = localStorage.getItem(STORAGE_KEY);
const editor = new EditorView({
  doc: saved ?? examples[0].code,
  parent: $("editor"),
  extensions: [
    keymap.of([
      {
        key: "Mod-Enter",
        run: () => {
          run();
          return true;
        },
      },
    ]),
    basicSetup,
    python(),
    oneDark,
    EditorView.updateListener.of((update) => {
      if (update.docChanged) localStorage.setItem(STORAGE_KEY, update.state.doc.toString());
    }),
  ],
});
if (saved !== null) {
  const match = examples.findIndex((e) => e.code === saved);
  ui.examples.value = match === -1 ? "" : String(match);
}

ui.examples.addEventListener("change", () => {
  const current = editor.state.doc.toString();
  const unchanged = examples.some((e) => e.code === current);
  if (!unchanged && !confirm("Replace your code with this example? Your changes will be lost.")) {
    ui.examples.value = "";
    return;
  }
  const code = examples[Number(ui.examples.value)].code;
  editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: code } });
  run();
});

// ---- Console --------------------------------------------------------------

function print(text: string, kind: "out" | "err" | "info" = "out") {
  const span = document.createElement("span");
  span.className = kind;
  span.textContent = text.endsWith("\n") ? text : `${text}\n`;
  ui.output.append(span);
  ui.output.scrollTop = ui.output.scrollHeight;
}
ui.clear.addEventListener("click", () => ui.output.replaceChildren());

// ---- Python worker --------------------------------------------------------

let worker: Worker;
let pythonReady = false;
let running = false;
let rerun = false; // Run was asked for while another run was going

function setStatus(text: string, tone: "busy" | "ok" | "error" = "ok") {
  ui.status.textContent = text;
  ui.status.dataset.tone = tone;
}

function startWorker() {
  pythonReady = false;
  setStatus("Loading Python…", "busy");
  const current = new Worker(new URL("./python.worker.ts", import.meta.url), { type: "module" });
  worker = current;
  current.onmessage = (event: MessageEvent<WorkerMessage>) => {
    if (current !== worker) return; // a message from a worker Stop already threw away
    const message = event.data;
    if (message.type === "ready") {
      pythonReady = true;
      if (running) setStatus("Running…", "busy");
      else setStatus("Python ready");
    } else if (message.type === "output") {
      print(message.text, message.stream);
    } else if (message.type === "error") {
      finish();
      print(message.text, "err");
      setStatus("Error", "error");
    } else if (message.type === "done") {
      try {
        show(message.recording);
        const frames = message.recording.frames.length;
        setStatus(`Ran in ${(message.ms / 1000).toFixed(2)} s · ${frames} frames`);
      } catch (error) {
        print(`Could not draw this run: ${error}`, "err");
        setStatus("Error", "error");
      }
      finish();
    }
  };
  current.onerror = (event) => {
    finish();
    print(`Python failed to load: ${event.message}`, "err");
    setStatus("Error", "error");
  };
}

function run() {
  if (running) {
    rerun = true;
    return;
  }
  running = true;
  ui.run.disabled = true;
  ui.stop.hidden = false;
  setStatus(pythonReady ? "Running…" : "Loading Python…", "busy");
  print(`▶ Run at ${new Date().toLocaleTimeString()}`, "info");
  worker.postMessage({ type: "run", code: editor.state.doc.toString() });
}

function finish() {
  running = false;
  ui.run.disabled = false;
  ui.stop.hidden = true;
  if (rerun) {
    rerun = false;
    run();
  }
}

ui.run.addEventListener("click", run);
ui.stop.addEventListener("click", () => {
  // A stuck loop can't be interrupted, so throw the worker away and start fresh.
  worker.terminate();
  rerun = false;
  finish();
  print("Stopped.", "err");
  startWorker();
});

// ---- Playback -------------------------------------------------------------

const ctx = ui.canvas.getContext("2d") as CanvasRenderingContext2D;
const dpr = Math.min(window.devicePixelRatio || 1, 2);
ui.canvas.width = WIDTH * dpr;
ui.canvas.height = HEIGHT * dpr;

const emptyRecording: Recording = {
  L1: 8.5,
  L2: 8.5,
  end: 0,
  frames: [[0, 30, 60]],
  series: [],
  lines: [],
  points: [],
  titles: { arm: "Robot arm", plot: "" },
};
let scene: Scene = prepare(emptyRecording);
let time = 0;
let playing = false;
let lastTick = 0;

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render(ctx, scene, time);
  ui.scrub.value = String(time);
  ui.clock.textContent = `${time.toFixed(1)} / ${scene.end.toFixed(1)} s`;
}

function show(recording: Recording) {
  scene = prepare(recording);
  ui.scrub.max = String(scene.end);
  ui.scrub.disabled = scene.end === 0;
  time = 0;
  setPlaying(scene.end > 0);
  draw();
}

/** Simulated seconds per real second. */
function playbackRate() {
  return ui.speed.value === "fit" ? Math.max(scene.end / 10, 0.1) : Number(ui.speed.value);
}

function setPlaying(value: boolean) {
  playing = value;
  ui.play.textContent = playing ? "❚❚" : "▶";
  ui.play.setAttribute("aria-label", playing ? "Pause" : "Play");
  lastTick = performance.now();
  if (playing) requestAnimationFrame(tick);
}

function tick(now: number) {
  if (!playing) return;
  time += ((now - lastTick) / 1000) * playbackRate();
  lastTick = now;
  if (time >= scene.end) {
    time = scene.end;
    setPlaying(false);
  }
  draw();
  if (playing) requestAnimationFrame(tick);
}

ui.play.addEventListener("click", () => {
  if (!playing && time >= scene.end) time = 0;
  setPlaying(!playing);
});
ui.scrub.addEventListener("input", () => {
  setPlaying(false);
  time = Number(ui.scrub.value);
  draw();
});

// ---- GIF ------------------------------------------------------------------

let gifUrl = "";
ui.record.addEventListener("click", async () => {
  ui.record.disabled = true;
  ui.gifProgress.hidden = false;
  ui.gifProgress.value = 0;
  try {
    const blob = await recordGif(scene, {
      seconds: Number(ui.gifLength.value),
      fps: Number(ui.gifFps.value),
      width: Number(ui.gifWidth.value),
      onProgress: (fraction) => {
        ui.gifProgress.value = fraction;
      },
    });
    if (gifUrl) URL.revokeObjectURL(gifUrl);
    gifUrl = URL.createObjectURL(blob);
    ui.gifPreview.src = gifUrl;
    ui.gifDownload.textContent = `Download GIF (${(blob.size / 1024 / 1024).toFixed(1)} MB)`;
    ui.gifResult.hidden = false;
  } catch (error) {
    print(`Could not record the GIF: ${error}. Try a smaller width or fewer frames.`, "err");
  } finally {
    ui.record.disabled = false;
    ui.gifProgress.hidden = true;
  }
});

ui.gifDownload.addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = gifUrl;
  link.download = "robot-arm.gif";
  link.click();
});

// ---- Start ----------------------------------------------------------------

await Promise.all([
  document.fonts.load('600 17px "Geist Sans"'),
  document.fonts.load('13px "Geist Sans"'),
  document.fonts.load('12px "Geist Mono"'),
]);
draw();
startWorker();
run();
