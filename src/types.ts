import { supabase } from "./supabase";

export type Role = "customer" | "owner" | "worker" | "incharge";

export type Profile = {
  id: string;
  full_name: string;
  phone: string | null;
  role: Role;
  district_id: number | null;
  district_ids?: number[] | null;
  area: string | null;
  skills: string | null;
  experience: string | null;
  bio?: string | null;
  events_worked?: number | null;
  payment_qr_url?: string | null;
  is_admin: boolean;
  age: number | null;
  avatar_url: string | null;
  photo_ok: boolean;
  language?: string | null;
  language_chosen?: boolean;
  owner_photo_url?: string | null;
  can_give_stars: boolean;
  // The one address each person keeps on their profile, taken from the phone and
  // confirmed before it is kept.
  address_text?: string | null;
  address_door?: string | null;
  address_landmark?: string | null;
  lat?: number | null;
  lng?: number | null;
  role_chosen: boolean;
  removed_at: string | null;
};

export type District = { id: number; name: string };

export type Business = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  district_id: number | null;
  area: string | null;
  phone: string | null;
  service_types: string[];
  min_plates: number | null;
  active: boolean;
  status: "pending" | "approved" | "rejected";
  reviewed_at?: string | null;
  photos: string[] | null;
  is_platform: boolean;
  proof_note: string | null;
  created_at?: string | null;
};

export type WorkerCard = {
  id: string;
  full_name: string | null;
  age: number | null;
  area: string | null;
  district_id: number | null;
  skills: string | null;
  experience: string | null;
  avatar_url: string | null;
  photo_ok: boolean;
  stars: number;
  phone?: string | null;
  // The role this row is listed under. One person can be listed twice, once per role.
  role?: string | null;
};

// The time of day a function is: one of four, never free text.
export const TIME_SLOTS = ["Morning", "Afternoon", "Evening", "Night"] as const;
export type TimeSlot = (typeof TIME_SLOTS)[number];

export type Job = {
  id: string;
  owner_id: string;
  work_date: string;
  people_needed: number;
  district_id: number | null;
  area: string;
  work: string;
  pay_note: string | null;
  // What one person is paid, and the total that follows from it. The total is
  // never typed: people x rate. A customer's post has neither.
  rate_per_person?: number | null;
  total_amount?: number | null;
  // What one person gets for travelling to the work, when the point carries it.
  // Null means travel fare is off, and nothing is asked or shown.
  travel_fare?: number | null;
  // Morning, Afternoon, Evening or Night. Empty on the posts made before this.
  time_slot?: string | null;
  status: "open" | "closed";
  closed_at: string | null;
  // The incharge who took this work. Nobody else is offered it until the work date.
  claimed_by?: string | null;
  claimed_at?: string | null;
  // Which role made the point: an agent's work or an incharge's. A worker picks his
  // work from the incharge's, and only looks at the agent's.
  created_by_role?: string | null;
  // Set when the agent gave the point to one named incharge instead of leaving it open.
  assigned_by?: string | null;
  assigned_at?: string | null;
  created_at: string;
};

export type Application = {
  id: string;
  job_id: string;
  worker_id: string;
  message: string | null;
  status: string;
  created_at: string;
  profiles?: {
    full_name: string | null;
    area: string | null;
    phone: string | null;
    skills: string | null;
    experience: string | null;
    age: number | null;
    avatar_url?: string | null;
  } | null;
};

export const SERVICE_TYPES = ["Veg", "Non-veg"];

export const ROLE_LABEL: Record<Role, string> = {
  // The role is called Customer wherever the role itself is named: the Add role list,
  // the Roles chips on a profile and the account line at the foot of the page. Work
  // is the name of the work section on Home, not of the role.
  customer: "Customer",
  owner: "Agent",
  worker: "Worker",
  incharge: "Incharge",
};

