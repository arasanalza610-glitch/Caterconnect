// Pick the exact spot himself.
//
// The automatic fix guesses from what the map services know, and in a small town
// that guess can be the next street's shop. This is the answer: a map he drives.
// He taps or drags the pin, the address under it is read again for that point, and
// "Use this point" keeps it.
import { useEffect, useRef, useState } from "react";
import { addressFor, type Spot } from "./Locate";
import { SpotMap } from "./SpotMap";

export function SpotPicker({
  start,
  onCancel,
  onUse,
}: {
  start: { lat: number; lng: number } | null;
  onCancel: () => void;
  onUse: (spot: Spot) => void;
}) {
  const [pos, setPos] = useState<{ lat: number; lng: number }>(start ?? { lat: 13.0827, lng: 80.2707 });
  const [text, setText] = useState("");
  const [reading, setReading] = useState(true);
  const seq = useRef(0);

  // No point to start from: the phone's own place is the best first look, and a
  // refusal just leaves the map where it is.
  useEffect(() => {
    if (start) return;
    navigator.geolocation?.getCurrentPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  }, [start]);

  // The address follows the pin, one read per resting place.
  useEffect(() => {
    const id = ++seq.current;
    setReading(true);
    const timer = setTimeout(async () => {
      const found = await addressFor(pos.lat, pos.lng);
      if (seq.current !== id) return;
      setText(found);
      setReading(false);
    }, 550);
    return () => clearTimeout(timer);
  }, [pos]);

  return (
    <div className="picksheet" role="dialog" aria-label="Choose the exact spot">
      <div className="picksheet-card">
        <div className="picksheet-head">
          <b>Choose the exact spot</b>
          <button type="button" className="link tiny" onClick={onCancel}>
            Close
          </button>
        </div>
        <div className="picksheet-map">
          <SpotMap lat={pos.lat} lng={pos.lng} onMove={(la, ln) => setPos({ lat: la, lng: ln })} />
        </div>
        <div className="picksheet-addr">{reading ? "Reading the place…" : text || "The map could not name this place. Move the pin a little."}</div>
        <button type="button" disabled={reading || !text} onClick={() => onUse({ lat: pos.lat, lng: pos.lng, text })}>
          Use this point
        </button>
      </div>
    </div>
  );
}
