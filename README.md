# illustrated-explainer-skill

把「**输入一个主题 → 得到一页 16:9 插画图解 → 点画面上任意位置 → 得到钻进那个位置的下一页 → 无限钻下去**」
这整条管线做成一个可复用的 Skill。换主题只要改两个文件，出图只用本机 Codex，不需要任何 API key。

实现的是 [illustrated-explainer-spec](https://github.com/vthinkxie/illustrated-explainer-spec)。
Skill 入口：[`SKILL.md`](./SKILL.md)。

**核心洞察**：不要让图像模型去解析坐标数字。把「读者指了哪里」画成一个红圈叠在父页图上，
把这张合成图当参考图交给模型，并告诉它「钻进红圈里的东西，但不要把红圈画进输出」——
看图是图像模型天生擅长的事，读坐标不是。

## 怎么用这个 Skill

### 作为 Skill 用（推荐）

把仓库放到 agent 能读到的 skills 目录，让它自己按 `SKILL.md` 走：

```bash
git clone https://github.com/gxcsoccer/illustrated-explainer-skill ~/.claude/skills/illustrated-explainer
```

然后直接说「用 illustrated-explainer 做一个讲『<主题>』的图解应用」。
`SKILL.md` 里写清了先决条件、八个步骤、spec 的硬约束和常见坑，agent 照着做就行。

### 直接当工具箱用

```bash
git clone https://github.com/gxcsoccer/illustrated-explainer-skill
cd illustrated-explainer-skill && npm install

# 生成一个新项目（主题任意）
npx tsx scripts/scaffold.ts /path/to/my-explainer --topic "一台机械钟表是怎么走时的"

cd /path/to/my-explainer && npm install
npm run pregenerate      # 出第一页，约 80 秒
npm run preview          # 看红圈落点，据此挑下钻坐标
npm run dev              # http://localhost:3000
```

想直接看一份完整示例：`npx tsx scripts/scaffold.ts /path/to/demo --example gugong`。

目标目录非空时脚手架会拒绝写入，确认要覆盖再加 `--force`。

## 生成任意主题的完整流程

| 步骤 | 命令 | 要点 |
| --- | --- | --- |
| 1. 落地工具箱 | `npx tsx scripts/scaffold.ts <目录> --topic "<主题>"` | 主题只落在 `explainer.config.ts` / `explainer.plan.ts` |
| 2. 出第一页 | `npm run pregenerate` | 约 75–95 秒。**打开图看一眼**：标题在画面里、是解释性构图 |
| 3. 挑下钻坐标 | `npm run preview` | 在**画面上真实存在的东西**上挑点，确认红圈压在它上面 |
| 4. 逐层预生成 | `npm run pregenerate` | 同层并行；想更深就把 `children` 挂上去再跑 |
| 5. 自检 | `npm test && npm run build` | 再人眼确认：16:9、标题、画风一致、**输出里没有红圈** |
| 6. 部署 | `vercel deploy --prod` | 预生成的 PNG 和清单要一起提交进仓库 |

第 3 步是最关键的一步：坐标必须看着图挑，凭想象写一定会偏。详见 [`SKILL.md`](./SKILL.md)。

## 预生成与线上部署

线上（Vercel）没有 Codex，所以线上跑的是**只读预生成**模式：

- `public/generated/*.png` 和 `lib/generated-manifest.ts` **必须一起提交**。
  清单故意写成 TypeScript 模块而不是 JSON —— 这样它会被静态打包进构建产物，
  serverless 函数读不到 `public/` 也能准确判断哪一页是预生成好的
- 检测到 `VERCEL` 环境变量时自动禁用出图；点到没预生成的位置返回 **503 + 一行中文提示**，
  不会 500 空白页。界面上的虚线圈会标出哪些位置已经准备好
- 本地模拟线上：`DISABLE_CODEX=1 npm start`

预生成命令：

```bash
npm run pregenerate                        # 缺哪页补哪页
npm run pregenerate -- --plan              # 只打印 id 树，不出图
npm run pregenerate -- --only <关键字>      # 只出标签里含该关键字的页
npm run pregenerate -- --force --only <关键字>   # 重出某一页
npm run pregenerate -- --manifest-only     # 只按磁盘现状重写清单
PREGEN_CONCURRENCY=3 npm run pregenerate   # 同层并行度，默认 3
```

## 出图：只用本机 Codex

```
/home/box/.local/bin/codex exec --skip-git-repo-check -C <项目目录> -s workspace-write [-i 红圈参考图] -
```

指令从 stdin 传入（`--image` 是可变参数，把指令当位置参数会被它吞掉），提示词被三引号原样包住，
要求 Codex 不得改写、不得翻译、不得精简。出图后再用 pngjs 自己校验一遍：文件非空、是合法 PNG、
比例 16:9，不合格就报错，不把坏图塞进缓存。

**不接 OpenAI / Gemini / 任何付费图像 API，仓库里没有任何 token。**

## 仓库结构

```
SKILL.md                  Skill 入口：YAML frontmatter + 通用步骤
explainer.config.ts       占位配置（appName / defaultQuery / presets / cacheVersion）
explainer.plan.ts         占位计划（要预生成哪些下钻位置）
lib/                      管线本体，对主题一无所知
  config.ts               配置读取与默认值；spec 定死的东西不做成配置项
  ids.ts                  内容寻址 id（spec §6）
  prompts.ts              唯一的风格描述 + 两条提示词（spec §8，逐字照抄）
  marker.ts               红圈合成，pngjs 手绘（spec §7）
  codex.ts                调度本机 Codex + PNG/16:9 校验（spec §8 model-call）
  store.ts                磁盘缓存 + 进程内串行锁（spec §6 / §9）
  pages.ts                请求校验、页面对象、命中缓存或出图（spec §3 / §5 / §10）
  plan.ts                 计划的类型、校验与展平
  manifest.ts             预生成清单的类型与派生视图
scripts/
  scaffold.ts             把管线落到一个新项目
  pregenerate.ts          离线预生成 + 写清单
  preview-markers.ts      红圈落点预览（挑坐标用）
template/                 会被复制进新项目的界面与接口
  app/page.tsx            服务端组件
  app/explainer.tsx       客户端组件：页面数组 + 当前指针，Back / 缩略图 / Reset
  app/api/page/route.ts   唯一接口 POST /api/page
examples/gugong/          示例主题的配置与计划
tests/                    48 个用例
```

## 测试

```bash
npm test        # 48 个用例
npm run typecheck
```

覆盖：id 的确定性与坐标取整、请求校验（含 `parentId` 路径穿越）、红圈落点与半径、
提示词逐字一致且不含坐标、计划校验（坐标越界 / 取整撞车）、脚手架产物与非空目录保护、
「管线代码里不许出现具体主题」（`genericity.test.ts`），以及一条兼容性回归：
示例计划算出的 id 必须和已经上线的 demo 里那 13 张图完全一致（`gugong-compat.test.ts`）。

## 和 gugong-explainer demo 的关系

| | 这个仓库 | [gxcsoccer/gugong-explainer](https://github.com/gxcsoccer/gugong-explainer) |
| --- | --- | --- |
| 是什么 | 可复用的 Skill / 工具箱 | 用这套管线做出来的一个具体 demo |
| 主题 | 无。主题由使用者提供 | 故宫（紫禁城），13 页、最深 5 层 |
| 有图吗 | 没有。只有管线代码 | 有，`public/generated/` 里 13 张预生成 PNG |
| 能直接跑吗 | 先 scaffold 出一个项目再跑 | 能，`npm install && npm run dev` |
| 线上 | 无 | https://gugong-explainer.vercel.app |

两边的 `lib/` 是同一套实现，demo 里那份是先写出来的、把主题写死的版本；
这个仓库把它抽成了通用的，主题挪进 `explainer.config.ts` / `explainer.plan.ts`。
`examples/gugong/` 就是 demo 的那份配置与计划，`gugong-compat.test.ts` 保证两边算出的
页面 id 逐一相同——也就是说，用这个 Skill 重新生成故宫 demo，会命中同一批文件名。

## 环境变量（都可选，没有任何密钥）

| 变量 | 默认 | 作用 |
| --- | --- | --- |
| `CODEX_BIN` | `/home/box/.local/bin/codex` | Codex CLI 路径 |
| `CODEX_TIMEOUT_MS` | `900000` | 单次出图超时 |
| `DISABLE_CODEX` | — | 设为 `1` 时禁止现场出图（模拟线上） |
| `PREGEN_CONCURRENCY` | `3` | 预生成时同层并行度 |

`VERCEL` 环境变量存在时自动禁用出图。

## License

MIT。上游 spec 的原话是 "Do whatever you want with this spec."
