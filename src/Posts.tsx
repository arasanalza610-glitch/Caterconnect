import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { whatsappShare } from "./share";
import { Thread } from "./Messages";
import { initials, istToday, prettyDate, ROLE_LABEL, shortDate, TIME_SLOTS, type District, type Profile, type Role , mineByRole } from "./types";

// A customer's post: an event, the people needed, the food and the guest count,
// with the customer's own profile on it, up until the event day.
// A customer never sets or sees a rate or a total: only an agent or an incharge
// prices the work.
type Post = {
  id: string;
  customer_id: string;
  event: string;
  event_date: string | null;
  // Morning, Afternoon, Evening or Night. Empty on the posts made before this.
  time_slot?: string | null;
  // The role it was made in: a post belongs to that role of that account, not to the
  // whole account.
  created_role?: string | null;
  district_id: number | null;
  area: string | null;
  people_needed: number | null;
  food_details: string | null;
  guests: number | null;
  // What the work pays, as the customer wrote it.
  rate_per_person: number | null;
  total_amount: number | null;
  days_up: number;
  note: string | null;
  contact_phone: string | null;
  // Where the work is. The point comes from the phone and is never moved; the door
  // number and the landmark are typed on top of it.
  address_text: string | null;
  address_door: string | null;
  address_landmark: string | null;
  lat: number | null;
  lng: number | null;
  // The agent who took this post, once the customer handed him the key.
  locked_by: string | null;
  locked_at: string | null;
  expires_at: string;
  customer_name: string | null;
  locked_by_name: string | null;
  // Which of the customer's posts this is, counted in the order he wrote them. Every
  // post is called "Wedding" in a family's season, so the number is what tells them apart.
  post_no: number | null;
};

// A padlock drawn here, not an emoji: an emoji keeps its own colour, so an open
// lock and a shut one look the same on a phone. Blue and open means free, red and
// shut means an agent has taken it.
function LockIcon({ shut }: { shut: boolean }) {
  const color = shut ? "#ef4444" : "#3b82f6";
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" style={{ verticalAlign: "-2px" }}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.2" fill={color} />
      {shut ? (
        <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path d="M8 10.5V8a4 4 0 0 1 7.6-1.7" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}

// The number the agents ring: the one written on the post, or the one on the
// customer's profile for a post written before the field existed.
const postPhone = (p: Post) => (p.contact_phone && p.contact_phone.trim()) || "-";

// A post is known by its number first: "Post #2", then what it is.
export const postNo = (p: { post_no?: number | null; event_date?: string | null }) => {
  // The number restarts every day, so it is only readable with its day beside it.
  const day = p.event_date
    ? new Date(p.event_date + "T00:00:00+05:30").toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        timeZone: "Asia/Kolkata",
      })
    : "";
  const num = p.post_no ? `Post #${p.post_no}` : "Post";
  return day ? `${num} · ${day}` : num;
};

