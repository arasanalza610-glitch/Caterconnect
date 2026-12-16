import { useEffect, useRef, useState } from "react";

// The square you frame your face inside. The saved file is square too, so the
// round avatar can never push the face up or cut the top of the head off.
const VIEW = 288;
const OUT = 512;

// One crop step for every photo the app uploads: drag to move, slide to zoom,
// then the picture is drawn to a square canvas exactly as it was framed.
export function CropSheet({
  file,
  onCancel,
  onDone,
}: {
  file: File;
  onCancel: () => void;
  onDone: (blob: Blob) => void;
}) {
  const [url, setUrl] = useState("");
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    setNat({ w: 0, h: 0 });
    setZoom(1);
    setOff({ x: 0, y: 0 });
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const base = nat.w && nat.h ? Math.max(VIEW / nat.w, VIEW / nat.h) : 1;
  const scale = base * zoom;
  const dispW = nat.w * scale;
  const dispH = nat.h * scale;
  const maxX = Math.max(0, (dispW - VIEW) / 2);
  const maxY = Math.max(0, (dispH - VIEW) / 2);
  const left = VIEW / 2 - dispW / 2 + off.x;
  const top = VIEW / 2 - dispH / 2 + off.y;

  const clampTo = (x: number, y: number) => ({
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  });

  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setOff(clampTo(d.ox + (e.clientX - d.x), d.oy + (e.clientY - d.y)));
  };
  const onUp = () => {
    drag.current = null;
  };

  const changeZoom = (next: number) => {
    const z = Math.min(3, Math.max(1, next));
    setZoom(z);
    const s = base * z;
    const w = nat.w * s;
    const h = nat.h * s;
    setOff((o) => ({
      x: Math.min(Math.max(0, (w - VIEW) / 2), Math.max(-Math.max(0, (w - VIEW) / 2), o.x)),
      y: Math.min(Math.max(0, (h - VIEW) / 2), Math.max(-Math.max(0, (h - VIEW) / 2), o.y)),
    }));
  };

  const save = () => {
    const img = imgRef.current;
    if (!img) return;
    const c = document.createElement("canvas");
    c.width = OUT;
    c.height = OUT;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const sx = -left / scale;
    const sy = -top / scale;
    const size = VIEW / scale;
    ctx.drawImage(img, sx, sy, size, size, 0, 0, OUT, OUT);
    c.toBlob((b) => {
      if (b) onDone(b);
    }, "image/jpeg", 0.9);
  };

  return (
    <div className="cropsheet">
      <div className="cropbox">
        <h2>Frame your photo</h2>
        <></>
        <div
          className="cropview"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          {url && (
            <img
              ref={imgRef}
              src={url}
              alt=""
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                const w = el.naturalWidth;
                const h = el.naturalHeight;
                setNat({ w, h });
                // Start at the top of the picture, not the middle: a head sits at
                // the top, and that is the part that must never be cut.
                const b = Math.max(VIEW / w, VIEW / h);
                setOff({ x: 0, y: -Math.max(0, (h * b - VIEW) / 2) });
              }}
              style={{ width: dispW || "auto", height: dispH || "auto", left, top }}
            />
          )}
          <div className="cropmask" aria-hidden="true" />
        </div>
        <input
          className="cropzoom"
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          aria-label="Zoom"
          onChange={(e) => changeZoom(Number(e.target.value))}
        />
        <div className="row" style={{ marginTop: 12 }}>
          <button className="ghost" type="button" onClick={onCancel}>Cancel</button>
          <button type="button" onClick={save} disabled={!nat.w}>Use photo</button>
        </div>
      </div>
    </div>
  );
}
