"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import CropModal, { SavedCrop } from "./CropModal";
import PannableImage from "./PannableImage";
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

const STORAGE_PREFIX = "ig-planner:order:";
const SPLITS_PREFIX = "ig-planner:splits:";
const CROPS_PREFIX = "ig-planner:crops:";
const DRAFT_KEY = "ig-planner:draft";

function cropParam(c: SavedCrop | undefined): string {
  if (!c) return "";
  return `&crop=${c.x.toFixed(4)},${c.y.toFixed(4)},${c.w.toFixed(4)},${c.h.toFixed(4)}`;
}

function kb(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return Math.round(bytes / 1024) + " KB";
}

function groupIntoPosts(order: string[], splitAfter: Set<string>): string[][] {
  if (order.length === 0) return [];
  const posts: string[][] = [[]];
  for (const name of order) {
    posts[posts.length - 1].push(name);
    if (splitAfter.has(name)) posts.push([]);
  }
  return posts.filter((p) => p.length > 0);
}

function thumbUrl(
  draft: string,
  name: string,
  w = 400,
  crop?: SavedCrop,
) {
  return `/api/image?draft=${encodeURIComponent(draft)}&name=${encodeURIComponent(name)}&w=${w}${cropParam(crop)}`;
}
function fullUrl(draft: string, name: string, crop?: SavedCrop) {
  return `/api/image?draft=${encodeURIComponent(draft)}&name=${encodeURIComponent(name)}&w=1200${cropParam(crop)}`;
}
function feedThumbUrl(draft: string, name: string, w = 300) {
  return `/api/feed-image?draft=${encodeURIComponent(draft)}&name=${encodeURIComponent(name)}&w=${w}`;
}

