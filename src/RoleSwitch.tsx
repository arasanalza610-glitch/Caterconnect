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
  // Remove sits on the row itself, so there is no hidden long-press menu any more.
  const [confirm, setConfirm] = useState<string | null>(null);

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

  // Giving a role up takes away that role's pages and nothing else: the posts it
  // made, the message threads and the profile itself stay. Two things are never
  // allowed — the role he is standing in (he switches out first) and the last role
  // (an account with no role has nowhere to open).
  const giveUp = async (role: string) => {
    if (role === profile.role || roles.length <= 1) return;
    setBusy(role);
    const { error } = await supabase.from("profile_roles").delete().eq("user_id", profile.id).eq("role", role);
    setBusy("");
    setConfirm(null);
    if (!error) await onChanged();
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
        {shown.map((r) => {
          const on = r === profile.role;
          return (
            <div className="rolerow" key={r}>
              <button
                type="button"
                className="rolename"
                disabled={!!busy}
                aria-current={on ? "true" : undefined}
                onClick={() => void pick(r)}
              >
                <span className={on ? "on" : ""}>{ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? r}</span>
                {on && <span className="sub" style={{ fontSize: 12 }}>Active</span>}
              </button>
              {/* The role he is standing in cannot be removed from here: he switches
                  out of it first. The last role cannot be removed at all. */}
              {!on && roles.length > 1 && (
                <button
                  type="button"
                  className="link tiny"
                  style={{ width: "auto", margin: 0 }}
                  disabled={!!busy}
                  onClick={() => setConfirm(r)}
                >
                  Remove
                </button>
              )}
            </div>
          );
        })}
      </div>

      {confirm && (
        <div className="card" style={{ background: "var(--card)", marginTop: 10, padding: 12 }}>
          <div style={{ fontWeight: 700 }}>
            Remove the {ROLE_LABEL[confirm as keyof typeof ROLE_LABEL] ?? confirm} role?
          </div>
          <div className="sub" style={{ marginTop: 4 }}>
            Your posts, messages and profile stay. You can add it back any time.
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" className="ghost" disabled={!!busy} onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button type="button" disabled={!!busy} onClick={() => void giveUp(confirm)}>
              Remove role
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
