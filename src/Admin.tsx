import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { starText } from "./types";
import type { Business, District, Profile } from "./types";

type Person = Pick<Profile, "id" | "full_name" | "phone" | "role" | "area" | "district_id" | "removed_at" | "age" | "avatar_url" | "photo_ok" | "can_give_stars"> & {
  stars?: number;
};

export function AdminScreen({ districts }: { districts: District[] }) {
  const [pending, setPending] = useState<Business[]>([]);
  const [reviewed, setReviewed] = useState<Business[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [workers, setWorkers] = useState<Person[]>([]);
  const [contractors, setContractors] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase
      .from("businesses")
      .select("*")
      .eq("is_platform", false)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    const rows = (data as Business[]) ?? [];
    setPending(rows.filter((r) => r.status === "pending"));
    setReviewed(rows.filter((r) => r.status !== "pending"));

    const { data: people } = await supabase
      .from("profiles")
      .select("id,full_name,phone,role,area,district_id,removed_at,age,is_admin,avatar_url,photo_ok,can_give_stars")
      .order("created_at", { ascending: false })
      .limit(300);
    const all = ((people as (Person & { is_admin: boolean })[]) ?? []).filter((p) => !p.is_admin);
    const map: Record<string, string> = {};
    all.forEach((p) => {
      map[p.id] = p.full_name ?? "";
    });
    setOwners(map);
    setWorkers(all.filter((p) => p.role === "worker"));
    setContractors(all.filter((p) => p.role === "owner"));

    const { data: starRows } = await supabase.from("worker_cards").select("id,stars");
    const smap: Record<string, number> = {};
    ((starRows as { id: string; stars: number }[]) ?? []).forEach((r) => {
      smap[r.id] = r.stars;
    });
    setWorkers((prev) => prev.map((w) => ({ ...w, stars: smap[w.id] ?? 0 })));
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const review = async (b: Business, status: "approved" | "rejected") => {
    setBusy(b.id);
    setErr("");
    setSaved("");
    const { error } = await supabase
      .from("businesses")
      .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: (await supabase.auth.getUser()).data.user?.id ?? null })
      .eq("id", b.id);
    setBusy("");
    if (error) return setErr(error.message);
    setSaved(status === "approved" ? b.name + " is accepted. They can get inside now and show in customer search." : b.name + " is rejected and stays out of the site.");
    void load();
  };

  const verifyPhoto = async (w: Person, ok: boolean) => {
    setBusy(w.id);
    setErr("");
    setSaved("");
    const { error } = await supabase.rpc("admin_set_photo_ok", { p_user: w.id, p_ok: ok });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved((w.full_name || "Worker") + (ok ? " photo accepted." : " photo marked as not a person."));
    void load();
  };

  const setStars = async (c: Person, ok: boolean) => {
    setBusy(c.id);
    setErr("");
    setSaved("");
    const { error } = await supabase.rpc("admin_set_can_give_stars", { p_user: c.id, p_ok: ok });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved((c.full_name || "Contractor") + (ok ? " can give stars now." : " can no longer give stars."));
    void load();
  };

  const removePerson = async (p: Person, remove: boolean) => {
    setBusy(p.id);
    setErr("");
    setSaved("");
    const { error } = await supabase.rpc(remove ? "admin_remove_user" : "admin_restore_user", { p_user: p.id });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved((p.full_name || "Account") + (remove ? " removed from the site." : " restored."));
    void load();
  };

  return (
    <div>
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}

      <div className="card">
        <h2>Contractor requests</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          A contractor cannot get inside the site until you accept them here. Only you see this.
        </p>
        {loading && <p className="sub">Loading…</p>}
        {!loading && pending.length === 0 && <p className="sub" style={{ margin: 0 }}>Nothing is waiting right now.</p>}
        {pending.map((b) => (
          <div key={b.id} style={{ padding: "12px 0", borderTop: "1px solid var(--line)" }}>
            <b style={{ fontSize: 16 }}>{b.name}</b>
            <div className="meta">{[b.area, districtName(b.district_id)].filter(Boolean).join(", ")}</div>
            {b.phone && <div className="meta">Phone {b.phone}</div>}
            {owners[b.owner_id] && <div className="meta">Owner {owners[b.owner_id]}</div>}
            {b.description && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{b.description}</p>}
            {b.proof_note && <p className="sub" style={{ margin: "4px 0 0" }}>{b.proof_note}</p>}
            {b.photos && b.photos.length > 0 && (
              <div className="gallery">
                {b.photos.map((p) => (
                  <img key={p} src={p} alt="" />
                ))}
              </div>
            )}
            <div className="row" style={{ marginTop: 10 }}>
              <button disabled={busy === b.id} onClick={() => void review(b, "approved")}>Accept</button>
              <button
                className="ghost"
                style={{ color: "#fca5a5" }}
                disabled={busy === b.id}
                onClick={() => void review(b, "rejected")}
              >
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Workers</h2>
        <p className="sub" style={{ marginBottom: 8 }}>Anyone can join as a worker. Remove one here if needed.</p>
        {workers.length === 0 && !loading && <p className="sub" style={{ margin: 0 }}>No workers yet.</p>}
        {workers.map((w) => (
          <div key={w.id} className="admin-row">
            <div style={{ minWidth: 0 }}>
              <b>{w.full_name || "Worker"}</b>
              <div className="meta">
                {[w.age ? w.age + " yrs" : "", w.area, districtName(w.district_id)].filter(Boolean).join(" · ")}
              </div>
              <div className="stars">{starText(w.stars ?? 0)}</div>
              {!w.avatar_url && <span className="tag" style={{ color: "#fca5a5" }}>No photo</span>}
              {w.avatar_url && !w.photo_ok && <span className="tag" style={{ color: "#fbbf24" }}>Photo not checked</span>}
              {w.removed_at && <span className="tag" style={{ color: "#fca5a5" }}>Removed</span>}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {w.avatar_url && !w.photo_ok && (
                <button className="ghost small" disabled={busy === w.id} onClick={() => void verifyPhoto(w, true)}>
                  Photo is a person
                </button>
              )}
              <button
                className="ghost small"
                disabled={busy === w.id}
                onClick={() => void removePerson(w, !w.removed_at)}
              >
                {w.removed_at ? "Restore" : "Remove"}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Contractors</h2>
        <p className="sub" style={{ marginBottom: 8 }}>Removing a contractor also takes their listing out of customer search. Only contractors you allow can give stars.</p>
        {contractors.length === 0 && !loading && <p className="sub" style={{ margin: 0 }}>No contractors yet.</p>}
        {contractors.map((c) => {
          const biz = reviewed.find((b) => b.owner_id === c.id) ?? pending.find((b) => b.owner_id === c.id);
          return (
            <div key={c.id} className="admin-row">
              <div style={{ minWidth: 0 }}>
                <b>{c.full_name || "Contractor"}</b>
                <div className="meta">{[biz?.name, c.area, districtName(c.district_id)].filter(Boolean).join(" · ")}</div>
                <div>
                  <span className="tag" style={biz?.status === "approved" ? { color: "var(--ok)" } : { color: "#fca5a5" }}>
                    {biz ? biz.status : "no listing"}
                  </span>
                  <span className="tag" style={c.can_give_stars ? { color: "var(--ok)" } : {}}>
                    Stars {c.can_give_stars ? "on" : "off"}
                  </span>
                  {c.removed_at && <span className="tag" style={{ color: "#fca5a5" }}>Removed</span>}
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <button className="ghost small" disabled={busy === c.id} onClick={() => void setStars(c, !c.can_give_stars)}>
                  {c.can_give_stars ? "Stop stars" : "Allow stars"}
                </button>
                <button
                  className="ghost small"
                  disabled={busy === c.id}
                  onClick={() => void removePerson(c, !c.removed_at)}
                >
                  {c.removed_at ? "Restore" : "Remove"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <h2 style={{ margin: "18px 0 8px", fontSize: 18 }}>Reviewed listings</h2>
      <div className="list">
        {reviewed.map((b) => (
          <div className="item" key={b.id}>
            <h3>{b.name}</h3>
            <div className="meta">{[b.area, districtName(b.district_id)].filter(Boolean).join(", ")}</div>
            <div>
              <span className="tag" style={b.status === "approved" ? { color: "var(--ok)" } : { color: "#fca5a5" }}>
                {b.status === "approved" ? "Approved" : "Rejected"}
              </span>
              {b.status === "approved" && !b.active && <span className="tag">Paused by owner</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
