import { useEffect, useRef, useState } from "react";
import { useBackHandler } from "./back";
import { supabase } from "./supabase";
import { openBusiness } from "./App";
import type { Business, District, Profile } from "./types";
import { Thread } from "./Messages";

function districtName(districts: District[], id: number | null) {
  return districts.find((d) => d.id === id)?.name ?? "";
}

function CallButton({ phone }: { phone: string | null }) {
  if (!phone) return null;
  return (
    <a className="call" href={"tel:" + phone}>
      Call {phone}
    </a>
  );
}

// The agent's page carries two faces, the way a coin has two sides: the service
// in front, the person who runs it behind. Tap it, or swipe it, and it turns.
function ServiceFlip({
  photos,
  serviceName,
  freePhoto,
  humanPhoto,
  ownerName,
}: {
  photos: string[] | null;
  serviceName: string;
  freePhoto: string | null;
  humanPhoto: string | null;
  ownerName: string;
}) {
  const logo = photos && photos.length > 0 ? photos[0] : null;
  const more = (photos ?? []).slice(1);
  // The front is the photo they chose for themselves, the back is their own
  // real photo, so turning the coin shows the person behind the service.
  const front = freePhoto ?? logo;
  const back = humanPhoto;
  const [flipped, setFlipped] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  const canFlip = !!front && !!back && front !== back;
  const face = (src: string | null, caption: string, sub: string) => (
    <div className="flipface">
      {src ? <img src={src} alt="" /> : <div className="flipface-empty">{caption.slice(0, 2).toUpperCase()}</div>}
      <div className="flipcap">
        <b>{caption}</b>
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );

  return (
    <div className="svc">
      <div
        className={"flip" + (flipped ? " flipped" : "") + (canFlip ? " canflip" : "")}
        onClick={() => canFlip && setFlipped((v) => !v)}
        onPointerDown={(e) => {
          start.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const s0 = start.current;
          start.current = null;
          if (!s0 || !canFlip) return;
          const dx = e.clientX - s0.x;
          const dy = e.clientY - s0.y;
          if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) setFlipped(dx < 0 ? true : false);
        }}
      >
        <div className="flipinner">
          {face(front, serviceName, "")}
          {face(back, ownerName || "Agent", "Agent")}
        </div>
      </div>
      {more.length > 0 && (
        <div className="svcthumbs">
          {more.map((src) => (
            <img key={src} src={src} alt="" />
          ))}
        </div>
      )}
    </div>
  );
}

