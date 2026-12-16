import { VortexError, type VortexErrorInit } from "@vortex-lang/core";
import type { WireError } from "./protocol.js";

/** Plain-data copy of `error`; optional fields are absent (not `undefined`) when empty. */
export function toWireError(error: VortexError): WireError {
  return {
    kind: error.kind,
    code: error.code,
    message: error.message,
    line: error.line,
    column: error.column,
    length: error.length,
    file: error.file,
    ...(error.hint === undefined ? {} : { hint: error.hint }),
    ...(error.callStack === undefined
      ? {}
      : { callStack: error.callStack.map((frame) => ({ ...frame })) }),
  };
}

/** The `VortexError` that `wire` describes, usable with `formatError`/`formatErrors`. */
export function fromWireError(wire: WireError): VortexError {
  const init: VortexErrorInit = {
    kind: wire.kind,
    code: wire.code,
    message: wire.message,
    line: wire.line,
    column: wire.column,
    length: wire.length,
    file: wire.file,
    ...(wire.hint === undefined ? {} : { hint: wire.hint }),
    ...(wire.callStack === undefined ? {} : { callStack: wire.callStack }),
  };
  return new VortexError(init);
}