export default function Planner() {
  const [draft, setDraft] = useState<string>("default");
  const [images, setImages] = useState<string[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  const [view, setView] = useState<"grid" | "carousel">("grid");
  const [carouselIdx, setCarouselIdx] = useState(0);
  const [isDragOver, setIsDragOver] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedTiles, setFeedTiles] = useState<string[]>([]);
  const [showFeed, setShowFeed] = useState(true);
  const [uploadingFeed, setUploadingFeed] = useState(false);
  const [splitAfter, setSplitAfter] = useState<Set<string>>(new Set());
  const [selectedPost, setSelectedPost] = useState(0);
  const [crops, setCrops] = useState<Record<string, SavedCrop>>({});
  const [editingCrop, setEditingCrop] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportToast, setExportToast] = useState<{
    folder: string;
    postCount: number;
    fileCount: number;
  } | null>(null);
  const [refetching, setRefetching] = useState(false);
  const [refetchToast, setRefetchToast] = useState<{
    total: number;
    refetched: { proxy: string; sizeBefore: number; sizeAfter: number }[];
    failed: { proxy: string; reason: string }[];
    skippedNoUuid: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const feedInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (saved) setDraft(saved);
  }, []);

  const refresh = useCallback(async (d: string) => {
    setError(null);
    try {
      const r = await fetch(`/api/list?draft=${encodeURIComponent(d)}`);
      const data = await r.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      setImages(data.images);
      const savedOrder = localStorage.getItem(STORAGE_PREFIX + d);
      if (savedOrder) {
        const parsed: string[] = JSON.parse(savedOrder);
        const valid = parsed.filter((n) => data.images.includes(n));
        const added = data.images.filter((n: string) => !valid.includes(n));
        setOrder([...valid, ...added]);
      } else {
        setOrder(data.images);
      }
      const savedSplits = localStorage.getItem(SPLITS_PREFIX + d);
      if (savedSplits) {
        const parsed: string[] = JSON.parse(savedSplits);
        setSplitAfter(new Set(parsed.filter((n) => data.images.includes(n))));
      } else {
        setSplitAfter(new Set());
      }
      const savedCrops = localStorage.getItem(CROPS_PREFIX + d);
      if (savedCrops) {
        const parsed: Record<string, SavedCrop> = JSON.parse(savedCrops);
        const pruned: Record<string, SavedCrop> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (data.images.includes(k)) pruned[k] = v;
        }
        setCrops(pruned);
      } else {
        setCrops({});
      }
      setSelectedPost(0);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const refreshFeed = useCallback(async (d: string) => {
    try {
      const r = await fetch(`/api/feed?draft=${encodeURIComponent(d)}`);
      const data = await r.json();
      if (data.error) return;
      setFeedTiles(data.tiles || []);
    } catch {}
  }, []);

  useEffect(() => {
    refresh(draft);
    refreshFeed(draft);
    localStorage.setItem(DRAFT_KEY, draft);
  }, [draft, refresh, refreshFeed]);

  const uploadFeed = useCallback(
    async (file: File) => {
      setUploadingFeed(true);
      try {
        const form = new FormData();
        form.append("draft", draft);
        form.append("file", file);
        const r = await fetch("/api/feed", { method: "POST", body: form });
        const data = await r.json();
        if (data.error) {
          setError(data.error);
          return;
        }
        await refreshFeed(draft);
      } catch (e) {
        setError(String(e));
      } finally {
        setUploadingFeed(false);
      }
    },
    [draft, refreshFeed],
  );

  const clearFeed = useCallback(async () => {
    if (!confirm("Remove the saved feed screenshot?")) return;
    await fetch(`/api/feed?draft=${encodeURIComponent(draft)}`, {
      method: "DELETE",
    });
    setFeedTiles([]);
  }, [draft]);

  useEffect(() => {
    if (order.length > 0) {
      localStorage.setItem(STORAGE_PREFIX + draft, JSON.stringify(order));
    }
  }, [order, draft]);

  useEffect(() => {
    localStorage.setItem(
      SPLITS_PREFIX + draft,
      JSON.stringify(Array.from(splitAfter)),
    );
  }, [splitAfter, draft]);

  useEffect(() => {
    localStorage.setItem(CROPS_PREFIX + draft, JSON.stringify(crops));
  }, [crops, draft]);

  const saveCrop = useCallback((name: string, c: SavedCrop | null) => {
    setCrops((prev) => {
      const next = { ...prev };
      if (c) next[name] = c;
      else delete next[name];
      return next;
    });
    setEditingCrop(null);
  }, []);

  const exportPosts = useCallback(
    async (postsToExport: string[][]) => {
      if (postsToExport.length === 0) return;
      setExporting(true);
      setError(null);
      try {
        const r = await fetch("/api/export", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draft, posts: postsToExport }),
        });
        const data = await r.json();
        if (data.error) {
          setError(data.error);
          return;
        }
        setExportToast(data);
      } catch (e) {
        setError(String(e));
      } finally {
        setExporting(false);
      }
    },
    [draft],
  );

  const revealFolder = useCallback(async (folder: string) => {
    await fetch("/api/reveal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder }),
    });
  }, []);

  const refetchOriginals = useCallback(async () => {
    setRefetching(true);
    setError(null);
    try {
      const r = await fetch("/api/refetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft }),
      });
      const data = await r.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      setRefetchToast(data);
      await refresh(draft);
    } catch (e) {
      setError(String(e));
    } finally {
      setRefetching(false);
    }
  }, [draft, refresh]);

  const posts = groupIntoPosts(order, splitAfter);

  useEffect(() => {
    setCarouselIdx(0);
  }, [selectedPost]);

  useEffect(() => {
    if (selectedPost >= posts.length && posts.length > 0) {
      setSelectedPost(posts.length - 1);
    }
  }, [posts.length, selectedPost]);

  const toggleSplitAfter = useCallback((name: string) => {
    setSplitAfter((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  const uploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) =>
        /\.(jpe?g|png|heic|webp|gif|bmp|tiff?)$/i.test(f.name),
      );
      if (files.length === 0) return;
      setUploading(true);
      try {
        const form = new FormData();
        form.append("draft", draft);
        for (const f of files) form.append("files", f);
        const r = await fetch("/api/upload", { method: "POST", body: form });
        const data = await r.json();
        if (data.error) {
          setError(data.error);
          return;
        }
        await refresh(draft);
      } catch (e) {
        setError(String(e));
      } finally {
        setUploading(false);
      }
    },
    [draft, refresh],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(0);
      if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files);
    },
    [uploadFiles],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setOrder((prev) => {
      const oldIdx = prev.indexOf(active.id as string);
      const newIdx = prev.indexOf(over.id as string);
      if (oldIdx < 0 || newIdx < 0) return prev;
      return arrayMove(prev, oldIdx, newIdx);
    });
  }, []);

  const removeImage = useCallback(
    async (name: string) => {
      setOrder((prev) => prev.filter((n) => n !== name));
      setImages((prev) => prev.filter((n) => n !== name));
      try {
        await fetch("/api/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draft, name }),
        });
      } catch {}
    },
    [draft],
  );

  const resetOrder = useCallback(() => {
    setOrder([...images].sort());
  }, [images]);

  const newDraft = () => {
    const name = prompt("New draft name", "untitled-" + Date.now().toString(36));
    if (name && name.trim()) setDraft(name.trim());
  };

  const drafts = useDraftList(draft);

  return (
    <div
      className="flex h-screen w-screen flex-col"
      onDragEnter={(e) => {
        e.preventDefault();
        setIsDragOver((n) => n + 1);
      }}
      onDragLeave={() => setIsDragOver((n) => Math.max(0, n - 1))}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      <header className="flex items-center gap-4 border-b border-[var(--border)] bg-[var(--panel)] px-4 py-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-pink-400">●</span>
          <span className="font-semibold">Instagram Planner</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-zinc-500">Draft:</span>
          <select
            value={draft}
            onChange={(e) => {
              if (e.target.value === "__new__") newDraft();
              else setDraft(e.target.value);
            }}
            className="rounded border border-[var(--border)] bg-zinc-900 px-2 py-1 text-zinc-200"
          >
            {drafts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
            <option value="__new__">+ New draft…</option>
          </select>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => feedInputRef.current?.click()}
            className="rounded-md border border-[var(--border)] px-3 py-1 text-xs text-zinc-300 hover:text-white"
            title="Upload an iPhone screenshot of your Instagram profile grid"
          >
            📲 {feedTiles.length > 0 ? "Replace feed" : "Set current feed"}
          </button>
          <input
            ref={feedInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) uploadFeed(e.target.files[0]);
              e.target.value = "";
            }}
          />
          {feedTiles.length > 0 && (
            <button
              onClick={clearFeed}
              className="rounded-md border border-[var(--border)] px-2 py-1 text-xs text-zinc-500 hover:text-red-400"
              title="Clear feed"
            >
              ×
            </button>
          )}
          <button
            onClick={refetchOriginals}
            disabled={refetching || order.length === 0}
            className="rounded-md border border-pink-500/40 px-3 py-1 text-xs text-pink-300 hover:bg-pink-500/20 hover:text-white disabled:opacity-40"
            title="Replace dragged-in proxies with full-quality originals from Photos.app (via osxphotos)"
          >
            {refetching ? "Re-fetching…" : "⟳ Re-fetch originals"}
          </button>
          <button
            onClick={() => exportPosts(posts)}
            disabled={exporting || posts.length === 0}
            className="rounded-md bg-pink-500 px-3 py-1 text-xs font-semibold text-white hover:bg-pink-600 disabled:opacity-40"
            title="Export originals to ~/Downloads — uncropped, full quality"
          >
            {exporting
              ? "Exporting…"
              : `⬆ Export ${posts.length || 0} post${posts.length === 1 ? "" : "s"}`}
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="rounded-md bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-zinc-200"
          >
            + Add photos
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) uploadFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="flex rounded-md border border-[var(--border)] p-0.5 text-xs">
            <button
              onClick={() => setView("grid")}
              className={`rounded px-3 py-1 ${view === "grid" ? "bg-white text-black" : "text-zinc-400"}`}
            >
              Grid
            </button>
            <button
              onClick={() => setView("carousel")}
              className={`rounded px-3 py-1 ${view === "carousel" ? "bg-white text-black" : "text-zinc-400"}`}
            >
              Carousel
            </button>
          </div>
          <button
            onClick={resetOrder}
            className="rounded-md border border-[var(--border)] px-3 py-1 text-xs text-zinc-400 hover:text-white"
          >
            Sort A-Z
          </button>
        </div>
      </header>

      <div className="relative flex flex-1 overflow-hidden">
        <main className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded border border-red-900 bg-red-950 px-3 py-2 text-sm text-red-300">
              {error}
            </div>
          )}

          {order.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <div className="rounded-lg border-2 border-dashed border-[var(--border)] p-16 text-center">
                <div className="text-5xl">📷</div>
                <div className="mt-4 text-base text-zinc-300">
                  Drag photos here from Photos.app or Finder
                </div>
                <div className="mt-1 text-sm text-zinc-500">
                  …or click <span className="text-white">+ Add photos</span> in
                  the top right
                </div>
                <div className="mt-4 text-xs text-zinc-600">
                  Files copy to ~/instagram-planner-drafts/{draft}/
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-300">
                  Your photos —{" "}
                  <span className="text-zinc-500">
                    {order.length} image{order.length === 1 ? "" : "s"} across{" "}
                    {posts.length} post{posts.length === 1 ? "" : "s"} · drag
                    to reorder
                  </span>
                </h2>
                {splitAfter.size > 0 && (
                  <button
                    onClick={() => setSplitAfter(new Set())}
                    className="text-xs text-zinc-500 hover:text-white"
                  >
                    Merge all into one post
                  </button>
                )}
              </div>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext items={order} strategy={rectSortingStrategy}>
                  <div className="space-y-4">
                    {posts.map((post, postIdx) => {
                      const startIdx = posts
                        .slice(0, postIdx)
                        .reduce((s, p) => s + p.length, 0);
                      return (
                        <div
                          key={post[0]}
                          className={`rounded-lg border p-2 ${selectedPost === postIdx ? "border-pink-500/40 bg-pink-500/5" : "border-[var(--border)]"}`}
                          onClick={() => setSelectedPost(postIdx)}
                        >
                          <div className="mb-2 flex items-center gap-2 text-xs">
                            <span className="rounded bg-pink-500 px-1.5 py-0.5 font-bold text-white">
                              POST {postIdx + 1}
                            </span>
                            <span className="text-zinc-500">
                              {post.length === 1
                                ? "single image"
                                : `carousel · ${post.length} slides`}
                            </span>
                            {postIdx > 0 && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const prevPost = posts[postIdx - 1];
                                  toggleSplitAfter(prevPost[prevPost.length - 1]);
                                }}
                                className="ml-auto text-zinc-500 hover:text-white"
                              >
                                ↑ Merge with previous
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-5 gap-2">
                            {post.map((name, j) => {
                              const flatIdx = startIdx + j;
                              const isLastOfPost = j === post.length - 1;
                              return (
                                <SortableTile
                                  key={name}
                                  draft={draft}
                                  name={name}
                                  index={flatIdx}
                                  slideIndex={j}
                                  isCover={j === 0}
                                  showSplitButton={
                                    !isLastOfPost || flatIdx < order.length - 1
                                  }
                                  isSplitAfter={splitAfter.has(name)}
                                  crop={crops[name]}
                                  onToggleSplit={() => toggleSplitAfter(name)}
                                  onCrop={() => setEditingCrop(name)}
                                  onRemove={() => removeImage(name)}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          )}
        </main>

        <aside className="w-[380px] shrink-0 overflow-y-auto border-l border-[var(--border)] bg-[var(--panel)] p-4">
          <div className="mb-3 text-[10px] uppercase tracking-wider text-zinc-500">
            Instagram preview
          </div>
          {order.length === 0 && feedTiles.length === 0 ? (
            <div className="rounded border border-dashed border-[var(--border)] p-8 text-center text-xs text-zinc-600">
              Drop some photos, or set your current feed, to see the preview
            </div>
          ) : view === "carousel" && order.length > 0 ? (
            <CarouselPreview
              draft={draft}
              post={posts[selectedPost] ?? []}
              crops={crops}
              postIndex={selectedPost}
              totalPosts={posts.length}
              onPrevPost={() =>
                setSelectedPost((i) => Math.max(0, i - 1))
              }
              onNextPost={() =>
                setSelectedPost((i) => Math.min(posts.length - 1, i + 1))
              }
              index={carouselIdx}
              setIndex={setCarouselIdx}
              onOpenCrop={(n) => setEditingCrop(n)}
              onUpdateCrop={(n, c) => saveCrop(n, c)}
            />
          ) : (
            <ProfileGridPreview
              draft={draft}
              posts={posts}
              crops={crops}
              feedTiles={showFeed ? feedTiles : []}
              hasFeed={feedTiles.length > 0}
              showFeed={showFeed}
              onToggleFeed={() => setShowFeed((v) => !v)}
              onOpenCrop={(n) => setEditingCrop(n)}
              onUpdateCrop={(n, c) => saveCrop(n, c)}
            />
          )}
        </aside>

        {isDragOver > 0 && (
          <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-pink-500/20 backdrop-blur-sm">
            <div className="rounded-2xl border-4 border-dashed border-pink-400 bg-black/60 px-12 py-8 text-2xl font-bold text-white">
              Drop to add to "{draft}"
            </div>
          </div>
        )}
        {uploading && (
          <div className="absolute bottom-4 right-4 z-40 rounded-md bg-zinc-900 px-3 py-2 text-xs text-zinc-200 shadow-lg">
            Uploading…
          </div>
        )}
        {refetchToast && (
          <div className="absolute bottom-4 right-4 z-40 w-[460px] max-w-[calc(100vw-2rem)] rounded-lg border border-pink-500/40 bg-zinc-900 p-4 shadow-2xl">
            <div className="mb-2 text-sm font-semibold text-white">
              ✓ Re-fetched {refetchToast.refetched.length} of{" "}
              {refetchToast.total} from Photos library
            </div>
            {refetchToast.refetched.length > 0 && (
              <div className="mb-2 max-h-32 overflow-y-auto rounded border border-[var(--border)] bg-black/40 p-2 text-[10px] font-mono text-zinc-300">
                {refetchToast.refetched.map((r) => {
                  const ratio = (r.sizeAfter / r.sizeBefore).toFixed(1);
                  return (
                    <div key={r.proxy}>
                      {kb(r.sizeBefore)} → {kb(r.sizeAfter)} ({ratio}×)
                    </div>
                  );
                })}
              </div>
            )}
            {refetchToast.failed.length > 0 && (
              <div className="mb-2 text-[11px] text-amber-400">
                ⚠ {refetchToast.failed.length} couldn't be fetched (deleted,
                trashed, or not in your library):
                <div className="mt-1 max-h-20 overflow-y-auto font-mono text-[10px] text-amber-300">
                  {refetchToast.failed.map((f) => (
                    <div key={f.proxy}>{f.proxy}</div>
                  ))}
                </div>
              </div>
            )}
            {refetchToast.skippedNoUuid.length > 0 && (
              <div className="mb-2 text-[11px] text-zinc-500">
                Skipped {refetchToast.skippedNoUuid.length} (no UUID in
                filename — not from Photos.app)
              </div>
            )}
            <div className="flex items-center justify-end">
              <button
                onClick={() => setRefetchToast(null)}
                className="rounded border border-[var(--border)] px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        {exportToast && (
          <div className="absolute bottom-4 right-4 z-40 w-[420px] max-w-[calc(100vw-2rem)] rounded-lg border border-pink-500/40 bg-zinc-900 p-4 shadow-2xl">
            <div className="mb-1 text-sm font-semibold text-white">
              ✓ Exported {exportToast.fileCount} file
              {exportToast.fileCount === 1 ? "" : "s"} across{" "}
              {exportToast.postCount} post
              {exportToast.postCount === 1 ? "" : "s"}
            </div>
            <div className="mb-3 break-all text-[11px] text-zinc-400">
              {exportToast.folder}
            </div>
            <div className="mb-3 text-xs text-zinc-300">
              Originals are byte-for-byte copies, untouched. Crop on your phone
              when posting.
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => revealFolder(exportToast.folder)}
                className="rounded bg-pink-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-pink-600"
              >
                Reveal in Finder
              </button>
              <button
                onClick={() => setExportToast(null)}
                className="ml-auto rounded border border-[var(--border)] px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>
      {editingCrop && (
        <CropModal
          draft={draft}
          name={editingCrop}
          initial={crops[editingCrop] ?? null}
          onSave={(c) => saveCrop(editingCrop, c)}
          onClose={() => setEditingCrop(null)}
        />
      )}
    </div>
  );
}

function useDraftList(current: string): string[] {
  const [drafts, setDrafts] = useState<string[]>([current]);
  useEffect(() => {
    const keys = Object.keys(localStorage)
      .filter((k) => k.startsWith(STORAGE_PREFIX))
      .map((k) => k.slice(STORAGE_PREFIX.length));
    const all = Array.from(new Set([current, "default", ...keys])).sort();
    setDrafts(all);
  }, [current]);
  return drafts;
}

function SortableTile({
  draft,
  name,
  index,
  slideIndex,
  isCover,
  showSplitButton,
  isSplitAfter,
  crop,
  onToggleSplit,
  onCrop,
  onRemove,
}: {
  draft: string;
  name: string;
  index: number;
  slideIndex: number;
  isCover: boolean;
  showSplitButton: boolean;
  isSplitAfter: boolean;
  crop: SavedCrop | undefined;
  onToggleSplit: () => void;
  onCrop: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: name });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative aspect-square cursor-grab overflow-hidden rounded border bg-zinc-900 active:cursor-grabbing ${isCover ? "border-pink-500/60" : "border-[var(--border)]"}`}
      {...attributes}
      {...listeners}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbUrl(draft, name, 400, crop)}
        alt=""
        className="h-full w-full object-cover"
        loading="lazy"
        draggable={false}
      />
      <div className="absolute left-1 top-1 flex items-center gap-1">
        <div className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
          {isCover ? "COVER" : `${slideIndex + 1}`}
        </div>
        {crop && (
          <div className="rounded bg-pink-500 px-1 py-0.5 text-[9px] font-semibold uppercase text-white">
            cropped
          </div>
        )}
      </div>
      <div className="absolute right-1 top-1 hidden gap-1 group-hover:flex">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onCrop();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="flex h-5 items-center rounded bg-black/70 px-1.5 text-[10px] text-white hover:bg-pink-500"
          title="Crop"
        >
          ✂
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="flex h-5 w-5 items-center justify-center rounded bg-black/70 text-xs text-white hover:bg-red-500"
          title="Remove"
        >
          ×
        </button>
      </div>
      {showSplitButton && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleSplit();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute bottom-1 right-1 hidden items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide group-hover:flex ${isSplitAfter ? "bg-pink-500 text-white" : "bg-black/70 text-zinc-200 hover:bg-pink-500 hover:text-white"}`}
          title={isSplitAfter ? "Merge with next" : "Start new post after this"}
        >
          {isSplitAfter ? "↩︎ merge" : "↳ split"}
        </button>
      )}
    </div>
  );
}

