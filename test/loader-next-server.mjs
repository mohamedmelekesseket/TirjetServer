// ESM resolve hook: Next.js resolves 'next/server' through its own bundler.
// Plain Node ESM needs the explicit file, so map the specifier to 'next/server.js'.
export async function resolve(specifier, context, next) {
  if (specifier === 'next/server') {
    return next('next/server.js', context);
  }
  return next(specifier, context);
}
