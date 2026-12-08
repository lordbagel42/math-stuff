import { applyPalette, GIFEncoder, quantize } from "gifenc";
import { HEIGHT, render, type Scene, WIDTH } from "./render";

type Options = { seconds: number; fps: number; width: number; onProgress: (fraction: number) => void };

/** Render the whole run, squeezed into `seconds` of GIF, using the same drawing code as the screen. */
export async function recordGif(scene: Scene, { seconds, fps, width, onProgress }: Options): Promise<Blob> {
  const height = Math.round((width / WIDTH) * HEIGHT);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.scale(width / WIDTH, height / HEIGHT);

  const count = Math.max(2, Math.round(seconds * fps));
  const delay = Math.round(1000 / fps);
  const gif = GIFEncoder();
  for (let i = 0; i < count; i++) {
    render(ctx, scene, (scene.end * i) / (count - 1));
    const { data } = ctx.getImageData(0, 0, width, height);
    const palette = quantize(data, 256);
    // Hold the last frame for 2 s so viewers see where the arm ended up.
    const frameDelay = i === count - 1 ? 2000 : delay;
    gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: frameDelay });
    onProgress((i + 1) / count);
    // Let the page repaint the progress bar between frames.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: "image/gif" });
}