export function istToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function prettyDate(iso: string) {
  const base = new Date(iso + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const t = istToday();
  if (iso === t) return base + " · today";
  if (iso === addDays(t, 1)) return base + " · tomorrow";
  return base;
}

// The card header is one line: the day, the date and the month, short enough that the
// time of day fits beside it. The full date stays on the card that opens.
// A role is its own person: a post or a work is "mine" only when this same account
// made it in this same role. The agent and the incharge on one account are two people.
export function mineByRole(
  row: { owner_id?: string | null; customer_id?: string | null; created_by_role?: string | null; created_role?: string | null },
  me: { id: string; role: string }
) {
  const owner = row.owner_id ?? row.customer_id ?? null;
  if (owner !== me.id) return false;
  const made = row.created_by_role ?? row.created_role ?? "customer";
  return made === me.role;
}

export function shortDate(iso: string) {
  const base = new Date(iso + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
  const t = istToday();
  if (iso === t) return base + " · today";
  if (iso === addDays(t, 1)) return base + " · tomorrow";
  return base;
}

export function isPast(iso: string) {
  return iso < istToday();
}

export function initials(name: string | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function starText(n: number) {
  if (n <= 0) return "No stars yet";
  return n === 1 ? "1 star" : n + " stars";
}

// Shrinks a phone photo before upload so the site stays fast on mobile data.
export async function shrinkPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const max = 900;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82)
  );
  return blob ?? file;
}

export async function uploadPhoto(file: File, userId: string): Promise<string> {
  const blob = await shrinkPhoto(file);
  const name = Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + ".jpg";
  const path = userId + "/" + name;
  const { error } = await supabase.storage.from("site").upload(path, blob, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (error) throw new Error(error.message);
  const { data } = supabase.storage.from("site").getPublicUrl(path);
  return data.publicUrl;
}

// Face check for worker photos. Runs in the browser, so it costs nothing to run.
// It catches the obvious cases (a logo, a landscape, a blank wall) and is not proof
// that the photo is the person themselves.
type FaceApi = {
  nets: { tinyFaceDetector: { isLoaded: boolean; loadFromUri: (uri: string) => Promise<void> } };
  TinyFaceDetectorOptions: new (options: { inputSize: number; scoreThreshold: number }) => unknown;
  detectSingleFace: (
    img: HTMLImageElement,
    options: unknown
  ) => Promise<{ box: { x: number; y: number; width: number; height: number }; score: number } | undefined>;
};

// Two free copies of the same model, so one blocked host does not stop a signup.
const FACE_HOSTS = [
  "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13",
  "https://unpkg.com/@vladmandic/face-api@1.7.13",
];
let faceApiPromise: Promise<FaceApi> | null = null;

function loadFaceApi(): Promise<FaceApi> {
  if (faceApiPromise) return faceApiPromise;
  faceApiPromise = (async () => {
    const w = window as unknown as { faceapi?: FaceApi };
    let base = "";
    for (const host of FACE_HOSTS) {
      if (w.faceapi) break;
      try {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement("script");
          s.src = host + "/dist/face-api.js";
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("face model failed to load"));
          document.head.appendChild(s);
        });
        base = host;
      } catch {
        // next host
      }
    }
    const api = (window as unknown as { faceapi?: FaceApi }).faceapi;
    if (!api) throw new Error("face model missing");
    if (!api.nets.tinyFaceDetector.isLoaded) {
      let loaded = false;
      for (const host of base ? [base, ...FACE_HOSTS] : FACE_HOSTS) {
        try {
          await api.nets.tinyFaceDetector.loadFromUri(host + "/model");
          loaded = true;
          break;
        } catch {
          // next host
        }
      }
      if (!loaded) throw new Error("face model could not be read");
    }
    return api;
  })();
  // A failed load must not be remembered as the answer for the rest of the visit.
  faceApiPromise.catch(() => {
    faceApiPromise = null;
  });
  return faceApiPromise;
}

export type FaceCheck = { face: boolean; checked: boolean; confident: boolean };

// How much of the face box is skin-coloured. A drawing, a logo or a plate of food
// is mostly not, which is the difference this check needs.
function skinRatio(
  img: HTMLImageElement,
  box: { x: number; y: number; width: number; height: number }
): number {
  try {
    const S = 64;
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S;
    const ctx = c.getContext("2d");
    if (!ctx) return 0;
    ctx.drawImage(img, box.x, box.y, box.width, box.height, 0, 0, S, S);
    const d = ctx.getImageData(0, 0, S, S).data;
    let skin = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      if (r > 95 && g > 40 && b > 20 && mx - mn > 15 && Math.abs(r - g) > 15 && r > g && r > b) skin++;
    }
    return skin / (S * S);
  } catch {
    return 0;
  }
}

