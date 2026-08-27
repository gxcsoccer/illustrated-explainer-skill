/**
 * 把这套管线落到一个新的 Next.js 项目里。
 *
 * 用法：
 *   npx tsx scripts/scaffold.ts <目标目录> [选项]
 *
 * 选项：
 *   --topic "<主题>"     用这个主题填好 explainer.config.ts / explainer.plan.ts
 *   --example <名字>     用 examples/<名字> 下的配置与计划（如 gugong）
 *   --name <包名>        package.json 的 name，默认取目标目录名
 *   --force             目标目录非空时也继续（会覆盖同名文件）
 *
 * 复制过去的东西：lib/（管线）、scripts/（预生成与红圈预览）、app/（界面与唯一接口）、
 * tests/（可复用的用例）、配置与计划两个文件、package.json / tsconfig.json / next.config.mjs / .gitignore。
 */

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** 本仓库根目录：从脚本自身的位置推，不依赖调用时的 cwd。 */
const SKILL_ROOT = path.resolve(__dirname, "..");

/** 只测工具箱本身、不适合复制给使用者的用例。 */
const TOOLKIT_ONLY_TESTS = new Set([
  "genericity.test.ts",
  "scaffold.test.ts",
  "gugong-compat.test.ts",
]);

/** 与本仓库 verify 过的版本保持一致。 */
const DEPS = {
  next: "15.5.24",
  pngjs: "7.0.0",
  react: "19.2.0",
  "react-dom": "19.2.0",
};
const DEV_DEPS = {
  "@types/node": "20.19.9",
  "@types/pngjs": "6.0.5",
  "@types/react": "19.2.2",
  "@types/react-dom": "19.2.1",
  tsx: "4.20.6",
  typescript: "5.9.3",
};

interface Options {
  target: string;
  topic?: string;
  example?: string;
  name?: string;
  force: boolean;
}

function parseArgs(argv: string[]): Options {
  const positional: string[] = [];
  const options: Partial<Options> = { force: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--force") options.force = true;
    else if (arg === "--topic") options.topic = argv[++i];
    else if (arg === "--example") options.example = argv[++i];
    else if (arg === "--name") options.name = argv[++i];
    else if (arg.startsWith("--")) throw new Error(`不认识的选项：${arg}`);
    else positional.push(arg);
  }
  if (positional.length !== 1) {
    throw new Error("用法：npx tsx scripts/scaffold.ts <目标目录> [--topic \"主题\"] [--example gugong] [--name 包名] [--force]");
  }
  if (options.topic && options.example) {
    throw new Error("--topic 和 --example 只能用一个");
  }
  return { ...options, force: options.force ?? false, target: path.resolve(positional[0]) };
}

function assertSafeTarget(target: string, force: boolean): void {
  if (!existsSync(target)) return;
  const entries = readdirSync(target).filter((name) => name !== ".git");
  if (entries.length > 0 && !force) {
    throw new Error(
      `目标目录非空：${target}\n里面已经有 ${entries.length} 项（${entries.slice(0, 5).join(", ")}…）。\n` +
        `确认要往里面写、并允许覆盖同名文件，就加 --force。`,
    );
  }
}

