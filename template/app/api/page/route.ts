/**
 * 唯一的服务端接口（spec §5）。
 *
 * 请求体两种形状之一：
 *   { "query": "<主题>" }                                          // 首页
 *   { "parentId": "<id>", "parentClick": { "x": 0..1, "y": 0..1 } } // 子页
 * 响应：{ "page": <Page>, "cached": boolean }
 *
 * 提示词、模型调用、文件路径全在服务端；浏览器只能传主题字符串和归一化坐标（spec §10）。
 */

import { NextResponse } from "next/server";
import { AppError, parsePageRequest, resolvePage } from "@/lib/pages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "请求体不是合法的 JSON", code: "bad_json" },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const parsed = parsePageRequest(body);
    const { page, cached } = await resolvePage(parsed);
    return NextResponse.json({ page, cached }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: NO_STORE },
      );
    }
    console.error("[/api/page] 未预期的错误", error);
    return NextResponse.json(
      { error: "服务器内部错误，请稍后再试", code: "internal_error" },
      { status: 500, headers: NO_STORE },
    );
  }
}
