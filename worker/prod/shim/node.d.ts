// Node built-ins the ported code uses; the Worker provides them through nodejs_compat.
declare module "node:async_hooks" {
  export class AsyncLocalStorage<T> {
    run<R>(store: T, fn: () => R): R;
    getStore(): T | undefined;
  }
}
declare const process: { env: Record<string, string | undefined> };
