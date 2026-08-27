/**
 * 示例配置：故宫（紫禁城）。
 *
 * 这份配置对应的线上 demo：https://gugong-explainer.vercel.app
 * 源码：https://github.com/gxcsoccer/gugong-explainer
 *
 * 下面的 import 路径是相对 examples/ 目录写的；scripts/scaffold.ts 落盘到项目根目录时会自动改写。
 */

import type { ExplainerConfig } from "../../lib/config";

export const EXPLAINER_CONFIG: ExplainerConfig = {
  cacheVersion: "v1",

  appName: "紫禁城图解",
  tagline: "点画面上任意位置，就钻进那个位置的下一页 · 可以一直钻下去",

  defaultQuery: "北京故宫（紫禁城）：中轴线上的宫殿群、城门城墙与木构屋顶",

  presets: ["火山是怎么喷发的", "一部智能手机是怎么造出来的", "苏州园林的造景手法"],
};
