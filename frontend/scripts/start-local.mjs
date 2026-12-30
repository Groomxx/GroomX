import { networkInterfaces } from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const mode = process.argv[2] ?? "emulator";
const extraArgs = process.argv.slice(3);
const frontendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function getLanAddress() {
  const interfacesByName = networkInterfaces();
  const preferredNames = ["Wi-Fi", "WLAN", "Ethernet", "en0", "eth0"];
  for (const name of preferredNames) {
    for (const address of interfacesByName[name] ?? []) {
      if (address.family === "IPv4" && !address.internal) {
        return address.address;
      }
    }
  }
  for (const interfaces of Object.values(interfacesByName)) {
    for (const address of interfaces ?? []) {
      if (address.family === "IPv4" && !address.internal) {
        return address.address;
      }
    }
  }
  return null;
}

let apiUrl;
if (mode === "lan") {
  const lanAddress = getLanAddress();
  if (!lanAddress) {
    console.error("No LAN IPv4 address was found. Connect Wi-Fi or Ethernet and try again.");
    process.exit(1);
  }
  apiUrl = `http://${lanAddress}:3000`;
} else if (mode === "emulator") {
  apiUrl = "http://10.0.2.2:3000";
} else {
  console.error(`Unknown mode "${mode}". Use "emulator" or "lan".`);
  process.exit(1);
}

console.log(`GroomX Expo starting with local API: ${apiUrl}`);
const expoCli = resolve(frontendDirectory, "node_modules", "expo", "bin", "cli");
const child = spawn(process.execPath, [expoCli, "start", ...extraArgs], {
  cwd: frontendDirectory,
  env: { ...process.env, EXPO_PUBLIC_API_URL: apiUrl },
  stdio: "inherit",
  shell: false,
});

child.on("exit", (code) => process.exit(code ?? 0));
