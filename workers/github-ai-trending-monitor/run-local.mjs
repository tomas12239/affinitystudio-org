import { runMonitor } from "./worker.mjs";

const push = process.argv.includes("--push");
const result = await runMonitor(process.env, { push });
process.stdout.write(`${result.report}\n`);

