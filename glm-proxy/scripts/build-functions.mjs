/* 生成 CloudBase / FC 可直接上传的 zip。
 *
 * 平台要求入口写成「文件名.方法名」，不能带目录，所以打包时把适配器
 * 放到 zip 根目录的 index.js，并把核心移到 ./lib/glm-core.cjs。
 */
import { execFileSync } from "node:child_process";
import { chmod, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

async function build(name, srcIndex, handler) {
  const out = path.join(dist, name);
  await rm(out, { recursive: true, force: true });
  await mkdir(path.join(out, "lib"), { recursive: true });

  const src = await readFile(path.join(root, srcIndex), "utf8");
  const code = src.replace(
    /require\("\.\.\/lib\/glm-core\.cjs"\)/,
    'require("./lib/glm-core.cjs")',
  );
  await writeFile(path.join(out, "index.js"), code);
  await writeFile(
    path.join(out, "package.json"),
    `${JSON.stringify({ type: "commonjs" }, null, 2)}\n`,
  );
  await cp(path.join(root, "lib/glm-core.cjs"), path.join(out, "lib/glm-core.cjs"));

  const zip = path.join(dist, `${name}-glm-proxy.zip`);
  await rm(zip, { force: true });
  execFileSync("zip", ["-qr", zip, "."], { cwd: out });
  console.log(`✓ dist/${name}-glm-proxy.zip  入口：${handler}`);
}

await mkdir(dist, { recursive: true });
await build("cloudbase", "cloudbase/index.js", "index.main");
await build("fc", "fc/index.js", "index.handler");

/* HTTP 云函数（Web 函数）：zip 根目录要有可执行的 scf_bootstrap */
async function buildHttp() {
  const out = path.join(dist, "http");
  await rm(out, { recursive: true, force: true });
  await mkdir(path.join(out, "lib"), { recursive: true });
  const src = await readFile(path.join(root, "http/server.js"), "utf8");
  await writeFile(
    path.join(out, "server.js"),
    src.replace(/require\("\.\.\/lib\/glm-core\.cjs"\)/, 'require("./lib/glm-core.cjs")'),
  );
  await cp(path.join(root, "http/scf_bootstrap"), path.join(out, "scf_bootstrap"));
  await chmod(path.join(out, "scf_bootstrap"), 0o755);
  await writeFile(
    path.join(out, "package.json"),
    `${JSON.stringify({ type: "commonjs" }, null, 2)}\n`,
  );
  await cp(path.join(root, "lib/glm-core.cjs"), path.join(out, "lib/glm-core.cjs"));
  const zip = path.join(dist, "http-glm-proxy.zip");
  await rm(zip, { force: true });
  execFileSync("zip", ["-qr", zip, "."], { cwd: out });
  console.log("✓ dist/http-glm-proxy.zip  启动文件：scf_bootstrap → server.js");
}
await buildHttp();
