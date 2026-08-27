import assert from "node:assert/strict";
import { test } from "node:test";
import { firstPageId } from "../lib/ids";
import { AppError, buildPage, pageIdForRequest, parsePageRequest } from "../lib/pages";

const PARENT = firstPageId("火山是怎么喷发的");

test("首页请求：接受 1–300 字，并 trim", () => {
  const request = parsePageRequest({ query: "  火山是怎么喷发的  " });
  assert.deepEqual(request, { kind: "first", query: "火山是怎么喷发的" });
});

test("首页请求：长度越界一律拒绝", () => {
  assert.throws(() => parsePageRequest({ query: "" }), /1–300/);
  assert.throws(() => parsePageRequest({ query: "   " }), /1–300/);
  assert.throws(() => parsePageRequest({ query: "火".repeat(301) }), /1–300/);
  assert.doesNotThrow(() => parsePageRequest({ query: "火".repeat(300) }));
});

test("子页请求：parentId 必须匹配指纹形状", () => {
  const request = parsePageRequest({ parentId: PARENT, parentClick: { x: 0.5, y: 0.25 } });
  assert.deepEqual(request, {
    kind: "child",
    parentId: PARENT,
    parentClick: { x: 0.5, y: 0.25 },
  });
  for (const bad of ["../../etc/passwd", `${PARENT}/../x`, "abc", PARENT.toUpperCase()]) {
    assert.throws(
      () => parsePageRequest({ parentId: bad, parentClick: { x: 0.5, y: 0.5 } }),
      /parentId/,
      `应该拒绝 ${bad}`,
    );
  }
});

test("子页请求：坐标必须是 [0,1] 内的有限浮点数", () => {
  const bad = [
    { x: -0.01, y: 0.5 },
    { x: 0.5, y: 1.01 },
    { x: Number.NaN, y: 0.5 },
    { x: Number.POSITIVE_INFINITY, y: 0.5 },
    { x: "0.5", y: 0.5 },
    { x: 0.5 },
  ];
  for (const click of bad) {
    assert.throws(() => parsePageRequest({ parentId: PARENT, parentClick: click }));
  }
  for (const click of [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ]) {
    assert.doesNotThrow(() => parsePageRequest({ parentId: PARENT, parentClick: click }));
  }
});

test("请求体形状不对就报 400", () => {
  for (const body of [null, undefined, [], "query", 42, {}, { foo: "bar" }]) {
    const error = (() => {
      try {
        parsePageRequest(body);
        return null;
      } catch (thrown) {
        return thrown as AppError;
      }
    })();
    assert.ok(error instanceof AppError, `${JSON.stringify(body)} 应该被拒绝`);
    assert.equal(error.status, 400);
  }
});

test("页面对象符合 spec §3 的模型", () => {
  const first = parsePageRequest({ query: "火山是怎么喷发的" });
  const firstPage = buildPage(first, pageIdForRequest(first));
  assert.deepEqual(firstPage, {
    id: PARENT,
    imageUrl: `/generated/${PARENT}.png`,
    parentId: null,
    parentClick: null,
    initialQuery: "火山是怎么喷发的",
  });

  const child = parsePageRequest({ parentId: PARENT, parentClick: { x: 0.42, y: 0.74 } });
  const childPage = buildPage(child, pageIdForRequest(child));
  assert.equal(childPage.parentId, PARENT);
  assert.deepEqual(childPage.parentClick, { x: 0.42, y: 0.74 });
  assert.equal(childPage.initialQuery, null);
  assert.equal(childPage.imageUrl, `/generated/${childPage.id}.png`);
});

test("同一个点击位置永远指向同一页（缓存可复用）", () => {
  const a = pageIdForRequest(parsePageRequest({ parentId: PARENT, parentClick: { x: 0.42, y: 0.74 } }));
  const b = pageIdForRequest(
    parsePageRequest({ parentId: PARENT, parentClick: { x: 0.4238, y: 0.7361 } }),
  );
  assert.equal(a, b);
});
