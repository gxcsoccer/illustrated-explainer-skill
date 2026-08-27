/**
 * 脚手架的行为：产物齐全、主题只落在两个文件里、工具箱自测用例不会被复制出去、
 * 目标目录非空时默认拒绝写入。
 *
 * 这个用例只测工具箱自己，scripts/scaffold.ts 不会把它复制给使用者。
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";

/** 用例通过 `npm test` 从仓库根目录跑。 */
const ROOT = process.cwd();
if (!existsSync(path.join(ROOT, "SKILL.md"))) {
  throw new Error(`请在仓库根目录运行 npm test（当前 cwd 是 ${ROOT}）`);
}
const TMP = path.join(ROOT, ".tmp");

function scaffold(target: string, extra: string[] = []) {
  return spawnSync(
    process.execPath,
    ["--import", "tsx", path.join(ROOT, "scripts", "scaffold.ts"), target, ...extra],
    { cwd: ROOT, encoding: "utf8" },
  );
}

after(() => rmSync(TMP, { recursive: true, force: true }));

test("用 --topic 生成的项目结构齐全", () => {
  const target = path.join(TMP, "topic-app");
  rmSync(target, { recursive: true, force: true });
  const result = scaffold(target, ["--topic", "一杯手冲咖啡是怎么做出来的"]);
  assert.equal(result.status, 0, `脚手架失败：${result.stderr}${result.stdout}`);

  for (const file of [
    "package.json",
    "tsconfig.json",
    "next.config.mjs",
    ".gitignore",
    "README.md",
    "explainer.config.ts",
    "explainer.plan.ts",
    "app/page.tsx",
    "app/explainer.tsx",
    "app/layout.tsx",
    "app/globals.css",
    "app/api/page/route.ts",
    "lib/ids.ts",
    "lib/marker.ts",
    "lib/prompts.ts",
    "lib/codex.ts",
    "lib/pages.ts",
    "lib/plan.ts",
    "lib/store.ts",
    "lib/config.ts",
    "lib/manifest.ts",
    "lib/generated-manifest.ts",
    "scripts/pregenerate.ts",
    "scripts/preview-markers.ts",
    "public/generated/.gitkeep",
  ]) {
    assert.ok(existsSync(path.join(target, file)), `缺文件：${file}`);
  }

  const pkg = JSON.parse(readFileSync(path.join(target, "package.json"), "utf8"));
  assert.equal(pkg.name, "topic-app");
  assert.deepEqual(Object.keys(pkg.scripts).sort(), [
    "build",
    "dev",
    "pregenerate",
    "preview",
    "start",
    "test",
  ]);
  assert.ok(pkg.dependencies.next && pkg.dependencies.pngjs);
});

test("主题只出现在 explainer.config.ts / explainer.plan.ts / README.md 里", () => {
  const target = path.join(TMP, "topic-app");
  const topic = "一杯手冲咖啡是怎么做出来的";
  const hits: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (entry === "node_modules") continue;
      if (readdirSync(dir, { withFileTypes: true }).find((d) => d.name === entry)?.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx|css|mjs|json|md)$/.test(entry)) {
        if (readFileSync(full, "utf8").includes(topic)) hits.push(path.relative(target, full));
      }
    }
  };
  walk(target);
  assert.deepEqual(hits.sort(), ["README.md", "explainer.config.ts", "explainer.plan.ts"]);
});

test("只测工具箱的用例不会被复制出去", () => {
  const target = path.join(TMP, "topic-app");
  const copied = readdirSync(path.join(target, "tests")).sort();
  assert.deepEqual(copied, [
    "ids.test.ts",
    "marker.test.ts",
    "plan.test.ts",
    "prompts.test.ts",
    "request.test.ts",
  ]);
});

test("--example gugong 会把示例配置落进去，并把 ../../lib 改成 ./lib", () => {
  const target = path.join(TMP, "example-app");
  rmSync(target, { recursive: true, force: true });
  const result = scaffold(target, ["--example", "gugong"]);
  assert.equal(result.status, 0, `脚手架失败：${result.stderr}${result.stdout}`);

  const config = readFileSync(path.join(target, "explainer.config.ts"), "utf8");
  const plan = readFileSync(path.join(target, "explainer.plan.ts"), "utf8");
  assert.ok(config.includes('from "./lib/config"'), "config 的 import 没改成 ./lib/");
  assert.ok(plan.includes('from "./lib/plan"'), "plan 的 import 没改成 ./lib/");
  assert.ok(!config.includes("../../lib/"));
  assert.ok(!plan.includes("../../lib/"));
  assert.ok(plan.includes("午门"), "示例计划应该带着故宫的下钻点");
});

test("目标目录非空时默认拒绝，加 --force 才写", () => {
  const target = path.join(TMP, "occupied");
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  writeFileSync(path.join(target, "keep-me.txt"), "hi", "utf8");

  const refused = scaffold(target, ["--topic", "随便什么主题"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr + refused.stdout, /非空/);
  assert.ok(!existsSync(path.join(target, "package.json")), "拒绝时不该写任何东西");

  const forced = scaffold(target, ["--topic", "随便什么主题", "--force"]);
  assert.equal(forced.status, 0, `--force 应该成功：${forced.stderr}`);
  assert.ok(existsSync(path.join(target, "package.json")));
  assert.ok(existsSync(path.join(target, "keep-me.txt")), "原有文件不该被删掉");
});

test("--topic 与 --example 互斥，未知选项要报错", () => {
  const target = path.join(TMP, "never");
  const both = scaffold(target, ["--topic", "x", "--example", "gugong"]);
  assert.notEqual(both.status, 0);
  assert.match(both.stderr + both.stdout, /只能用一个/);

  const unknown = scaffold(target, ["--nope"]);
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr + unknown.stdout, /不认识的选项/);
});

test("--topic 超长会被拦住（spec §5：1–300 字）", () => {
  const target = path.join(TMP, "never2");
  const result = scaffold(target, ["--topic", "咖".repeat(301)]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /1–300/);
});
