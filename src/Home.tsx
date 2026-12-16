import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { openBusiness } from "./App";
import { Thread } from "./Messages";
import { PostsScreen } from "./Posts";
import { initials, starText } from "./types";
import type { Business, District, InchargeCard, Profile } from "./types";

// The one home page every role opens on. The top half is who is who (the agents and
// the incharges), which only changes when someone joins or leaves; the bottom half is
// the customers' posts, which is the part that keeps moving.
export function HomeScreen({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [agents, setAgents] = useState<Business[]>([]);
  const [incharges, setIncharges] = useState<InchargeCard[]>([]);
  const [openWith, setOpenWith] = useState<InchargeCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    setErr("");
    let q = supabase
      .from("businesses")
      .select("*")
      .eq("active", true)
      .eq("status", "approved")
      .order("created_at", { ascending: false });
    if (districtId) q = q.eq("district_id", Number(districtId));
    const { data, error } = await q.limit(20);
    if (error) setErr(error.message);
    const list = (data as Business[]) ?? [];
    list.sort((a, b) => (a.is_platform === b.is_platform ? 0 : a.is_platform ? -1 : 1));
    setAgents(list);
    const { data: il } = await supabase.rpc("incharge_list", { p_district: districtId ? Number(districtId) : null });
    setIncharges((il as InchargeCard[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districtId]);

  return (
    <div>
      <div className="card">
        <h2>Agents and incharges</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          The agents who take catering work, and the incharges who run the workers, in the district you pick.
        </p>
        <label>District</label>
        <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
          <option value="">All districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        {err && <p className="err">{err}</p>}
      </div>

      {loading && <p className="sub">Loading…</p>}
      {!loading && agents.length === 0 && incharges.length === 0 && (
        <p className="empty">Nobody is listed in this district yet.</p>
      )}

      {agents.length > 0 && (
        <div className="card">
          <h2 style={{ fontSize: 15 }}>Agents</h2>
          {agents.map((b) => (
            <button className="person-row" key={b.id} onClick={() => openBusiness(b.id)}>
              <div className="avatar empty-avatar">{initials(b.name)}</div>
              <div className="person-main">
                <b>{b.name}</b>
                <div className="meta">
                  {[b.area, districtName(b.district_id)].filter(Boolean).join(" · ")}
                </div>
                {b.service_types && b.service_types.length > 0 && (
                  <div className="meta">{b.service_types.slice(0, 2).join(", ")}</div>
                )}
              </div>
              <span className="chev">›</span>
            </button>
          ))}
        </div>
      )}

      {incharges.length > 0 && (
        <div className="card">
          <h2 style={{ fontSize: 15 }}>Incharges</h2>
          {incharges.map((i) => (
            <div key={i.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 10, marginTop: 10 }}>
              <div className="wrow">
                <div className="avatar empty-avatar">{initials(i.full_name)}</div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0 }}>{i.full_name || "Incharge"}</h3>
                  <div className="meta">{[i.area, districtName(i.district_id)].filter(Boolean).join(" · ")}</div>
                  <div className="stars">{starText(i.stars)}</div>
                </div>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="ghost" onClick={() => setOpenWith(openWith?.id === i.id ? null : i)}>
                  {openWith?.id === i.id ? "Close message" : "Message"}
                </button>
                {i.phone ? (
                  <a className="call" href={"tel:" + i.phone} style={{ flex: 1 }}>Call {i.phone}</a>
                ) : (
                  <button className="ghost" disabled>No number</button>
                )}
              </div>
              {openWith?.id === i.id && (
                <Thread profile={profile} other={i.id} otherName={i.full_name || "Incharge"} onClose={() => setOpenWith(null)} />
              )}
            </div>
          ))}
        </div>
      )}

      <div className="card" style={{ marginTop: 14 }}>
        <h2>Customer posts</h2>
        <p className="sub" style={{ marginBottom: 0 }}>
          Events where a customer needs people. Each post carries the person who wrote it, so you can contact them.
        </p>
      </div>

      <PostsScreen profile={profile} districts={districts} embedded />
    </div>
  );
}
