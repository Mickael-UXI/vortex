#!/usr/bin/env node
import { runCli } from "./cli.js";
import { createNodeHost } from "./node.js";

/** Entry point of the `vortex` command: wires `runCli` to the real process. */
const host = createNodeHost();
try {
  process.exitCode = await runCli(process.argv.slice(2), host);
} finally {
  host.close();
}
