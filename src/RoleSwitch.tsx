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
          <button
            key={r}
            type="button"
            className={r === profile.role ? "chip on" : "chip"}
            disabled={!!busy}
            onClick={() => void pick(r)}
          >
            {ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? r}
            {r === profile.role ? " · current" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
