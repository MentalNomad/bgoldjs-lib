// Mocha 12 prefers require() for .ts on recent Node versions. These inherited
// module tests use ESM imports; load them as ESM explicitly, preserving the
// complete test/*.ts set and measuring authored code rather than CJS helpers.
import { readdir } from 'node:fs/promises';

for (const name of (await readdir(new URL('.', import.meta.url)))
  .filter(name => name.endsWith('.ts'))
  .sort()) {
  await import(new URL(name, import.meta.url));
}
