import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ID_REGEX,
  childPageId,
  firstPageId,
  isPageId,
  normalizeQuery,
  roundCoordinate,
} from "../lib/ids";

test("normalize：trim、折叠空白、转小写", () => {
  assert.equal(normalizeQuery("  How  Volcanoes   Work  "), "how volcanoes work");
  assert.equal(normalizeQuery("火山\n\t 是怎么喷发的"), "火山 是怎么喷发的");
});

test("同一个主题永远得到同一个首页 id", () => {
  const a = firstPageId("火山是怎么喷发的");
  const b = firstPageId("  火山是怎么喷发的  ");
  assert.equal(a, b);
  assert.match(a, ID_REGEX);
});

test("不同主题得到不同 id", () => {
  assert.notEqual(firstPageId("火山是怎么喷发的"), firstPageId("一部智能手机是怎么造出来的"));
});

test("坐标四舍五入到两位小数，防止像素级抖动打散缓存", () => {
  assert.equal(roundCoordinate(0.4212), "0.42");
  assert.equal(roundCoordinate(0.4249), "0.42");
  assert.equal(roundCoordinate(0.4251), "0.43");
  assert.equal(roundCoordinate(0), "0.00");
  assert.equal(roundCoordinate(1), "1.00");
});

test("点同一个位置得到同一个子页 id，差 0.001 也算同一个", () => {
  const parent = firstPageId("火山是怎么喷发的");
  assert.equal(childPageId(parent, 0.42, 0.74), childPageId(parent, 0.4204, 0.7396));
  assert.notEqual(childPageId(parent, 0.42, 0.74), childPageId(parent, 0.45, 0.74));
  assert.match(childPageId(parent, 0.42, 0.74), ID_REGEX);
});

test("子页 id 与父页绑定", () => {
  assert.notEqual(
    childPageId(firstPageId("火山是怎么喷发的"), 0.5, 0.5),
    childPageId(firstPageId("苏州园林的造景手法"), 0.5, 0.5),
  );
});

test("isPageId 严格校验形状（挡住路径穿越）", () => {
  assert.equal(isPageId(firstPageId("x")), true);
  assert.equal(isPageId("../../etc/passwd"), false);
  assert.equal(isPageId("ABCDEF0123456789abcdef0123456789abcdef01"), false);
  assert.equal(isPageId("abc"), false);
  assert.equal(isPageId(42), false);
});
