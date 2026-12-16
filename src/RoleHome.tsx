import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ROLE_LABEL } from "./types";
import type { Profile, Role } from "./types";

// Logging out ends the role you are in, not the account. This screen is what the
// logout lands on: the roles this account holds, one tap each to go back in.
const ICON: Record<string, string> = {
  owner: "🍲",
  incharge: "👑",
  worker: "👷",
  customer: "📞",
};

const ORDER = ["owner", "incharge", "worker", "customer"];

export function RoleHome({
  profile,
  onDone,
  onSignOut,
}: {
  profile: Profile;
  onDone: () => Promise<void>;
  onSignOut: () => void;
}) {
  const [roles, setRoles] = useState<string[]>([profile.role]);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let alive = true;
    void supabase
      .from("profile_roles")
      .select("role")
      .eq("user_id", profile.id)
      .then(({ data }) => {
        if (!alive) return;
        const held = ((data as { role: string }[]) ?? []).map((r) => r.role);
        if (held.length > 0) setRoles(held);
      });
    return () => {
      alive = false;
    };
  }, [profile.id]);

  const pick = async (role: string) => {
    setBusy(role);
    if (role !== profile.role) await supabase.rpc("set_active_role", { p_role: role });
    setBusy("");
    await onDone();
  };

  const shown = ORDER.filter((r) => roles.includes(r));

  return (
    <div className="app">
      <h1 data-no-i18n>Who are you?</h1>
      <p className="sub" data-no-i18n>நீங்க யாரு?</p>
      <p className="sub" data-no-i18n>
        Pick the role you want to open. You stay signed in.
      </p>
      <p className="sub" data-no-i18n>
        எந்த பாத்திரத்துல உள்ளே போகணும் என்று தேர்ந்தெடுங்க. கணக்கு அப்படியே இருக்கும்.
      </p>

      {shown.map((r) => (
        <button
          key={r}
          className="choice"
          type="button"
          disabled={!!busy}
          onClick={() => void pick(r)}
        >
          <span className="choice-ico">{ICON[r] ?? "•"}</span>
          <span data-no-i18n>
            <b>{ROLE_LABEL[r as Role] ?? r}</b>
          </span>
        </button>
      ))}

      <button className="link" type="button" style={{ marginTop: 18 }} onClick={onSignOut}>
        Sign out of the account
      </button>
    </div>
  );
}
