import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { Thread } from "./Messages";
import { initials, istToday, prettyDate, ROLE_LABEL, type District, type Profile, type Role } from "./types";
import { currentSpot, type Spot } from "./Locate";

// A customer's post: an event, the people needed, the food and the guest count,
// with the customer's own profile on it, up for as many days as they choose.
// A customer never sets or sees a rate or a total: only an agent or an incharge
// prices the work.
type Post = {
  id: string;
  customer_id: string;
  event: string;
  event_date: string | null;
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

export function PostsScreen({
  profile,
  districts,
  startWriting,
  onStartDone,
  embedded,
  onlyDistricts,
}: {
  profile: Profile;
  districts: District[];
  startWriting?: boolean;
  onStartDone?: () => void;
  embedded?: boolean;
  onlyDistricts?: number[];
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
  const [lockNames, setLockNames] = useState<Record<string, string>>({});
  // Who wrote each work: name, photo and the role he wrote it in. It comes through
  // a function because one role cannot read another role's profile row.
  const [creators, setCreators] = useState<Record<string, { name: string; avatar: string | null; role: string }>>({});
  const [lockBusy, setLockBusy] = useState("");
  // His own post: the three dots open Edit and Delete.
  const [menu, setMenu] = useState<Post | null>(null);
  const [askDelete, setAskDelete] = useState<Post | null>(null);
  const [editing, setEditing] = useState("");
  // A customer post is for the agents, and a customer keeps his own posts on his Work
  // page: an agent reads every post, a customer reads only his.
  const mine = profile.role === "customer";
  const canRead = profile.role === "owner" || mine;

  const [event, setEvent] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [people, setPeople] = useState("");
  const [food, setFood] = useState("");
  const [guests, setGuests] = useState("");
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [days, setDays] = useState("");

  // The place the phone gave, once the person says it is right. `pending` is the
  // address still waiting for that yes.
  const [spot, setSpot] = useState<Spot | null>(null);
  const [pending, setPending] = useState<Spot | null>(null);
  const [locating, setLocating] = useState(false);
  const [locErr, setLocErr] = useState<"" | "off" | "denied" | "timeout" | "unknown" | "noaddress">("");
  const [manual, setManual] = useState("");
  const [door, setDoor] = useState("");
  const [landmark, setLandmark] = useState("");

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
    const base = supabase.from("customer_posts_visible").select("*");
    // Work whose day is over leaves every list, the customer's own included: the
    // post is not deleted, it simply stops being offered.
    await supabase.rpc("close_past_posts");
    const { data, error } = await (mine
      ? base.eq("customer_id", profile.id).gte("event_date", istToday())
      : base
          .gt("expires_at", new Date().toISOString())
          .eq("status", "open")
          // Work whose day is over is done, whatever its expiry says.
          .gte("event_date", istToday())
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
      const { data: k } = await supabase.from("agent_keys").select("post_id").eq("agent_id", profile.id);
      setKeyed(((k as { post_id: string | null }[]) ?? []).map((r) => r.post_id).filter((x): x is string => !!x));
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

  const locate = async () => {
    setLocating(true);
    setLocErr("");
    setPending(null);
    const out = await currentSpot();
    setLocating(false);
    if (!out.ok) return setLocErr(out.reason);
    // A point with no name is still a point: keep it, and let them type the
    // street themselves.
    if (!out.spot.text) setLocErr("noaddress");
    setPending(out.spot);
  };

  const keepSpot = () => {
    if (!pending) return;
    setSpot(pending);
    setPending(null);
    setLocErr("");
    setManual("");
  };

  // Edit puts his own post back into the form; Delete asks once, then takes it away.
  const openEdit = (post: Post) => {
    setEditing(post.id);
    setEvent(post.event);
    setEventDate(post.event_date ?? "");
    setDistrictId(post.district_id ? String(post.district_id) : "");
    setArea(post.area ?? "");
    setPeople(post.people_needed ? String(post.people_needed) : "");
    setFood(post.food_details ?? "");
    setGuests(post.guests ? String(post.guests) : "");
    setNote(post.note ?? "");
    setPhone(post.contact_phone ?? profile.phone ?? "");
    setDays(String(post.days_up));
    setSpot(post.lat != null && post.lng != null && post.address_text ? { lat: Number(post.lat), lng: Number(post.lng), text: post.address_text } : null);
    setManual(post.address_text && post.lat == null ? post.address_text : "");
    setDoor(post.address_door ?? "");
    setLandmark(post.address_landmark ?? "");
    setPending(null);
    setLocErr("");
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
    const { error } = await supabase.from("customer_posts").delete().eq("id", post.id).eq("customer_id", profile.id);
    if (error) return setErr(error.message);
    await load();
  };

  const lockPost = async (postId: string) => {
    setLockBusy(postId);
    setErr("");
    const { data, error } = await supabase.rpc("lock_post", { p_post: postId });
    setLockBusy("");
    if (error) return setErr(error.message);
    const out = String(data ?? "");
    if (out === "no-key") return setErr("You need this customer's key before you can take the post.");
    if (out === "taken") return setErr("Another agent has already taken this post.");
    await load();
  };

  useEffect(() => {
    void load();
  }, []);

  const daysNum = Number(days);
  const phoneOk = phone.replace(/\D/g, "").length >= 10;
  const ready =
    event.trim() &&
    eventDate !== "" &&
    districtId &&
    area.trim() &&
    phoneOk &&
    days !== "" &&
    daysNum >= 1 &&
    daysNum <= 30;

  const publish = async () => {
    setErr("");
    if (!ready) {
      if (!phoneOk) return setErr("Give a contact number the agents can call.");
      return setErr("Fill the event, district and area, and set how many days it stays up.");
    }
    setBusy(true);
    const expires = new Date(Date.now() + daysNum * 24 * 60 * 60 * 1000).toISOString();
    const row = {
      event: event.trim(),
      event_date: eventDate,
      district_id: Number(districtId),
      area: area.trim(),
      people_needed: people.trim() ? Number(people) : null,
      food_details: food.trim() || null,
      guests: guests.trim() ? Number(guests) : null,
      days_up: daysNum,
      note: note.trim() || null,
      contact_phone: phone.trim(),
      address_text: spot ? spot.text : manual.trim() || null,
      address_door: door.trim() || null,
      address_landmark: landmark.trim() || null,
      lat: spot ? spot.lat : null,
      lng: spot ? spot.lng : null,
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
    setNote("");
    setDays("");
    setPhone(profile.phone ?? "");
    setSpot(null);
    setPending(null);
    setManual("");
    setDoor("");
    setLandmark("");
    setLocErr("");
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
          <label>District</label>
          <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
            <option value="">Choose district</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <label>Area</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area or town" />

          <div style={{ borderTop: "1px solid var(--line)", marginTop: 14, paddingTop: 12 }}>
            <label>Event address</label>
            {!spot && !pending && (
              <p className="sub" style={{ margin: "0 0 8px" }}>
                Where the catering happens. Put the phone's own place on it, so the caterer finds the door.
              </p>
            )}

            {spot && (
              <div className="card" style={{ background: "var(--card)", padding: 12, marginBottom: 8 }}>
                <div style={{ fontWeight: 700 }}>{spot.text || "The place your phone gave"}</div>
                <div className="meta" style={{ marginTop: 2 }}>
                  {spot.lat.toFixed(5)}, {spot.lng.toFixed(5)}
                </div>
                <button type="button" className="link tiny" style={{ width: "auto", margin: "6px 0 0" }} onClick={() => void locate()}>
                  Set location again
                </button>
              </div>
            )}

            {pending && (
              <div className="card" style={{ background: "var(--card)", padding: 12, marginBottom: 8 }}>
                <div style={{ fontWeight: 700 }}>Is this the right place?</div>
                <div style={{ marginTop: 6 }}>{pending.text || "The map could not name this place."}</div>
                <div className="meta" style={{ marginTop: 2 }}>
                  {pending.lat.toFixed(5)}, {pending.lng.toFixed(5)}
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <button type="button" className="ghost" disabled={locating} onClick={() => void locate()}>
                    Try again
                  </button>
                  <button type="button" disabled={locating} onClick={keepSpot}>
                    Yes, this is it
                  </button>
                </div>
              </div>
            )}

            {!spot && !pending && (
              <button type="button" disabled={locating} onClick={() => void locate()}>
                {locating ? "Finding your place…" : "Use my current location"}
              </button>
            )}

            {locErr && (
              <p className="sub" style={{ margin: "8px 0 0", color: "#fca5a5" }}>
                {locErr === "denied"
                  ? "Location is not allowed for this app. Turn it on for the browser, or type the address below."
                  : locErr === "off"
                    ? "This phone has no location. Type the address below."
                    : locErr === "timeout"
                      ? "The phone took too long to find the place. Try again, or type the address below."
                      : locErr === "noaddress"
                        ? "The map could not name this place. Type the street below, or try again."
                        : "The place could not be read. Try again, or type the address below."}
              </p>
            )}

            {!spot && (
              <div style={{ marginTop: 10 }}>
                <label>Full address</label>
                <textarea
                  value={manual}
                  onChange={(e) => setManual(e.target.value)}
                  placeholder="Door number, street, area"
                />
              </div>
            )}

            <div className="row" style={{ marginTop: 10 }}>
              <div>
                <label>Door number</label>
                <input value={door} onChange={(e) => setDoor(e.target.value)} placeholder="12/3" />
              </div>
              <div>
                <label>Landmark</label>
                <input value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Near the temple" />
              </div>
            </div>
          </div>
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
          <label>Your line to them</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="If you do this service, contact me" />
          <label>Stay up for (days)</label>
          <input value={days} onChange={(e) => setDays(e.target.value)} placeholder="7" inputMode="numeric" />
          <></>
          {err && <p className="err">{err}</p>}
          <button disabled={busy || !ready} onClick={() => void publish()}>
            {busy ? "Saving…" : editing ? (ready ? "Save changes" : "Set the days to publish") : ready ? "Publish post" : "Set the days to publish"}
          </button>
          <button className="ghost" onClick={() => setWriting(false)}>Cancel</button>
        </div>
      </div>
    );
  }

  // Only the districts this person picked.
  const shown = onlyDistricts && onlyDistricts.length > 0
    ? posts.filter((p) => p.district_id != null && onlyDistricts.includes(p.district_id))
    : posts;
  // An agent's own taken work, together in one place: what he has to deliver, when,
  // and the number he took it for.
  const today = istToday();
  const taken =
    profile.role === "owner"
      ? shown.filter((p) => p.locked_by === profile.id && (!p.event_date || p.event_date >= today))
      : [];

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
      {!embedded && (
        <div className="card">
          <h2>Posts</h2>
          <></>
          <button onClick={() => setWriting(true)}>Write a post</button>
        </div>
      )}

      {err && <p className="err">{err}</p>}
      {sent && !canRead && <p className="ok">Post sent to the agents.</p>}
      {canRead && loading && <></>}
      {canRead && !loading && shown.length === 0 && <p className="empty">No post is up right now.</p>}

      {canRead && taken.length > 0 && (
        <div className="card">
          <h2>Work you have taken</h2>
          {taken.map((p) => (
            <div key={p.id} style={{ marginTop: 8 }}>
              <b>{p.event}</b>
              <div className="meta">
                {[
                  p.event_date ? prettyDate(p.event_date) : "",
                  p.area,
                  // On his own post the number is his own: there is nobody to call.
                  p.customer_id === profile.id ? "" : `Call ${postPhone(p)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
          ))}
        </div>
      )}

      {canRead && shown.map((p) => {
        // The agent role is the one that works a post, so on the same account the
        // man can be the customer who posted and the agent who works it. His own
        // post keeps its Contact and Message for the agent view, and once a post is
        // taken only the agent holding its key keeps them.
        const asAgent = profile.role === "owner";
        const holds = p.locked_by === profile.id;
        const seeContact = (!p.locked_by || holds) && (p.customer_id !== profile.id || asAgent);
        return (
        <div className="card" key={p.id}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <h2 style={{ marginBottom: 2, flex: 1 }}>
              <LockIcon shut={!!p.locked_by} />{" "}
              {p.event}
            </h2>
            {p.customer_id === profile.id && (
              <button className="link tiny" style={{ width: "auto", margin: 0 }} onClick={() => setMenu(p)}>
                ⋯
              </button>
            )}
          </div>
          <div className="meta">
            {[p.area, districts.find((d) => d.id === p.district_id)?.name].filter(Boolean).join(" · ")}
          </div>
          {p.address_text && (
            <div className="meta" style={{ marginTop: 2 }}>
              <span style={{ color: "var(--text)" }}>Event address: </span>
              {[p.address_door, p.address_text, p.address_landmark].filter(Boolean).join(", ")}
            </div>
          )}
          {p.event_date && (
            <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15, marginTop: 4 }}>
              {prettyDate(p.event_date)}
            </div>
          )}
          <div className="meta" style={{ marginTop: 6 }}>
            {[p.people_needed ? p.people_needed + " people" : ""].filter(Boolean).join(" · ")}
          </div>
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
          <div className="meta" style={{ marginTop: 4 }}>
            {`Posted by ${creators[p.id]?.name || p.customer_name || "a customer"} · up for ${p.days_up} day${p.days_up > 1 ? "s" : ""}`}
          </div>
          {/* The number always shows, on his own post too: an old post that was written
              before the field existed falls back to the number on his profile. */}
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
          {p.locked_by && p.locked_by !== profile.id && p.customer_id === profile.id && (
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
          {/* The agent role sees the lock on every post he holds a key for, his own post
              included: on one account the same person can be the customer and the agent. */}
          {/* The key itself is handed over in the chat, next to the message box, by the
              customer. The card carries the lock that follows it: once the agent holds
              the key he can shut the post, and shutting it hides the number and the
              messages. "I'll come" belongs to the work an owner posts for workers. */}
          {!p.locked_by && profile.role === "owner" && keyed.includes(p.id) && (
            <button
              className="small"
              style={{ marginTop: 10 }}
              disabled={lockBusy === p.id}
              onClick={() => void lockPost(p.id)}
            >
              {lockBusy === p.id ? "Locking…" : "🔒 Lock this post"}
            </button>
          )}
          {/* A taken post belongs to the agent who holds its key: he keeps the number and
              the Call. Everyone else gets neither once it is taken. */}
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
        </div>
        );
      })}
    </div>
  );
}
