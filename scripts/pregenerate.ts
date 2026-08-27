/**
 * 离线预生成：把 explainer.plan.ts 里的首页和所有下钻页出好，
 * 写进 public/generated/<id>.png，并生成 lib/generated-manifest.ts。
 *
 * Vercel 上没有 Codex，线上靠的就是这批随仓库发布的图片。
 *
 * 用法：
 *   npm run pregenerate                        # 缺哪页补哪页
 *   npm run pregenerate -- --plan              # 只打印 id 树，不出图
 *   npm run pregenerate -- --only 岩浆          # 只出标签里含该关键字的页
 *   npm run pregenerate -- --force --only 岩浆  # 重出某一页（--force 只作用于 --only 命中的页）
 *   npm run pregenerate -- --manifest-only     # 只按磁盘现状重写清单
 *   PREGEN_CONCURRENCY=3 npm run pregenerate   # 同层并行度，默认 3
 */

import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PLAN } from "../explainer.plan";
import { CACHE_VERSION, DEFAULT_QUERY, GENERATED_DIR_SEGMENTS } from "../lib/config";
import type { Manifest, ManifestPage } from "../lib/manifest";
import { readPngSize } from "../lib/marker";
import { resolvePage } from "../lib/pages";
import { flattenPlan, type PlannedPage } from "../lib/plan";
import { imagePathForId } from "../lib/store";

const ROOT = process.cwd();
const LOG_DIR = path.join(ROOT, "logs");
const MANIFEST_TS = path.join(ROOT, "lib", "generated-manifest.ts");
const MANIFEST_JSON = path.join(ROOT, ...GENERATED_DIR_SEGMENTS, "manifest.json");

const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const PLAN_ONLY = args.includes("--plan");
const MANIFEST_ONLY = args.includes("--manifest-only");
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
const CONCURRENCY = Math.max(1, Number(process.env.PREGEN_CONCURRENCY ?? 3));

function shouldForce(planned: PlannedPage): boolean {
  // --force 只作用于通过 --only 过滤的页面：否则 `--force --only X` 会顺手把父页重出一遍。
  return FORCE && (!ONLY || planned.label.includes(ONLY));
}

async function generateOne(planned: PlannedPage): Promise<"cached" | "generated"> {
  mkdirSync(LOG_DIR, { recursive: true });
  const logPath = path.join(LOG_DIR, `${planned.id}.log`);
  const logStream = createWriteStream(logPath, { flags: "a" });
  const started = Date.now();
  try {
    const { cached } = await resolvePage(planned.request, {
      force: shouldForce(planned),
      serialize: false,
      onLog: (chunk) => logStream.write(chunk),
    });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(
      cached
        ? `  ✓ 命中缓存  ${planned.label}  ${planned.id}`
        : `  ✓ 已生成    ${planned.label}  ${planned.id}  (${seconds}s, 日志 logs/${planned.id}.log)`,
    );
    return cached ? "cached" : "generated";
  } finally {
    logStream.end();
  }
}

async function runPool(items: PlannedPage[]): Promise<void> {
  let cursor = 0;
  const failures: string[] = [];
  const workers = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (cursor < items.length) {
      const planned = items[cursor++];
      try {
        await generateOne(planned);
      } catch (error) {
        const message = (error as Error).message;
        console.error(`  ✗ 失败      ${planned.label}  ${planned.id}\n    ${message}`);
        failures.push(`${planned.label} (${planned.id}): ${message}`);
      }
    }
  });
  await Promise.all(workers);
  if (failures.length > 0) {
    throw new Error(`有 ${failures.length} 页没能生成：\n - ${failures.join("\n - ")}`);
  }
}

function writeManifest(levels: PlannedPage[][]): ManifestPage[] {
  const pages: ManifestPage[] = [];
  for (const level of levels) {
    for (const planned of level) {
      const file = imagePathForId(planned.id);
      if (!existsSync(file) || statSync(file).size === 0) {
        console.warn(`  ! 跳过清单（磁盘上没有图片）：${planned.label} ${planned.id}`);
        continue;
      }
      const size = readPngSize(readFileSync(file));
      const relative = path.relative(ROOT, file).split(path.sep).join("/");
      if (planned.request.kind === "first") {
        pages.push({
          kind: "first",
          id: planned.id,
          label: planned.label,
          file: relative,
          depth: planned.depth,
          width: size.width,
          height: size.height,
          query: planned.request.query,
        });
      } else {
        pages.push({
          kind: "child",
          id: planned.id,
          label: planned.label,
          file: relative,
          depth: planned.depth,
          width: size.width,
          height: size.height,
          parentId: planned.request.parentId,
          parentClick: planned.request.parentClick,
        });
      }
    }
  }

  const manifest: Manifest = {
    version: CACHE_VERSION,
    defaultQuery: DEFAULT_QUERY,
    generatedAt: new Date().toISOString(),
    pages,
  };

  writeFileSync(
    MANIFEST_TS,
    `// 由 \`npm run pregenerate\` 自动生成，请不要手工修改。\n` +
      `import type { Manifest } from "./manifest";\n\n` +
      `export const GENERATED_MANIFEST: Manifest = ${JSON.stringify(manifest, null, 2)};\n`,
    "utf8",
  );
  mkdirSync(path.dirname(MANIFEST_JSON), { recursive: true });
  writeFileSync(MANIFEST_JSON, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return pages;
}

async function main(): Promise<void> {
  const levels = flattenPlan(PLAN);
  const total = levels.reduce((sum, level) => sum + level.length, 0);

  if (DEFAULT_QUERY && DEFAULT_QUERY.trim() !== PLAN.query.trim()) {
    console.warn(
      `  ! 提醒：explainer.config.ts 的 defaultQuery 和 explainer.plan.ts 的 query 不一致，\n` +
        `    首屏会去取一张没有预生成的页面。两边保持一致，或把 defaultQuery 设成 null。\n`,
    );
  }

  console.log(`预生成计划（缓存版本 ${CACHE_VERSION}，共 ${total} 页，同层并行 ${CONCURRENCY}）：`);
  for (const level of levels) {
    for (const planned of level) {
      const mark = existsSync(imagePathForId(planned.id)) ? "有" : "缺";
      console.log(`  [${mark}] 深度 ${planned.depth}  ${planned.id}  ${planned.label}`);
    }
  }

  if (PLAN_ONLY) return;

  if (!MANIFEST_ONLY) {
    for (const [depth, level] of levels.entries()) {
      // --only 只过滤本层要出的图；深度 0 不过滤，因为子页依赖父图存在。
      const todo = ONLY && depth > 0 ? level.filter((page) => page.label.includes(ONLY)) : level;
      if (todo.length === 0) continue;
      console.log(`\n== 深度 ${depth}：${todo.length} 页 ==`);
      await runPool(todo);
    }
  }

  console.log("\n写清单 …");
  const pages = writeManifest(levels);
  console.log(
    `清单已写入 lib/generated-manifest.ts 与 ${GENERATED_DIR_SEGMENTS.join("/")}/manifest.json，共 ${pages.length} 页：`,
  );
  for (const page of pages) {
    console.log(`  ${page.id}  ${page.file}  (${page.width}x${page.height})  ${page.label}`);
  }
}

main().catch((error) => {
  console.error(`\n预生成失败：${(error as Error).message}`);
  process.exit(1);
});
