// Where the work is.
//
// The phone knows its own place; the map services know what that place is
// called. Both are free and need no key: OpenStreetMap's Nominatim first, and
// BigDataCloud when Nominatim is busy. Neither is exact in a small town, so the
// screen always shows the address back to the person before it is kept.

export type Spot = {
  lat: number;
  lng: number;
  text: string;
};

function withTimeout(url: string, ms: number): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } }).finally(() =>
    clearTimeout(timer)
  );
}

function join(parts: (string | null | undefined)[]) {
  return parts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .filter((p, i, all) => all.indexOf(p) === i)
    .join(", ");
}

type Nominatim = {
  display_name?: string;
  address?: Record<string, string>;
};

async function fromNominatim(lat: number, lng: number): Promise<string> {
  const url =
    "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1" +
    `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
  const res = await withTimeout(url, 9000);
  if (!res.ok) return "";
  const body = (await res.json()) as Nominatim;
  const a = body.address ?? {};
  const line = join([
    a.house_number,
    a.road ?? a.pedestrian ?? a.footway,
    a.neighbourhood ?? a.quarter,
    a.suburb ?? a.village ?? a.town,
    a.city ?? a.town ?? a.village,
    a.county ?? a.state_district,
    a.state,
    a.postcode,
  ]);
  if (line) return line;
  return (body.display_name ?? "").trim();
}

type BigData = {
  locality?: string;
  city?: string;
  principalSubdivision?: string;
  postcode?: string;
};

async function fromBigDataCloud(lat: number, lng: number): Promise<string> {
  const url =
    "https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en" +
    `&latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}`;
  const res = await withTimeout(url, 9000);
  if (!res.ok) return "";
  const body = (await res.json()) as BigData;
  return join([body.locality, body.city, body.principalSubdivision, body.postcode]);
}

// The address as the map services name it, or "" when neither could say.
export async function addressFor(lat: number, lng: number): Promise<string> {
  for (const ask of [fromNominatim, fromBigDataCloud]) {
    try {
      const text = await ask(lat, lng);
      if (text) return text;
    } catch {
      // try the next one
    }
  }
  return "";
}

export type LocateError = "off" | "denied" | "timeout" | "unknown";

// The phone's own place, once. A refusal comes back as a reason the screen can
// put into words, never as a thrown error.
export function currentSpot(): Promise<{ ok: true; spot: Spot } | { ok: false; reason: LocateError }> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve({ ok: false, reason: "off" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        void addressFor(lat, lng).then((text) => resolve({ ok: true, spot: { lat, lng, text } }));
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) resolve({ ok: false, reason: "denied" });
        else if (err.code === err.TIMEOUT) resolve({ ok: false, reason: "timeout" });
        else resolve({ ok: false, reason: "unknown" });
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });
}
