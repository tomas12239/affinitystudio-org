import { AsyncLocalStorage } from 'node:async_hooks';
// Independent identity: do not enable moderation or change billing branches.
const submission = new AsyncLocalStorage<string>();
export const submittedTaskId = () => submission.getStore();
export const runGenerationSubmission = <T>(id: string, action: () => T): T => submission.run(id, action);
