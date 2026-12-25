import { useEffect, useRef, useState } from "react";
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
  // Long press on a role opens a small menu on that role, with Remove in it.
  const [menu, setMenu] = useState<{ role: string; x: number; y: number } | null>(null);
  const press = useRef<{ timer: number | null; held: boolean }>({ timer: null, held: false });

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
    setMenu(null);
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
            className="chip"
            style={r === profile.role ? { color: "var(--brand)", borderColor: "var(--brand)", fontWeight: 700 } : undefined}
            disabled={!!busy}
            onPointerDown={(e) => {
              press.current.held = false;
              const x = e.clientX;
              const y = e.clientY;
              press.current.timer = window.setTimeout(() => {
                press.current.held = true;
                setMenu({ role: r, x, y });
              }, 500);
            }}
            onPointerUp={() => {
              if (press.current.timer) window.clearTimeout(press.current.timer);
              press.current.timer = null;
            }}
            onPointerLeave={() => {
              if (press.current.timer) window.clearTimeout(press.current.timer);
              press.current.timer = null;
            }}
            onClick={() => {
              // The tap that opened the menu does not also switch the role.
              if (press.current.held) {
                press.current.held = false;
                return;
              }
              void pick(r);
            }}
          >
            {ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? r}
          </button>
        ))}
      </div>

      {menu && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 59 }} onClick={() => setMenu(null)} />
          <div
            style={{
              position: "fixed",
              left: Math.min(menu.x, (window.innerWidth || 360) - 150),
              top: menu.y + 6,
              zIndex: 61,
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 12,
              padding: 6,
              boxShadow: "0 8px 24px rgba(0,0,0,.45)",
            }}
          >
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void giveUp(menu.role)}
              style={{ margin: 0, background: "transparent", color: "#f87171", padding: "8px 14px" }}
            >
              Remove {ROLE_LABEL[menu.role as keyof typeof ROLE_LABEL] ?? menu.role}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
