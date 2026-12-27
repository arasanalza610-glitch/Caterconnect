// Where the work is.
//
// The phone knows its own place; the map services know what that place is called.
// All of them are free and need no key. OpenStreetMap is the source behind all of
// it: Photon reads its search index, Nominatim its addresses, and Overpass lists
// what is actually named around the point — the lanes, the small streets, the
// clinics and the shops. Google's map has far more detail in rural Tamil Nadu, but
// its geocoding is a paid service, so this is what can be had for nothing.
//
// A town, a district and a pincode alone are not a place somebody can be found at,
// so the line carries the house number, the street, the lane and the area whenever
// OSM has them, and the nearest named place is shown beside it. When no service
// answers, the point itself and the area he is in are kept, and he can type the
// rest: the address is always editable.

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

// A part already said inside an earlier part ("Anantham Silks" then "Anantham
// silks, Ramanathapuram") is not said again: the line has to read like one address.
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

// "Ramanathapuram" as a place name inside the town it is in says nothing, and a
// pincode on its own is not a place either: those are dropped, not repeated.
function generic(part: string, town: string, postcode: string) {
  const low = part.toLowerCase().trim();
  if (!low) return true;
  if (low === town.toLowerCase() || low === postcode.toLowerCase()) return true;
  if (/^\d{5,6}$/.test(low)) return true;
  return false;
}

// One service's answer: the address parts, narrow to wide, and the nearest named
// place it knows, kept apart so it can be shown on its own line.
type Found = { parts: string[]; place: string };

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
  };
};

async function fromPhoton(lat: number, lng: number): Promise<Found> {
  const url =
    "https://photon.komoot.io/reverse?lang=en" +
    `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&limit=4`;
  const res = await withTimeout(url, 7000);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const body = (await res.json()) as { features?: PhotonFeature[] };
  for (const f of body.features ?? []) {
    const p = f.properties;
    if (!p) continue;
    const town = (p.city ?? p.county ?? p.district ?? "").trim();
    const postcode = (p.postcode ?? "").trim();
    const name = (p.name ?? "").trim();
    const street = [p.housenumber, p.street].filter(Boolean).join(" ").trim();
    if (!name && !street) continue;
    const parts = joinTight([street, p.locality ?? p.district, town, postcode])
      .split(", ")
      .filter(Boolean);
    const place = name && !generic(name, town, postcode) ? name : "";
    if (parts.length === 0 && !place) continue;
    return { parts, place };
  }
  return { parts: [], place: "" };
}

type Nominatim = {
  display_name?: string;
  name?: string;
  address?: Record<string, string>;
};