function configSource(options: Options): { config: string; plan: string } {
  if (options.example) {
    const dir = path.join(SKILL_ROOT, "examples", options.example);
    if (!existsSync(dir)) {
      const available = readdirSync(path.join(SKILL_ROOT, "examples")).join(", ");
      throw new Error(`没有 examples/${options.example}，可用的示例：${available}`);
    }
    // 示例文件放在 examples/<名字>/ 下，import 写的是 ../../lib/；
    // 落到项目根目录后要变成 ./lib/。
    const toRoot = (source: string) => source.replace(/from "\.\.\/\.\.\/lib\//g, 'from "./lib/');
    return {
      config: toRoot(readFileSync(path.join(dir, "explainer.config.ts"), "utf8")),
      plan: toRoot(readFileSync(path.join(dir, "explainer.plan.ts"), "utf8")),
    };
  }

  if (options.topic) {
    const topic = options.topic.trim();
    if (topic.length < 1 || topic.length > 300) {
      throw new Error("--topic 的长度必须在 1–300 字符之间（spec §5）");
    }
    const literal = JSON.stringify(topic);
    return {
      config: `/**
 * 图解应用的配置。主题相关的东西只出现在这个文件和 explainer.plan.ts 里。
 */

import type { ExplainerConfig } from "./lib/config";

export const EXPLAINER_CONFIG: ExplainerConfig = {
  cacheVersion: "v1",
  appName: "图解",
  tagline: "点画面上任意位置，就钻进那个位置的下一页",
  defaultQuery: ${literal},
  presets: [],
};
`,
      plan: `/**
 * 预生成计划。坐标是归一化的 (0–1)，按画面上的实际内容挑。
 *
 * 正确顺序：先 \`npm run pregenerate\` 出第一页 → \`npm run preview\` 看红圈落点 → 再把坐标写进 drills。
 */

import type { PregenPlan } from "./lib/plan";

export const PLAN: PregenPlan = {
  query: ${literal},
  label: ${literal},
  drills: [],
};
`,
    };
  }

  return {
    config: readFileSync(path.join(SKILL_ROOT, "explainer.config.ts"), "utf8"),
    plan: readFileSync(path.join(SKILL_ROOT, "explainer.plan.ts"), "utf8"),
  };
}

function buildPackageJson(name: string): string {
  return `${JSON.stringify(
    {
      name,
      version: "0.1.0",
      private: true,
      scripts: {
        dev: "next dev",
        build: "next build",
        start: "next start",
        test: "node --import tsx --test tests/*.test.ts",
        pregenerate: "tsx scripts/pregenerate.ts",
        preview: "tsx scripts/preview-markers.ts",
      },
      dependencies: DEPS,
      devDependencies: DEV_DEPS,
      engines: { node: ">=20.9.0" },
    },
    null,
    2,
  )}\n`;
}

function buildReadme(name: string, topic: string | null): string {
  return `# ${name}

一个可无限下钻的图解应用：输入主题得到一页 16:9 插画，点画面上任意位置，就生成钻进那个位置的下一页。
管线来自 [illustrated-explainer-skill](https://github.com/gxcsoccer/illustrated-explainer-skill)。

${topic ? `默认主题：**${topic}**\n` : ""}
## 跑起来

\`\`\`bash
npm install
npm run pregenerate      # 出第一页（本机 Codex 出图，约 80 秒）
npm run preview          # 看红圈落点，据此把坐标写进 explainer.plan.ts
npm run pregenerate      # 把下钻页也出好
npm run dev              # http://localhost:3000
\`\`\`

## 要改的只有两个文件

- \`explainer.config.ts\` —— 应用名、默认主题、快捷主题、缓存版本
- \`explainer.plan.ts\` —— 要预生成哪些下钻位置（归一化坐标树）

## 部署

\`public/generated/*.png\` 和 \`lib/generated-manifest.ts\` 要一起提交：线上（Vercel）没有 Codex，
靠这批预生成的图秒开；点到没预生成的位置会返回一行友好提示，不会 500 空白。

\`\`\`bash
npm test && npm run build
vercel deploy --prod
\`\`\`
`;
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  assertSafeTarget(options.target, options.force);

  const name = options.name ?? path.basename(options.target);
  const { config, plan } = configSource(options);

  mkdirSync(options.target, { recursive: true });

  // 1) 管线本体
  cpSync(path.join(SKILL_ROOT, "lib"), path.join(options.target, "lib"), { recursive: true });

  // 2) 脚本
  mkdirSync(path.join(options.target, "scripts"), { recursive: true });
  for (const file of ["pregenerate.ts", "preview-markers.ts"]) {
    cpSync(path.join(SKILL_ROOT, "scripts", file), path.join(options.target, "scripts", file));
  }

  // 3) 界面与接口
  cpSync(path.join(SKILL_ROOT, "template", "app"), path.join(options.target, "app"), {
    recursive: true,
  });
  cpSync(
    path.join(SKILL_ROOT, "template", "next.config.mjs"),
    path.join(options.target, "next.config.mjs"),
  );
  cpSync(
    path.join(SKILL_ROOT, "template", "tsconfig.json"),
    path.join(options.target, "tsconfig.json"),
  );
  cpSync(path.join(SKILL_ROOT, "template", "gitignore"), path.join(options.target, ".gitignore"));

  // 4) 可复用的用例
  mkdirSync(path.join(options.target, "tests"), { recursive: true });
  const copiedTests: string[] = [];
  for (const file of readdirSync(path.join(SKILL_ROOT, "tests"))) {
    if (TOOLKIT_ONLY_TESTS.has(file)) continue;
    cpSync(path.join(SKILL_ROOT, "tests", file), path.join(options.target, "tests", file));
    copiedTests.push(file);
  }

  // 5) 主题相关的两个文件 + 工程文件
  writeFileSync(path.join(options.target, "explainer.config.ts"), config, "utf8");
  writeFileSync(path.join(options.target, "explainer.plan.ts"), plan, "utf8");
  writeFileSync(path.join(options.target, "package.json"), buildPackageJson(name), "utf8");

  const topicMatch = /defaultQuery:\s*"((?:[^"\\]|\\.)*)"/.exec(config);
  writeFileSync(
    path.join(options.target, "README.md"),
    buildReadme(name, topicMatch ? JSON.parse(`"${topicMatch[1]}"`) : null),
    "utf8",
  );

  // 6) 图片落盘目录
  mkdirSync(path.join(options.target, "public", "generated"), { recursive: true });
  writeFileSync(path.join(options.target, "public", "generated", ".gitkeep"), "", "utf8");

  console.log(`已生成项目：${options.target}`);
  console.log(`  · lib/ 管线 · scripts/ 预生成与红圈预览 · app/ 界面与 POST /api/page`);
  console.log(`  · tests/ ${copiedTests.length} 个用例：${copiedTests.join(", ")}`);
  console.log(`  · explainer.config.ts / explainer.plan.ts 是唯一需要改的两个文件`);
  console.log(`\n下一步：`);
  console.log(`  cd ${options.target} && npm install`);
  console.log(`  npm run pregenerate     # 出第一页`);
  console.log(`  npm run preview         # 看红圈落点，挑下钻坐标`);
  console.log(`  npm run dev`);
}

try {
  main();
} catch (error) {
  console.error(`脚手架失败：${(error as Error).message}`);
  process.exit(1);
}
