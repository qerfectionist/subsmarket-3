#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureLocalInfrastructure } from "./ensure-local-infrastructure.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const venvDir = path.join(repoRoot, "backend", ".venv");
const python =
  process.platform === "win32"
    ? path.join(venvDir, "Scripts", "python.exe")
    : path.join(venvDir, "bin", "python");

if (!existsSync(python)) {
  console.error(`Python venv not found at ${python}`);
  process.exit(1);
}

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const backendDir = path.join(repoRoot, "backend");
const frontendDir = path.join(repoRoot, "frontend");
const backendPort = 8003;
const backendBaseUrl = `http://127.0.0.1:${backendPort}`;
const frontendPort = 5180;
const frontendBaseUrl = `http://127.0.0.1:${frontendPort}`;
const children = [];
let shuttingDown = false;

function isUp(url) {
  return new Promise((resolve) => {
    const request = http.get(url, (response) => {
      resolve(response.statusCode >= 200 && response.statusCode < 400);
      response.resume();
    });
    request.on("error", () => resolve(false));
    request.setTimeout(1500, () => {
      request.destroy();
      resolve(false);
    });
  });
}

async function waitUntilUp(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isUp(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function preflight() {
  const [backend, frontend] = await Promise.all([
    isUp(`${backendBaseUrl}/ready`),
    isUp(frontendBaseUrl)
  ]);
  if (backend && frontend) {
    console.log("Dev stack already running:");
    console.log(`  frontend  ${frontendBaseUrl}/`);
    console.log(`  backend   ${backendBaseUrl}/health`);
  }
  return { backend, frontend };
}

function start(name, command, args, options = {}) {
  const useShell = options.shell ?? process.platform === "win32";
  const child = spawn(command, args, {
    cwd: options.cwd ?? repoRoot,
    stdio: "inherit",
    env: { ...process.env, APP_ENV: "development", ...options.env },
    shell: useShell
  });
  child.on("exit", async (code) => {
    if (!code || shuttingDown) return;
    const stillHealthy =
      name === "backend"
        ? await isUp(`${backendBaseUrl}/health`)
        : await isUp(frontendBaseUrl);
    if (stillHealthy) {
      console.log(`[${name}] process exited, but service is still reachable — keeping dev session alive.`);
      return;
    }
    console.error(`[${name}] exited with code ${code}`);
    shutdown(code ?? 1);
  });
  children.push(child);
  return child;
}

function shutdown(code = 0) {
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

function openBrowser(url) {
  try {
    if (process.platform === "win32") {
      spawn("cmd.exe", ["/c", "start", "", url], { detached: true, stdio: "ignore" });
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" });
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
    }
  } catch {
    // ignore browser launch failures
  }
}

async function main() {
  const shouldOpen = process.argv.includes("--open");
  await ensureLocalInfrastructure();

  const status = await preflight();
  if (status.backend && status.frontend) {
    if (shouldOpen) {
      openBrowser(`http://localhost:${frontendPort}/`);
    }
    process.exit(0);
  }

  if (!status.backend) {
    console.log(`Starting backend on ${backendBaseUrl}`);
    start(
      "backend",
      python,
      [
        "-m",
        "uvicorn",
        "subsmarket.main:app",
        "--host",
        "127.0.0.1",
        "--port",
        String(backendPort),
        "--reload"
      ],
      { cwd: backendDir, shell: false, env: { DEV_AUTH_ENABLED: "true" } }
    );
    console.log("Waiting for backend readiness...");
    await waitUntilUp(`${backendBaseUrl}/ready`);
    console.log("Backend is ready.");
  }

  if (!status.frontend) {
    console.log(`Starting frontend on ${frontendBaseUrl}`);
    // SUBS_LAN=1 (start-phone.bat): listen on the local network so a phone can open it.
    const lan = process.env.SUBS_LAN === "1";
    start("frontend", npmCmd, lan ? ["run", "dev", "--", "--host"] : ["run", "dev"], {
      cwd: frontendDir,
      shell: true
    });
    if (shouldOpen) {
      console.log("Waiting for frontend readiness...");
      await waitUntilUp(`${frontendBaseUrl}/`);
    }
  }

  if (shouldOpen) {
    console.log("\n========================================================");
    console.log("  SubsMarket 3.0 запущен и готов к работе!");
    console.log(`  Frontend: http://localhost:${frontendPort}/`);
    console.log(`  Backend:  ${backendBaseUrl}/`);
    console.log("========================================================\n");
    if (process.env.SUBS_LAN === "1") {
      const addresses = Object.values(os.networkInterfaces())
        .flat()
        .filter((item) => item && item.family === "IPv4" && !item.internal)
        .map((item) => item.address);
      console.log("  С телефона (та же Wi-Fi сеть):");
      for (const address of addresses) console.log(`    http://${address}:${frontendPort}/`);
      console.log("========================================================\n");
    }
    openBrowser(`http://localhost:${frontendPort}/`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
