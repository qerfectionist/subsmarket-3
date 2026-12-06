#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";

const repoRoot = process.cwd();
const startTime = performance.now();
const stagedOnly = process.argv.includes("--staged");

// 1. Collect modified/staged/untracked files
const gitArgs = stagedOnly
  ? ["diff", "--cached", "--name-status", "--diff-filter=ACM"]
  : ["status", "--porcelain"];
const gitResult = spawnSync("git", gitArgs, {
  cwd: repoRoot,
  encoding: "utf8",
});

if (gitResult.error) {
  console.error(`❌ FAILED: git:0 - Git status check failed: ${gitResult.error.message}`);
  process.exit(1);
}

const rawLines = gitResult.stdout.split("\n").map((l) => l.trimEnd()).filter(Boolean);
const changedFiles = [];
const newFiles = new Set();

for (const line of rawLines) {
  let statusCode = "";
  let filePath = "";
  if (stagedOnly) {
    const parts = line.split("\t");
    statusCode = (parts[0] || "").trim();
    filePath = (parts[parts.length - 1] || "").trim();
  } else {
    statusCode = line.slice(0, 2);
    const rawPath = line.slice(3).trim();
    filePath = rawPath.includes("->") ? rawPath.split("->")[1].trim() : rawPath;
  }

  const normalized = filePath.replace(/^["']|["']$/g, "").replace(/\\/g, "/");
  const fullPath = path.resolve(repoRoot, normalized);

  if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
    changedFiles.push(normalized);
    if (statusCode.includes("?") || statusCode.startsWith("A")) {
      newFiles.add(normalized);
    }
  }
}

const errors = [];
const warnings = [];
const codeExts = new Set([".ts", ".tsx", ".py", ".css", ".js", ".mjs"]);

const CANONICAL_SIZES = new Set([
  "var(--app-size-hero)",
  "var(--app-size-screen)",
  "var(--app-size-section)",
  "var(--app-size-card)",
  "var(--app-size-body)",
  "var(--app-size-input)",
  "var(--app-size-caption)",
  "var(--app-size-label)",
  "var(--app-size-micro)",
  "inherit",
]);
const CANONICAL_WEIGHTS = new Set([
  "var(--app-weight-regular)",
  "var(--app-weight-medium)",
  "var(--app-weight-semibold)",
  "var(--app-weight-bold)",
  "400",
  "500",
  "600",
  "700",
  "inherit",
]);
const NON_SF_FONT_RE =
  /(Universal\s*Sans|UniversalSans|["']Inter["']|family=Inter|Helvetica|Arial|Segoe\s*UI|Roboto|Menlo|Consolas|Monaco|Geist\s*Mono|Manrope|fonts\.googleapis|@font-face)/i;
const STALE_DARK_BG_RE = /background(?:-color)?\s*:[^;]*#(0f0f10|151516)\b/i;

// 2. Anti-Monolith, Typography, Font & Domain Invariant Gates
for (const relFile of changedFiles) {
  const ext = path.extname(relFile);
  if (!codeExts.has(ext) || relFile.endsWith("openapi.ts")) continue;

  const fullPath = path.join(repoRoot, relFile);
  const content = fs.readFileSync(fullPath, "utf8");
  const fileLines = content.split(/\r?\n/);
  const lineCount = fileLines.length;
  const isNew = newFiles.has(relFile);

  // 2a. Line count guardrails
  if (lineCount >= 1000) {
    errors.push({
      file: relFile,
      line: 1,
      message: `File exceeds 1000 lines (${lineCount} lines) [Rule 17 monolith violation]`,
    });
  } else if (isNew && lineCount > 700) {
    errors.push({
      file: relFile,
      line: 1,
      message: `New file exceeds 700 lines (${lineCount} lines) — split into sub-modules before committing`,
    });
  } else if (isNew && lineCount > 400) {
    warnings.push(`${relFile}: new file is ${lineCount} lines (>400 target — split if not a cohesive screen)`);
  } else if (lineCount >= 850) {
    warnings.push(`${relFile}: ${lineCount} lines (close to 1000-line hard limit — plan split)`);
  }

  // 2b. Reuse-First reminder on newly created UI styles/components
  if (
    isNew &&
    ((relFile.startsWith("frontend/src/styles/") && ext === ".css") ||
      (relFile.startsWith("frontend/src/components/") && ext === ".tsx"))
  ) {
    warnings.push(
      `Reuse-First check (${relFile}): confirm no existing primitive in ui.tsx / ListingCard / screens-*.css covers this`
    );
  }

  // 2c. Frontend CSS Typography & SF Pro Font Gate
  const isProdStyle =
    relFile.startsWith("frontend/src/styles/") &&
    ext === ".css" &&
    !relFile.endsWith("tokens.css") &&
    !relFile.includes("cards-showcase") &&
    !relFile.includes("master-family-card") &&
    !relFile.includes("dev-");

  if (isProdStyle) {
    fileLines.forEach((line, idx) => {
      if (NON_SF_FONT_RE.test(line)) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `Non-SF font forbidden — use var(--app-font-family) or var(--app-font-mono)`,
        });
      }
      if (STALE_DARK_BG_RE.test(line)) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `Stale dark background hex — use var(--app-bg) or var(--app-surface-inset)`,
        });
      }
      const m = line.match(/^\s*(font-size|font-weight)\s*:\s*([^;]+)/i);
      if (!m) return;
      const prop = m[1].toLowerCase();
      const rawVal = m[2].replace(/\s*!important$/i, "").trim();
      if (
        prop === "font-size" &&
        !CANONICAL_SIZES.has(rawVal) &&
        !(relFile.endsWith("screens-typography.css") && rawVal === "100%")
      ) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `Non-canonical font-size "${rawVal}" — use var(--app-size-hero|screen|section|card|body|input|caption|label|micro)`,
        });
      } else if (prop === "font-weight" && !CANONICAL_WEIGHTS.has(rawVal)) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `Non-canonical font-weight "${rawVal}" — use var(--app-weight-regular|medium|semibold|bold)`,
        });
      }
    });
  } else if (relFile.startsWith("frontend/src/") && (ext === ".ts" || ext === ".tsx")) {
    fileLines.forEach((line, idx) => {
      if (NON_SF_FONT_RE.test(line) && !/ariaLabel/.test(line)) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `Non-SF font forbidden — use var(--app-font-family) or var(--app-font-mono)`,
        });
      }
    });
  }

  // 2d. Backend domain invariants
  if (relFile.startsWith("backend/src/") && ext === ".py") {
    const isFamilies = relFile.startsWith("backend/src/subsmarket/families/");
    fileLines.forEach((line, idx) => {
      if (/\.astext\b/.test(line)) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `Forbidden .astext — use Column.payload["key"].as_string()`,
        });
      }
      if (isFamilies && /\bdb\.commit\s*\(/.test(line)) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `Forbidden db.commit() in families domain — use db.flush()`,
        });
      }
      if (
        isFamilies &&
        !relFile.endsWith("calendar.py") &&
        /\b(datetime\.now|date\.today|datetime\.utcnow)\s*\(/.test(line)
      ) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `Use kz_today() or utcnow() instead of naive datetime/date calls`,
        });
      }
      if (
        relFile === "backend/src/subsmarket/families/service.py" &&
        /^\s*(async\s+)?(def|class)\s+/.test(line)
      ) {
        errors.push({
          file: relFile,
          line: idx + 1,
          message: `families/service.py is a re-export facade only — move logic to domain module`,
        });
      }
    });
  }
}

