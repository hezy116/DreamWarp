import { bundle } from "@remotion/bundler";
import { selectComposition, renderStill } from "@remotion/renderer";
import path from "node:path";
const args = process.argv.slice(2);
const scale = args[0] === "--full" ? 1 : 0.5;
if (args[0] === "--full") args.shift();
const frames = args.map(Number);
const serveUrl = await bundle({ entryPoint: path.resolve("remotion/src/index.ts") });
const composition = await selectComposition({ serveUrl, id: "DreamWarpDemo" });
console.log("composition frames", composition.durationInFrames, "fps", composition.fps);
for (const f of frames) {
  const out = `out/check/s_${String(f).padStart(5, "0")}.jpg`;
  await renderStill({ composition, serveUrl, output: out, frame: f, imageFormat: "jpeg", jpegQuality: 88, scale });
  console.log("still", f, "->", out);
}
