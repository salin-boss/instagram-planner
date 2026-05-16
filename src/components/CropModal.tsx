"use client";

import { useEffect, useRef, useState } from "react";
import ReactCrop, {
  Crop,
  PixelCrop,
  centerCrop,
  makeAspectCrop,
} from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";

export type SavedCrop = {
  x: number;
  y: number;
  w: number;
  h: number;
};

const ASPECTS: Array<{ label: string; value: number | undefined }> = [
  { label: "4:5 portrait", value: 4 / 5 },
  { label: "1:1 square", value: 1 },
  { label: "1.91:1 landscape", value: 1.91 },
  { label: "9:16 reel", value: 9 / 16 },
  { label: "Free", value: undefined },
];

export default function CropModal({
  draft,
  name,
  initial,
  onSave,
  onClose,
}: {
  draft: string;
  name: string;
  initial: SavedCrop | null;
  onSave: (c: SavedCrop | null) => void;
  onClose: () => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [aspect, setAspect] = useState<number | undefined>(4 / 5);
  const [crop, setCrop] = useState<Crop | undefined>();
  const [completed, setCompleted] = useState<PixelCrop | undefined>();
  const [src] = useState(
    () =>
      `/api/image?draft=${encodeURIComponent(draft)}&name=${encodeURIComponent(name)}&w=1400`,
  );

  function onImageLoad(e: React.SyntheticEvent<HTMLImageElement>) {
    const img = e.currentTarget;
    if (initial) {
      const px: PixelCrop = {
        unit: "px",
        x: initial.x * img.width,
        y: initial.y * img.height,
        width: initial.w * img.width,
        height: initial.h * img.height,
      };
      setCrop(px);
      setCompleted(px);
    } else {
      const c = centerCrop(
        makeAspectCrop({ unit: "%", width: 90 }, aspect ?? 4 / 5, img.width, img.height),
        img.width,
        img.height,
      );
      setCrop(c);
    }
  }

  function applyAspect(a: number | undefined) {
    setAspect(a);
    const img = imgRef.current;
    if (!img) return;
    if (a === undefined) return;
    const c = centerCrop(
      makeAspectCrop({ unit: "%", width: 90 }, a, img.width, img.height),
      img.width,
      img.height,
    );
    setCrop(c);
  }

  function save() {
    const img = imgRef.current;
    if (!img || !completed) {
      onSave(null);
      return;
    }
    const c: SavedCrop = {
      x: completed.x / img.width,
      y: completed.y / img.height,
      w: completed.width / img.width,
      h: completed.height / img.height,
    };
    onSave(c);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--panel)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] p-3">
          <div className="text-sm font-semibold truncate">{name}</div>
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {ASPECTS.map((a) => (
              <button
                key={a.label}
                onClick={() => applyAspect(a.value)}
                className={`rounded px-2 py-1 text-[11px] ${aspect === a.value ? "bg-pink-500 text-white" : "border border-[var(--border)] text-zinc-300 hover:text-white"}`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto bg-black p-4">
          <ReactCrop
            crop={crop}
            onChange={(_, percent) => setCrop(percent)}
            onComplete={(c) => setCompleted(c)}
            aspect={aspect}
            keepSelection
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={src}
              alt=""
              onLoad={onImageLoad}
              style={{ maxHeight: "70vh" }}
            />
          </ReactCrop>
        </div>
        <div className="flex items-center gap-2 border-t border-[var(--border)] p-3">
          <button
            onClick={() => onSave(null)}
            className="rounded border border-[var(--border)] px-3 py-1.5 text-xs text-zinc-300 hover:text-white"
          >
            Reset (use full image)
          </button>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded border border-[var(--border)] px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              onClick={save}
              className="rounded bg-pink-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-pink-600"
            >
              Save crop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
