import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

function currentCommit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    const head = readFileSync(resolve(".git", "HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) return head;
    const ref = head.slice(5);
    const refPath = resolve(".git", ref);
    if (existsSync(refPath)) return readFileSync(refPath, "utf8").trim();
    const packedRefs = readFileSync(resolve(".git", "packed-refs"), "utf8");
    const packedRef = packedRefs
      .split(/\r?\n/)
      .find((line) => line.endsWith(` ${ref}`));
    if (packedRef) return packedRef.split(" ")[0];
    return "local-uncommitted";
  } catch {
    return "local-uncommitted";
  }
}

const commit = currentCommit();
const buildId = `${new Date().toISOString().replace(/[-:.]/g, "")}-${commit.slice(0, 8)}-${randomUUID().slice(0, 8)}`;
const manifest = `${JSON.stringify({ buildId, commit, builtAt: new Date().toISOString() }, null, 2)}\n`;

export default defineConfig({
  base: "./",
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildId),
    __APP_COMMIT__: JSON.stringify(commit),
  },
  plugins: [
    {
      name: "christmas-build-manifest",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (!request.url?.split("?")[0].endsWith("/version.json")) {
            next();
            return;
          }
          response.setHeader("Content-Type", "application/json; charset=utf-8");
          response.end(manifest);
        });
      },
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: manifest,
        });
      },
    },
  ],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
        },
      },
    },
  },
  server: {
    port: 5173,
  },
  test: {
    exclude: ["e2e/**", "node_modules/**", "dist/**"],
  },
});
