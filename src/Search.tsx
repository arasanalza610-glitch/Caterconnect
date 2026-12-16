import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { initials, starText } from "./types";
import type { Business, District, InchargeCard, Profile, Role, WorkerCard } from "./types";

type Props = { profile: Profile; districts: District[]; role: Role };

const dname = (districts: District[], id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

function Call({ phone }: { phone: string | null | undefined }) {
  if (!phone) return null;
  return (
    <a className="call" href={"tel:" + phone}>
      Call {phone}
    </a>
  );
}

// One search for every role. The district starts on the person's own district and
// can be switched to any other district, or to all of them.
export function SearchAll({ profile, districts, role }: Props) {
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [text, setText] = useState("");
  const [biz, setBiz] = useState<Business[]>([]);
  const [incharges, setIncharges] = useState<InchargeCard[]>([]);
  const [workers, setWorkers] = useState<WorkerCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const showsPeople = role === "owner" || role === "incharge" || role === "worker";
  const showsWorkers = role === "incharge";

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setErr("");
      let q = supabase
        .from("businesses")
        .select("*")
        .eq("active", true)
        .eq("status", "approved")
        .order("created_at", { ascending: false });
      if (districtId) q = q.eq("district_id", Number(districtId));
      const { data, error } = await q.limit(60);
      if (!alive) return;
      if (error) {
        setErr(error.message);
        setLoading(false);
        return;
      }
      const list = (data as Business[]) ?? [];
      list.sort((a, b) => (a.is_platform === b.is_platform ? 0 : a.is_platform ? -1 : 1));
      setBiz(list);

      if (showsPeople) {
        const { data: inch } = await supabase.rpc("incharge_list", { p_district: districtId ? Number(districtId) : null });
        if (!alive) return;
        setIncharges((inch as InchargeCard[]) ?? []);
      }
      if (showsWorkers) {
        const { data: wl } = await supabase.rpc("worker_list", { p_district: districtId ? Number(districtId) : null });
        if (!alive) return;
        setWorkers((wl as WorkerCard[]) ?? []);
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districtId, role]);

  const needle = text.trim().toLowerCase();
  const hit = (...parts: (string | number | null | undefined)[]) =>
    !needle || parts.filter(Boolean).join(" ").toLowerCase().includes(needle);

  const shownBiz = biz.filter((b) => hit(b.name, b.area, dname(districts, b.district_id), b.description, (b.service_types ?? []).join(" ")));
  const shownInch = incharges.filter((i) => hit(i.full_name, i.area, dname(districts, i.district_id)));
  const shownWrk = workers.filter((w) => hit(w.full_name, w.area, dname(districts, w.district_id), w.skills));

  const person = (p: { id: string; full_name: string | null; area: string | null; district_id: number | null; stars?: number }, phone?: string | null, extra?: string) => (
    <div className="admin-row" key={p.id}>
      <div style={{ minWidth: 0 }}>
        <b>{p.full_name || "No name"}</b>
        <div className="meta">{[p.area, dname(districts, p.district_id)].filter(Boolean).join(" · ") || "No area yet"}</div>
        {extra && <div className="meta">{extra}</div>}
        {typeof p.stars === "number" && <div className="stars">{starText(p.stars)}</div>}
      </div>
      <div className="row-actions">{phone ? <Call phone={phone} /> : null}</div>
    </div>
  );

  return (
    <div>
      <div className="card">
        <h2>{role === "owner" ? "Find incharges" : role === "incharge" ? "Find workers" : "Find a caterer"}</h2>
        <div className="row">
          <div>
            <label>District</label>
            <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
              <option value="">Any district</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Name or area</label>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Name or area" />
          </div>
        </div>
        {profile.district_id ? null : <p className="sub" style={{ margin: "8px 0 0" }}>Pick your district to narrow this down.</p>}
      </div>

      {err && <p className="err">{err}</p>}
      {loading && <p className="sub">Searching…</p>}

      {role === "owner" && (
        <div className="card">
          <h2>Incharges</h2>
          {!loading && shownInch.length === 0 && <p className="sub" style={{ margin: 0 }}>{needle ? "No match here." : "No incharge in this district yet."}</p>}
          {shownInch.map((i) => person(i, i.phone))}
        </div>
      )}

      {role === "incharge" && (
        <div className="card">
          <h2>Workers</h2>
          {!loading && shownWrk.length === 0 && <p className="sub" style={{ margin: 0 }}>{needle ? "No match here." : "No worker in this district yet."}</p>}
          {shownWrk.map((w) =>
            person({ ...w, stars: w.stars }, w.phone, [w.age ? w.age + " yrs" : "", w.skills ?? ""].filter(Boolean).join(" · "))
          )}
        </div>
      )}

      {role === "worker" && (
        <div className="card">
          <h2>Incharges</h2>
          {!loading && shownInch.length === 0 && <p className="sub" style={{ margin: 0 }}>{needle ? "No match here." : "No incharge in this district yet."}</p>}
          {shownInch.map((i) => (
            <div className="admin-row" key={i.id}>
              <div style={{ minWidth: 0 }}>
                <b>{i.full_name || "Incharge"}</b>
                <div className="meta">{[i.area, dname(districts, i.district_id)].filter(Boolean).join(" · ") || "No area yet"}</div>
                <div className="stars">{starText(i.stars)}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="list">
        {!loading && shownBiz.length === 0 && (
          <p className="empty">{needle ? "No caterer matches that." : "No caterer listed in this district yet."}</p>
        )}
        {shownBiz.map((b) => (
          <div className="item" key={b.id}>
            {b.photos && b.photos.length > 0 && (
              <div className="gallery">
                {b.photos.map((p) => (
                  <img key={p} src={p} alt="" />
                ))}
              </div>
            )}
            {b.is_platform && <span className="tag platform">CaterConnect team</span>}
            <h3>{b.name}</h3>
            <div className="meta">{[b.area, dname(districts, b.district_id)].filter(Boolean).join(", ")}</div>
            <div>
              {b.service_types?.map((s) => (
                <span className="tag" key={s}>{s}</span>
              ))}
              {b.min_plates ? <span className="tag">From {b.min_plates} plates</span> : null}
            </div>
            <Call phone={b.phone} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function PersonBadge({ name }: { name: string | null }) {
  return <div className="avatar empty-avatar">{initials(name)}</div>;
}
