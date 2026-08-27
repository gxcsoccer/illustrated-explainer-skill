/**
 * 图解应用的配置——复制这套工具箱之后，主要就改这个文件和 explainer.plan.ts。
 *
 * 下面是占位示例，请改成你自己的主题。
 */

import type { ExplainerConfig } from "./lib/config";

export const EXPLAINER_CONFIG: ExplainerConfig = {
  /** 改一下就一次性作废所有缓存（spec §6）。换画风时记得加一。 */
  cacheVersion: "v1",

  appName: "图解",
  tagline: "点画面上任意位置，就钻进那个位置的下一页",

  /**
   * 默认主题。
   * - 设成字符串：首屏自动取回这一页（通常已经预生成，秒开）
   * - 设成 null：打开就是空的主题输入框
   */
  defaultQuery: null,

  /** 主题输入框下方的快捷主题，只在本机能出图时显示。 */
  presets: ["火山是怎么喷发的", "一部智能手机是怎么造出来的"],
};
