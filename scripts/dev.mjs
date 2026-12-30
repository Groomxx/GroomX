import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const mode = process.argv[2] ?? "both";
const commands =
  mode === "backend"
    ? [["--prefix", "backend", "run", "dev"]]
    : mode === "frontend"
      ? [["--prefix", "frontend", "run", "dev"]]
      : [
          ["--prefix", "backend", "run", "dev"],
          ["--prefix", "frontend", "run", "dev:lan"],
        ];

const children = commands.map((args) =>
  spawn(npm, args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: false,
  }),
);

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(code);
}

for (const child of children) {
  child.on("exit", (code) => {
    if (!stopping) stop(code ?? 0);
  });
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
