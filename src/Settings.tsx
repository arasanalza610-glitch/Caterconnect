import { useEffect, useState } from "react";
import { useBackHandler } from "./back";
import { supabase } from "./supabase";
import { Thread } from "./Messages";
import { LockedRole, stateLine, type RoleAccess } from "./Billing";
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
  onTalkToOwner,
  onShowGuide,
}: {
  profile: Profile;
  onBack: () => void;
  // Leaving a role is not leaving the account: this hands the person back to the
  // role list, still signed in.
  onLogout?: () => void;
  onSwitchRole?: () => void;
  // The same way out of a payment question that the locked screen offers.
  onTalkToOwner?: () => void;
  // The little guide that explains this role, brought back at any time.
  onShowGuide?: () => void;
}) {
  const [ownerId, setOwnerId] = useState("");
  // Paying is reachable all the time, not only once a role has locked: a person
  // can pay early, and the row says where the role stands.
  const [access, setAccess] = useState<RoleAccess | null>(null);
  const [subOpen, setSubOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [notify, setNotify] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [installed, setInstalled] = useState(false);
  const { lang, setLang } = useLang();

  useEffect(() => {
    void supabase
      .rpc("role_access", { p_role: profile.role })
      .then(({ data }) => setAccess((data as RoleAccess) ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, profile.role]);

  useEffect(() => {
    void currentSubscription().then((sub) => setNotify(!!sub && Notification.permission === "granted"));
    let alive = true;
    // Help Center: the one place every role can ask a question, whatever role it is
    // standing in. The team account answers it; if this account is the team, it is
    // pointed at the platform owner so the two of them can talk.
    void supabase.rpc("help_center").then(({ data }) => {
      if (!alive) return;
      const row = data as { id?: string } | null;
      if (row?.id && row.id !== profile.id) {
        setOwnerId(row.id);
        return;
      }
      void supabase.rpc("platform_owner").then(({ data: po }) => {
        if (!alive) return;
        const owner = po as { id?: string } | null;
        if (owner?.id && owner.id !== profile.id) setOwnerId(owner.id);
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
        {/* Help Center is not an agent, so the thread carries no key strip: the team
            account stands in the customer role and answers questions there. */}
        <Thread profile={profile} other={ownerId} otherName="Help Center" otherRole="customer" help onClose={() => setOpen(false)} />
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

  if (subOpen && access) {
    return (
      <LockedRole
        profile={profile}
        access={access}
        onPaid={() => {
          void supabase
            .rpc("role_access", { p_role: profile.role })
            .then(({ data }) => setAccess((data as RoleAccess) ?? null));
        }}
        manage
        onTalk={() => {
          setSubOpen(false);
          onTalkToOwner?.();
        }}
      />
    );
  }

  return (
    <div>
      <div className="setlist">
        {access && access.billed && (
          <button className="setrow" type="button" onClick={() => setSubOpen(true)}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block" }}>Subscription</span>
              <span className="meta" style={{ display: "block", fontSize: 11 }}>{stateLine(access)}</span>
            </span>
            <span className="chev">›</span>
          </button>
        )}
        {ownerId && (
          <button className="setrow" type="button" onClick={() => setOpen(true)}>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.9-.9L3 21l1.9-4.6A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z" />
              </svg>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block" }}>Help Center</span>
                <span className="meta" style={{ display: "block", fontSize: 11 }}>Ask us anything about the app</span>
              </span>
            </span>
            <span className="chev">›</span>
          </button>
        )}

        <div className="setrow">
          <div style={{ minWidth: 0 }}>
            <div>Notifications</div>
            <div className="meta" style={{ fontSize: 11 }}>{notify ? "On for this phone" : "Off for this phone"}</div>
          </div>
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


        <button className="setrow" type="button" onClick={() => setLangOpen(true)}>
          <span>Language</span>
          <span className="setval">{LANG_LABEL[lang]}</span>
        </button>

        <button className="setrow" type="button" onClick={() => void install()} disabled={busy}>
          <span>Install app</span>
          {installed ? <span className="setval">✓</span> : <span className="chev">›</span>}
        </button>

        {onShowGuide && (
          <button className="setrow" type="button" onClick={onShowGuide}>
            <span>How this works</span>
            <span className="chev">?</span>
          </button>
        )}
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
