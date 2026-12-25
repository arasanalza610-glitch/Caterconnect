import { supabase } from "./supabase";
import type { Profile } from "./types";

// Public half of the site's push key. The private half lives only in Supabase.
export const VAPID_PUBLIC_KEY =
  "BORE4ASL4WujC4bce1SAEn3FPfipLzua56L9OCFuZ1r0HCnr3kq89qrixqSuAaAg_hDjMV9BehEo9neyU2mZjTg";

export function pushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    typeof Notification !== "undefined"
  );
}

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export async function registerWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" });
  } catch {
    return null;
  }
}

async function readyWorker() {
  const reg = await registerWorker();
  if (!reg) return null;
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    return reg;
  }
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return null;
  try {
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

// Asks the phone for permission, subscribes, and keeps the subscription against
// this account so the sender can find this device later.
export async function enablePush(profile: Profile): Promise<{ ok: boolean; message: string }> {
  if (!pushSupported()) {
    return { ok: false, message: "This browser cannot receive alerts. On an iPhone, add heartyhands to your Home Screen first." };
  }
  // A browser that has been told "Block" once will not ask again: it answers
  // "denied" straight away. Say exactly where to change it instead of pretending
  // the switch worked.
  if (Notification.permission === "denied") {
    return {
      ok: false,
      message:
        "Alerts are blocked for this site in the browser. Open the browser's site settings for heartyhands, set Notifications to Allow, then switch this on again.",
    };
  }
  const answer = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (answer !== "granted") {
    return { ok: false, message: "The phone did not allow alerts. You can allow them in the browser settings for this site." };
  }
  const reg = await readyWorker();
  if (!reg) return { ok: false, message: "The app could not set itself up for alerts on this phone." };
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(VAPID_PUBLIC_KEY),
      });
    } catch {
      return { ok: false, message: "This phone refused the alert subscription." };
    }
  }
  const json = sub.toJSON();
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: profile.id,
      endpoint: json.endpoint ?? sub.endpoint,
      p256dh: json.keys?.p256dh ?? "",
      auth: json.keys?.auth ?? "",
      user_agent: navigator.userAgent,
    },
    { onConflict: "endpoint" }
  );
  if (error) return { ok: false, message: "Alerts are allowed on this phone, but saving it failed: " + error.message };
  return { ok: true, message: "Alerts are on for this phone." };
}

export async function disablePush(): Promise<{ ok: boolean; message: string }> {
  const sub = await currentSubscription();
  if (!sub) return { ok: true, message: "Alerts are off." };
  const endpoint = sub.endpoint;
  try {
    await sub.unsubscribe();
  } catch {
    // keep going: the row still has to go
  }
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) return { ok: false, message: "Alerts are off on this phone, but the record could not be removed." };
  return { ok: true, message: "Alerts are off." };
}
