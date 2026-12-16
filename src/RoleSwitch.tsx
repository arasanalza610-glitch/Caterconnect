import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ROLE_LABEL } from "./types";
import type { Profile } from "./types";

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
  }, [profile.id, profile.role]);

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

  return (
    <div className="card">
      <h2>Roles</h2>
      <p className="sub" style={{ marginBottom: 8 }}>
        {shown.length > 1
          ? "You hold more than one role. Pick one and the app opens the way that role sees it."
          : "What you do on CaterConnect. Add another role any time."}
      </p>
      <div>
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
      {onAddRole && shown.length < 4 && (
        <button className="ghost" style={{ marginTop: 10 }} onClick={onAddRole}>Add a role</button>
      )}
    </div>
  );
}
