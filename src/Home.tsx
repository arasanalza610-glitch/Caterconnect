import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { openBusiness } from "./App";
import { Thread } from "./Messages";
import { PostsScreen } from "./Posts";
import { initials, starText } from "./types";
import { districtNames, inDistricts, viewDistricts } from "./Districts";
import type { Business, District, InchargeCard, Profile } from "./types";

type Section = "agents" | "incharges" | "posts";

// The one home page every role opens on. The top half is who is who (the agents and
// the incharges), which only changes when someone joins or leaves; the bottom half is
// the customers' posts, which is the part that keeps moving. A list of agents can run
// long, so the three parts are picked from a row of chips instead of a long scroll.
export function HomeScreen({ profile, districts }: { profile: Profile; districts: District[] }) {
  const isWorker = profile.role === "worker";
  const [section, setSection] = useState<Section>(isWorker ? "incharges" : "agents");
  const [agents, setAgents] = useState<Business[]>([]);
  const [incharges, setIncharges] = useState<InchargeCard[]>([]);
  const [open, setOpen] = useState<InchargeCard | null>(null);
  const [threadWith, setThreadWith] = useState<InchargeCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    setErr("");
    const q = supabase
      .from("businesses")
      .select("*")
      .eq("active", true)
      .eq("status", "approved")
      .order("created_at", { ascending: false });
    const { data, error } = await q.limit(60);
    if (error) setErr(error.message);
    const ids = viewDistricts(profile);
    const list = inDistricts((data as Business[]) ?? [], ids, (b) => b.district_id);
    list.sort((a, b) => (a.is_platform === b.is_platform ? 0 : a.is_platform ? -1 : 1));
    setAgents(list);
    const { data: il } = await supabase.rpc("incharge_list", { p_district: null });
    setIncharges(inDistricts((il as InchargeCard[]) ?? [], ids, (i) => i.district_id));
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // A worker lives on incharges, so that is what his home opens on.
  const order: Section[] = isWorker ? ["incharges", "agents", "posts"] : ["agents", "incharges", "posts"];
  const chipLabel: Record<Section, string> = { agents: "Agents", incharges: "Incharges", posts: "Customer posts" };

  return (
    <div>
      <div className="card">
        <h2>Who is who</h2>
        <></>
        <p className="meta" style={{ marginBottom: 0 }}>
          {(() => {
            const ids = viewDistricts(profile);
            return ids.length === 0 ? "Showing every district." : "Showing " + districtNames(districts, ids) + ". Change it in your profile.";
          })()}
        </p>
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: 10 }}>
          {order.map((s) => (
            <button
              key={s}
              className={"chip" + (section === s ? " on" : "")}
              style={{ width: "auto" }}
              onClick={() => setSection(s)}
            >
              {chipLabel[s]}
            </button>
          ))}
        </div>
      </div>

      {section !== "posts" && loading && <></>}

      {section === "agents" && (
        <>
          {!loading && agents.length === 0 && <p className="empty">No agent is listed in this district yet.</p>}
          {agents.length > 0 && (
            <div className="card">
              {agents.map((b) => (
                <button className="person-row" key={b.id} onClick={() => openBusiness(b.id)}>
                  {b.photos && b.photos.length > 0 ? (
                    <img className="avatar" src={b.photos[0]} alt="" />
                  ) : (
                    <div className="avatar empty-avatar">{initials(b.name)}</div>
                  )}
                  <div className="person-main">
                    <b>{b.name}</b>
                    <div className="meta">{[b.area, districtName(b.district_id)].filter(Boolean).join(" · ")}</div>
                    {b.service_types && b.service_types.length > 0 && (
                      <div className="meta">{b.service_types.slice(0, 2).join(", ")}</div>
                    )}
                  </div>
                  <span className="chev">›</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {section === "incharges" && (
        <>
          {!loading && incharges.length === 0 && <p className="empty">No incharge is listed in this district yet.</p>}
          {incharges.length > 0 && (
            <div className="card">
              {incharges.map((i) => (
                <button className="person-row" key={i.id} onClick={() => setOpen(i)}>
                  {i.avatar_url ? (
                    <img className="avatar" src={i.avatar_url} alt="" />
                  ) : (
                    <div className="avatar empty-avatar">{initials(i.full_name)}</div>
                  )}
                  <div className="person-main">
                    <b>{i.full_name || "Incharge"}</b>
                    <div className="meta">{[i.area, districtName(i.district_id)].filter(Boolean).join(" · ")}</div>
                    <div className="stars">{starText(i.stars)}</div>
                  </div>
                  <span className="chev">›</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {section === "posts" && (
        <>
          <div className="card">
            <h2 style={{ fontSize: 15 }}>Customer posts</h2>
            <></>
          </div>
          <PostsScreen profile={profile} districts={districts} embedded onlyDistricts={viewDistricts(profile)} />
        </>
      )}

      {open && (
        <div className="sheet" onClick={() => setOpen(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              {open.avatar_url ? (
                <img className="avatar big" src={open.avatar_url} alt="" />
              ) : (
                <div className="avatar big empty-avatar">{initials(open.full_name)}</div>
              )}
              <div style={{ minWidth: 0 }}>
                <h2 style={{ margin: 0 }}>{open.full_name || "Incharge"}</h2>
                <div className="meta">Incharge</div>
              </div>
              <button className="link sheet-x" onClick={() => setOpen(null)}>Close</button>
            </div>
            <div className="meta" style={{ marginTop: 8 }}>
              {[open.area, districtName(open.district_id)].filter(Boolean).join(" · ")}
            </div>
            <div className="stars" style={{ marginTop: 4 }}>{starText(open.stars)}</div>
            <div className="row" style={{ marginTop: 12 }}>
              <button
                className="ghost"
                onClick={() => {
                  setThreadWith(open);
                  setOpen(null);
                }}
              >
                Message
              </button>
              {open.phone ? (
                <a className="call" href={"tel:" + open.phone} style={{ flex: 1 }}>Call {open.phone}</a>
              ) : (
                <button className="ghost" disabled>No number</button>
              )}
            </div>
          </div>
        </div>
      )}

      {threadWith && (
        <div className="sheet" onClick={() => setThreadWith(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <Thread
              profile={profile}
              other={threadWith.id}
              otherName={threadWith.full_name || "Incharge"}
              onClose={() => setThreadWith(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
