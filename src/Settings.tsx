import { useEffect, useState } from "react";
import { useBackHandler } from "./back";
import { supabase } from "./supabase";
import { Thread } from "./Messages";
import { currentSubscription, disablePush, enablePush } from "./push";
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

// Settings is a short list of rows. Each row says what it is and nothing more;
// the explaining lives on the screen the row opens.
// Which build this phone is actually running: the loaded bundle carries its own
// content hash in its name, so this is the honest answer to "am I on the new one?".
function buildStamp() {
  const el = document.querySelector('script[type="module"][src*="assets/"]') as HTMLScriptElement | null;
  const m = el?.src.match(/index-([A-Za-z0-9_-]+)\.js/);
  return m ? "Build " + m[1] : "";
}

export function SettingsScreen({
  profile,
  onBack,
  onLogout,
  onSwitchRole,
}: {
  profile: Profile;
  onBack: () => void;
  // Leaving a role is not leaving the account: this hands the person back to the
  // role list, still signed in.
  onLogout?: () => void;
  onSwitchRole?: () => void;
}) {
  const [ownerId, setOwnerId] = useState("");
  const [open, setOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [notify, setNotify] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [installed, setInstalled] = useState(false);
  const { lang, setLang } = useLang();

  useEffect(() => {
    void currentSubscription().then((sub) => setNotify(!!sub && Notification.permission === "granted"));
    let alive = true;
    // Who runs the app, so anyone can ask a question about it from here.
    void supabase.rpc("platform_owner").then(({ data }) => {
      if (!alive) return;
      const row = data as { id?: string } | null;
      if (row?.id && row.id !== profile.id) {
        setOwnerId(row.id);
        return;
      }
      void supabase
        .from("profiles")
        .select("id,is_admin")
        .eq("is_admin", true)
        .limit(20)
        .then(({ data: admins }) => {
          if (!alive) return;
          const other = ((admins as { id: string; is_admin: boolean }[]) ?? []).find((p) => p.id !== profile.id);
          if (other) setOwnerId(other.id);
        });
    });
    return () => {
      alive = false;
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
    const already = typeof Notification !== "undefined" && Notification.permission === "granted";
    const res = await enablePush(profile);
    setBusy(false);
    if (res.ok) setNotify(true);
    // The browser asks only once. Say so, otherwise a switch that turns on with no
    // question looks broken.
    setNote(res.ok && already ? "Alerts are already allowed for this phone, so the phone did not ask again. Alerts are on." : res.message);
  };

  // A test the person can run themselves: it asks the server to push to the devices
  // saved for this account and says how many devices it went to.
  const testAlert = async () => {
    setNote("");
    setBusy(true);
    const { data, error } = await supabase.rpc("push_test");
    setBusy(false);
    if (error) return setNote("The test alert could not be sent: " + error.message);
    const n = typeof data === "number" ? data : 0;
    if (n === 0) return setNote("No device is saved for this account, so nothing could be sent. Switch notifications off and on again.");
    if (n < 0) return setNote("The server has no push key, so the test could not be sent.");
    setNote(`Sent to ${n} device${n === 1 ? "" : "s"}. If nothing shows on the phone, the browser has blocked alerts for this site.`);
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
    setBusy(false);
    setInstalled(true);
  };

  useBackHandler(
    langOpen || open ? "Back to settings" : "Back to profile",
    langOpen ? () => setLangOpen(false) : open ? () => setOpen(false) : onBack
  );

  if (open) {
    return (
      <div>
        <Thread profile={profile} other={ownerId} otherName="heartyhands owner" otherRole="owner" onClose={() => setOpen(false)} />
      </div>
    );
  }

  // The language page is the three choices and nothing else.
  if (langOpen) {
    return (
      <div className="setlist" data-no-i18n>
        {(["ta", "en", "mix"] as Lang[]).map((l) => (
          <button
            key={l}
            type="button"
            className="setrow"
            aria-pressed={l === lang}
            onClick={() => setLang(l)}
          >
            <span>{LANG_LABEL[l]}</span>
            {l === lang ? <span className="setval">✓</span> : null}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="setlist">
        {ownerId && (
          <button className="setrow" type="button" onClick={() => setOpen(true)}>
            <span>Message owner</span>
            <span className="chev">›</span>
          </button>
        )}

        <div className="setrow">
          <span>
            Notifications
            <span className="meta" style={{ display: "block", fontSize: 11 }}>
              {notify ? "On for this phone" : "Off"}
            </span>
          </span>
          <button
            type="button"
            className={notify ? "switch on" : "switch"}
            role="switch"
            aria-checked={notify}
            aria-label="Notifications"
            disabled={busy}
            onClick={() => void toggleNotify()}
          >
            <span />
          </button>
        </div>
        {notify && (
          <button className="setrow" type="button" disabled={busy} onClick={() => void testAlert()}>
            <span>Send a test alert</span>
            <span className="chev">›</span>
          </button>
        )}

        <button className="setrow" type="button" onClick={() => setLangOpen(true)}>
          <span>Language</span>
          <span className="setval">{LANG_LABEL[lang]}</span>
        </button>

        <button className="setrow" type="button" onClick={() => void install()} disabled={busy}>
          <span>Install app</span>
          {installed ? <span className="setval">✓</span> : <span className="chev">›</span>}
        </button>
      </div>

      {note && <p className="sub" style={{ margin: "10px 2px 0" }}>{note}</p>}

      {onSwitchRole && (
        <button className="setrow" type="button" style={{ marginTop: 18 }} onClick={onSwitchRole}>
          <span>Switch role</span>
          <span className="chev">›</span>
        </button>
      )}

      <p className="sub" data-no-i18n style={{ margin: "14px 2px 0", fontSize: 11, opacity: 0.45 }}>
        {buildStamp()}
      </p>

      <button
        className="setrow danger"
        type="button"
        style={{ marginTop: onSwitchRole ? 8 : 18 }}
        onClick={() => (onLogout ? onLogout() : void supabase.auth.signOut())}
      >
        Log out
      </button>

    </div>
  );
}
