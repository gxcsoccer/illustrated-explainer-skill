/**
 * 配置的读取与默认值。
 *
 * 主题相关的东西只出现在项目根目录的 explainer.config.ts 和 explainer.plan.ts 里，
 * lib/ 与 template/ 下的代码对主题一无所知。
 *
 * spec 规定死的东西（主题 1–300 字、坐标 [0,1]、16:9）不做成配置项——那是行为契约，不是口味。
 */

import { EXPLAINER_CONFIG } from "../explainer.config";

export interface ExplainerConfig {
  /** 缓存版本。改一下就一次性作废所有缓存（spec §6）。 */
  cacheVersion: string;
  /** 界面上的应用名。 */
  appName: string;
  /** 界面上的一句话说明。 */
  tagline: string;
  /**
   * 默认主题：设成字符串时，首屏自动取回这一页（通常是预生成好的，秒开）；
   * 设成 null 时打开就是空的主题输入框。
   */
  defaultQuery: string | null;
  /** 主题输入框下方的快捷主题（只在本机能出图时显示）。 */
  presets?: string[];
  /** 红圈半径占画面宽度的比例，spec §7 建议约 0.04。 */
  markerRadiusRatio?: number;
}

const DEFAULTS = {
  presets: [] as string[],
  markerRadiusRatio: 0.04,
};

export const config: Required<ExplainerConfig> = { ...DEFAULTS, ...EXPLAINER_CONFIG };

if (!/^[\w.-]+$/.test(config.cacheVersion)) {
  throw new Error(
    `explainer.config.ts 的 cacheVersion 只能用字母数字和 . _ -，收到 ${JSON.stringify(config.cacheVersion)}`,
  );
}
if (config.markerRadiusRatio <= 0 || config.markerRadiusRatio >= 0.5) {
  throw new Error(`markerRadiusRatio 必须落在 (0, 0.5) 之间，收到 ${config.markerRadiusRatio}`);
}

export const CACHE_VERSION = config.cacheVersion;
export const DEFAULT_QUERY = config.defaultQuery;

/** spec §5：主题长度 1–300 字符，不可配置。 */
export const QUERY_MIN_LENGTH = 1;
export const QUERY_MAX_LENGTH = 300;

/** 生成图片的落盘目录与对外 URL 前缀。 */
export const GENERATED_DIR_SEGMENTS = ["public", "generated"] as const;
export const GENERATED_URL_PREFIX = "/generated";

/** 调用图像模型的超时（spec §9）。Codex 出图慢，默认 15 分钟。 */
export const GENERATION_TIMEOUT_MS = Number(process.env.CODEX_TIMEOUT_MS ?? 900_000);

/** 16:9 校验。 */
export const TARGET_ASPECT = 16 / 9;
export const ASPECT_TOLERANCE = 0.06;
