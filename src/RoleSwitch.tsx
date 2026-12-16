import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ROLE_LABEL } from "./types";
import type { Profile, Role } from "./types";

// The roles a person can add for themselves. Incharge is handed out by the
// platform, so it is never on this list.
const ADDABLE_ROLES: Role[] = ["owner", "worker", "customer"];

// The roles this account holds, with one of them active at a time.
export function RoleSwitch({
  profile,
  onChanged,
  onAddRole,
}: {
  profile: Profile;
  onChanged: () => Promise<void>;
  onAddRole?: () => void;
}) {
  const [roles, setRoles] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  // The role picked to give up, held here so the sheet can ask first.
  const [drop, setDrop] = useState("");

  useEffect(() => {
    let alive = true;
    void supabase
      .from("profile_roles")
      .select("role")
      .eq("user_id", profile.id)
      .then(({ data }) => {
        if (!alive) return;
        const held = ((data as { role: string }[]) ?? []).map((r) => r.role);
        setRoles(held.length > 0 ? held : [profile.role]);
      });
    return () => {
      alive = false;
    };
    // Re-read whenever the profile is reloaded, so a role just added shows up
    // straight away and the add link disappears with the last one.
  }, [profile]);

  const pick = async (role: string) => {
    if (role === profile.role) return;
    setBusy(role);
    const { error } = await supabase.rpc("set_active_role", { p_role: role });
    setBusy("");
    if (error) return;
    await onChanged();
  };

  // Giving a role up takes away the pages that belong to it and nothing else. The
  // last role stays: an account with no role has nowhere to open.
  const giveUp = async (role: string) => {
    setBusy(role);
    const { error } = await supabase.from("profile_roles").delete().eq("user_id", profile.id).eq("role", role);
    if (!error && role === profile.role) {
      const left = roles.filter((r) => r !== role);
      if (left.length > 0) await supabase.rpc("set_active_role", { p_role: left[0] });
    }
    setBusy("");
    setDrop("");
    await onChanged();
  };

  const order = ["owner", "incharge", "worker", "customer"];
  const shown = order.filter((r) => roles.includes(r));
  const canAdd = ADDABLE_ROLES.some((r) => !roles.includes(r));

  return (
    <div className="card" style={{ paddingBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>Roles</h2>
        {onAddRole && canAdd && (
          <button className="link" style={{ width: "auto", margin: 0, fontSize: 13, padding: "2px 0" }} onClick={onAddRole}>
            + Add a role
          </button>
        )}
      </div>
      <div style={{ marginTop: 6 }}>
        {shown.map((r) => (
          <span key={r} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <button
              type="button"
              className={r === profile.role ? "chip on" : "chip"}
              disabled={!!busy}
              onClick={() => void pick(r)}
            >
              {ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? r}
              {r === profile.role ? " · current" : ""}
            </button>
            {shown.length > 1 && (
              <button
                type="button"
                className="chip"
                aria-label={`Give up ${r}`}
                disabled={!!busy}
                onClick={() => setDrop(r)}
                style={{ padding: "2px 8px" }}
              >
                ×
              </button>
            )}
          </span>
        ))}
      </div>

      {drop && (
        <div className="sheet" onClick={() => setDrop("")}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Give up {ROLE_LABEL[drop as keyof typeof ROLE_LABEL] ?? drop}?</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              இந்த பாத்திரத்தை விட்டு விலகணுமா? அதன் பக்கங்கள் மட்டும் போகும், கணக்கு அப்படியே இருக்கும்.
            </p>
            <button type="button" disabled={!!busy} onClick={() => void giveUp(drop)}>
              Give up
            </button>
            <button className="ghost" type="button" onClick={() => setDrop("")}>
              Keep it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
