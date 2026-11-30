import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename } from "node:path";

/**
 * Static site build. Scripts get content-hashed names (main-1a2b3c.js) and the page and the worker
 * URL are rewritten to match, so after a deploy a browser can never mix a cached old file with a new one.
 */
export async function build(outdir = "dist") {
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });
  const bundle = async (entry: string, define: Record<string, string> = {}) => {
    const result = await Bun.build({ entrypoints: [entry], outdir, target: "browser", minify: true, naming: "[name]-[hash].[ext]", define });
    if (!result.success) throw new Error(result.logs.join("\n"));
    return basename(result.outputs[0]!.path);
  };
  const worker = await bundle("apps/web/renderWorker.ts");
  const main = await bundle("apps/web/main.ts", { RENDER_WORKER_URL: JSON.stringify(`./${worker}`) });
  const html = await readFile("apps/web/index.html", "utf8");
  if (!html.includes('src="./main.js"')) throw new Error("index.html must load ./main.js");
  const version = main.replace(/^main-|\.js$/g, "");
  await writeFile(`${outdir}/index.html`, html.replace('src="./main.js"', `src="./${main}"`).replaceAll('.css"', `.css?v=${version}"`));
  await cp("apps/web/logo.png", `${outdir}/logo.png`);
  await cp("apps/web/styles", `${outdir}/styles`, { recursive: true });
}

if (import.meta.main) {
  await build();
  console.log("built -> dist/");
}
