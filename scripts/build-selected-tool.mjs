import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

async function writeChanged(file, content) {
  if (await readFile(file, "utf8").catch(() => null) === content) return;
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, content);
  await rename(temporary, file);
}

// This is an independent browser build, not an import in Next's client graph.
// Keep React external so hooks and elements use the hosting app's exact runtime.
export async function buildSelectedTool() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: ["components/blocks/face-swap/index.tsx"],
    bundle: true,
    write: false,
    platform: "browser",
    format: "cjs",
    target: ["es2020"],
    jsx: "automatic",
    minify: true,
    sourcemap: false,
    legalComments: "eof",
    metafile: true,
    external: ["react", "react/jsx-runtime"],
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_UPSCAYL_UPLOAD_CACHE_ENABLED": JSON.stringify(process.env.NEXT_PUBLIC_UPSCAYL_UPLOAD_CACHE_ENABLED ?? "true"),
    },
  });
  const imports = Object.values(result.metafile.outputs).flatMap(output => output.imports);
  if (imports.some(item => !["react", "react/jsx-runtime"].includes(item.path))) {
    throw new Error("Selected tool has an unsupported external dependency");
  }
  const source = `export function createTool(runtime) {\nconst module = { exports: {} };\nconst require = (name) => { if (!Object.hasOwn(runtime, name)) throw new Error("Unsupported tool dependency"); return runtime[name]; };\n${result.outputFiles[0].text}\nreturn module.exports.default;\n}\n`;
  const digest = createHash("sha256").update(source).digest("hex");
  const src = `/_tools/${digest}.js`;
  await writeChanged(path.join(root, "public", src), source);
  await writeChanged(path.join(root, ".generated/selected-tool.json"), JSON.stringify({ src }) + "\n");
  return { src, bytes: Buffer.byteLength(source) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildSelectedTool();
}
