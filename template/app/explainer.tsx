"use client";

/**
 * 客户端只做三件事（spec §4）：
 *   1. 把主题字符串或点击坐标 POST 给 /api/page，拿到 page 对象追加进数组；
 *   2. 渲染当前页图片，点击时用 getBoundingClientRect() 把像素坐标换成归一化坐标 (0–1)；
 *   3. 提供 Back / 缩略图跳转 / Reset。
 *
 * 它不持有任何提示词、不持有任何密钥、也从不直接调模型。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface Page {
  id: string;
  imageUrl: string;
  parentId: string | null;
  parentClick: { x: number; y: number } | null;
  initialQuery: string | null;
}

interface DrillHint {
  x: number;
  y: number;
  label: string;
  childId: string;
}

interface ExplainerProps {
  appName: string;
  tagline: string;
  /** null 表示没有默认主题，打开就是空的输入框。 */
  defaultQuery: string | null;
  defaultPageId: string | null;
  presets: string[];
  hints: Record<string, DrillHint[]>;
  labels: Record<string, string>;
  canGenerate: boolean;
  prebuiltCount: number;
}

class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export default function Explainer({
  appName,
  tagline,
  defaultQuery,
  defaultPageId,
  presets,
  hints,
  labels,
  canGenerate,
  prebuiltCount,
}: ExplainerProps) {
  const [pages, setPages] = useState<Page[]>([]);
  const [current, setCurrent] = useState(-1);
  const [topic, setTopic] = useState(defaultQuery ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHints, setShowHints] = useState(!canGenerate);
  const [stripOpen, setStripOpen] = useState(true);
  const [ripple, setRipple] = useState<{ x: number; y: number; key: number } | null>(null);

  const busyRef = useRef(false);
  const rippleKeyRef = useRef(0);
  const bootstrappedRef = useRef(false);

  const currentPage = current >= 0 ? pages[current] : undefined;
  const currentHints = currentPage ? (hints[currentPage.id] ?? []) : [];

  const nameFor = useCallback(
    (page: Page, index: number) =>
      labels[page.id] ?? (index === 0 ? "首页" : `第 ${index + 1} 页`),
    [labels],
  );

  const post = useCallback(async (body: unknown): Promise<Page> => {
    const response = await fetch("/api/page", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as
      | { page?: Page; error?: string; code?: string }
      | null;
    if (!response.ok || !data?.page) {
      throw new ApiError(data?.error ?? `请求失败（HTTP ${response.status}）`, data?.code);
    }
    return data.page;
  }, []);

  /** 生成/取回首页。 */
  const generateFirst = useCallback(
    async (query: string) => {
      const trimmed = query.trim();
      if (!trimmed || busyRef.current) return;
      busyRef.current = true;
      setLoading(true);
      try {
        const page = await post({ query: trimmed });
        setPages([page]);
        setCurrent(0);
        setError(null);
      } catch (thrown) {
        setError((thrown as Error).message);
        if (thrown instanceof ApiError && thrown.code === "generation_unavailable") {
          setShowHints(true);
        }
      } finally {
        setLoading(false);
        busyRef.current = false;
      }
    },
    [post],
  );

  /** 钻进当前页的 (x, y)：截断当前页之后的所有页，再追加新页（spec §3）。 */
  const drill = useCallback(
    async (x: number, y: number) => {
      const parent = current >= 0 ? pages[current] : undefined;
      if (!parent || busyRef.current) return;
      const index = current;
      busyRef.current = true;
      setLoading(true);
      try {
        const page = await post({ parentId: parent.id, parentClick: { x, y } });
        setPages((previous) => [...previous.slice(0, index + 1), page]);
        setCurrent(index + 1);
        setError(null);
      } catch (thrown) {
        setError((thrown as Error).message);
        if (thrown instanceof ApiError && thrown.code === "generation_unavailable") {
          setShowHints(true);
        }
      } finally {
        setLoading(false);
        busyRef.current = false;
      }
    },
    [current, pages, post],
  );

  // 配了默认主题就一进来把第一页取回来（通常已预生成，命中缓存秒开）。
  useEffect(() => {
    if (bootstrappedRef.current || !defaultQuery) return;
    bootstrappedRef.current = true;
    void generateFirst(defaultQuery);
  }, [defaultQuery, generateFirst]);

  // ← / → 在已生成的页面之间翻动，不触发任何生成。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      if (event.key === "ArrowLeft") setCurrent((index) => Math.max(0, index - 1));
      if (event.key === "ArrowRight")
        setCurrent((index) => Math.min(pages.length - 1, index + 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pages.length]);

  const onCanvasClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!currentPage || loading) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = clamp01((event.clientX - rect.left) / rect.width);
    const y = clamp01((event.clientY - rect.top) / rect.height);
    rippleKeyRef.current += 1;
    setRipple({ x, y, key: rippleKeyRef.current });
    void drill(x, y);
  };

  const reset = () => {
    setPages([]);
    setCurrent(-1);
    setTopic("");
    setError(null);
    setRipple(null);
  };

  const breadcrumb = useMemo(
    () =>
      pages
        .slice(0, Math.max(current, 0) + 1)
        .map((page, index) => nameFor(page, index))
        .join(" › "),
    [pages, current, nameFor],
  );

  return (
    <main className="shell">
      {defaultPageId && <link rel="preload" as="image" href={`/generated/${defaultPageId}.png`} />}

      <header className="topbar">
        <h1 className="brand">{appName}</h1>
        <p className="tagline">{tagline}</p>
        <span className="counter">
          {pages.length > 0 ? `${current + 1} / ${pages.length}` : "0 / 0"}
        </span>
        <div className="topbar-actions">
          <button
            onClick={() => setCurrent((index) => Math.max(0, index - 1))}
            disabled={current <= 0}
          >
            ← 上一页
          </button>
          <button onClick={reset} disabled={pages.length === 0}>
            重置
          </button>
        </div>
      </header>

      <div className="topic-row">
        <div className="field">
          <input
            type="text"
            value={topic}
            maxLength={300}
            placeholder="想看什么？输入一个主题"
            onChange={(event) => setTopic(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void generateFirst(topic);
            }}
            disabled={loading}
          />
        </div>
        <button
          className="primary"
          onClick={() => void generateFirst(topic)}
          disabled={loading || topic.trim().length === 0}
        >
          生成
        </button>
      </div>

      {(defaultQuery || (canGenerate && presets.length > 0)) && (
        <div className="presets">
          {defaultQuery && (
            <button
              className="preset"
              onClick={() => {
                setTopic(defaultQuery);
                void generateFirst(defaultQuery);
              }}
              disabled={loading}
            >
              默认主题（已预生成）
            </button>
          )}
          {canGenerate &&
            presets.map((preset) => (
              <button
                key={preset}
                className="preset"
                onClick={() => {
                  setTopic(preset);
                  void generateFirst(preset);
                }}
                disabled={loading}
              >
                {preset}
              </button>
            ))}
        </div>
      )}

      {error && <p className="error-banner">{error}</p>}

      <div
        className={`canvas${currentPage && !loading ? " clickable" : ""}`}
        onClick={onCanvasClick}
      >
        {currentPage ? (
          <img
            key={currentPage.id}
            src={currentPage.imageUrl}
            alt={nameFor(currentPage, current)}
            draggable={false}
          />
        ) : (
          !loading && (
            <div className="canvas-empty">
              <h2>先给一个主题</h2>
              <p>
                输入一个主题并点「生成」，就会得到一页插画图解；之后点画面上任何东西，都会生成钻进它内部的下一页。
              </p>
              {defaultQuery && (
                <button className="primary" onClick={() => void generateFirst(defaultQuery)}>
                  用默认主题开始
                </button>
              )}
            </div>
          )
        )}

        {showHints &&
          currentHints.map((hint) => (
            <button
              key={hint.childId}
              className="hint"
              style={{ left: `${hint.x * 100}%`, top: `${hint.y * 100}%` }}
              title={`钻进「${hint.label}」`}
              onClick={(event) => {
                event.stopPropagation();
                if (loading) return;
                rippleKeyRef.current += 1;
                setRipple({ x: hint.x, y: hint.y, key: rippleKeyRef.current });
                void drill(hint.x, hint.y);
              }}
            >
              <span>{hint.label}</span>
            </button>
          ))}

        {ripple && (
          <span
            key={ripple.key}
            className="ripple"
            style={{ left: `${ripple.x * 100}%`, top: `${ripple.y * 100}%` }}
          />
        )}

        {loading && (
          <div className="overlay">
            <span className="spinner" />
            正在生成下一页…
          </div>
        )}
      </div>

      <div className="canvas-meta">
        <span className="path">{breadcrumb || "还没有页面"}</span>
        {currentHints.length > 0 && (
          <button className="toggle" onClick={() => setShowHints((value) => !value)}>
            {showHints ? "隐藏可下钻位置" : `显示可下钻位置（${currentHints.length}）`}
          </button>
        )}
      </div>

      {pages.length > 0 && (
        <section className="strip">
          <div className="strip-head">
            <span>已经生成的页面（点缩略图直接跳过去，不会重新出图）</span>
            <button className="toggle" onClick={() => setStripOpen((value) => !value)}>
              {stripOpen ? "收起" : "展开"}
            </button>
          </div>
          {stripOpen && (
            <div className="strip-list">
              {pages.map((page, index) => (
                <button
                  key={`${page.id}-${index}`}
                  className={`thumb${index === current ? " active" : ""}`}
                  onClick={() => setCurrent(index)}
                >
                  <img src={page.imageUrl} alt={nameFor(page, index)} draggable={false} />
                  <figcaption>
                    {index + 1}. {nameFor(page, index)}
                  </figcaption>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <footer className="footnote">
        <p>
          做法：点击坐标被归一化成 0–1 传给服务端；服务端在父图上叠一个半透明红圈，把这张合成图当参考图连同
          固定提示词一起交给图像模型，并要求「不要把红圈画进输出」——所以模型不需要理解坐标数字，只需要看图。
          页面 id 是内容指纹，同一个主题、同一个点击位置永远得到同一页，因此上一页与缩略图跳转都不会重新出图。
        </p>
        <p>
          仓库里已预生成 <code>{prebuiltCount}</code> 页。
          {canGenerate
            ? "本机检测到 Codex，可以现场生成任意主题与任意点击位置。"
            : "当前环境不能现场出图：点到没有预生成的位置会给出友好提示，本地运行即可任意生成。"}
        </p>
      </footer>
    </main>
  );
}
