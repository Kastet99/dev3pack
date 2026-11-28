// Lets `node --test` load the app's TypeScript: resolves the `@/` alias and
// extensionless relative imports. No test dependencies to install.
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

registerHooks({
  resolve(specifier, context, next) {
    let base = null
    if (specifier.startsWith('@/')) base = join(root, specifier.slice(2))
    else if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts')) {
      base = join(dirname(fileURLToPath(context.parentURL)), specifier)
    }
    if (base) {
      const file = [base, `${base}.ts`, join(base, 'index.ts')].find((path) => /\.\w+$/.test(path) && existsSync(path))
      if (file) return next(pathToFileURL(file).href, context)
    }
    return next(specifier, context)
  },
})
