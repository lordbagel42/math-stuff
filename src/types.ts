export type Recording = {
  L1: number;
  L2: number;
  /** the clock when the program finished [s] */
  end: number;
  /** [time s, theta1 deg, theta2 deg] */
  frames: [number, number, number][];
  series: { name: string; unit: string; points: [number, number][] }[];
  lines: [number, number, number, number, string | null][];
  points: [number, number, string | null][];
  titles: { arm: string; plot: string };
};

export type WorkerRequest = { type: "run"; code: string };

export type WorkerMessage =
  | { type: "ready" }
  | { type: "output"; text: string; stream: "out" | "err" }
  | { type: "done"; recording: Recording; ms: number }
  | { type: "error"; text: string };
