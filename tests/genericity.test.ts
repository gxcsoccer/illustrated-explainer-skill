/**
 * 守「通用」这条线：管线本体（lib/、scripts/、template/）不许出现任何具体主题的字样，
 * 主题只能出现在项目根目录的 explainer.config.ts / explainer.plan.ts 和 examples/ 里。
 *
 * 这个用例只测工具箱自己，scripts/scaffold.ts 不会把它复制给使用者。
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

/** 用例通过 `npm test` 从仓库根目录跑。 */
const ROOT = process.cwd();
if (!existsSync(path.join(ROOT, "SKILL.md"))) {
  throw new Error(`请在仓库根目录运行 npm test（当前 cwd 是 ${ROOT}）`);
}

/** 出现在管线代码里就说明写死了主题。 */
const TOPIC_WORDS = ["故宫", "紫禁城", "Forbidden City", "午门", "太和殿", "琉璃瓦", "瓦当"];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".git") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|css|mjs|json)$/.test(entry)) out.push(full);
  }
  return out;
}

test("lib/ scripts/ template/ 里没有写死任何主题", () => {
  const offenders: string[] = [];
  for (const dir of ["lib", "scripts", "template"]) {
    for (const file of walk(path.join(ROOT, dir))) {
      const text = readFileSync(file, "utf8");
      for (const word of TOPIC_WORDS) {
        if (text.includes(word)) {
          offenders.push(`${path.relative(ROOT, file)} 含「${word}」`);
        }
      }
    }
  }
  assert.deepEqual(offenders, [], `管线代码里不该出现具体主题：\n${offenders.join("\n")}`);
});

test("lib/ 不依赖 explainer.plan：计划是脚本层的事", () => {
  const offenders: string[] = [];
  for (const file of walk(path.join(ROOT, "lib"))) {
    const text = readFileSync(file, "utf8");
    if (/from\s+"\.\.\/explainer\.plan"/.test(text)) {
      offenders.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(offenders, [], "lib/ 里不该 import explainer.plan");
});

test("只有 lib/config.ts 直接读配置，其它地方走 lib/config 的导出", () => {
  const readers: string[] = [];
  for (const dir of ["lib", "template"]) {
    for (const file of walk(path.join(ROOT, dir))) {
      const text = readFileSync(file, "utf8");
      if (/from\s+"(?:\.\.\/)+explainer\.config"|from\s+"@\/explainer\.config"/.test(text)) {
        readers.push(path.relative(ROOT, file));
      }
    }
  }
  assert.deepEqual(readers, ["lib/config.ts"]);
});

test("SKILL.md 有 YAML frontmatter，且 name/description 齐全", () => {
  const text = readFileSync(path.join(ROOT, "SKILL.md"), "utf8");
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(match, "SKILL.md 开头必须是 YAML frontmatter");
  const front = match![1];
  assert.match(front, /^name:\s*\S+/m, "frontmatter 缺 name");
  assert.match(front, /^description:\s*\S+/m, "frontmatter 缺 description");

  const name = /^name:\s*(.+)$/m.exec(front)![1].trim();
  assert.match(name, /^[a-z0-9-]+$/, "name 用小写连字符形式");

  const description = /^description:\s*([\s\S]+?)(?=\n[a-z-]+:|$)/m.exec(front)![1].trim();
  assert.ok(description.length >= 40, "description 要写清楚「什么时候用」");
  // 正文里可以拿故宫当例子，但 description 不该把技能绑死在某个主题上
  for (const word of ["故宫", "紫禁城"]) {
    assert.ok(!description.includes(word), `description 里不该出现「${word}」`);
  }
});
