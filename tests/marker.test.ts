import assert from "node:assert/strict";
import { test } from "node:test";
import { PNG } from "pngjs";
import { MARKER_RADIUS_RATIO, compositeRedMarker, readPngSize } from "../lib/marker";

/** 造一张纯白测试图。 */
function blankPng(width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  png.data.fill(255);
  return PNG.sync.write(png);
}

function pixel(buffer: Buffer, x: number, y: number): [number, number, number] {
  const png = PNG.sync.read(buffer);
  const offset = (png.width * y + x) << 2;
  return [png.data[offset], png.data[offset + 1], png.data[offset + 2]];
}

test("合成后尺寸不变，且是合法 PNG", () => {
  const original = blankPng(320, 180);
  const marked = compositeRedMarker(original, 0.5, 0.5);
  assert.deepEqual(readPngSize(marked), { width: 320, height: 180 });
});

test("原 buffer 不被修改", () => {
  const original = blankPng(320, 180);
  const copy = Buffer.from(original);
  compositeRedMarker(original, 0.5, 0.5);
  assert.ok(original.equals(copy));
});

test("圆心处画的是实心红点", () => {
  const marked = compositeRedMarker(blankPng(320, 180), 0.5, 0.5);
  const [r, g, b] = pixel(marked, 160, 90);
  assert.ok(r > 180, `红色通道应该很高，实际 ${r}`);
  assert.ok(g < 90 && b < 90, `绿蓝通道应该很低，实际 ${g}/${b}`);
});

test("标记落在点击的位置上，而不是画面中心", () => {
  const marked = compositeRedMarker(blankPng(400, 225), 0.25, 0.8);
  const [r, g] = pixel(marked, 100, 180);
  assert.ok(r > 180 && g < 90, "(0.25, 0.8) 处应该是红点");
  const [cr, cg, cb] = pixel(marked, 200, 112);
  assert.deepEqual([cr, cg, cb], [255, 255, 255], "画面中心应该保持原样");
});

test("半径约为画面宽度的 4%：环带落在预期距离上，环外仍是原样", () => {
  const width = 1000;
  const marked = compositeRedMarker(blankPng(width, 563), 0.5, 0.5);
  const radius = width * MARKER_RADIUS_RATIO; // 40px

  // 环带内（距圆心 0.8R）应该被染色
  const [br] = pixel(marked, Math.round(500 + radius * 0.8), 281);
  assert.ok(br < 250, "环带内应该有半透明红");

  // 环外（距圆心 1.6R）必须完全没动
  assert.deepEqual(pixel(marked, Math.round(500 + radius * 1.6), 281), [255, 255, 255]);
});

test("靠边界的点击不会越界崩溃", () => {
  for (const [x, y] of [
    [0, 0],
    [1, 1],
    [0, 1],
    [1, 0],
  ] as const) {
    const marked = compositeRedMarker(blankPng(320, 180), x, y);
    assert.deepEqual(readPngSize(marked), { width: 320, height: 180 });
  }
});

test("非法坐标直接报错", () => {
  const png = blankPng(320, 180);
  assert.throws(() => compositeRedMarker(png, -0.1, 0.5));
  assert.throws(() => compositeRedMarker(png, 0.5, 1.4));
  assert.throws(() => compositeRedMarker(png, Number.NaN, 0.5));
  assert.throws(() => compositeRedMarker(png, Number.POSITIVE_INFINITY, 0.5));
});