async function fromNominatim(lat: number, lng: number): Promise<Found> {
  const url =
    "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&layer=address,poi" +
    `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
  const res = await withTimeout(url, 7000);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const body = (await res.json()) as Nominatim;
  const a = body.address ?? {};
  const town = (a.town ?? a.city ?? a.village ?? a.municipality ?? "").trim();
  const postcode = (a.postcode ?? "").trim();
  const street = [a.house_number, a.road ?? a.pedestrian ?? a.footway ?? a.residential ?? a.path]
    .filter(Boolean)
    .join(" ")
    .trim();
  const parts = joinTight([
    street,
    a.neighbourhood ?? a.quarter,
    a.suburb,
    a.village ?? a.hamlet,
    town,
    postcode,
  ])
    .split(", ")
    .filter(Boolean);
  const named = (a.amenity ?? a.shop ?? a.tourism ?? a.leisure ?? a.building ?? body.name ?? "").trim();
  const place = named && !generic(named, town, postcode) ? named : "";
  if (parts.length === 0 && !place) {
    const fallback = (body.display_name ?? "").trim();
    if (fallback) return { parts: [fallback], place: "" };
  }
  return { parts, place };
}

type BigData = {
  locality?: string;
  city?: string;
  principalSubdivision?: string;
  postcode?: string;
};

async function fromBigDataCloud(lat: number, lng: number): Promise<Found> {
  const url =
    "https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en" +
    `&latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}`;
  const res = await withTimeout(url, 7000);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const body = (await res.json()) as BigData;
  const parts = joinTight([body.locality, body.city, body.postcode])
    .split(", ")
    .filter(Boolean);
  return { parts, place: "" };
}

// What is actually around the point, by name: the lanes, the small streets and the
// named places OSM knows. A single reverse-geocode answer leaves all of this out,
// and in a small town it is often the only local detail there is.
type OverpassNode = {
  type: string;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

function metres(lat1: number, lng1: number, lat2: number, lng2: number) {
  const dLat = (lat2 - lat1) * 111320;
  const dLng = (lng2 - lng1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

export type NearPoint = { name: string; lat: number; lng: number; kind: "lane" | "place" };

export async function nearbyNames(
  lat: number,
  lng: number
): Promise<{ lanes: string[]; places: string[]; points: NearPoint[] }> {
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
      return { name, kind: e.tags?.highway ? "lane" : "place", d: metres(lat, lng, la, ln), lat: la, lng: ln };
    })
    .filter((r): r is { name: string; kind: string; d: number; lat: number; lng: number } => !!r)
    .sort((a, b) => a.d - b.d);
  const lanes: string[] = [];
  const places: string[] = [];
  const points: NearPoint[] = [];
  for (const r of rows) {
    const bucket = r.kind === "lane" ? lanes : places;
    if (bucket.length >= 3) continue;
    if (bucket.some((n) => n.toLowerCase() === r.name.toLowerCase())) continue;
    bucket.push(r.name);
    if (r.lat != null && r.lng != null) points.push({ name: r.name, lat: r.lat, lng: r.lng, kind: r.kind as "lane" | "place" });
  }
  return { lanes, places, points };
}

// Looking a place up by name, so he can jump the map to the street or the shop he
// means instead of hunting for it. Photon first, Nominatim when it is busy.
export type PlaceHit = { name: string; detail: string; lat: number; lng: number };

export async function searchPlaces(query: string, lat: number, lng: number): Promise<PlaceHit[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const notes: string[] = [];
  const photonUrl =
    "https://photon.komoot.io/api/?lang=en&limit=6" +
    `&q=${encodeURIComponent(q)}&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
  try {
    const res = await withTimeout(photonUrl, 7000);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const body = (await res.json()) as { features?: { geometry?: { coordinates?: number[] }; properties?: Record<string, string> }[] };
    const hits = (body.features ?? [])
      .map((f) => {
        const c = f.geometry?.coordinates;
        const p = f.properties ?? {};
        if (!c || c.length < 2) return null;
        const detail = joinTight([p.street, p.locality ?? p.district, p.city ?? p.county, p.state, p.postcode]);
        const name = (p.name ?? "").trim() || detail;
        return { name, detail, lat: c[1], lng: c[0] };
      })
      .filter((h): h is PlaceHit => !!h && !!h.name);
    if (hits.length) return hits;
    notes.push("photon: nothing found");
  } catch (e) {
    const why = e instanceof Error ? e.message : "failed";
    notes.push("photon: " + why);
    console.warn("[locate] search photon failed — " + why);
  }
  try {
    const url =
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1" +
      `&q=${encodeURIComponent(q)}&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
    const res = await withTimeout(url, 7000);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const body = (await res.json()) as { display_name?: string; name?: string; lat?: string; lon?: string }[];
    return body
      .map((r) => ({
        name: (r.name ?? (r.display_name ?? "").split(",")[0] ?? "").trim(),
        detail: (r.display_name ?? "").trim(),
        lat: Number(r.lat),
        lng: Number(r.lon),
      }))
      .filter((h) => h.name && Number.isFinite(h.lat) && Number.isFinite(h.lng));
  } catch (e) {
    const why = e instanceof Error ? e.message : "failed";
    notes.push("nominatim: " + why);
    console.warn("[locate] search nominatim failed — " + why);
  }
  return [];
}

// What each service said, so a screen that got nothing can say why and still go on.
export type AddressResult = {
  text: string;
  source: "photon" | "nominatim" | "bigdata" | "none";
  notes: string[];
  near: { lanes: string[]; places: string[]; points?: NearPoint[] };
};

export async function addressForDetailed(lat: number, lng: number): Promise<AddressResult> {
  const notes: string[] = [];
  let near: { lanes: string[]; places: string[]; points?: NearPoint[] } = { lanes: [], places: [] };
  try {
    near = await nearbyNames(lat, lng);
  } catch (e) {
    const why = e instanceof Error ? e.message : "failed";
    notes.push("overpass: " + why);
    console.warn("[locate] overpass failed for " + lat + "," + lng + " — " + why);
  }

  const sources: [AddressResult["source"], (la: number, ln: number) => Promise<Found>][] = [
    ["photon", fromPhoton],
    ["nominatim", fromNominatim],
    ["bigdata", fromBigDataCloud],
  ];

  for (const [name, ask] of sources) {
    try {
      const found = await ask(lat, lng);
      const places = [found.place, ...near.places]
        .map((p) => p.trim())
        .filter(Boolean)
        .filter((p, i, all) => all.findIndex((x) => x.toLowerCase() === p.toLowerCase()) === i)
        .slice(0, 3);
      // The named lane he is standing on belongs in the line, right after the house
      // number and the road: that is the part he reads and recognises.
      const text = joinTight([found.parts[0], ...near.lanes.slice(0, 2), ...found.parts.slice(1)]);
      if (text) return { text, near: { lanes: near.lanes, places, points: near.points }, source: name, notes };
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

// The line a person can still use when no service answers: the exact point and the
// area he already told us he is in.
export function fallbackAddress(lat: number, lng: number, near: string) {
  const point = lat.toFixed(5) + ", " + lng.toFixed(5);
  return near ? point + " · " + near : point;
}

export type LocateError = "off" | "denied" | "timeout" | "unknown";

// The phone's own place, once. A refusal comes back as a reason the screen can put
// into words, never as a thrown error.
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
