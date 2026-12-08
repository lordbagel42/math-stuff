/// <reference lib="webworker" />
import armSource from "./arm.py?raw";
import type { Recording, WorkerMessage, WorkerRequest } from "./types";

const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs";

const post = (message: WorkerMessage) => self.postMessage(message);

type Pyodide = {
  FS: { writeFile(path: string, data: string): void };
  setStdout(options: { batched: (text: string) => void }): void;
  setStderr(options: { batched: (text: string) => void }): void;
  runPythonAsync(code: string, options?: { globals?: unknown }): Promise<unknown>;
  runPython(code: string): unknown;
  toPy(value: unknown): unknown;
};

const ready = (async () => {
  const { loadPyodide } = await import(/* @vite-ignore */ PYODIDE_URL);
  const pyodide: Pyodide = await loadPyodide();
  pyodide.FS.writeFile("/home/pyodide/arm.py", armSource);
  pyodide.setStdout({ batched: (text) => post({ type: "output", text, stream: "out" }) });
  pyodide.setStderr({ batched: (text) => post({ type: "output", text, stream: "err" }) });
  pyodide.runPython("import arm, json");
  post({ type: "ready" });
  return pyodide;
})();

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  let pyodide: Pyodide;
  try {
    pyodide = await ready;
  } catch (error) {
    post({
      type: "error",
      text: `Python failed to load (${error}). Check that cdn.jsdelivr.net is reachable, then reload the page.`,
    });
    return;
  }
  const started = performance.now();
  try {
    pyodide.runPython("arm._reset()");
    // Each run gets fresh globals with `arm` and `math` already imported.
    const globals = pyodide.runPython("{'__name__': '__main__', 'arm': arm, 'math': __import__('math')}");
    await pyodide.runPythonAsync(event.data.code, { globals });
    const json = pyodide.runPython("json.dumps(arm._recording())") as string;
    const recording = JSON.parse(json) as Recording;
    post({ type: "done", recording, ms: performance.now() - started });
  } catch (error) {
    // Keep only the part of the traceback that points at the student's code.
    const text = String((error as Error).message ?? error);
    const lines = text.split("\n");
    const start = lines.findIndex((line) => line.includes('File "<exec>"'));
    // Drop frames inside arm.py too: the error message already names the call that went wrong.
    const ours = lines.slice(start).filter((line, i, all) => !/arm\.py"/.test(line) && !/arm\.py"/.test(all[i - 1]));
    const trimmed = start === -1 ? text : ["Traceback (most recent call last):", ...ours].join("\n");
    post({ type: "error", text: trimmed.replaceAll('File "<exec>"', "Your code") });
  }
};