export function PostsScreen({
  profile,
  districts,
  startWriting,
  onStartDone,
  onlyDistricts,
  focusPost,
  ownList,
  notMine,
  allCustomers,
  canCreate,
  onNeedPlan,
}: {
  profile: Profile;
  districts: District[];
  startWriting?: boolean;
  onStartDone?: () => void;
  embedded?: boolean;
  // My posts: his own list, where a post stays after its day is over.
  ownList?: boolean;
  notMine?: boolean;
  // A customer's Home: every customer's posts together, his own among them.
  allCustomers?: boolean;
  // Posting is the one thing an ended plan stops. The list itself stays readable.
  canCreate?: boolean;
  onNeedPlan?: () => void;
  onlyDistricts?: number[];
  // The post a notification opened, which is shown first and ringed.
  focusPost?: string | null;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [writing, setWriting] = useState(!!startWriting);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [openWith, setOpenWith] = useState<{ id: string; name: string; postId: string; otherRole?: Role } | null>(null);
  const [sent, setSent] = useState(false);
  // The customers who handed this agent their key, and the names of the agents who
  // have already taken a post.
  const [keyed, setKeyed] = useState<string[]>([]);
  // Keys handed over but not yet accepted: the key is his to take, and until he takes
  // it the post cannot be locked.
  const [pendingKeys, setPendingKeys] = useState<string[]>([]);
  const [lockNames, setLockNames] = useState<Record<string, string>>({});
  // Who wrote each work: name, photo and the role he wrote it in. It comes through
  // a function because one role cannot read another role's profile row.
  const [creators, setCreators] = useState<Record<string, { name: string; avatar: string | null; role: string }>>({});
  const [lockBusy, setLockBusy] = useState("");
  // An incharge who taps the lock on a customer's post is told whose key it is.
  const [warnLock, setWarnLock] = useState<Post | null>(null);
  // A taken post opens here: the whole card, only when it is asked for.
  const [detail, setDetail] = useState<Post | null>(null);
  // Every card is small by default: the number, the work and the day. Tapping it
  // opens the rest, the same way a taken post already opens its detail.
  const [openPost, setOpenPost] = useState<string | null>(null);
  // The star the customer gives after the event, on the post itself.
  const [ratePost, setRatePost] = useState<Post | null>(null);
  // A star opens only when the customer has closed the event, not when the day passes.
  const [closedIds, setClosedIds] = useState<string[]>([]);
  const [rating, setRating] = useState(false);
  // His own post: the three dots open Edit and Delete.
  const [menu, setMenu] = useState<Post | null>(null);
  const [askDelete, setAskDelete] = useState<Post | null>(null);
  // Select a few of his own posts and take them all away in one go.
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [askBulk, setAskBulk] = useState(false);
  const [editing, setEditing] = useState("");
  // A customer post is for the agents, and a customer keeps his own posts on his Work
  // page: an agent reads every post, a customer reads only his.
  const mine = profile.role === "customer" && !allCustomers;
  // An incharge reads the customers' posts to see what work is coming, and he reads
  // them without a number and without a Message: the customer's contact belongs to the
  // agent who takes the post, never to the incharge.
  // A customer's post is for the agents alone: the incharge gets his work from an
  // agent, never from the customer. Everyone still sees his own post.
  // A customer's post is for the agents alone: an agent reads every post, a customer
  // reads only his own, and no other role reads them at all.
  const canRead = profile.role === "owner" || profile.role === "customer" || ownList;

  const [event, setEvent] = useState("");
  const [timeSlot, setTimeSlot] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [people, setPeople] = useState("");
  const [food, setFood] = useState("");
  const [guests, setGuests] = useState("");
  const [phone, setPhone] = useState(profile.phone ?? "");

  // Where the catering happens, typed by hand. The phone's own place lives on the
  // profile, not on a post.
  const [manual, setManual] = useState("");

  // The plus in the top bar opens the write-a-post form straight away.
  useEffect(() => {
    if (startWriting) {
      setWriting(true);
      onStartDone?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startWriting]);

  const load = async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    // The view hands out the contact number only to the agent who holds the post's
    // key. Everyone else gets the row with the number blank, so it never leaves the
    // database in a payload they can read.
    // A fresh builder each time: the filters below are written onto the builder they
    // are called on, so one shared builder would hand its filters to every list.
    const fromPosts = () => supabase.from("customer_posts_visible").select("*");
    if (profile.role === "customer") {
      const { data: done } = await supabase.from("customer_posts").select("id").eq("customer_id", profile.id).not("closed_at", "is", null);
      setClosedIds(((done as { id: string }[]) ?? []).map((r) => r.id));
    }
    // Work whose day is over is closed, not deleted: it stays on the row so its owner
    // still has it in his own My posts.
    await supabase.rpc("close_past_posts");
    // A post whose day is over leaves every list except the one it belongs to: it
    // stays in his own My posts so he can delete it, and nowhere else.
    const live = fromPosts()
      .gt("expires_at", new Date().toISOString())
      .eq("status", "open")
      // Work whose day is over is done, whatever its expiry says.
      .gte("event_date", istToday());
    const { data, error } = await (mine
      ? ownList
        ? fromPosts().eq("customer_id", profile.id)
        : live.eq("customer_id", profile.id)
      : live
    )
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) setErr(error.message);
    const list = (data as unknown as Post[]) ?? [];
    setPosts(list);
    if (list.length > 0) {
      const { data: cr } = await supabase.rpc("work_creators", { p_kind: "post", p_ids: list.map((p) => p.id) });
      const cmap: Record<string, { name: string; avatar: string | null; role: string }> = {};
      ((cr as { id: string; full_name: string | null; avatar_url: string | null; owner_photo_url: string | null; role: string }[]) ?? []).forEach((r) => {
        cmap[r.id] = { name: r.full_name || "", avatar: r.avatar_url ?? r.owner_photo_url ?? null, role: r.role };
      });
      setCreators(cmap);
    }
    // The keys this agent holds, and who took the posts that are already gone.
    if (profile.role === "owner") {
      const { data: k } = await supabase.from("agent_keys").select("post_id,accepted_at").eq("agent_id", profile.id);
      const rows = (k as { post_id: string | null; accepted_at: string | null }[]) ?? [];
      setKeyed(rows.filter((r) => r.accepted_at).map((r) => r.post_id).filter((x): x is string => !!x));
      setPendingKeys(rows.filter((r) => !r.accepted_at).map((r) => r.post_id).filter((x): x is string => !!x));
    }
    const taken = list.map((p) => p.locked_by).filter((x): x is string => !!x);
    if (taken.length > 0) {
      const { data: who } = await supabase.from("profiles").select("id,full_name").in("id", taken);
      const map: Record<string, string> = {};
      ((who as { id: string; full_name: string | null }[]) ?? []).forEach((r) => {
        map[r.id] = r.full_name || "an agent";
      });
      setLockNames(map);
    }
    setLoading(false);
  };


  // Edit puts his own post back into the form; Delete asks once, then takes it away.
  const openEdit = (post: Post) => {
    setEditing(post.id);
    setEvent(post.event);
    setEventDate(post.event_date ?? "");
    setTimeSlot(post.time_slot ?? "");
    setDistrictId(post.district_id ? String(post.district_id) : "");
    setArea(post.area ?? "");
    setPeople(post.people_needed ? String(post.people_needed) : "");
    setFood(post.food_details ?? "");
    setGuests(post.guests ? String(post.guests) : "");
    setPhone(post.contact_phone ?? profile.phone ?? "");
    setManual(post.address_text ?? "");
    setMenu(null);
    setWriting(true);
  };

  // A catering customer books the same kind of function again. This puts the old
  // post back in the form as a new one: the date is the only thing left to pick.
  const again = (post: Post) => {
    openEdit(post);
    setEditing("");
    setEventDate("");
  };

  const remove = async (post: Post) => {
    setAskDelete(null);
    setMenu(null);
    setErr("");
    const { data: gone, error } = await supabase
      .from("customer_posts")
      .delete()
      .eq("id", post.id)
      .eq("customer_id", profile.id)
      .select("id");
    if (error) return setErr(error.message);
    if (((gone as { id: string }[]) ?? []).length === 0) {
      return setErr("That post could not be deleted. It can only be removed by the person who posted it, in the role they posted it from.");
    }
    await load();
  };

  // One tap for the whole selection: the same rows the per-post Delete takes away.
  const removeMany = async () => {
    if (picked.length === 0) return;
    setBusy(true);
    setErr("");
    // The rows the database actually took away come back: a delete the rules refuse
    // removes nothing and says nothing, so the count is what tells him it worked.
    const { data: gone, error } = await supabase
      .from("customer_posts")
      .delete()
      .in("id", picked)
      .eq("customer_id", profile.id)
      .select("id");
    setBusy(false);
    setAskBulk(false);
    if (error) return setErr(error.message);
    const done = ((gone as { id: string }[]) ?? []).length;
    if (done === 0) {
      return setErr("That post could not be deleted. It can only be removed by the person who posted it, in the role they posted it from.");
    }
    if (done < picked.length) {
      setErr("Some posts could not be deleted: only the person who posted them, in the role they posted from, can remove them.");
    }
    setPicking(false);
    setPicked([]);
    await load();
  };

  const lockPost = async (postId: string) => {
    setLockBusy(postId);
    setErr("");
    const { data, error } = await supabase.rpc("lock_post", { p_post: postId });
    setLockBusy("");
    if (error) return setErr(error.message);
    const out = String(data ?? "");
    if (out === "not-accepted") return setErr("Accept the key first, then the post is yours to lock.");
    if (out === "not-agent") {
      const found = posts.find((x) => x.id === postId) ?? null;
      return setWarnLock(found);
    }
    if (out === "no-key") return setErr("You need this customer's key before you can take the post.");
    if (out === "taken") return setErr("Another agent has already taken this post.");
    await load();
  };

  useEffect(() => {
    void load();
  }, []);

  const phoneOk = phone.replace(/\D/g, "").length >= 10;
  const ready = Boolean(event.trim() && eventDate !== "" && districtId && phoneOk);

  const publish = async () => {
    setErr("");
    if (!ready) {
      if (!phoneOk) return setErr("Give a contact number the agents can call.");
      return setErr("Fill the event, the date and the district.");
    }
    setBusy(true);
    // A post lives by itself until the event day and is gone after it: nobody
    // picks a number of days.
    const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) + "T00:00:00+05:30");
    const last = new Date(eventDate + "T23:59:59+05:30");
    const daysNum = Math.max(1, Math.min(365, Math.ceil((last.getTime() - today.getTime()) / 86400000)));
    const expires = last.toISOString();
    const row = {
      event: event.trim(),
      event_date: eventDate,
      time_slot: timeSlot || null,
      district_id: Number(districtId),
      area: area.trim(),
      people_needed: people.trim() ? Number(people) : null,
      food_details: food.trim() || null,
      guests: guests.trim() ? Number(guests) : null,
      days_up: daysNum,
      contact_phone: phone.trim(),
      address_text: manual.trim() || null,
      expires_at: expires,
    };
    const { error } = editing
      ? await supabase.from("customer_posts").update(row).eq("id", editing).eq("customer_id", profile.id)
      : await supabase.from("customer_posts").insert({ ...row, customer_id: profile.id });
    setBusy(false);
    if (error) return setErr(error.message);
    setEditing("");
    setWriting(false);
    setEvent("");
    setEventDate("");
    setPeople("");
    setFood("");
    setGuests("");
    setPhone(profile.phone ?? "");
    setManual("");
    setSent(true);
    await load();
  };

  if (openWith) {
    return (
      <Thread
        profile={profile}
        other={openWith.id}
        otherName={openWith.name}
        otherRole={openWith.otherRole ?? "customer"}
        postId={openWith.postId}
        onClose={() => setOpenWith(null)}
      />
    );
  }

  if (writing) {
    return (
      <div>
        <div className="card">
          <h2>Write a post</h2>
          <></>
          <label>Event</label>
          <input value={event} onChange={(e) => setEvent(e.target.value)} placeholder="Wedding function" />
          <label>Event date</label>
          <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          <label>Time</label>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {TIME_SLOTS.map((t) => (
              <button
                key={t}
                type="button"
                className={"chip" + (timeSlot === t ? " on" : "")}
                style={{ width: "auto" }}
                onClick={() => setTimeSlot(timeSlot === t ? "" : t)}
              >
                {t}
              </button>
            ))}
          </div>
          <label>District</label>
          <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
            <option value="">Choose district</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <label>Area or town</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="T Nagar" />
          <label>Event address</label>
          <textarea
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="Door number, street, area - where the catering happens"
          />
          <label>People needed</label>
          <input value={people} onChange={(e) => setPeople(e.target.value)} placeholder="10" inputMode="numeric" />
          <label>Food and service</label>
          <textarea
            value={food}
            onChange={(e) => setFood(e.target.value)}
            placeholder="Veg biryani, chicken 65, sweet and water for the guests"
          />
          <label>How many people to cook for</label>
          <input
            value={guests}
            onChange={(e) => setGuests(e.target.value)}
            placeholder="300 guests"
            inputMode="numeric"
          />
          <label>Contact number</label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone the agents can call"
            inputMode="tel"
          />
          {err && <p className="err">{err}</p>}
          <button disabled={busy || !ready} onClick={() => void publish()}>
            {busy ? "Saving…" : editing ? "Save changes" : "Publish post"}
          </button>
          <button className="ghost" onClick={() => setWriting(false)}>Cancel</button>
        </div>
      </div>
    );
  }

  // Only the districts this person picked.
  // My posts is his own list; the feed is other people's posts, never his own.
  const forMe = ownList
    ? posts.filter((p) => mineByRole(p, profile))
    : notMine
    ? posts.filter((p) => !mineByRole(p, profile))
    : posts;
  const shown = onlyDistricts && onlyDistricts.length > 0
    ? forMe.filter((p) => p.district_id != null && onlyDistricts.includes(p.district_id))
    : forMe;
  // The card a notification was about sits at the top of the list, ringed, so the tap
  // lands on the post that was announced.
  const ordered = focusPost
    ? [...shown].sort((a, b) => (a.id === focusPost ? -1 : b.id === focusPost ? 1 : 0))
    : shown;
  // An agent's own taken work, together in one place: what he has to deliver, when,
  // and the number he took it for.
  // One small row for a taken post: the number, the day, and the two things that
  // matter. The rest of the card opens when it is tapped.
  const claimedRow = (p: Post) => (
    <button
      key={p.id}
      className="item claimed-row"
      onClick={() => {
        // A taken post is still his own row: while he is choosing, a tap ticks it.
        if (picking) {
          setPicked((was) => (was.includes(p.id) ? was.filter((x) => x !== p.id) : [...was, p.id]));
          return;
        }
        setDetail(p);
      }}
      style={{ display: "block", width: "100%", textAlign: "left", padding: "10px 12px" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {picking && (
          <span style={{ color: picked.includes(p.id) ? "var(--brand)" : "var(--muted)" }}>
            {picked.includes(p.id) ? "\u2611" : "\u2610"}
          </span>
        )}
        <span className="post-no">{postNo(p)}</span>
        <span style={{ fontWeight: 700, fontSize: 14, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {p.event}
        </span>
        <span className="tag" style={{ color: "var(--muted)" }}>Already claimed</span>
      </div>
      <div className="meta" style={{ marginTop: 2 }}>
        {[p.event_date ? shortDate(p.event_date) : "", p.time_slot ?? "", p.area].filter(Boolean).join(" · ")}
      </div>
    </button>
  );

  return (
    <div>
      {menu && (
        <div className="sheet" onClick={() => setMenu(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{menu.event}</h3>
            <button onClick={() => openEdit(menu)}>Edit</button>
            <button className="ghost" onClick={() => again(menu)}>
              Post again
            </button>
            <button className="ghost" onClick={() => setAskDelete(menu)}>
              Delete
            </button>
            <button className="link" onClick={() => setMenu(null)}>
              Close
            </button>
          </div>
        </div>
      )}
      {warnLock && (
        <div className="sheet" onClick={() => setWarnLock(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Only the agent can lock a customer post</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              The key a customer hands over goes to the agent. An incharge can lock only the work an agent passes down.
            </p>
            <button onClick={() => setWarnLock(null)}>Got it</button>
          </div>
        </div>
      )}
      {ratePost && (
        <div className="sheet" onClick={() => setRatePost(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{ratePost.event}</h3>
            <p className="sub" style={{ marginTop: 4 }}>How did the work go?</p>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                disabled={rating}
                onClick={async () => {
                  setRating(true);
                  await supabase.from("agent_stars").insert({
                    agent_id: ratePost.locked_by,
                    given_by: profile.id,
                    stars: n,
                  });
                  setRating(false);
                  setRatePost(null);
                }}
              >
                {"\u2605".repeat(n)}
              </button>
            ))}
            <button className="link" onClick={() => setRatePost(null)}>
              Close
            </button>
          </div>
        </div>
      )}

      {detail && (
        <div className="sheet" onClick={() => setDetail(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              <span className="post-no">{postNo(detail)}</span> {detail.event}
            </h3>
            <p className="sub" style={{ marginTop: 4 }}>
              {[detail.event_date ? prettyDate(detail.event_date) : "", detail.time_slot ?? "", detail.area, districts.find((d) => d.id === detail.district_id)?.name]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="meta">{`${detail.people_needed ?? ""} people needed`}</div>
            {detail.food_details && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{detail.food_details}</p>}
            {detail.guests ? <div className="meta">{`${detail.guests} guests`}</div> : null}
            {detail.address_text && (
              <div className="meta" style={{ marginTop: 4 }}>
                <span style={{ color: "var(--text)" }}>Event address: </span>
                {[detail.address_door, detail.address_text, detail.address_landmark].filter(Boolean).join(", ")}
              </div>
            )}
            {detail.locked_by_name && <div className="meta" style={{ marginTop: 4 }}>{`Claimed by ${detail.locked_by_name}`}</div>}
            {detail.contact_phone && (
              <a className="call" href={"tel:" + detail.contact_phone} style={{ marginTop: 10, display: "block" }}>
                {`Call ${detail.contact_phone}`}
              </a>
            )}
            <button className="ghost" style={{ marginTop: 10 }} onClick={() => setDetail(null)}>
              Close
            </button>
          </div>
        </div>
      )}

      {askBulk && (
        <div className="sheet" onClick={() => setAskBulk(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete {picked.length} post{picked.length === 1 ? "" : "s"}?</h3>
            <p className="sub" style={{ marginTop: 4 }}>The agents will not see them any more. This cannot be undone.</p>
            <button disabled={busy} onClick={() => void removeMany()}>Delete</button>
            <button className="ghost" onClick={() => setAskBulk(false)}>Keep them</button>
          </div>
        </div>
      )}

      {askDelete && (
        <div className="sheet" onClick={() => setAskDelete(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete this post?</h3>
            <p className="sub" style={{ marginTop: 4 }}>The agents will not see it any more. This cannot be undone.</p>
            <button onClick={() => void remove(askDelete)}>Delete</button>
            <button className="ghost" onClick={() => setAskDelete(null)}>
              Keep it
            </button>
          </div>
        </div>
      )}


      {/* The list is what he opens: the form comes from this button, never by itself,
          and only once: the feed below it never carries a second one. */}
      {profile.role === "customer" && !picking && !notMine && !allCustomers && (
        <button
          style={{ marginBottom: 10 }}
          onClick={() => {
            if (canCreate === false) return onNeedPlan?.();
            setWriting(true);
          }}
        >
          + Create post
        </button>
      )}
      {/* His own posts, taken away a few at a time: the per-post Delete is still there. */}
      {profile.role === "customer" && ownList && shown.length > 0 && (
        <div className={"row" + (picking ? " pickbar" : "")} style={{ marginBottom: 10 }}>
          {!picking ? (
            <button className="ghost" onClick={() => { setPicking(true); setPicked([]); }}>
              Select posts
            </button>
          ) : (
            <>
              <button
                disabled={picked.length === 0}
                onClick={() => setAskBulk(true)}
              >
                {picked.length === 0 ? "Delete" : `Delete ${picked.length}`}
              </button>
              <button className="ghost" onClick={() => { setPicking(false); setPicked([]); }}>
                Cancel
              </button>
            </>
          )}
        </div>
      )}
      {err && <p className="err">{err}</p>}
      {sent && !canRead && <p className="ok">Post sent to the agents.</p>}
      {/* An empty list says nothing: the page is the posts, and a sentence about
          not having any is noise on a Home that already shows other people's. */}
      {canRead && loading && <></>}

      {/* A taken post is not work any more: it sits in one small row in the list
          below, and the whole card opens only when he taps it. */}

      {canRead && ordered.map((p) => {
        // A post somebody already locked is not offered again: it is a small row.
        if (p.locked_by) return claimedRow(p);
        // The agent role is the one that works a post, so on the same account the
        // man can be the customer who posted and the agent who works it. His own
        // post keeps its Contact and Message for the agent view, and once a post is
        // taken only the agent holding its key keeps them.
        // The number and the Message are the agent's alone. An incharge never has
        // them, taken post or not, and the database hands him the row with the number
        // already blank, so there is nothing on the phone to reveal.
        // The number, Call and Message follow the row itself: the database hands the
        // number only to the post's own customer and to the agent holding its key.
        const seeContact = !!p.contact_phone;
        const opened = openPost === p.id;
        // A post whose day is over is closed: it stays in his own list so he can
        // delete it, and it is never offered to anyone as work.
        const closed = p.event_date ? p.event_date < istToday() : false;
        return (
        <div className={p.id === focusPost ? "card focus-card" : "card"} key={p.id}>
          {/* Small by default: the number, the work and the day. The rest of the card
              opens on a tap. */}
          <div
            onClick={() => {
              if (picking) {
                setPicked((was) => (was.includes(p.id) ? was.filter((x) => x !== p.id) : [...was, p.id]));
                return;
              }
              setOpenPost(opened ? null : p.id);
            }}
            style={{ cursor: "pointer" }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
              <h2 style={{ marginBottom: 2, flex: 1 }}>
                {picking && (
                  <span style={{ color: picked.includes(p.id) ? "var(--brand)" : "var(--muted)" }}>
                    {picked.includes(p.id) ? "\u2611" : "\u2610"}{" "}
                  </span>
                )}
                <LockIcon shut={!!p.locked_by} />{" "}
                <span className="post-no">{postNo(p)}</span> {p.event}
              </h2>
              <span className="tag" style={{ color: "var(--muted)" }}>{opened ? "\u2303" : "\u2304"}</span>
              {mineByRole(p, profile) && profile.role === "customer" && (
                <button
                  className="link tiny"
                  style={{ width: "auto", margin: 0 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenu(p);
                  }}
                >
                  ⋯
                </button>
              )}
            </div>
            <div className="meta">
              {[p.event_date ? shortDate(p.event_date) : "", p.time_slot ?? "", p.area].filter(Boolean).join(" \u00b7 ")}
              {closed && <span className="tag" style={{ marginLeft: 6, color: "var(--muted)" }}>Closed</span>}
            </div>
            <div className="meta" style={{ marginTop: 2 }}>
              {[
                p.people_needed ? p.people_needed + " people" : "",
                districts.find((d) => d.id === p.district_id)?.name,
              ]
                .filter(Boolean)
                .join(" \u00b7 ")}
            </div>
          </div>
          {opened && (
            <>
              {p.address_text && (
                <div className="meta" style={{ marginTop: 6 }}>
                  <span style={{ color: "var(--text)" }}>Event address: </span>
                  {p.address_text}
                </div>
              )}
              {p.food_details && (
                <div className="meta" style={{ marginTop: 6 }}>{`Food: ${p.food_details}`}</div>
              )}
              {p.guests ? <div className="meta" style={{ marginTop: 6 }}>{`${p.guests} people to cook for`}</div> : null}
              {/* No money on a customer's post: the amount belongs to the work an owner
                  posts for workers, on the job card. */}
              {p.note && <p className="sub" style={{ margin: "8px 0 0" }}>{`Note: ${p.note}`}</p>}
              <div className="meta" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                {creators[p.id]?.avatar ? (
                  <img className="avatar" style={{ width: 28, height: 28 }} src={creators[p.id].avatar ?? ""} alt="" />
                ) : (
                  <div className="avatar empty-avatar" style={{ width: 28, height: 28, fontSize: 12 }}>
                    {initials(creators[p.id]?.name || p.customer_name || "?")}
                  </div>
                )}
                <span>{creators[p.id]?.name || p.customer_name || "a customer"}</span>
                <span className="tag">{ROLE_LABEL[(creators[p.id]?.role ?? "customer") as Role]}</span>
              </div>
              {/* A taken post keeps the number to itself: only the agent who took it has
                  the customer's number. */}
              {seeContact && (
                <div className="meta" style={{ marginTop: 8 }}>
                  {`Contact: ${postPhone(p)}`}
                </div>
              )}
              {p.locked_by && (
                <p className="ok" style={{ margin: "8px 0 0" }}>
                  {`Already claimed by ${lockNames[p.locked_by] || p.locked_by_name || "an agent"}`}
                </p>
              )}
              {/* The customer can still reach the agent who took his post: the number and
                  the Call stay with that agent, the talk is open to both. */}
              {p.locked_by && p.locked_by !== profile.id && mineByRole(p, profile) && (
                <button
                  className="small"
                  style={{ marginTop: 10 }}
                  onClick={() =>
                    setOpenWith({
                      id: p.locked_by as string,
                      name: lockNames[p.locked_by as string] || p.locked_by_name || "Agent",
                      postId: p.id,
                      otherRole: "owner",
                    })
                  }
                >
                  Message the agent
                </button>
              )}
              {/* Only the man who posted it, and only while he is in the role he
                  posted it from: a customer's post is his own to take away. */}
              {mineByRole(p, profile) && profile.role === "customer" && (
                <button className="ghost" style={{ marginTop: 10 }} onClick={() => setMenu(p)}>
                  Delete this post
                </button>
              )}
              {seeContact && (
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <a className="call" href={"tel:" + postPhone(p)} style={{ flex: 1 }}>
                    {`Call ${postPhone(p)}`}
                  </a>
                  {/* Message is the agent's: it writes to the customer who posted. It goes
                      away once the post is taken, and the customer never has it on his own. */}
                  {profile.role !== "customer" && (
                    <button
                      className="small"
                      style={{ flex: 1 }}
                      onClick={() => setOpenWith({ id: p.customer_id, name: p.customer_name || "Customer", postId: p.id })}
                    >
                      Message
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {/* One tap and the details are in WhatsApp, for the men who will do the work. */}
          <a
            className="ghost small"
            style={{ display: "block", textAlign: "center", marginTop: 10, textDecoration: "none" }}
            href={whatsappShare([
              `heartyhands · ${postNo(p)} ${p.event}`,
              [p.event_date ? prettyDate(p.event_date) : "", p.time_slot ?? ""].filter(Boolean).join(" · "),
              [p.area, districts.find((d) => d.id === p.district_id)?.name].filter(Boolean).join(", "),
              p.address_text ? `Place: ${p.address_text}` : "",
              p.people_needed ? `${p.people_needed} people` : "",
              p.food_details ? `Food: ${p.food_details}` : "",
              "https://arasanalza610-glitch.github.io/Caterconnect/",
            ])}
            target="_blank"
            rel="noreferrer"
          >
            Share on WhatsApp
          </a>
          {/* The event is over: ask the customer for the star he owes the agent. */}
          {mineByRole(p, profile) && p.locked_by && closed && !closedIds.includes(p.id) && (
            <button
              className="small"
              style={{ marginTop: 10 }}
              onClick={async () => {
                const { error } = await supabase.rpc("close_customer_post", { p_post: p.id });
                if (error) return setErr(error.message);
                setClosedIds((prev) => [...prev, p.id]);
              }}
            >
              Close event · work done
            </button>
          )}
          {closedIds.includes(p.id) && mineByRole(p, profile) && p.locked_by && (
            <button className="small" style={{ marginTop: 10 }} onClick={() => setRatePost(p)}>
              Rate this work
            </button>
          )}
          {/* The key and the lock stay on the small card: that is the one thing he does
              with a post. */}
          {/* The key is taken in the chat it arrived in, the same as the agent's work
              key: the card only carries the lock and the two ways to reach him. */}
          {!p.locked_by && profile.role === "owner" && pendingKeys.includes(p.id) && (
            <p className="meta" style={{ margin: "8px 0 0" }}>
              🔑 The customer sent you the key. Accept it in your chat with him.
            </p>
          )}
          {!p.locked_by && profile.role === "owner" && keyed.includes(p.id) && (
            <button
              className="small"
              style={{ marginTop: 10 }}
              disabled={lockBusy === p.id}
              onClick={() => void lockPost(p.id)}
            >
              {lockBusy === p.id ? "Locking\u2026" : "\ud83d\udd12 Lock this post"}
            </button>
          )}
        </div>
        );
      })}
    </div>
  );
}
