// Node loader for scripts that import app code written for the bundler (extensionless + folder imports).
// Use: node --experimental-transform-types --no-warnings --import ./scripts/ts-resolve.mjs <script.mts>
import { register } from "node:module";

if (!globalThis.__kinTsResolve) {
  globalThis.__kinTsResolve = true;
  register(import.meta.url);
}

export async function resolve(spec, ctx, next) {
  try {
    return await next(spec, ctx);
  } catch (e) {
    if (!spec.startsWith(".")) throw e;
    for (const s of [".ts", "/index.ts"]) {
      try {
        return await next(spec + s, ctx);
      } catch {}
    }
    throw e;
  }
}
