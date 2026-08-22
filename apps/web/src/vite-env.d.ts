/// <reference types="vite/client" />

/**
 * The build-time configuration this app reads. Declaring it rather than reaching
 * for `import.meta.env` untyped means a renamed variable is a type error instead
 * of an application that silently never connects.
 */
interface ImportMetaEnv {
  /** Websocket endpoint of `apps/collab`. Unset builds never open a socket. */
  readonly VITE_COLLAB_URL?: string;
  /** Shared room token, matching `COLLAB_TOKEN` on the server. */
  readonly VITE_COLLAB_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
