import { buildExamples } from "./examples.js";

/** Every program in `examples/` at the repository root, bundled as text (D-69). */
const raw = import.meta.glob<string>("../../../../examples/**/*.vx", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const EXAMPLES = buildExamples(raw);
