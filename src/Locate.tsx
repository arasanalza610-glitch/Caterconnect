// Where the work is.
//
// The phone knows its own place; the map services know what that place is
// called. Both are free and need no key. Three are asked, best first: Photon
// (OpenStreetMap's search index) names the street and the nearest place, Nominatim
// gives the street and the area, and BigDataCloud is the last resort when both are
// busy. A town, a district and a pincode alone are not a place somebody can be
// found at, so the line always carries a street or a landmark when one exists. The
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

// "Ramanathapuram" as a place name inside the town it is in says nothing, and a
// pincode on its own is not a place either: those are dropped, not repeated.
function generic(part: string, town: string, postcode: string) {
  const low = part.toLowerCase().trim();
  if (!low) return true;
  if (low === town.toLowerCase() || low === postcode.toLowerCase()) return true;
  if (/^\d{5,6}$/.test(low)) return true;
  return false;
}

// A part already said inside an earlier part ("Rasi Clinic, Ramanathapuram" then
// "Ramanathapuram") is not said again: the line has to read like one address.
function joinTight(parts: (string | null | undefined)[]) {
  const kept: string[] = [];
  parts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .forEach((part) => {
      const low = part.toLowerCase();
      if (kept.some((k) => k.toLowerCase().includes(low) || low.includes(k.toLowerCase()))) return;
      kept.push(part);
    });
  return kept.join(", ");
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
  // The nearest named place wins over a bare road: "Schwartz School, NH 49" is
  // where a person is, "NH 49" alone is not.
  const line = join([
    a.amenity ?? a.shop ?? a.tourism ?? a.leisure ?? a.building,
    a.house_number,
    a.road ?? a.pedestrian ?? a.footway ?? a.residential,
    a.neighbourhood ?? a.quarter,
    a.suburb ?? a.village ?? a.hamlet,
    a.town ?? a.city,
    a.postcode,
  ]);
  if (line) return line;
  return (body.display_name ?? "").trim();
}

type PhotonFeature = {
  properties?: {
    name?: string;
    housenumber?: string;
    street?: string;
    locality?: string;
    district?: string;
    city?: string;
    county?: string;
    postcode?: string;
    osm_key?: string;
    osm_value?: string;
  };
};

// Photon reads the same OpenStreetMap data but answers with the nearest named
// thing and its street, which is exactly the level a delivery or a worker needs.
async function fromPhoton(lat: number, lng: number): Promise<string> {
  const url =
    "https://photon.komoot.io/reverse?lang=en" +
    `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&limit=4`;
  const res = await withTimeout(url, 9000);
  if (!res.ok) return "";
  const body = (await res.json()) as { features?: PhotonFeature[] };
  // The nearest feature that carries a name or a street is the one used: the very
  // nearest can be the town itself, which tells nobody where the door is.
  for (const f of body.features ?? []) {
    const p = f.properties;
    if (!p) continue;
    const town = (p.city ?? p.county ?? p.district ?? "").trim();
    const postcode = (p.postcode ?? "").trim();
    const name = (p.name ?? "").trim();
    const street = [p.housenumber, p.street].filter(Boolean).join(" ").trim();
    if (!name && !street) continue;
    if (name && generic(name, town, postcode) && !street) continue;
    const line = joinTight([
      name && !generic(name, town, postcode) ? name : "",
      street,
      p.locality ?? p.district,
      town,
      postcode,
    ]);
    if (line) return line;
  }
  return "";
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
  return join([body.locality, body.city, body.postcode]);
}

// The address as the map services name it, or "" when neither could say.
export async function addressFor(lat: number, lng: number): Promise<string> {
  for (const ask of [fromPhoton, fromNominatim, fromBigDataCloud]) {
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
