import { AsyncLocalStorage } from 'node:async_hooks';

// Request-local only; never trust a browser-supplied task id for database ownership.
const generation = new AsyncLocalStorage<string>();
export const moderatedTaskId = () => generation.getStore();
export const runModeratedGeneration = <T>(id: string, action: () => T): T => generation.run(id, action);
