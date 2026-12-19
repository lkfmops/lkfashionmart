// Starts the standalone production server the way the Docker image does:
// static assets and public files are copied next to server.js first.
// Cross-platform replacement for `mkdir -p … && cp -a … && node server.js`.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";

const distDir = process.env.NEXT_DIST_DIR ?? ".next";
const standaloneWebDir = join(distDir, "standalone", "apps", "web");
const standaloneBuildDir = join(standaloneWebDir, distDir);

if (!existsSync(join(standaloneWebDir, "server.js"))) {
  console.error(
    `No standalone build in ${standaloneWebDir}. Run the production build first.`,
  );
  process.exit(1);
}
mkdirSync(join(standaloneBuildDir, "static"), { recursive: true });
cpSync(join(distDir, "static"), join(standaloneBuildDir, "static"), {
  recursive: true,
});
if (existsSync("public")) {
  mkdirSync(join(standaloneWebDir, "public"), { recursive: true });
  cpSync("public", join(standaloneWebDir, "public"), { recursive: true });
}

const server = spawn(process.execPath, [join(standaloneWebDir, "server.js")], {
  stdio: "inherit",
  env: process.env,
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code) => process.exit(code ?? 0));
