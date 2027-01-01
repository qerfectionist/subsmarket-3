import react from "@vitejs/plugin-react";
import ts from "typescript";
import { defineConfig, type PluginOption } from "vite";
import { visualizer } from "rollup-plugin-visualizer";

/** Remove `data-testid` JSX attributes in production builds to keep DOM clean from scraper hooks. */
function stripDataTestIdPlugin(): PluginOption {
  return {
    name: "subsmarket-strip-data-testid",
    apply: "build",
    enforce: "pre",
    transform(code, id) {
      const cleanId = id.split("?")[0];
      if (!cleanId.endsWith(".tsx") || cleanId.includes("node_modules") || !code.includes("data-testid")) {
        return null;
      }
      const sourceFile = ts.createSourceFile(cleanId, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const ranges: Array<[number, number]> = [];
      const visit = (node: ts.Node) => {
        if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === "data-testid") {
          ranges.push([node.getFullStart(), node.getEnd()]);
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
      if (ranges.length === 0) return null;
      ranges.sort((a, b) => b[0] - a[0]);
      let out = code;
      for (const [start, end] of ranges) {
        out = out.slice(0, start) + out.slice(end);
      }
      return { code: out, map: null };
    }
  };
}

export default defineConfig(({ mode }) => {
  const plugins: PluginOption[] = [stripDataTestIdPlugin(), react()];

  if (mode === "analyze" || process.env.ANALYZE === "true") {
    plugins.push(
      visualizer({
        filename: "dist/stats.html",
        open: false,
        gzipSize: true,
        brotliSize: true
      })
    );
  }

  return {
    plugins,
    server: {
      port: 5180,
      strictPort: true,
      // On a phone (start-phone.bat) the page host is the PC's address, not 127.0.0.1.
      hmr: process.env.SUBS_LAN === "1" ? undefined : { host: "127.0.0.1", clientPort: 5180 },
      allowedHosts: true,
      proxy: {
        "/api": {
          target: "http://127.0.0.1:8003",
          changeOrigin: true
        },
        "/health": {
          target: "http://127.0.0.1:8003",
          changeOrigin: true
        },
        "/ready": {
          target: "http://127.0.0.1:8003",
          changeOrigin: true
        }
      }
    },
    build: {
      sourcemap: false,
      rolldownOptions: {
        output: {
          minify: {
            compress: {
              dropConsole: true,
              dropDebugger: true
            }
          },
          manualChunks(id) {
            if (!id.includes("node_modules")) return;
            if (id.includes("@iconify-icons/fluent-emoji")) return "avatars-icons";
            if (id.includes("@iconify-icons/solar") || id.includes("@iconify/react")) {
              return "ui-icons";
            }
            if (id.includes("gsap")) return "motion";
            if (id.includes("@sentry")) return "sentry";
            if (id.includes("@tanstack/react-query")) return "query";
            if (id.includes("sf-symbols-lib")) return "symbols";
            if (id.includes("react-dom") || id.includes("react/")) return "react";
          }
        }
      }
    }
  };
});
