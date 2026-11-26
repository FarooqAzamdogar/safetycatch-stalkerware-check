// Entry point of the built `safetycatch-phone` command (dist/safetycatch-phone.mjs). It turns on
// Node's on-disk compile cache, so every start after the first reuses the
// compiled CLI instead of compiling it again, and then loads the CLI
// (src/bin.ts). The build keeps the CLI in a separate file so that it is
// compiled after the cache is on. If the cache cannot be used (for example a
// read-only temp folder, or NODE_DISABLE_COMPILE_CACHE=1), the CLI simply
// starts without it. The cache holds compiled code only, never phone data.
import module from 'node:module';

try {
  module.enableCompileCache?.();
} catch {
  /* start without the cache */
}
await import('./bin.ts');
