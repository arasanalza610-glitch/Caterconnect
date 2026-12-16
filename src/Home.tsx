import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { CoinPhoto } from "./CoinPhoto";
import { openBusiness } from "./App";
import { Thread } from "./Messages";
import { PostsScreen } from "./Posts";
import { initials, starText } from "./types";
import { inDistricts, viewDistricts } from "./Districts";
import type { Business, District, InchargeCard, Profile, WorkerCard } from "./types";

type Section = "agents" | "incharges" | "workers" | "posts";

// The one home page every role opens on. The top half is who is who (the agents and
// the incharges), which only changes when someone joins or leaves; the bottom half is
// the customers' posts, which is the part that keeps moving. A list of agents can run
// long, so the three parts are picked from a row of chips instead of a long scroll.
export function HomeScreen({
  profile,
  districts,
  onOpen,
}: {
  profile: Profile;
  districts: District[];
  onOpen?: (tab: string) => void;
}) {
  const isWorker = profile.role === "worker";
  const isIncharge = profile.role === "incharge";
  const isAgent = profile.role === "owner";
  // Every role opens on what belongs to it: an incharge on his own incharges, a
  // worker on the incharges over him, an agent on the agents around him.
  const [section, setSection] = useState<Section>(isWorker || isIncharge ? "incharges" : "agents");
  const [mine, setMine] = useState<Business | null>(null);
  const [workers, setWorkers] = useState<WorkerCard[]>([]);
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
    // His own shop already has the card at the top of home, so it is not repeated below.
    const list = inDistricts((data as Business[]) ?? [], ids, (b) => b.district_id).filter(
      (b) => b.owner_id !== profile.id
    );
    list.sort((a, b) => (a.is_platform === b.is_platform ? 0 : a.is_platform ? -1 : 1));
    setAgents(list);
    const { data: il } = await supabase.rpc("incharge_list", { p_district: null });
    // An incharge is on the list too, so his own row is dropped here as well.
    setIncharges(
      inDistricts((il as InchargeCard[]) ?? [], ids, (i) => i.district_id).filter((i) => i.id !== profile.id)
    );
    // An agent's own service, so his home shows his shop and not only the others.
    if (isAgent) {
      const { data: own } = await supabase.from("businesses").select("*").eq("owner_id", profile.id).limit(1);
      setMine(((own as Business[]) ?? [])[0] ?? null);
    }
    // An incharge sees the workers of his district right here on home.
    if (isIncharge) {
      const { data: wl } = await supabase.rpc("worker_list", { p_district: null });
      setWorkers(inDistricts((wl as WorkerCard[]) ?? [], ids, (w) => w.district_id).filter((w) => w.id !== profile.id));
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // A worker lives on incharges, so that is what his home opens on.
  // Customer posts are for agents only, so the chip is the agent's alone.
  const canSeePosts = isAgent;
  const order: Section[] = isIncharge
    ? ["incharges", "workers", "agents"]
    : isWorker
    ? ["incharges", "agents"]
    : canSeePosts
    ? ["agents", "incharges", "posts"]
    : ["agents", "incharges"];
  const chipLabel: Record<Section, string> = {
    agents: "Agents",
    incharges: "Incharges",
    workers: "Workers",
    posts: "Customer posts",
  };

  return (
    <div>
      {isAgent && mine && (
        <div className="card">
          <h2>Business</h2>
          <button className="person-row" onClick={() => onOpen?.("business")}>
            {mine.photos && mine.photos.length > 0 ? (
              <img className="avatar" src={mine.photos[0]} alt="" />
            ) : (
              <div className="avatar empty-avatar">{initials(mine.name)}</div>
            )}
            <div className="person-main">
              <b>{mine.name}</b>
              <div className="meta">{[mine.area, districtName(mine.district_id)].filter(Boolean).join(" · ")}</div>
            </div>
            <span className="chev">›</span>
          </button>
        </div>
      )}

      {isWorker && (
        <div className="card">
          <h2>Work</h2>
          <div className="row">
            <button onClick={() => onOpen?.("points")}>Work</button>
            <button className="ghost" onClick={() => onOpen?.("profile")}>My profile</button>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Who is who</h2>
        <></>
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

      {section === "workers" && (
        <>
          {!loading && workers.length === 0 && <p className="empty">No worker is listed in this district yet.</p>}
          {workers.length > 0 && (
            <div className="card">
              {workers.map((w) => (
                <button className="person-row" key={w.id} onClick={() => onOpen?.("workers")}>
                  {w.avatar_url ? (
                    <img className="avatar" src={w.avatar_url} alt="" />
                  ) : (
                    <div className="avatar empty-avatar">{initials(w.full_name)}</div>
                  )}
                  <div className="person-main">
                    <b>{w.full_name || "Worker"}</b>
                    <div className="meta">{[w.area, districtName(w.district_id)].filter(Boolean).join(" · ")}</div>
                    <div className="stars">{starText(w.stars ?? 0)}</div>
                  </div>
                  <span className="chev">›</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {section === "posts" && canSeePosts && (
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
              <CoinPhoto free={open.owner_photo_url ?? open.avatar_url} human={open.avatar_url} size={72} />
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