function PlannedPreviewTile({
  draft,
  name,
  crop,
  isCarousel,
  onOpenCrop,
  onUpdateCrop,
}: {
  draft: string;
  name: string;
  crop: SavedCrop | undefined;
  isCarousel: boolean;
  onOpenCrop: () => void;
  onUpdateCrop: (c: SavedCrop) => void;
}) {
  return (
    <PannableImage
      draft={draft}
      name={name}
      crop={crop}
      targetAspect={3 / 4}
      src={thumbUrl(draft, name, 600, crop)}
      onOpenCrop={onOpenCrop}
      onUpdateCrop={onUpdateCrop}
      className="aspect-[3/4] w-full"
    >
      <div className="pointer-events-none absolute left-1 top-1 rounded bg-pink-500 px-1 py-0.5 text-[8px] font-bold uppercase tracking-wide text-white">
        new
      </div>
      {isCarousel && (
        <div className="pointer-events-none absolute right-1 top-1 rounded bg-black/70 px-1 py-0.5 text-[10px] text-white">
          ▢▢
        </div>
      )}
      {crop && (
        <div className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/60 px-1 py-0.5 text-[8px] uppercase tracking-wide text-white">
          ✂
        </div>
      )}
    </PannableImage>
  );
}

function ProfileGridPreview({
  draft,
  posts,
  crops,
  feedTiles,
  hasFeed,
  showFeed,
  onToggleFeed,
  onOpenCrop,
  onUpdateCrop,
}: {
  draft: string;
  posts: string[][];
  crops: Record<string, SavedCrop>;
  feedTiles: string[];
  hasFeed: boolean;
  showFeed: boolean;
  onToggleFeed: () => void;
  onOpenCrop: (name: string) => void;
  onUpdateCrop: (name: string, c: SavedCrop) => void;
}) {
  const planned = posts.map((p) => ({
    type: "planned" as const,
    name: p[0],
    src: thumbUrl(draft, p[0], 300, crops[p[0]]),
    key: "p-" + p[0],
    isCarousel: p.length > 1,
  }));
  const feed = feedTiles.map((n) => ({
    type: "feed" as const,
    src: feedThumbUrl(draft, n, 300),
    key: "f-" + n,
    isCarousel: false,
  }));
  const combined = [...planned, ...feed];
  const totalCells = Math.max(combined.length, 9);
  const emptyCount = Math.max(0, totalCells - combined.length);
  const padToRow = (3 - (totalCells % 3)) % 3;

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-black">
      <div className="flex items-center gap-3 border-b border-[var(--border)] p-3">
        <div className="h-10 w-10 rounded-full bg-gradient-to-tr from-pink-500 via-fuchsia-500 to-amber-400 p-0.5">
          <div className="h-full w-full rounded-full bg-zinc-800" />
        </div>
        <div className="flex-1">
          <div className="text-sm font-semibold">your.handle</div>
          <div className="text-[11px] text-zinc-500">
            {posts.length} planned post{posts.length === 1 ? "" : "s"}
            {hasFeed ? ` · ${feedTiles.length} existing` : ""}
          </div>
        </div>
        {hasFeed && (
          <button
            onClick={onToggleFeed}
            className={`rounded px-2 py-1 text-[10px] ${showFeed ? "bg-pink-500 text-white" : "border border-[var(--border)] text-zinc-400"}`}
            title="Toggle showing existing feed below planned posts"
          >
            {showFeed ? "Feed: on" : "Feed: off"}
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-[2px] bg-[var(--border)]">
        {combined.map((cell) =>
          cell.type === "planned" ? (
            <PlannedPreviewTile
              key={cell.key}
              draft={draft}
              name={cell.name}
              crop={crops[cell.name]}
              isCarousel={cell.isCarousel}
              onOpenCrop={() => onOpenCrop(cell.name)}
              onUpdateCrop={(c) => onUpdateCrop(cell.name, c)}
            />
          ) : (
            <div key={cell.key} className="relative aspect-[3/4] w-full bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={cell.src}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                loading="lazy"
              />
            </div>
          ),
        )}
        {Array.from({ length: emptyCount + padToRow }).map((_, i) => (
          <div
            key={`empty-${i}`}
            className="aspect-[3/4] w-full bg-zinc-900"
          />
        ))}
      </div>
      {!hasFeed && (
        <div className="border-t border-[var(--border)] p-2 text-center text-[10px] text-zinc-600">
          Tip: tap "Set current feed" in the header to see your real feed below
        </div>
      )}
    </div>
  );
}

function CarouselPreview({
  draft,
  post,
  crops,
  postIndex,
  totalPosts,
  onPrevPost,
  onNextPost,
  index,
  setIndex,
  onOpenCrop,
  onUpdateCrop,
}: {
  draft: string;
  post: string[];
  crops: Record<string, SavedCrop>;
  postIndex: number;
  totalPosts: number;
  onPrevPost: () => void;
  onNextPost: () => void;
  index: number;
  setIndex: (i: number) => void;
  onOpenCrop: (name: string) => void;
  onUpdateCrop: (name: string, c: SavedCrop) => void;
}) {
  if (post.length === 0) {
    return (
      <div className="rounded border border-dashed border-[var(--border)] p-8 text-center text-xs text-zinc-600">
        No post selected
      </div>
    );
  }
  const clamped = Math.max(0, Math.min(index, post.length - 1));
  const current = post[clamped];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <button
          onClick={onPrevPost}
          disabled={postIndex === 0}
          className="rounded border border-[var(--border)] px-2 py-1 text-zinc-400 disabled:opacity-30 hover:text-white"
        >
          ‹ Prev post
        </button>
        <span className="text-zinc-400">
          Post {postIndex + 1} / {totalPosts}
        </span>
        <button
          onClick={onNextPost}
          disabled={postIndex >= totalPosts - 1}
          className="rounded border border-[var(--border)] px-2 py-1 text-zinc-400 disabled:opacity-30 hover:text-white"
        >
          Next post ›
        </button>
      </div>
      <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-black">
        <div className="flex items-center gap-3 border-b border-[var(--border)] p-3">
          <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-pink-500 via-fuchsia-500 to-amber-400 p-0.5">
            <div className="h-full w-full rounded-full bg-zinc-800" />
          </div>
          <div className="text-sm font-semibold">your.handle</div>
          <div className="ml-auto text-xs text-zinc-500">
            {post.length > 1 ? `${clamped + 1}/${post.length}` : "1 of 1"}
          </div>
        </div>
        <PannableImage
          key={current}
          draft={draft}
          name={current}
          crop={crops[current]}
          targetAspect={4 / 5}
          src={fullUrl(draft, current, crops[current])}
          onOpenCrop={() => onOpenCrop(current)}
          onUpdateCrop={(c) => onUpdateCrop(current, c)}
          className="aspect-[4/5] w-full"
        >
          {clamped > 0 && (
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setIndex(clamped - 1);
              }}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 px-2 py-1 text-white"
            >
              ‹
            </button>
          )}
          {clamped < post.length - 1 && (
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setIndex(clamped + 1);
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 px-2 py-1 text-white"
            >
              ›
            </button>
          )}
          {post.length > 1 && (
            <div className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1">
              {post.map((_, i) => (
                <div
                  key={i}
                  className={`h-1.5 w-1.5 rounded-full ${i === clamped ? "bg-white" : "bg-white/40"}`}
                />
              ))}
            </div>
          )}
          {crops[current] && (
            <div className="pointer-events-none absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-white">
              ✂ cropped
            </div>
          )}
        </PannableImage>
        <div className="flex items-center gap-4 px-3 py-2 text-xl">
          <span>♡</span>
          <span>💬</span>
          <span>↗</span>
          <span className="ml-auto">🔖</span>
        </div>
      </div>
    </div>
  );
}
