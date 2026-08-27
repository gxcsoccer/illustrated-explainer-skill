---
name: illustrated-explainer
description: 搭建「输入主题 → 生成一页 16:9 插画图解 → 点画面上任意位置 → 生成钻进那个位置的下一页」的可无限下钻图解应用（drill-down illustrated explainer）。当用户要做图解 / 科普 / 结构拆解 / 机制说明类的单页应用，或者要复用其中任一环节时使用：把「点了哪里」变成红圈参考图喂给图像模型、内容寻址的图片缓存、离线预生成 + Vercel 只读部署、点到没预生成的位置时的友好降级。出图只调度本机 Codex CLI 的内置图像生成工具（image2），不接任何付费图像 API，不需要任何 API key。
---

# 图解下钻应用：从一个主题到线上

这套管线实现的是 [illustrated-explainer-spec](https://github.com/vthinkxie/illustrated-explainer-spec)：
用户输入主题得到一页 16:9 插画，点画面上任意位置就得到「钻进那个位置」的下一页，可以无限深，
且每一页的画风几乎无法区分。本仓库把管线抽成了可复用的 `lib/` + `scripts/` + `template/`，
换主题只需要改两个文件。

**核心洞察**：不要让图像模型去解析坐标数字。把「读者指了哪里」画成红圈叠在父图上，
把这张合成图当参考图交给模型 —— 看图是图像模型天生擅长的事，读坐标不是。

## 0. 先决条件（先确认，再动手）

```bash
node -v                                     # 需要 ≥ 20.9
ls /home/box/.local/bin/codex               # 出图靠它
codex login status                          # 应该是已登录
```

出图**只能**用本机 Codex：

```
/home/box/.local/bin/codex exec --skip-git-repo-check -C <项目目录> -s workspace-write [-i 红圈参考图] -
```

不要接 OpenAI / Gemini / 任何付费图像 API，也不要在项目里放 API key —— 这套管线一个 key 都不需要。

## 1. 落地工具箱

```bash
npx tsx scripts/scaffold.ts /path/to/my-explainer --topic "<主题>"
cd /path/to/my-explainer && npm install
```

脚手架会放好：`lib/`（管线）、`scripts/`（预生成 + 红圈预览）、`app/`（界面 + 唯一接口
`POST /api/page`）、`tests/`（可复用用例）、`explainer.config.ts` 和 `explainer.plan.ts`。
目标目录非空时它会拒绝写入，确认要覆盖再加 `--force`。

也可以不用脚手架，直接把 `lib/` `scripts/` `template/app/` 拷进已有的 Next.js App Router 项目，
再补上 `tsconfig.json` 里的 `"paths": { "@/*": ["./*"] }`。

## 2. 填两个文件（主题只出现在这两个文件里）

- `explainer.config.ts` —— `appName`、`tagline`、`defaultQuery`（首屏自动取回哪一页，设 `null` 就是空输入框）、
  `presets`（快捷主题）、`cacheVersion`
- `explainer.plan.ts` —— 要预生成哪些下钻位置，是一棵归一化坐标 (0–1) 的树

`drills` 先留空。坐标必须**看着图挑**，凭想象写一定会偏。

## 3. 出第一页

```bash
npm run pregenerate
```

一张 16:9 图约 75–95 秒。生成后**一定要打开图看一眼**，确认：标题印在画面里、是解释性的构图
（剖面 / 爆炸图 / 流程 / 对比 / 场景），不是旅游路线图那类东西。不满意就改 `query` 措辞重出，
`query` 是唯一能影响首页内容的旋钮。

## 4. 看图挑坐标（最关键的一步）

在第一页上找出**画面里真实存在的东西**（一个部件、一个区域、一张小图、一个剖面），
把它们的归一化坐标填进 `drills`，然后验证红圈确实压在那个东西上：

```bash
npm run preview                            # 把计划里的下钻点全叠到父图上
npm run preview -- <父页id> 0.42 0.74      # 临时试一个还没写进计划的坐标
```

打开 `.markers/preview-<id>.png` 看红圈落点。**红圈落错位置，钻出来的页面就一定是错的**，
这一步省不掉。挑点时注意：

- 挑**画面上的具体东西**，不要挑空白纸面，也不要挑说明文字
- 同一个父页下两个点至少拉开 0.01：id 只保留 2 位小数，更近的两个点会算出同一个 id（`validatePlan` 会直接报错）
- 一页挑 4–8 个点比较合适，覆盖画面上不同区域

## 5. 逐层预生成

```bash
npm run pregenerate                        # 缺哪页补哪页，同层并行（PREGEN_CONCURRENCY，默认 3）
npm run pregenerate -- --plan              # 只打印 id 树，不出图
npm run pregenerate -- --only <关键字>      # 只出标签里含该关键字的页
npm run pregenerate -- --force --only <关键字>   # 重出某一页
npm run pregenerate -- --manifest-only     # 只按磁盘现状重写清单
```

想要更深的层次，就重复「看子页 → 在子页上挑坐标 → 出图」：把新的 `children` 挂到对应节点下，
再跑一次 `pregenerate`。父页已存在的会命中缓存，不会重复出图。

每一页都要看。子页应该明显是在钻父页红圈里的那个东西，并且画风与父页一致。

## 6. 自检

```bash
npm test          # id 确定性、请求校验、红圈落点、提示词逐字一致、计划校验
npm run build     # 类型 + 构建
```

出图产物还要人眼过一遍这四条：

1. **是 16:9**（`lib/codex.ts` 会自动校验，不合格直接报错，不会把坏图塞进缓存）
2. **标题印在画面里**
3. **画风与父页一致**：线条粗细、纸张色调、配色、标题字体
4. **输出里没有红圈**。这是最常见的偏差：模型有时会把红圈「理解」成画面里的东西
   （比如画成屋顶上的红色宝珠、仪表盘上的红灯）。用 `--force --only <关键字>` 重出一次通常就好；
   同一个位置连续几次都泄漏，就把坐标挪开一点（换个 id），或者挑旁边一个更具体的物件

## 7. 部署（Vercel 只读预生成）

线上没有 Codex，所以线上跑的是**只读预生成**模式：

- `public/generated/*.png` 和 `lib/generated-manifest.ts` **必须一起提交进仓库**。
  清单故意写成 TypeScript 模块而不是 JSON —— 这样它会被静态打包进构建产物，
  serverless 函数读不到 `public/` 也能准确判断哪一页是预生成好的
- 检测到 `VERCEL` 环境变量时自动禁用出图；点到没预生成的位置返回 **503 + 一行中文提示**，
  不是 500 空白页。界面上的虚线圈会标出哪些位置已经准备好了
- 本地想模拟线上：`DISABLE_CODEX=1 npm start`

```bash
npm test && npm run build
vercel deploy --prod --yes          # 多 scope 账号要加 --scope <scope>
```

部署完确认：真正对外可用的通常是裸别名 `https://<project>.vercel.app`，
带 hash 或带 scope 的那些域名可能因为部署保护返回 302。**交付 URL 前先 curl 一下状态码。**

## 管线的硬约束（照抄 spec，不要按主题改）

| spec | 约束 | 落在哪 |
| --- | --- | --- |
| §3 | 页面 = `{id, imageUrl, parentId, parentClick, initialQuery}`，点击时截断当前页之后的所有页再追加 | `lib/pages.ts` / `app/explainer.tsx` |
| §4 | 客户端只传主题字符串和归一化坐标，用 `getBoundingClientRect()` 换算，不持有提示词与密钥 | `app/explainer.tsx` |
| §5 | 只有一个接口 `POST /api/page`；严格校验主题 1–300 字、坐标 `[0,1]`、`parentId` 指纹形状 | `app/api/page/route.ts` |
| §6 | id = `sha256("first"/"child" + cacheVersion + 主题 或 父id+取整坐标)`；坐标保留 2 位小数 | `lib/ids.ts` |
| §7 | 父图上叠半透明红圈 + 高对比描边 + 实心圆心，半径约画面宽 4%，当参考图发出去 | `lib/marker.ts` |
| §8 | 一段 `STYLE_DESCRIPTION` 是唯一来源，两条提示词逐字引用；子页提示词**没有任何槽位** | `lib/prompts.ts` |
| §9 | 出图请求进程内串行（promise 尾巴）+ `AbortController` 超时，失败不自动重试 | `lib/store.ts` |
| §10 | 文件路径完全由 id 派生，客户端无法指定文件名 | `lib/store.ts` |

几条别踩的红线：

- **提示词里不写坐标，也不写下钻目标的名字。** 「点了哪里」只能靠红圈参考图传递。
  `label` 只用于界面和文档
- **不要为了某个主题改写 `STYLE_DESCRIPTION`。** 画风一致靠的就是所有页面共用同一段描述。
  真要换画风就整体改它，并同时把 `cacheVersion` 加一，让旧图整体作废
- **不要给客户端任何提示词或密钥**，也不要让客户端指定文件名
- **不要自动重试出图。** 失败就报错，让人看一眼再决定

## 常见坑

| 症状 | 原因 / 处理 |
| --- | --- |
| Codex 秒退，日志里 `No prompt provided via stdin.` | `-i/--image` 是可变参数，会把位置参数当图片吞掉。指令必须用 `-` 从 stdin 传 |
| Codex 卡在自检 | 沙箱里没有 `python`（只有 `python3`），也没有 PIL。自检只能用标准库读 PNG 头 |
| 输出图里有红圈 / 多了个红色物件 | 模型把红圈理解成了画面内容。`--force --only <关键字>` 重出；反复泄漏就挪坐标 |
| 两个计划节点变成同一页 | 坐标取整后相同。拉开至少 0.01（`validatePlan` 会报错拦住） |
| 线上点了没反应 / 报错 | 那个位置没预生成。这是预期行为，会给友好提示；要么补预生成，要么本地跑 |
| 首屏是空的输入框 | `defaultQuery` 是 `null`，或者它和 `explainer.plan.ts` 的 `query` 不一致（跑 `pregenerate` 会提醒） |
| 换了画风但还是旧图 | 缓存是内容寻址的，画风不在 hash 输入里。改 `cacheVersion` 才会整体作废 |

## 示例主题：故宫（紫禁城）

`examples/gugong/` 是一份完整示例：13 页、最深 5 层。

```bash
npx tsx scripts/scaffold.ts /path/to/gugong --example gugong
```

它的钻取树是这么长出来的：第一页是一张紫禁城鸟瞰图解，画面上有城门、大殿、城墙角楼、
右侧还有几张木构屋顶的小图 —— 于是在这些**画面上真实存在的东西**上挑了 8 个点（午门、太和殿、
总平面、斗拱、城楼、屋脊、中轴线寓意、后三宫）。再看太和殿那一页，左侧画着剖开的琉璃瓦件，
于是继续钻：瓦件 → 瓦当 → 瓦当中心钮，一路钻到构件的纹样，形成一条 5 层的链。

线上 demo：https://gugong-explainer.vercel.app ，源码：https://github.com/gxcsoccer/gugong-explainer

换成别的主题就是同一套动作：出第一页 → 看图挑点 → 逐层钻 → 提交预生成产物 → 部署。
