import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { dirname, extname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const globalVercelModules = join(dirname(process.execPath), "node_modules", "vercel", "node_modules");
const globalRequire = createRequire(join(globalVercelModules, "loader-anchor.cjs"));

function projectCandidate(specifier) {
  const base = resolvePath(projectRoot, "src", specifier.slice(2));
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.json`, join(base, "index.ts")];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const candidate = projectCandidate(specifier);
    if (!candidate) throw new Error(`Unable to resolve project import: ${specifier}`);
    return { url: pathToFileURL(candidate).href, shortCircuit: true };
  }

  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (specifier.startsWith("node:") || specifier.startsWith("file:")) throw error;
    return { url: pathToFileURL(globalRequire.resolve(specifier)).href, shortCircuit: true };
  }
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && extname(fileURLToPath(url)) === ".json") {
    const source = readFileSync(fileURLToPath(url), "utf8");
    return { format: "module", source: `export default ${source};`, shortCircuit: true };
  }
  if (url.startsWith("file:") && [".ts", ".tsx"].includes(extname(fileURLToPath(url)))) {
    const source = readFileSync(fileURLToPath(url), "utf8");
    return {
      format: "module",
      source: stripTypeScriptTypes(source, { mode: "transform", sourceMap: true }),
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
