/* Resolve hooks so a test can import a `server-only` module from `src/`
 * the way Next's build does, without a built server:
 *   - `server-only` becomes an empty module (it exists only inside Next);
 *   - `@/x` resolves to `src/x`;
 *   - an extensionless relative or `@/` import tries `.ts`, `.tsx`, `/index.ts`.
 * Registered by the test that needs it, with `module.register`. */
const SRC = new URL('../../src/', import.meta.url);
const TRY = ['.ts', '.tsx', '/index.ts'];

export async function resolve(specifier, context, next) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
  let spec = specifier;
  if (spec.startsWith('@/')) spec = new URL(spec.slice(2), SRC).href;
  try {
    return await next(spec, context);
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND' && error?.code !== 'ERR_UNSUPPORTED_DIR_IMPORT') throw error;
    if (!(spec.startsWith('.') || spec.startsWith('file:'))) throw error;
    for (const ext of TRY) {
      try {
        return await next(spec + ext, context);
      } catch {}
    }
    throw error;
  }
}
