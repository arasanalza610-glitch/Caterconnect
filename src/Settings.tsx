import { useEffect, useState } from "react";
import { useBackHandler } from "./back";
import { supabase } from "./supabase";
import { Thread } from "./Messages";
import { currentSubscription, disablePush, enablePush, pushSupported } from "./push";
import type { Profile } from "./types";
import { LANG_LABEL, useLang } from "./i18n";
import type { Lang } from "./i18n";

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
  const { lang, setLang } = useLang();

  useEffect(() => {
    void currentSubscription().then((sub) => setNotify(!!sub && Notification.permission === "granted"));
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
    setBusy(true);
    if (notify) {
      const res = await disablePush();
      setBusy(false);
      setNotify(false);
      setNote(res.message);
      return;
    }
    const res = await enablePush(profile);
    setBusy(false);
    if (res.ok) setNotify(true);
    setNote(res.message);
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

  useBackHandler(open ? "Back to settings" : "Back to profile", open ? () => setOpen(false) : onBack);

  if (open) {
    return (
      <div>
        <Thread profile={profile} other={ownerId} otherName="CaterConnect owner" onClose={() => setOpen(false)} />
      </div>
    );
  }

  return (
    <div>

      {ownerId && (
        <div className="card">
          <h2>Message owner</h2>
          <p className="sub" style={{ marginBottom: 8 }}>Reach the CaterConnect owner directly. They read these themselves.</p>
          <button onClick={() => setOpen(true)}>Message the owner</button>
        </div>
      )}

      <div className="card">
        <h2>Language</h2>
        <p className="sub" style={{ marginBottom: 8 }}>Which language should CaterConnect use? This is remembered for your account.</p>
        <div data-no-i18n style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {(["ta", "en", "mix"] as Lang[]).map((l) => (
            <button
              key={l}
              type="button"
              className={l === lang ? "chip on" : "chip"}
              aria-pressed={l === lang}
              onClick={() => setLang(l)}
            >
              {LANG_LABEL[l]}
              {l === lang ? " · ✓" : ""}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Notifications</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          {notify
            ? "Alerts are on for this phone. You will get a push when someone messages you."
            : "Alerts are off. Turn them on once and this phone gets a push when someone messages you."}
          {!pushSupported() && " This browser cannot receive alerts. On an iPhone, add CaterConnect to your Home Screen first."}
        </p>
        <button className={notify ? "" : ""} disabled={busy} onClick={() => void toggleNotify()}>
          {busy ? "Working…" : notify ? "Turn alerts off" : "Turn alerts on"}
        </button>
        <p className="sub" style={{ margin: "8px 0 0" }}>
          On an iPhone: add CaterConnect to your Home Screen first (Share, then Add to Home Screen), then turn alerts on.
        </p>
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
