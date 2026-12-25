import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { CoinPhoto } from "./CoinPhoto";
import { openBusiness } from "./App";
import { Thread } from "./Messages";
import { PostsScreen } from "./Posts";
import { WorkerHome } from "./Worker";
import { initials, istToday, starText } from "./types";
import { inDistricts, viewDistricts } from "./Districts";
import type { Business, District, InchargeCard, Profile, WorkerCard } from "./types";

type Section = "work" | "agents" | "incharges" | "workers" | "posts";

// The one home page every role opens on. The top half is who is who (the agents and
// the incharges), which only changes when someone joins or leaves; the bottom half is
// the customers' posts, which is the part that keeps moving. A list of agents can run
// long, so the three parts are picked from a row of chips instead of a long scroll.
export function HomeScreen({
  profile,
  districts,
  onOpen,
  focus,
}: {
  profile: Profile;
  districts: District[];
  onOpen?: (tab: string) => void;
  // A notification carries what it is about: the post or the job it opened for.
  focus?: { kind: "post" | "job"; id: string } | null;
}) {
  const isWorker = profile.role === "worker";
  const isIncharge = profile.role === "incharge";
  const isAgent = profile.role === "owner";
  const isCustomer = !isWorker && !isIncharge && !isAgent;
  // Every role opens on what belongs to it: an incharge on his own incharges, a
  // worker on the incharges over him, an agent on the agents around him.
  // Home opens on the work itself; the other lists are one tap away in the same page.
  // An incharge opens on the customers' posts: that is the work he is here to see, and
  // the points he writes for his workers are one tap away on the same page.
  // A notification lands on the page that holds its card: a post on the customers'
  // posts, a job on the work list.
  const sectionFor = (f?: { kind: "post" | "job" } | null): Section =>
    f?.kind === "job" ? "work" : isAgent || isIncharge ? "posts" : "work";
  const [section, setSection] = useState<Section>(() =>
    focus ? sectionFor(focus) : isAgent || isIncharge ? "posts" : "work"
  );
  useEffect(() => {
    if (focus) setSection(sectionFor(focus));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.kind, focus?.id]);
  const [workers, setWorkers] = useState<WorkerCard[]>([]);
  const [agents, setAgents] = useState<Business[]>([]);
  const [incharges, setIncharges] = useState<InchargeCard[]>([]);
  const [open, setOpen] = useState<InchargeCard | null>(null);
  const [threadWith, setThreadWith] = useState<InchargeCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  // What other people gave each agent, and the star this customer gave him.
  const [ratings, setRatings] = useState<Record<string, { stars: number; votes: number }>>({});
  const [myStars, setMyStars] = useState<Record<string, number>>({});
  // Which agents this customer may rate at all: a star is only for work that is over.
  const [rateable, setRateable] = useState<Record<string, boolean>>({});
  const [ratingBusy, setRatingBusy] = useState("");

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
    // His own shop is his own business, not a person to message: it stays out of the
    // list so nobody opens a chat with himself.
    setAgents(list);
    const ownerIds = list.map((b) => b.owner_id).filter(Boolean);
    if (ownerIds.length > 0) {
      const { data: r } = await supabase.from("agent_rating").select("agent_id,stars,votes").in("agent_id", ownerIds);
      const map: Record<string, { stars: number; votes: number }> = {};
      ((r as { agent_id: string; stars: number; votes: number }[]) ?? []).forEach((x) => {
        map[x.agent_id] = { stars: Number(x.stars), votes: x.votes };
      });
      setRatings(map);
      const { data: mine } = await supabase
        .from("agent_stars")
        .select("agent_id,stars")
        .eq("given_by", profile.id)
        .in("agent_id", ownerIds);
      const m: Record<string, number> = {};
      ((mine as { agent_id: string; stars: number }[]) ?? []).forEach((x) => {
        m[x.agent_id] = x.stars;
      });
      setMyStars(m);
    }
    // A star is only for work that is already over: the customer can rate an agent
    // whose claimed post of his has passed. Nothing else is offered.
    if (isCustomer) {
      const { data: cp } = await supabase
        .from("customer_posts")
        .select("locked_by")
        .eq("customer_id", profile.id)
        .not("locked_by", "is", null)
        .lt("event_date", istToday());
      const r: Record<string, boolean> = {};
      ((cp as { locked_by: string | null }[]) ?? []).forEach((p) => {
        if (p.locked_by) r[p.locked_by] = true;
      });
      setRateable(r);
    }
    const { data: il } = await supabase.rpc("incharge_list", { p_district: null });
    setIncharges(inDistricts((il as InchargeCard[]) ?? [], ids, (i) => i.district_id));
    // An incharge and a worker both see the workers of their district right here.
    if (isIncharge || isWorker) {
      const { data: wl } = await supabase.rpc("worker_list", { p_district: null });
      setWorkers(inDistricts((wl as WorkerCard[]) ?? [], ids, (w) => w.district_id).filter((w) => w.id !== profile.id));
    }
    setLoading(false);
  };

  const rate = async (agentId: string, stars: number) => {
    setRatingBusy(agentId);
    setErr("");
    const { error } = await supabase
      .from("agent_stars")
      .upsert({ agent_id: agentId, given_by: profile.id, stars }, { onConflict: "agent_id,given_by" });
    setRatingBusy("");
    // A refused row is said in words, not as a database error on the screen.
    if (error) return setErr("That rating could not be saved. You can rate an agent once.");
    await load();
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // A worker lives on incharges, so that is what his home opens on.
  // Every role starts on Work, and the lists it needs sit behind the other chips on
  // this page. The chain is Customer -> Agent -> Incharge -> Worker. Each one's Work is
  // the work the one above him gives him: a customer posts what he needs, an agent works
  // the customers' posts, an incharge works the points he and the other incharges post,
  // and a worker works the points an incharge puts up. An incharge also reads the
  // customers' posts, to see the work that is coming: he reads them without the
  // customer's number and without a Message, which stay with the agent who takes them.
  const order: Section[] = isIncharge
    ? ["work", "posts", "incharges", "agents"]
    : isWorker
    ? ["work", "incharges", "agents"]
    : isAgent
    ? // An agent gets the same two doors as an incharge: the customers' posts he
      // takes work from, and the work itself. His agents and incharges follow.
      ["posts", "work", "agents", "incharges"]
    : // A customer deals with the agents. The incharges are the workers' business, so
      // that chip is not on his page at all.
      ["work", "agents"];
  const chipLabel: Record<Section, string> = {
    work: "Work",
    agents: "Agents",
    incharges: "Incharges",
    workers: "Workers",
    posts: "Customer posts",
  };

  return (
    <div>
      {/* A worker's home has its own two doors (Work and Agent) inside the work list,
          so the list of people does not sit above them. */}
      {!isWorker && (
      <div className="card">
        <h2>{chipLabel[section]}</h2>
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
      )}

      {section !== "posts" && loading && <></>}

      {section === "agents" && (
        <>
          {!loading && agents.length === 0 && <p className="empty">No agent is listed in this district yet.</p>}
          {agents.length > 0 && (
            <div className="card">
              {agents.map((b) => (
                <div key={b.id}>
                  <button className="person-row" onClick={() => openBusiness(b.id)}>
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
                      <div className="stars">{starText(ratings[b.owner_id]?.stars ?? 0)}</div>
                    </div>
                    <span className="chev">›</span>
                  </button>
                  {/* A person cannot rate his own listing, so the stars are not offered
                      on it at all: the platform refuses that row and the red error made
                      a working screen look broken. */}
                  {isCustomer && b.owner_id !== profile.id && (rateable[b.owner_id] || !!myStars[b.owner_id]) && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 4px 8px" }}>
                      <span className="meta">{myStars[b.owner_id] ? "Your rating" : "Rate this agent"}</span>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          className="link tiny"
                          style={{ width: "auto", margin: 0, padding: "0 2px", fontSize: 18, opacity: (myStars[b.owner_id] ?? 0) >= n ? 1 : 0.35 }}
                          disabled={ratingBusy === b.owner_id}
                          onClick={() => void rate(b.owner_id, n)}
                        >
                          ★
                        </button>
                      ))}
                    </div>
                  )}
                </div>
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
        <PostsScreen
          profile={profile}
          districts={districts}
          embedded
          onlyDistricts={viewDistricts(profile)}
          focusPost={focus?.kind === "post" ? focus.id : null}
        />
      )}

      {section === "work" &&
        (isCustomer ? (
          // A customer's work is putting up what he needs. The posts themselves are on
          // the Customer posts chip for the agent and the incharge, so Work here is the
          // work going on: the points and the events.
          <PostsScreen
            profile={profile}
            districts={districts}
            embedded
            // A customer's Work is the posts he put up himself.
            onlyDistricts={viewDistricts(profile)}
            focusPost={focus?.kind === "post" ? focus.id : null}
          />
        ) : (
          <WorkerHome
            profile={profile}
            districts={districts}
            mode="work"
            canVote={isWorker}
            focusJob={focus?.kind === "job" ? focus.id : null}
            onProfileChange={async () => {}}
          />
        ))}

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
            {/* Every incharge card carries the way to reach him, his own card too: the
                row is the same on every card, so nothing looks missing. */}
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
              otherRole="incharge"
              onClose={() => setThreadWith(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
