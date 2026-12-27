// Pick the exact spot himself.
//
// The automatic fix guesses from what the map services know, and in a small town
// that guess can be the next street's shop. This is the answer: a map he drives.
// He taps or drags the pin, the address under it is read again for that point, and
// "Use this point" keeps it.
import { useEffect, useRef, useState } from "react";
import { addressForDetailed, fallbackAddress, searchPlaces, type PlaceHit, type Spot } from "./Locate";
import { SpotMap } from "./SpotMap";

export function SpotPicker({
  start,
  near: areaName,
  onCancel,
  onUse,
}: {
  start: { lat: number; lng: number } | null;
  // The area he is already in, so a point with no name still reads as a place.
  near?: string;
  onCancel: () => void;
  onUse: (spot: Spot) => void;
}) {
  const [pos, setPos] = useState<{ lat: number; lng: number }>(start ?? { lat: 13.0827, lng: 80.2707 });
  const [text, setText] = useState("");
  const [reading, setReading] = useState(true);
  // A service that says nothing is not a dead end: the point itself is the answer,
  // with the area he is in beside it, and he can type the rest.
  const [named, setNamed] = useState(true);
  const [near, setNear] = useState<{ lanes: string[]; places: string[] }>({ lanes: [], places: [] });
  const [points, setPoints] = useState<{ name: string; lat: number; lng: number }[]>([]);
  // Looking a place up by name is faster than hunting for it on the map.
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searching, setSearching] = useState(false);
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

  // One search per pause in typing, never a request per keystroke: the free services
  // ask for that, and it keeps the answers coming.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const found = await searchPlaces(q, pos.lat, pos.lng);
      setHits(found);
      setSearching(false);
    }, 450);
    return () => clearTimeout(timer);
    // pos is deliberately left out: a moving pin must not re-run the search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // The address follows the pin, one read per resting place.
  useEffect(() => {
    const id = ++seq.current;
    setReading(true);
    const timer = setTimeout(async () => {
      const found = await addressForDetailed(pos.lat, pos.lng);
      if (seq.current !== id) return;
      setNamed(!!found.text);
      setNear({ lanes: found.near?.lanes ?? [], places: found.near?.places ?? [] });
      setPoints((found.near?.points ?? []).map((p) => ({ name: p.name, lat: p.lat, lng: p.lng })));
      setText(found.text || fallbackAddress(pos.lat, pos.lng, areaName ?? ""));
      setReading(false);
    }, 550);
    return () => clearTimeout(timer);
  }, [pos, areaName]);

  return (
    <div className="picksheet" role="dialog" aria-label="Choose the exact spot">
      <div className="picksheet-card">
        <div className="picksheet-head">
          <b>Choose the exact spot</b>
          <button type="button" className="link tiny" onClick={onCancel}>
            Close
          </button>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a street, shop or place"
          aria-label="Search a place"
          style={{ marginBottom: 8 }}
        />
        {query.trim().length >= 3 && (
          <div className="picksheet-hits">
            {searching && hits.length === 0 && <div className="sub" style={{ padding: "6px 2px", fontSize: 13 }}>Searching…</div>}
            {!searching && hits.length === 0 && (
              <div className="sub" style={{ padding: "6px 2px", fontSize: 13 }}>Nothing found for that name.</div>
            )}
            {hits.map((h, i) => (
              <button
                key={h.name + i}
                type="button"
                className="pickhit"
                onClick={() => {
                  setPos({ lat: h.lat, lng: h.lng });
                  setQuery("");
                  setHits([]);
                }}
              >
                <b>{h.name}</b>
                {h.detail && h.detail !== h.name && <span className="sub">{h.detail}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="picksheet-map">
          <SpotMap
            lat={pos.lat}
            lng={pos.lng}
            zoom={18}
            labels={points}
            onMove={(la, ln) => setPos({ lat: la, lng: ln })}
          />
        </div>
        <div className="picksheet-addr">
          {reading ? "Reading the place…" : text}
          {!reading && (near.places.length > 0 || near.lanes.length > 0) && (
            <div className="sub" style={{ marginTop: 4, fontSize: 12 }}>
              Near: {[...near.places.slice(0, 2), ...near.lanes].join(", ")}
            </div>
          )}
          {!reading && !named && (
            <div className="sub" style={{ marginTop: 4, fontSize: 12 }}>
              The map service did not name this point. The pin's own position is kept — type the place above it if you want it named.
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={reading}
          onClick={() => onUse({ lat: pos.lat, lng: pos.lng, text: text || fallbackAddress(pos.lat, pos.lng, areaName ?? "") })}
        >
          Use this point
        </button>
      </div>
    </div>
  );
}
