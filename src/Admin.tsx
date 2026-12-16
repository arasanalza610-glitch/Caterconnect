import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { starText } from "./types";
import type { Business, District, InchargeCard, Profile, Promotion } from "./types";

type Person = Pick<Profile, "id" | "full_name" | "phone" | "role" | "area" | "district_id" | "removed_at" | "age" | "avatar_url" | "photo_ok"> & {
  stars?: number;
};

export function AdminScreen({ districts }: { districts: District[] }) {
  const [pending, setPending] = useState<Business[]>([]);
  const [reviewed, setReviewed] = useState<Business[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [workers, setWorkers] = useState<Person[]>([]);
  const [contractors, setContractors] = useState<Person[]>([]);
  const [incharges, setIncharges] = useState<InchargeCard[]>([]);
  const [myStars, setMyStars] = useState<Record<string, boolean>>({});
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [pick, setPick] = useState("");
  const [pickDistrict, setPickDistrict] = useState("");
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
      .select("id,full_name,phone,role,area,district_id,removed_at,age,is_admin,avatar_url,photo_ok")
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

    const { data: inch } = await supabase.rpc("incharge_list", { p_district: null });
    setIncharges((inch as InchargeCard[]) ?? []);

    const me = (await supabase.auth.getUser()).data.user?.id ?? "";
    const { data: stars } = await supabase.from("incharge_stars").select("incharge_id").eq("given_by", me);
    const stmap: Record<string, boolean> = {};
    ((stars as { incharge_id: string }[]) ?? []).forEach((r) => {
      stmap[r.incharge_id] = true;
    });
    setMyStars(stmap);

    const { data: promo } = await supabase
      .from("promotions")
      .select("id,worker_id,requested_by,note,status,created_at")
      .eq("status", "pending")
      .order("created_at");
    const plist = (promo as Promotion[]) ?? [];
    setPromotions(
      plist.map((p) => ({
        ...p,
        worker_name: map[p.worker_id] ?? "Worker",
        by_name: map[p.requested_by] ?? "Incharge",
      }))
    );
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

  const giveStar = async (i: InchargeCard) => {
    setBusy(i.id);
    setErr("");
    setSaved("");
    const me = (await supabase.auth.getUser()).data.user?.id ?? "";
    const { error } = await supabase.from("incharge_stars").insert({ incharge_id: i.id, given_by: me });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved("Star given to " + (i.full_name || "this incharge") + ".");
    void load();
  };

  const makeIncharge = async () => {
    setErr("");
    setSaved("");
    if (!pick) return setErr("Pick a person first");
    setBusy("pick");
    const { error } = await supabase.rpc("admin_set_role", {
      p_user: pick,
      p_role: "incharge",
      p_district: pickDistrict ? Number(pickDistrict) : null,
    });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved("That account is an incharge now.");
    setPick("");
    void load();
  };

  const reviewPromotion = async (p: Promotion, approve: boolean) => {
    setBusy(p.id);
    setErr("");
    setSaved("");
    const { error } = await supabase.rpc("admin_review_promotion", { p_id: p.id, p_approve: approve });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved(approve ? (p.worker_name || "Worker") + " is an incharge now." : "Promotion rejected. They stay a worker.");
    void load();
  };

  const candidates = [...workers, ...contractors].filter((p) => !p.removed_at);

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
        <h2>Worker promotions</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          An incharge recommends a worker, and the worker becomes an incharge only when you accept here.
        </p>
        {!loading && promotions.length === 0 && <p className="sub" style={{ margin: 0 }}>No promotion is waiting.</p>}
        {promotions.map((p) => (
          <div key={p.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
            <b>{p.worker_name}</b>
            <div className="meta">Recommended by {p.by_name}</div>
            {p.note && <p className="sub" style={{ margin: "4px 0 0" }}>{p.note}</p>}
            <div className="row" style={{ marginTop: 8 }}>
              <button disabled={busy === p.id} onClick={() => void reviewPromotion(p, true)}>Make incharge</button>
              <button className="ghost" style={{ color: "#fca5a5" }} disabled={busy === p.id} onClick={() => void reviewPromotion(p, false)}>
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Incharges</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          Only you create incharges, and only you give them stars.
        </p>
        {incharges.length === 0 && !loading && <p className="sub" style={{ margin: 0 }}>No incharge yet. Make one below.</p>}
        {incharges.map((i) => (
          <div key={i.id} className="admin-row">
            <div style={{ minWidth: 0 }}>
              <b>{i.full_name || "Incharge"}</b>
              <div className="meta">{[i.area, districtName(i.district_id)].filter(Boolean).join(" · ")}</div>
              <div className="stars">{starText(i.stars)}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {myStars[i.id] ? (
                <button className="ghost small" disabled>Star given</button>
              ) : (
                <button className="small" disabled={busy === i.id} onClick={() => void giveStar(i)}>Give star</button>
              )}
            </div>
          </div>
        ))}

        <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
          <label>Make someone an incharge</label>
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Choose a person</option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {(p.full_name || "No name") + " · " + p.role + (p.phone ? " · " + p.phone : "")}
              </option>
            ))}
          </select>
          <label>Their district</label>
          <select value={pickDistrict} onChange={(e) => setPickDistrict(e.target.value)}>
            <option value="">Keep their own district</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <button disabled={busy === "pick"} onClick={() => void makeIncharge()}>{busy === "pick" ? "Saving…" : "Make incharge"}</button>
        </div>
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
        <p className="sub" style={{ marginBottom: 8 }}>Removing a contractor also takes their listing out of customer search.</p>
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
                  {c.removed_at && <span className="tag" style={{ color: "#fca5a5" }}>Removed</span>}
                </div>
              </div>
              <button
                className="ghost small"
                disabled={busy === c.id}
                onClick={() => void removePerson(c, !c.removed_at)}
              >
                {c.removed_at ? "Restore" : "Remove"}
              </button>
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
