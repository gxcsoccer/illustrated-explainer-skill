/**
 * spec §7 —— 这套管线的灵魂。
 *
 * 不要让图像模型去解析坐标数字。做法是：读父页 PNG，在 (x*width, y*height) 处叠一个
 * 显眼的红色标记（半透明圆环 + 高对比描边 + 实心圆心，半径约画面宽度的 4%），
 * 把这张合成图当 reference image，连同「不要把红圈画进输出」的提示词一起发给模型。
 *
 * 用纯 JS 的 pngjs 手绘，不依赖任何原生图形库：结果确定、可单测、在任何平台都能跑。
 */

import { PNG } from "pngjs";
import { config } from "./config";

export interface PngSize {
  width: number;
  height: number;
}

/** 红圈半径占画面宽度的比例（spec §7：约 4%）。 */
export const MARKER_RADIUS_RATIO = config.markerRadiusRatio;

const RED: readonly [number, number, number] = [220, 38, 38];
const DEEP_RED: readonly [number, number, number] = [136, 19, 19];
const PAPER: readonly [number, number, number] = [255, 250, 245];

export function readPngSize(buffer: Buffer): PngSize {
  const png = PNG.sync.read(buffer);
  return { width: png.width, height: png.height };
}

/** 抗锯齿覆盖率：距离 d 落在 [inner, outer] 波段内时的覆盖度，边缘 1px 羽化。 */
function bandCoverage(d: number, inner: number, outer: number): number {
  const from = Math.min(Math.max(d - inner + 0.5, 0), 1);
  const to = Math.min(Math.max(outer - d + 0.5, 0), 1);
  return from * to;
}

function blend(
  data: Buffer,
  offset: number,
  color: readonly [number, number, number],
  alpha: number,
): void {
  if (alpha <= 0) return;
  const a = Math.min(alpha, 1);
  data[offset] = Math.round(data[offset] * (1 - a) + color[0] * a);
  data[offset + 1] = Math.round(data[offset + 1] * (1 - a) + color[1] * a);
  data[offset + 2] = Math.round(data[offset + 2] * (1 - a) + color[2] * a);
  data[offset + 3] = 255;
}

/**
 * 在父页图片上合成红色标记，返回新的 PNG buffer。原 buffer 不被修改。
 *
 * @param pngBuffer 父页 PNG 字节
 * @param x 归一化横坐标 0–1
 * @param y 归一化纵坐标 0–1
 */
export function compositeRedMarker(pngBuffer: Buffer, x: number, y: number): Buffer {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
    throw new Error(`坐标必须是 [0,1] 区间内的有限浮点数，收到 (${x}, ${y})`);
  }

  const png = PNG.sync.read(pngBuffer);
  const { width, height, data } = png;

  const cx = x * width;
  const cy = y * height;
  const radius = Math.max(8, width * MARKER_RADIUS_RATIO);

  // 三层结构：半透明环带 / 高对比内外描边 / 实心圆心。
  const bandInner = radius * 0.58;
  const strokeWidth = Math.max(2.2, radius * 0.09);
  const dotRadius = Math.max(2, radius * 0.22);

  const x0 = Math.max(0, Math.floor(cx - radius - strokeWidth - 2));
  const x1 = Math.min(width - 1, Math.ceil(cx + radius + strokeWidth + 2));
  const y0 = Math.max(0, Math.floor(cy - radius - strokeWidth - 2));
  const y1 = Math.min(height - 1, Math.ceil(cy + radius + strokeWidth + 2));

  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - cx;
      const dy = py + 0.5 - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      const offset = (width * py + px) << 2;

      // 1) 半透明红色环带
      const band = bandCoverage(d, bandInner, radius);
      if (band > 0) blend(data, offset, RED, 0.4 * band);

      // 2) 高对比描边：外圈深红 + 内圈浅纸色，保证在深浅底色上都看得见
      const outerStroke = bandCoverage(d, radius - strokeWidth * 0.5, radius + strokeWidth * 0.5);
      if (outerStroke > 0) blend(data, offset, DEEP_RED, 0.95 * outerStroke);

      const innerStroke = bandCoverage(
        d,
        bandInner - strokeWidth * 0.42,
        bandInner + strokeWidth * 0.42,
      );
      if (innerStroke > 0) blend(data, offset, PAPER, 0.85 * innerStroke);

      // 3) 实心圆心
      const dot = bandCoverage(d, -1, dotRadius);
      if (dot > 0) blend(data, offset, RED, dot);
    }
  }

  return PNG.sync.write(png);
}
