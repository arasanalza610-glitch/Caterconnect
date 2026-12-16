import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { Thread } from "./Messages";
import type { Profile } from "./types";

// The browser fires this before it will show its own install prompt. It can arrive
// before React mounts, so it is caught here at module load and kept.
type InstallEvent = Event & { prompt: () => Promise<void> };
let installEvent: InstallEvent | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvent = e as InstallEvent;
  });
}

const NOTIFY_KEY = "cc-notify";

function isIos() {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function SettingsScreen({ profile, onBack }: { profile: Profile; onBack: () => void }) {
  const [ownerId, setOwnerId] = useState("");
  const [open, setOpen] = useState(false);
  const [notify, setNotify] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [canInstall, setCanInstall] = useState(!!installEvent);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    setNotify(localStorage.getItem(NOTIFY_KEY) === "on");
    let alive = true;
    void supabase
      .from("profiles")
      .select("id,is_admin")
      .eq("is_admin", true)
      .limit(20)
      .then(({ data }) => {
        if (!alive) return;
        const other = ((data as { id: string; is_admin: boolean }[]) ?? []).find((p) => p.id !== profile.id);
        if (other) setOwnerId(other.id);
      });
    const onInstallable = () => setCanInstall(!!installEvent);
    window.addEventListener("beforeinstallprompt", onInstallable);
    return () => {
      alive = false;
      window.removeEventListener("beforeinstallprompt", onInstallable);
    };
  }, [profile.id]);

  const toggleNotify = async () => {
    setNote("");
    if (notify) {
      localStorage.setItem(NOTIFY_KEY, "off");
      setNotify(false);
      setNote("Alerts are off.");
      return;
    }
    if (typeof Notification === "undefined") {
      setNote("This browser cannot show notifications at all.");
      return;
    }
    const answer = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (answer !== "granted") {
      setNote("The phone did not allow notifications. You can allow them in the browser settings for this site.");
      return;
    }
    localStorage.setItem(NOTIFY_KEY, "on");
    setNotify(true);
    setNote("Alerts are on for this phone.");
  };

  const install = async () => {
    setNote("");
    if (!installEvent) {
      setNote(
        isIos()
          ? "On an iPhone: tap the Share button at the bottom, then Add to Home Screen."
          : "Open the browser menu (three dots) and tap Install app or Add to Home screen."
      );
      return;
    }
    setBusy(true);
    await installEvent.prompt();
    installEvent = null;
    setCanInstall(false);
    setBusy(false);
    setInstalled(true);
  };

  if (open) {
    return (
      <div>
        <button className="link" onClick={() => setOpen(false)} style={{ marginBottom: 8 }}>
          Back to settings
        </button>
        <Thread profile={profile} other={ownerId} otherName="CaterConnect owner" onClose={() => setOpen(false)} />
      </div>
    );
  }

  return (
    <div>
      <button className="link" onClick={onBack} style={{ marginBottom: 8 }}>
        Back to profile
      </button>

      {ownerId && (
        <div className="card">
          <h2>Message owner</h2>
          <p className="sub" style={{ marginBottom: 8 }}>Reach the CaterConnect owner directly. They read these themselves.</p>
          <button onClick={() => setOpen(true)}>Message the owner</button>
        </div>
      )}

      <div className="card">
        <h2>Notifications</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          {notify ? "Alerts are on for this phone." : "Alerts are off."} They only reach you while CaterConnect is open.
          Alerts when the app is closed need a push service, which is not built yet.
        </p>
        <button className={notify ? "" : "ghost"} disabled={busy} onClick={() => void toggleNotify()}>
          {notify ? "Turn alerts off" : "Turn alerts on"}
        </button>
      </div>

      <div className="card">
        <h2>Install app</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          {installed
            ? "If the phone asked, CaterConnect is on your home screen now."
            : canInstall
            ? "Put CaterConnect on your home screen so it opens like an app."
            : isIos()
            ? "On an iPhone: tap Share at the bottom of the browser, then Add to Home Screen."
            : "Open the browser menu (three dots) and tap Install app or Add to Home screen."}
        </p>
        <button className="ghost" disabled={busy} onClick={() => void install()}>
          {busy ? "Opening…" : canInstall ? "Install CaterConnect" : "How to install"}
        </button>
      </div>

      <div className="card">
        <h2>Log out</h2>
        <p className="sub" style={{ marginBottom: 8 }}>You will need your email and password to come back in.</p>
        <button className="ghost" onClick={() => void supabase.auth.signOut()}>Log out</button>
      </div>

      {note && <p className="sub">{note}</p>}
    </div>
  );
}