// 3. Python Linting (Ruff on modified Python files)
const pyFiles = changedFiles.filter((f) => f.endsWith(".py"));
if (pyFiles.length > 0) {
  const ruffResult = spawnSync(
    "node",
    ["scripts/run-python.mjs", "-m", "ruff", "check", ...pyFiles],
    { cwd: repoRoot, encoding: "utf8" }
  );

  if (ruffResult.status !== 0) {
    const output = (ruffResult.stdout || "") + "\n" + (ruffResult.stderr || "");
    const ruffLines = output.split("\n").map((l) => l.trim()).filter(Boolean);
    let matched = false;
    for (const rLine of ruffLines) {
      const match = rLine.match(/^([^:\n]+):(\d+):(?:\d+:)?\s*(.+)$/);
      if (match) {
        matched = true;
        errors.push({
          file: match[1].replace(/\\/g, "/"),
          line: match[2],
          message: match[3],
        });
      }
    }
    if (!matched) {
      errors.push({
        file: pyFiles[0],
        line: 1,
        message: (output.trim().split("\n")[0] || "Ruff check failed").slice(0, 150),
      });
    }
  }
}

// 4. TypeScript Type Checking (tsc on frontend if TS files changed)
const tsFiles = changedFiles.filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"));
if (tsFiles.length > 0) {
  const localTsc = path.join(repoRoot, "frontend", "node_modules", "typescript", "bin", "tsc");
  let tscCmd = "node";
  let tscArgs = [localTsc, "-b", "frontend"];

  if (!fs.existsSync(localTsc)) {
    tscCmd = "npx";
    tscArgs = ["--prefix", "frontend", "tsc", "-b"];
  }

  const tscResult = spawnSync(tscCmd, tscArgs, {
    cwd: repoRoot,
    encoding: "utf8",
  });

  if (tscResult.status !== 0) {
    const output = (tscResult.stdout || "") + "\n" + (tscResult.stderr || "");
    const tscLines = output.split("\n").map((l) => l.trim()).filter(Boolean);
    let matched = false;
    for (const tLine of tscLines) {
      const m1 = tLine.match(/^([^(:\n]+)\((\d+),\d+\):\s*(?:error\s+TS\d+:\s*)?(.+)$/);
      const m2 = tLine.match(/^([^:\n]+):(\d+):\d+\s*-\s*(?:error\s+TS\d+:\s*)?(.+)$/);
      const m = m1 || m2;
      if (m) {
        matched = true;
        errors.push({
          file: m[1].replace(/\\/g, "/"),
          line: m[2],
          message: m[3],
        });
      }
    }
    if (!matched) {
      errors.push({
        file: tsFiles[0],
        line: 1,
        message: (output.trim().split("\n")[0] || "TypeScript type check failed").slice(0, 150),
      });
    }
  }
}

// 5. Output Results (concise, compressed, max 5 errors)
const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);
const totalFiles = changedFiles.length;

const uniqueErrors = [];
const seen = new Set();
for (const err of errors) {
  const key = `${err.file}:${err.line}:${err.message}`;
  if (!seen.has(key)) {
    seen.add(key);
    uniqueErrors.push(err);
  }
}

if (warnings.length > 0) {
  for (const w of warnings.slice(0, 5)) {
    console.log(`⚠️  WARN: ${w}`);
  }
}

if (uniqueErrors.length === 0) {
  console.log(`✅ VERIFY OK (0 errors, ${totalFiles} files checked in ${elapsed}s)`);
  process.exit(0);
} else {
  for (const err of uniqueErrors.slice(0, 5)) {
    console.log(`❌ FAILED: ${err.file}:${err.line} - ${err.message}`);
  }
  if (uniqueErrors.length > 5) {
    console.log(`... and ${uniqueErrors.length - 5} more error(s) truncated.`);
  }
  process.exit(1);
}
