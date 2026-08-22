/**
 * Workspace packages ship TypeScript source and are compiled by whichever app
 * consumes them, so a stylesheet import has to typecheck in every program that
 * reaches it — not just in the package that wrote it.
 */
declare module '*.css';
