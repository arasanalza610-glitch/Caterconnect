import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { SERVICE_TYPES, initials, starText, uploadPhoto } from "./types";
import { inDistricts, viewDistricts } from "./Districts";
import type { Business, District, InchargeCard, Profile } from "./types";
import { Thread } from "./Messages";
import { GroupChat, type GroupRow } from "./GroupChat";
import { CoinPhoto } from "./CoinPhoto";
import { useContactOk } from "./contact";


// The Team search box: a name typed in filters the list to the people whose name
// carries it. An empty box changes nothing.
const named = <T,>(list: T[], search: string, name: (x: T) => string) => {
  const q = search.trim().toLowerCase();
  if (!q) return list;
  return list.filter((x) => (name(x) || "").toLowerCase().includes(q));
};

export function InchargesBrowse({ profile, districts, search = "" }: { profile: Profile; districts: District[]; search?: string }) {
  const [rows, setRows] = useState<InchargeCard[]>([]);
  const [open, setOpen] = useState<InchargeCard | null>(null);
  const [showing, setShowing] = useState<InchargeCard | null>(null);
  // An incharge's own group opens from their profile, the way a person's chat does.
  const [inGroup, setInGroup] = useState<GroupRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase.rpc("incharge_list", { p_district: null });
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    setRows(inDistricts((data as InchargeCard[]) ?? [], viewDistricts(profile), (i) => i.district_id));
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  return (
    <div>
      <div className="card">
        <h2>Incharges in your district</h2>
        <></>
        {err && <p className="err">{err}</p>}
        <button className="ghost" disabled={loading} onClick={() => void load()}>{loading ? "Loading…" : "Refresh list"}</button>
      </div>

      {!loading && rows.length === 0 && <p className="empty">No incharge in this district yet.</p>}

      <div className="list">
        {named(rows, search, (i) => i.full_name || "").map((i) => (
          <div className="item" key={i.id}>
            <button className="person-row" onClick={() => setShowing(i)} aria-label={"Open " + (i.full_name || "Incharge")}>
              {i.avatar_url ? (
                <img className="avatar" src={i.avatar_url} alt="" />
              ) : (
                <div className="avatar empty-avatar">{initials(i.full_name)}</div>
              )}
              <div className="person-main">
                <b>{i.full_name || "Incharge"}</b>
                <div className="meta">
                  {[i.area, districts.find((d) => d.id === i.district_id)?.name].filter(Boolean).join(" · ")}
                </div>
                <div className="stars">{starText(i.stars)}</div>
              </div>
              <span className="chev" aria-hidden="true">›</span>
            </button>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="ghost" onClick={() => setOpen(open?.id === i.id ? null : i)}>
                {open?.id === i.id ? "Close message" : "Message"}
              </button>
              {i.phone ? (
                <a className="call" href={"tel:" + i.phone} style={{ flex: 1 }}>Call {i.phone}</a>
              ) : (
                <button className="ghost" disabled>No number</button>
              )}
            </div>
            {open?.id === i.id && (
              <Thread profile={profile} other={i.id} otherName={i.full_name || "Incharge"} otherRole="incharge" onClose={() => setOpen(null)} />
            )}
          </div>
        ))}
      </div>

      {inGroup && (
        <div className="sheet" onClick={() => setInGroup(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: 16 }}>
            <GroupChat group={inGroup} me={profile.id} onBack={() => setInGroup(null)} />
          </div>
        </div>
      )}

      {showing && (
        <div className="sheet" onClick={() => setShowing(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <CoinPhoto free={showing.owner_photo_url ?? showing.avatar_url} human={showing.avatar_url} size={72} />
              <div style={{ minWidth: 0 }}>
                <h2 style={{ margin: 0 }}>{showing.full_name || "Incharge"}</h2>
                <div className="meta">Incharge</div>
              </div>
              <button className="ghost small sheet-x" onClick={() => setShowing(null)} aria-label="Close">Close</button>
            </div>
            <div style={{ marginTop: 12 }}>
              <div className="meta">
                {[showing.area, districts.find((d) => d.id === showing.district_id)?.name].filter(Boolean).join(" · ") || "No area yet"}
              </div>
              {showing.phone && <div className="meta">Phone {showing.phone}</div>}
              <div className="stars">{starText(showing.stars)}</div>
            </div>
            {showing.owner_photo_url && (
              <div className="thumbs" style={{ marginTop: 10 }}>
                <div className="thumb">
                  <img src={showing.owner_photo_url} alt="" />
                </div>
              </div>
            )}
            <div className="row" style={{ marginTop: 14 }}>
              <button
                className="ghost"
                onClick={() => {
                  setOpen(showing);
                  setShowing(null);
                }}
              >
                Message
              </button>
              <button
                className="ghost"
                onClick={() => {
                  const who = showing;
                  setShowing(null);
                  void (async () => {
                    const { data } = await supabase.rpc("ensure_crew_group", { p_user: who.id });
                    if (typeof data !== "string") return;
                    await supabase.rpc("group_join", { p_group: data });
                    const { data: gs } = await supabase.rpc("my_groups");
                    const g = ((gs as GroupRow[]) ?? []).find((x) => x.id === data);
                    if (g) setInGroup(g);
                  })();
                }}
              >
                Group
              </button>
              {showing.phone ? (
                <a className="call" href={"tel:" + showing.phone} style={{ flex: 1 }}>Call {showing.phone}</a>
              ) : (
                <button className="ghost" disabled>No number</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Every contractor on the platform, approved and open, with their page behind a tap.
export function ContractorsList({
  profile,
  districts,
  search = "",
  onMessage,
}: {
  profile: Profile;
  districts: District[];
  search?: string;
  // The chat is its own screen: this opens Messages on that person.
  onMessage?: (id: string, name: string) => void;
}) {
  const [rows, setRows] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  // A plan or the free first order decides whether he can reach an incharge yet.
  const contactOk = useContactOk();

  const load = async () => {
    setLoading(true);
    setErr("");
    const q = supabase
      .from("businesses")
      .select("*")
      .eq("active", true)
      .eq("status", "approved")
      .order("created_at", { ascending: false });
    const { data, error } = await q.limit(100);
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    const list = inDistricts((data as Business[]) ?? [], viewDistricts(profile), (b) => b.district_id);
    list.sort((a, b) => (a.is_platform === b.is_platform ? 0 : a.is_platform ? -1 : 1));
    setRows(list);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  return (
    <div>
      <div className="card">
        <h2>Agents</h2>
        <></>
        {err && <p className="err">{err}</p>}
        <button className="ghost" disabled={loading} onClick={() => void load()}>{loading ? "Loading…" : "Refresh list"}</button>
      </div>


      <div className="list">
        {named(rows, search, (b) => b.name || "").map((b) => (
          // The same compact row the workers and the incharges get: the name, the
          // place, and the two things he came to do, Call and Message.
          <div className="item" key={b.id}>
            {b.photos && b.photos.length > 0 && (
              <img className="thumb" src={b.photos[0]} alt="" />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.name}</b>
                {b.is_platform && <span className="tag platform">heartyhands team</span>}
              </div>
              <div className="meta">
                {[b.area, districts.find((d) => d.id === b.district_id)?.name].filter(Boolean).join(" · ")}
              </div>
            </div>
            {contactOk && (
              <div className="row" style={{ width: "auto", margin: 0 }}>
                {b.phone ? (
                  <a className="call small" href={"tel:" + b.phone} style={{ width: "auto" }}>
                    Call
                  </a>
                ) : null}
                <button
                  className="small"
                  style={{ width: "auto" }}
                  onClick={() => onMessage?.(b.owner_id, b.name)}
                >
                  Message
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function MyBusiness({
  profile,
  districts,
  business,
  isAdmin,
  onBusinessChange,
}: {
  profile: Profile;
  districts: District[];
  business: Business | null;
  isAdmin: boolean;
  onBusinessChange: (b: Business | null) => void;
}) {
  const preview = false;
  const [row, setRow] = useState<Business | null>(business);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [area, setArea] = useState("");
  const [phone, setPhone] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      let b = business;
      if (isAdmin) {
        const { data } = await supabase.from("businesses").select("*").eq("is_platform", true).maybeSingle();
        b = (data as Business) ?? null;
      }
      if (!alive) return;
      setRow(b);
      if (b) {
        setName(b.name);
        setDescription(b.description ?? "");
        setDistrictId(b.district_id ? String(b.district_id) : "");
        setArea(b.area ?? "");
        setPhone(b.phone ?? "");
        setTypes(b.service_types ?? []);
        setPhotos(b.photos ?? []);
      }
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [business, isAdmin]);

  const toggleType = (t: string) => setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const addPhoto = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErr("");
    try {
      const next: string[] = [];
      for (const f of Array.from(files).slice(0, 4 - photos.length)) {
        next.push(await uploadPhoto(f, profile.id));
      }
      setPhotos([...photos, ...next].slice(0, 4));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setUploading(false);
  };

  const save = async () => {
    setErr("");
    setSaved("");
    if (!row) return;
    if (!name.trim()) return setErr("Your business needs a name");
    if (!districtId) return setErr("Pick your district");
    if (!area.trim()) return setErr("Type your area");
    setBusy(true);
    const { data, error } = await supabase
      .from("businesses")
      .update({
        name: name.trim(),
        description: description.trim() || null,
        district_id: Number(districtId),
        area: area.trim(),
        phone: phone.trim() || null,
        service_types: types,
        photos,
      })
      .eq("id", row.id)
      .select()
      .maybeSingle();
    setBusy(false);
    if (error) return setErr(error.message);
    const next = (data as Business) ?? row;
    setRow(next);
    if (!isAdmin) onBusinessChange(next);
    // The contractor's own photo is the listing photo, so the corner circle shows it too.
    if (!isAdmin && photos[0] && photos[0] !== profile.avatar_url) {
      await supabase.from("profiles").update({ avatar_url: photos[0] }).eq("id", profile.id);
    }
    setSaved("Saved.");
  };

  const setActive = async (active: boolean) => {
    if (!row) return;
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.from("businesses").update({ active }).eq("id", row.id).select().maybeSingle();
    setBusy(false);
    if (error) return setErr(error.message);
    const next = (data as Business) ?? { ...row, active };
    setRow(next);
    if (!isAdmin) onBusinessChange(next);
    setSaved(active ? "Listing is open again. Customers can find you." : "Listing paused. It is hidden from search but nothing is lost.");
  };

  if (!loaded) return <></>;

  if (!row) {
    return (
      <div className="card">
        <h2>No business yet</h2>
        <p className="sub" style={{ margin: 0 }}>
          {isAdmin ? "The platform listing is missing." : "Send your shop details for approval from the sign up screen."}
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>{isAdmin ? "Platform listing" : "My catering business"}</h2>
      <p className="sub" style={{ marginBottom: 8 }}>
        {isAdmin
          ? "This is the site's own listing. Customers see it at the top of the contractors list and call this number."
          : "Customers in your district and area find you here."}
      </p>
      <label>Business name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Business name" />
      <label>Bio</label>
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Family catering since 2010, wedding feasts, veg and non-veg" />
      <div className="row">
        <div>
          <label>District</label>
          <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
            <option value="">Choose</option>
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
      <label>Phone</label>
      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
      <label>Services</label>
      <div>
        {SERVICE_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={types.includes(t) ? "chip on" : "chip"}
            aria-pressed={types.includes(t)}
            onClick={() => toggleType(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <label>Photos</label>
      <div className="thumbs">
        {photos.map((p) => (
          <div className="thumb" key={p}>
            <img src={p} alt="" />
            <button type="button" className="link tiny" onClick={() => setPhotos(photos.filter((x) => x !== p))}>
              Remove
            </button>
          </div>
        ))}
      </div>
      {photos.length < 4 && (
        <label className="upload">
          <span>{uploading ? "Uploading…" : "Add photo"}</span>
          <input type="file" accept="image/*" onChange={(e) => void addPhoto(e.target.files)} disabled={uploading || preview} />
        </label>
      )}

      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}
      <button disabled={busy || preview} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</button>
      

      <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
        <p className="sub" style={{ margin: 0 }}>
          Status:{" "}
          <b style={{ color: row.is_platform || (row.status === "approved" && row.active) ? "var(--ok)" : "#fca5a5" }}>
            {row.is_platform
              ? row.active
                ? "Shown at the top of the customer list"
                : "Hidden from customers until the platform turns it on"
              : row.status !== "approved"
                ? "Hidden from search until it is approved"
                : row.active
                  ? "Open, customers can find you"
                  : "Paused, hidden from search"}
          </b>
        </p>
        {row.status === "approved" && !row.is_platform && (
          <button className="ghost" disabled={busy || preview} onClick={() => void setActive(!row.active)}>
            {row.active ? "Pause my listing" : "Reopen my listing"}
          </button>
        )}
      </div>
    </div>
  );
}