export function BusinessDetail({ id, onBack, districts, profile }: { id: string; onBack: () => void; districts: District[]; profile: Profile }) {
  const [state, setState] = useState<"loading" | "missing" | "closed" | "pending" | "rejected" | "open">("loading");
  const [b, setB] = useState<Business | null>(null);
  const [msgOpen, setMsgOpen] = useState(false);
  const [freePhoto, setFreePhoto] = useState<string | null>(null);
  const [humanPhoto, setHumanPhoto] = useState<string | null>(null);
  const [ownerName, setOwnerName] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.from("businesses").select("*").eq("id", id).maybeSingle();
      if (!alive) return;
      const row = (data as Business) ?? null;
      setB(row);
      if (!row) {
        const { data: st } = await supabase.rpc("business_state", { business_id: id });
        if (!alive) return;
        if (st === "pending") return setState("pending");
        if (st === "rejected") return setState("rejected");
        return setState("missing");
      }
      // Who runs the service: their own picture, never just initials.
      if (row.owner_id) {
        const { data: owner } = await supabase
          .from("profiles")
          .select("owner_photo_url,avatar_url,photo_ok,full_name")
          .eq("id", row.owner_id)
          .maybeSingle();
        const o = owner as { owner_photo_url?: string | null; avatar_url?: string | null; photo_ok?: boolean; full_name?: string | null } | null;
        if (!alive) return;
        setFreePhoto(o?.owner_photo_url ?? null);
        setHumanPhoto(o?.avatar_url ?? null);
        setOwnerName(o?.full_name ?? "");
      }
      if (row.status === "pending") return setState("pending");
      if (row.status === "rejected") return setState("rejected");
      if (!row.active) return setState("closed");
      setState("open");
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  useBackHandler("Back to search", onBack);

  // Opening someone's listing is a visit they hear about.
  useEffect(() => {
    if (!b || !b.owner_id || b.owner_id === profile.id) return;
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    void (async () => {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", b.owner_id)
        .eq("actor_id", profile.id)
        .eq("kind", "visit")
        .gte("created_at", dayStart.toISOString());
      if ((count ?? 0) > 0) return;
      await supabase.from("notifications").insert({
        user_id: b.owner_id,
        actor_id: profile.id,
        kind: "visit",
        business_id: b.id,
        title: (profile.full_name || "Someone") + " viewed your listing",
        body: b.name,
      });
    })();
  }, [b, profile.id, profile.full_name]);

  return (
    <div>

      {state === "loading" && <></>}
      {state === "pending" && (
        <div className="card">
          <h2>Waiting for approval</h2>
          <></>
        </div>
      )}
      {state === "rejected" && (
        <div className="card">
          <h2>This listing is not available</h2>
          <></>
        </div>
      )}
      {(state === "missing" || state === "closed") && (
        <div className="card">
          <h2>This business is not available</h2>
          <p className="sub" style={{ margin: 0 }}>
            {state === "closed"
              ? "Help Center has paused this listing. It is not taking customers right now."
              : "This listing has been removed. Try searching your district again."}
          </p>
        </div>
      )}
      {state === "open" && b && (
        <div className="item">
          <ServiceFlip photos={b.photos} serviceName={b.name} freePhoto={freePhoto} humanPhoto={humanPhoto} ownerName={ownerName} />
          {b.is_platform && <span className="tag platform">heartyhands team</span>}
          <h3>{b.name}</h3>
          <div className="meta">{[b.area, districtName(districts, b.district_id)].filter(Boolean).join(", ")}</div>
          {b.description && <p style={{ margin: "8px 0 0", fontSize: 14 }}>{b.description}</p>}
          <div>
            {b.service_types?.map((t) => (
              <span className="tag" key={t}>{t}</span>
            ))}
          </div>
          {b.is_platform && (
            <></>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            <CallButton phone={b.phone} />
            {!b.is_platform && (
              <button className="ghost" style={{ marginTop: 10 }} onClick={() => setMsgOpen(!msgOpen)}>
                {msgOpen ? "Close message" : "Message"}
              </button>
            )}
          </div>
          {msgOpen && !b.is_platform && (
            <Thread profile={profile} other={b.owner_id} otherName={b.name} otherRole="owner" onClose={() => setMsgOpen(false)} />
          )}
        </div>
      )}
    </div>
  );
}

export function SearchScreen({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [rows, setRows] = useState<Business[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const search = async () => {
    setLoading(true);
    setErr("");
    let q = supabase
      .from("businesses")
      .select("*")
      .eq("active", true)
      .eq("status", "approved")
      .order("created_at", { ascending: false });
    if (districtId) q = q.eq("district_id", Number(districtId));
    if (area.trim()) q = q.ilike("area", `%${area.trim()}%`);
    const { data, error } = await q.limit(50);
    setLoading(false);
    if (error) return setErr(error.message);
    const list = (data as Business[]) ?? [];
    list.sort((a, b) => (a.is_platform === b.is_platform ? 0 : a.is_platform ? -1 : 1));
    setRows(list);
  };

  useEffect(() => {
    void search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <div className="card">
        <h2>Find a caterer near you</h2>
        <div className="row">
          <div>
            <label>District</label>
            <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
              <option value="">All districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Area</label>
            <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
          </div>
        </div>
        {err && <p className="err">{err}</p>}
        <button disabled={loading} onClick={() => void search()}>{loading ? "Searching…" : "Search"}</button>
      </div>

      {rows.length === 0 && !loading && (
        <p className="empty">No caterers listed here yet.</p>
      )}

      <div className="list">
        {rows.map((b) => (
          <div className="item" key={b.id}>
            {b.photos && b.photos.length > 0 && <div className="svcthumbs">{b.photos.slice(0, 3).map((src) => <img key={src} src={src} alt="" />)}</div>}
            {b.is_platform && <span className="tag platform">heartyhands team</span>}
            <h3>{b.name}</h3>
            <div className="meta">{[b.area, districtName(districts, b.district_id)].filter(Boolean).join(", ")}</div>
            {b.description && <p style={{ margin: "8px 0 0", fontSize: 14 }}>{b.description}</p>}
            <div>
              {b.service_types?.map((s) => (
                <span className="tag" key={s}>{s}</span>
              ))}
            </div>
            <CallButton phone={b.phone} />
            <button className="link" style={{ marginLeft: 14 }} onClick={() => openBusiness(b.id)}>
              Open
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CustomerDetails({ profile, onProfileChange }: { profile: Profile; onProfileChange: () => Promise<void> }) {
  const [name, setName] = useState(profile.full_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  const save = async () => {
    setErr("");
    setSaved("");
    if (!name.trim()) return setErr("Put your name");
    if (!phone.trim()) return setErr("Put your phone number");
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: name.trim(), phone: phone.trim() })
      .eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved("Saved.");
    await onProfileChange();
  };

  return (
    <div className="card">
      <h2>My details</h2>
      <></>
      <label>Name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
      <label>Phone</label>
      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}
      <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
    </div>
  );
}
