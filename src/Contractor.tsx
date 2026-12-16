import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { SERVICE_TYPES, initials, starText, uploadPhoto } from "./types";
import type { Business, District, InchargeCard, Profile } from "./types";
import { Thread } from "./Messages";
import { openBusiness } from "./App";


export function InchargesBrowse({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [rows, setRows] = useState<InchargeCard[]>([]);
  const [open, setOpen] = useState<InchargeCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase.rpc("incharge_list", { p_district: districtId ? Number(districtId) : null });
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    setRows((data as InchargeCard[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districtId]);

  return (
    <div>
      <div className="card">
        <h2>Incharges in your district</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          Every incharge the platform owner has created in the district you pick. They run the workers and the service points.
        </p>
        <label>District</label>
        <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
          <option value="">All districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        {err && <p className="err">{err}</p>}
        <button className="ghost" disabled={loading} onClick={() => void load()}>{loading ? "Loading…" : "Refresh list"}</button>
      </div>

      {!loading && rows.length === 0 && <p className="empty">No incharge in this district yet.</p>}

      <div className="list">
        {rows.map((i) => (
          <div className="item" key={i.id}>
            <div className="wrow">
              <div className="avatar empty-avatar">{initials(i.full_name)}</div>
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0 }}>{i.full_name || "Incharge"}</h3>
                <div className="meta">
                  {[i.area, districts.find((d) => d.id === i.district_id)?.name].filter(Boolean).join(" · ")}
                </div>
                <div className="stars">{starText(i.stars)}</div>
              </div>
            </div>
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
              <Thread profile={profile} other={i.id} otherName={i.full_name || "Incharge"} onClose={() => setOpen(null)} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// Every contractor on the platform, approved and open, with their page behind a tap.
export function ContractorsList({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [rows, setRows] = useState<Business[]>([]);
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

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
    const { data, error } = await q.limit(100);
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    const list = (data as Business[]) ?? [];
    list.sort((a, b) => (a.is_platform === b.is_platform ? 0 : a.is_platform ? -1 : 1));
    setRows(list);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districtId]);

  return (
    <div>
      <div className="card">
        <h2>Contractors</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          Every catering contractor on CaterConnect who is approved and open for work. Tap one to see their page.
        </p>
        <label>District</label>
        <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
          <option value="">All districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        {err && <p className="err">{err}</p>}
        <button className="ghost" disabled={loading} onClick={() => void load()}>{loading ? "Loading…" : "Refresh list"}</button>
      </div>

      {!loading && rows.length === 0 && <p className="empty">No contractor listed in this district yet.</p>}

      <div className="list">
        {rows.map((b) => (
          <div className="item" key={b.id}>
            {b.photos && b.photos.length > 0 && (
              <div className="gallery">
                {b.photos.slice(0, 3).map((ph) => (
                  <img key={ph} src={ph} alt="" />
                ))}
              </div>
            )}
            {b.is_platform && <span className="tag platform">CaterConnect team</span>}
            <h3>{b.name}</h3>
            <div className="meta">
              {[b.area, districts.find((d) => d.id === b.district_id)?.name].filter(Boolean).join(" · ")}
            </div>
            <div>
              {b.service_types?.map((t) => (
                <span className="tag" key={t}>{t}</span>
              ))}
              {b.min_plates ? <span className="tag">From {b.min_plates} plates</span> : null}
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              {b.phone ? <a className="call" href={"tel:" + b.phone} style={{ flex: 1 }}>Call {b.phone}</a> : null}
              <button className="ghost" onClick={() => openBusiness(b.id)}>Open page</button>
            </div>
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
  const [minPlates, setMinPlates] = useState("");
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
        setMinPlates(b.min_plates ? String(b.min_plates) : "");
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
        min_plates: minPlates ? Number(minPlates) : null,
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

  if (!loaded) return <p className="sub">Loading…</p>;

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
      <label>What you cook</label>
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Veg and non-veg, wedding feasts, 200 to 2000 plates" />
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
      <div className="row">
        <div>
          <label>Phone</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
        </div>
        <div>
          <label>Minimum plates</label>
          <input value={minPlates} onChange={(e) => setMinPlates(e.target.value)} placeholder="100" inputMode="numeric" />
        </div>
      </div>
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
