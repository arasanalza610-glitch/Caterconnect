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

function withTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const headers = { Accept: "application/json", ...(init?.headers ?? {}) };
  return fetch(url, { ...init, headers, signal: ctl.signal }).finally(() => clearTimeout(timer));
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
  const res = await withTimeout(url, 7000);
  if (!res.ok) throw new Error("HTTP " + res.status);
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
  const res = await withTimeout(url, 7000);
  if (!res.ok) throw new Error("HTTP " + res.status);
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
  const res = await withTimeout(url, 7000);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const body = (await res.json()) as BigData;
  return join([body.locality, body.city, body.postcode]);
}

// What is actually around the point, by name: the lanes, the small streets and the
// named places OSM knows. This is what a single reverse-geocode answer leaves out,
// and in a small town it is often the only local detail there is.
type OverpassNode = { type: string; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

function metres(lat1: number, lng1: number, lat2: number, lng2: number) {
  const dLat = (lat2 - lat1) * 111320;
  const dLng = (lng2 - lng1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

export async function nearbyNames(lat: number, lng: number): Promise<{ lanes: string[]; places: string[] }> {
  const query =
    "[out:json][timeout:6];(" +
    `way(around:150,${lat},${lng})[highway][name];` +
    `node(around:150,${lat},${lng})[name][amenity];` +
    `node(around:150,${lat},${lng})[name][shop];` +
    `node(around:150,${lat},${lng})[name][place];` +
    ");out tags center 40;";
  const res = await withTimeout("https://overpass-api.de/api/interpreter", 8000, {
    method: "POST",
    body: "data=" + encodeURIComponent(query),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const body = (await res.json()) as { elements?: OverpassNode[] };
  const rows = (body.elements ?? [])
    .map((e) => {
      const name = (e.tags?.name ?? "").trim();
      const la = e.lat ?? e.center?.lat;
      const ln = e.lon ?? e.center?.lon;
      if (!name || la == null || ln == null) return null;
      return { name, kind: e.tags?.highway ? "lane" : "place", d: metres(lat, lng, la, ln) };
    })
    .filter((r): r is { name: string; kind: string; d: number } => !!r)
    .sort((a, b) => a.d - b.d);
  const lanes: string[] = [];
  const places: string[] = [];
  for (const r of rows) {
    const bucket = r.kind === "lane" ? lanes : places;
    if (bucket.length >= 3) continue;
    if (bucket.some((n) => n.toLowerCase() === r.name.toLowerCase())) continue;
    bucket.push(r.name);
  }
  return { lanes, places };
}

// What each service said, so a screen that got nothing can say why and still go on.
export type AddressResult = {
  text: string;
  source: "photon" | "nominatim" | "bigdata" | "none";
  notes: string[];
  near?: { lanes: string[]; places: string[] };
};

export async function addressForDetailed(lat: number, lng: number): Promise<AddressResult> {
  const notes: string[] = [];
  let near: { lanes: string[]; places: string[] } = { lanes: [], places: [] };
  try {
    near = await nearbyNames(lat, lng);
  } catch (e) {
    notes.push("overpass: " + (e instanceof Error ? e.message : "failed"));
  }
  const sources: [AddressResult["source"], (la: number, ln: number) => Promise<string>][] = [
    ["photon", fromPhoton],
    ["nominatim", fromNominatim],
    ["bigdata", fromBigDataCloud],
  ];
  for (const [name, ask] of sources) {
    try {
      const text = await ask(lat, lng);
      if (text) {
        // The named lanes around the point go in front of the town: they are the
        // part a person recognises, and the part the geocoder alone never says.
        const withLanes = near.lanes.length ? joinTight([text.split(", ")[0], ...near.lanes.slice(0, 2), text]) : text;
        return { text: withLanes, near, source: name, notes };
      }
      notes.push(name + ": no name for this point");
    } catch (e) {
      const why = e instanceof Error ? e.message : "failed";
      notes.push(name + ": " + why);
      // A quiet line in the console: when a phone gets no place name, this says
      // which service dropped it and why.
      console.warn("[locate] " + name + " failed for " + lat + "," + lng + " — " + why);
    }
  }
  return { text: "", near, source: "none", notes };
}

// The address as the map services name it, or "" when none could say.
export async function addressFor(lat: number, lng: number): Promise<string> {
  return (await addressForDetailed(lat, lng)).text;
}

// The line a person can still use when no service answers: the exact point and
// the area he already told us he is in.
export function fallbackAddress(lat: number, lng: number, near: string) {
  const point = lat.toFixed(5) + ", " + lng.toFixed(5);
  return near ? point + " · " + near : point;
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
