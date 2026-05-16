"use client";

import { useEffect, useRef, useState } from "react";
import type { SavedCrop } from "./CropModal";

export default function PannableImage({
  draft,
  name,
  crop,
  targetAspect,
  src,
  onOpenCrop,
  onUpdateCrop,
  children,
  className = "",
}: {
  draft: string;
  name: string;
  crop: SavedCrop | undefined;
  targetAspect: number;
  src: string;
  onOpenCrop: () => void;
  onUpdateCrop: (c: SavedCrop) => void;
  children?: React.ReactNode;
  className?: string;
}) {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    startCrop: SavedCrop;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft, name }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d.width && d.height) setDims({ w: d.width, h: d.height });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [draft, name]);

  function getDefaultCrop(): SavedCrop {
    if (!dims) return { x: 0, y: 0, w: 1, h: 1 };
    const imgAspect = dims.w / dims.h;
    if (imgAspect > targetAspect) {
      const cropW = targetAspect / imgAspect;
      return { x: (1 - cropW) / 2, y: 0, w: cropW, h: 1 };
    } else {
      const cropH = imgAspect / targetAspect;
      return { x: 0, y: (1 - cropH) / 2, w: 1, h: cropH };
    }
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if (!dims) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const startCrop = crop ?? getDefaultCrop();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startCrop,
      moved: false,
    };
    setIsDragging(true);
  }

  function onPointerMove(e: React.PointerEvent) {
    const ref = dragRef.current;
    if (!ref || !containerRef.current || !dims) return;
    const dx = e.clientX - ref.startX;
    const dy = e.clientY - ref.startY;
    if (!ref.moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
    ref.moved = true;
    const rect = containerRef.current.getBoundingClientRect();
    const fracDx = (dx / rect.width) * ref.startCrop.w;
    const fracDy = (dy / rect.height) * ref.startCrop.h;
    const nx = Math.max(0, Math.min(1 - ref.startCrop.w, ref.startCrop.x - fracDx));
    const ny = Math.max(0, Math.min(1 - ref.startCrop.h, ref.startCrop.y - fracDy));
    onUpdateCrop({
      x: nx,
      y: ny,
      w: ref.startCrop.w,
      h: ref.startCrop.h,
    });
  }

  function onPointerUp() {
    const ref = dragRef.current;
    dragRef.current = null;
    setIsDragging(false);
    if (ref && !ref.moved) {
      onOpenCrop();
    }
  }

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden bg-black ${isDragging ? "cursor-grabbing" : "cursor-grab"} ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      title="Drag to pan crop · Click to open full crop editor"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="absolute inset-0 h-full w-full object-cover select-none"
        draggable={false}
        loading="lazy"
      />
      {children}
    </div>
  );
}