// The face has to be a real face, and it has to be the subject of the photo: big
// enough in the frame and made of skin, not a poster, a logo or a group shot from
// across the road. "checked" false means the check itself could not run here.
export async function detectFace(blob: Blob): Promise<FaceCheck> {
  let url = "";
  try {
    const api = await loadFaceApi();
    url = URL.createObjectURL(blob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("image could not be read"));
      i.src = url;
    });
    const options = new api.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 });
    const found = await api.detectSingleFace(img, options);
    if (!found) return { face: false, checked: true, confident: false };
    const b = found.box;
    const shortest = Math.min(img.naturalWidth || 1, img.naturalHeight || 1);
    const bigEnough = Math.max(b.width, b.height) >= shortest * 0.2;
    const skin = skinRatio(img, b);
    return { face: true, checked: true, confident: bigEnough && skin >= 0.15 };
  } catch {
    return { face: false, checked: false, confident: false };
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

export type PhotoResult = { url: string; photoOk: boolean; checked: boolean };

export async function uploadWorkerPhoto(file: File, userId: string): Promise<PhotoResult> {
  const blob = await shrinkPhoto(file);
  const check = await detectFace(blob);
  // Nothing is saved until the check has actually run: a photo that was never
  // looked at is exactly how a drawing and a group shot got through before.
  if (!check.checked) {
    throw new Error("We could not check this photo. Check your internet and try again.");
  }
  if (!check.face) {
    throw new Error("That does not look like a photo of a person. Use a clear photo of your face.");
  }
  if (!check.confident) {
    throw new Error("Use a close photo of your face, with your face filling most of the picture.");
  }
  const url = await uploadPhoto(new File([blob], "photo.jpg", { type: "image/jpeg" }), userId);
  return { url, photoOk: true, checked: true };
}

// The second photo is whatever they want, so it is stored as it is, with no
// face check of any kind.
export async function uploadPlainPhoto(file: File, userId: string): Promise<string> {
  const blob = await shrinkPhoto(file);
  return uploadPhoto(new File([blob], "photo.jpg", { type: "image/jpeg" }), userId);
}

export function missingWorkerFields(p: {
  full_name: string | null;
  age: number | null;
  area: string | null;
  district_id: number | null;
  phone: string | null;
  avatar_url: string | null;
  photo_ok: boolean;
}): string[] {
  const missing: string[] = [];
  if (!p.full_name || !p.full_name.trim()) missing.push("your name");
  if (!p.age) missing.push("your age");
  if (!p.district_id) missing.push("your district");
  if (!p.area || !p.area.trim()) missing.push("your area");
  if (!p.phone || !p.phone.trim()) missing.push("your phone number");
  if (!p.avatar_url) missing.push("a photo of yourself");
  else if (!p.photo_ok) missing.push("a photo the platform has checked");
  return missing;
}

export async function fetchWorkerStars(ids: string[]): Promise<Record<string, number>> {
  if (ids.length === 0) return {};
  const { data } = await supabase.from("worker_cards").select("id,stars").in("id", ids);
  const map: Record<string, number> = {};
  ((data as { id: string; stars: number }[]) ?? []).forEach((r) => {
    map[r.id] = r.stars ?? 0;
  });
  return map;
}

export type InchargeCard = {
  id: string;
  full_name: string | null;
  area: string | null;
  district_id: number | null;
  phone: string | null;
  stars: number;
  avatar_url?: string | null;
  owner_photo_url?: string | null;
};

export type Promotion = {
  id: string;
  worker_id: string;
  requested_by: string;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  worker_name?: string;
  by_name?: string;
};

export type ChatMessage = {
  id: string;
  // Taken out for everyone, and the accounts that cleared it on their own side.
  deleted_for_all?: boolean;
  hidden_for?: string[];
  from_id: string;
  to_id: string;
  // The role the sender was in when he sent it. A message he sent from another
  // role is not his on this screen: the side of the bubble follows the role you
  // are in, not the account.
  from_role: string | null;
  body: string;
  // A plain message, or the key a customer hands to an agent so that agent can
  // take the customer's post.
  kind: string;
  // Extra facts a bubble needs: the post a key was given for, or the request a
  // "key back" question belongs to.
  payload?: { post_id?: string; job_id?: string; request_id?: string; level?: string } | null;
  // The role on the other side of this thread. A conversation belongs to a pair
  // of roles, so the same two people can hold more than one thread.
  to_role?: string | null;
  created_at: string;
  // Set when the sender changed the words after sending it.
  edited_at?: string | null;
  read_at: string | null;
};
