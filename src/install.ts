// One capture of the browser's install offer, shared by the sign-in screen and
// Settings: the event can be prompted only once, so both read the same one.
type InstallEvent = Event & { prompt: () => Promise<void> };

let pending: InstallEvent | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    pending = e as InstallEvent;
  });
}

export const canInstall = () => !!pending;

export const isIosDevice = () => {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
};

// "ok" when the phone took the offer, "none" when the browser is not offering one.
export async function promptInstall(): Promise<"ok" | "none"> {
  const ev = pending;
  if (!ev) return "none";
  pending = null;
  await ev.prompt();
  return "ok";
}
