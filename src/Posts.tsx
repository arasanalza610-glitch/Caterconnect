import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { Thread } from "./Messages";
import type { District, Profile } from "./types";

// A customer's post: an event, the people needed, the rate and the total, with the
// customer's own profile on it, up for as many days as they choose.
type Post = {
  id: string;
  customer_id: string;
  event: string;
  district_id: number | null;
  area: string | null;
  people_needed: number | null;
  rate_per_person: number | null;
  total_amount: number | null;
  food_details: string | null;
  guests: number | null;
  days_up: number;
  note: string | null;
  expires_at: string;
  profiles: { full_name: string | null; area: string | null; phone: string | null } | null;
};

const money = (n: number | null) => (n === null || n === undefined ? "" : "₹" + Number(n).toLocaleString("en-IN"));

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
  const [openWith, setOpenWith] = useState<{ id: string; name: string } | null>(null);
  const [sent, setSent] = useState(false);
  // A customer post is for the agents: only an agent reads the list.
  const canRead = profile.role === "owner";

  const [event, setEvent] = useState("");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [people, setPeople] = useState("");
  const [rate, setRate] = useState("");
  const [food, setFood] = useState("");
  const [guests, setGuests] = useState("");
  const [note, setNote] = useState("");
  const [days, setDays] = useState("");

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
    const { data, error } = await supabase
      .from("customer_posts")
      .select("*, profiles(full_name, area, phone)")
      .gt("expires_at", new Date().toISOString())
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) setErr(error.message);
    setPosts((data as unknown as Post[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  // The total is never typed: it follows the two numbers above it.
  const peopleNum = Number(people);
  const rateNum = Number(rate);
  const totalNum =
    people.trim() && rate.trim() && peopleNum > 0 && rateNum > 0 ? peopleNum * rateNum : null;

  const daysNum = Number(days);
  const ready = event.trim() && districtId && area.trim() && days !== "" && daysNum >= 1 && daysNum <= 30;

  const publish = async () => {
    setErr("");
    if (!ready) return setErr("Fill the event, district and area, and set how many days it stays up.");
    setBusy(true);
    const expires = new Date(Date.now() + daysNum * 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabase.from("customer_posts").insert({
      customer_id: profile.id,
      event: event.trim(),
      district_id: Number(districtId),
      area: area.trim(),
      people_needed: people.trim() ? Number(people) : null,
      rate_per_person: rate.trim() ? Number(rate) : null,
      total_amount: totalNum,
      food_details: food.trim() || null,
      guests: guests.trim() ? Number(guests) : null,
      days_up: daysNum,
      note: note.trim() || null,
      expires_at: expires,
    });
    setBusy(false);
    if (error) return setErr(error.message);
    setWriting(false);
    setEvent("");
    setPeople("");
    setRate("");
    setFood("");
    setGuests("");
    setNote("");
    setDays("");
    setSent(true);
    await load();
  };

  if (openWith) {
    return <Thread profile={profile} other={openWith.id} otherName={openWith.name} onClose={() => setOpenWith(null)} />;
  }

  if (writing) {
    return (
      <div>
        <div className="card">
          <h2>Write a post</h2>
          <></>
          <label>Event</label>
          <input value={event} onChange={(e) => setEvent(e.target.value)} placeholder="Wedding function" />
          <label>District</label>
          <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
            <option value="">Choose district</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <label>Area</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area or town" />
          <div className="row">
            <div>
              <label>People needed</label>
              <input value={people} onChange={(e) => setPeople(e.target.value)} placeholder="10" inputMode="numeric" />
            </div>
            <div>
              <label>Rate per person</label>
              <input value={rate} onChange={(e) => setRate(e.target.value)} placeholder="800" inputMode="numeric" />
            </div>
          </div>
          <label>Total amount</label>
          <input
            value={totalNum === null ? "" : money(totalNum)}
            readOnly
            placeholder="Fills itself"
            style={{ opacity: 0.9 }}
          />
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
          <label>Your line to them</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="If you do this service, contact me" />
          <label>Stay up for (days)</label>
          <input value={days} onChange={(e) => setDays(e.target.value)} placeholder="7" inputMode="numeric" />
          <></>
          {err && <p className="err">{err}</p>}
          <button disabled={busy || !ready} onClick={() => void publish()}>
            {busy ? "Publishing…" : ready ? "Publish post" : "Set the days to publish"}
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

  return (
    <div>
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

      {canRead && shown.map((p) => (
        <div className="card" key={p.id}>
          <h2 style={{ marginBottom: 2 }}>{p.event}</h2>
          <div className="meta">
            {[p.area, districts.find((d) => d.id === p.district_id)?.name].filter(Boolean).join(" · ")}
          </div>
          <div className="meta" style={{ marginTop: 6 }}>
            {[
              p.people_needed ? p.people_needed + " people" : "",
              p.rate_per_person ? money(p.rate_per_person) + " per person" : "",
              p.total_amount ? "Total " + money(p.total_amount) : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          {p.food_details && (
            <div className="meta" style={{ marginTop: 6 }}>{`Food: ${p.food_details}`}</div>
          )}
          {p.guests ? <div className="meta" style={{ marginTop: 6 }}>{`${p.guests} people to cook for`}</div> : null}
          {p.note && <p className="sub" style={{ margin: "8px 0 0" }}>{p.note}</p>}
          <div className="meta" style={{ marginTop: 8 }}>
            Posted by {p.profiles?.full_name || "a customer"}
            {p.profiles?.area ? " · " + p.profiles.area : ""} · up for {p.days_up} day{p.days_up > 1 ? "s" : ""}
          </div>
          {p.customer_id !== profile.id && (
            <button
              className="small"
              style={{ marginTop: 10 }}
              onClick={() => setOpenWith({ id: p.customer_id, name: p.profiles?.full_name || "Customer" })}
            >
              Message
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
