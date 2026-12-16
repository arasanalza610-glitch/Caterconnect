import { supabase } from "./supabase";

export type Role = "customer" | "owner" | "worker";

export type Profile = {
  id: string;
  full_name: string;
  phone: string | null;
  role: Role;
  district_id: number | null;
  area: string | null;
  skills: string | null;
  experience: string | null;
  is_admin: boolean;
  age: number | null;
  avatar_url: string | null;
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
  stars: number;
};

export type Job = {
  id: string;
  owner_id: string;
  work_date: string;
  people_needed: number;
  district_id: number | null;
  area: string;
  work: string;
  pay_note: string | null;
  contact_phone: string | null;
  status: "open" | "closed";
  closed_at: string | null;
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
  } | null;
};

export const SERVICE_TYPES = ["Veg", "Non-veg", "Both", "Weddings", "Functions", "Daily tiffin", "Snacks"];

export const ROLE_LABEL: Record<Role, string> = {
  customer: "Customer",
  owner: "Contractor",
  worker: "Worker",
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

export async function fetchWorkerStars(ids: string[]): Promise<Record<string, number>> {
  if (ids.length === 0) return {};
  const { data } = await supabase.from("worker_cards").select("id,stars").in("id", ids);
  const map: Record<string, number> = {};
  ((data as { id: string; stars: number }[]) ?? []).forEach((r) => {
    map[r.id] = r.stars ?? 0;
  });
  return map;
}
