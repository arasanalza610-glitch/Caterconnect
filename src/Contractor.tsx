import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { SERVICE_TYPES, addDays, fetchWorkerStars, initials, isPast, istToday, prettyDate, starText, uploadPhoto } from "./types";
import type { Application, Business, District, Job, Profile, WorkerCard } from "./types";

export function WorkersBrowse({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [rows, setRows] = useState<WorkerCard[]>([]);
  const [given, setGiven] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const load = async () => {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase.rpc("worker_list", { p_district: districtId ? Number(districtId) : null });
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    setRows((data as WorkerCard[]) ?? []);
    const { data: mine } = await supabase.from("worker_stars").select("worker_id").eq("given_by", profile.id);
    const map: Record<string, boolean> = {};
    ((mine as { worker_id: string }[]) ?? []).forEach((r) => {
      map[r.worker_id] = true;
    });
    setGiven(map);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districtId, profile.id]);

  const canStar = profile.can_give_stars || profile.is_admin;

  const giveStar = async (w: WorkerCard) => {
    setBusy(w.id);
    setErr("");
    setNote("");
    const { error } = await supabase.from("worker_stars").insert({ worker_id: w.id, given_by: profile.id });
    setBusy("");
    if (error) return setErr(error.message);
    setGiven((p) => ({ ...p, [w.id]: true }));
    setRows((p) => p.map((x) => (x.id === w.id ? { ...x, stars: (x.stars ?? 0) + 1 } : x)));
    setNote("Star given to " + (w.full_name || "this worker") + ".");
  };

  return (
    <div>
      <div className="card">
        <h2>Workers by district</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          Every worker who joined in the district you pick is listed here, one after another, with the stars other contractors gave them.
        </p>
        <label>District</label>
        <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
          <option value="">All districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        {err && <p className="err">{err}</p>}
        {note && <p className="ok">{note}</p>}
        <button className="ghost" disabled={loading} onClick={() => void load()}>{loading ? "Loading…" : "Refresh list"}</button>
        {!canStar && (
          <p className="sub" style={{ margin: "8px 0 0" }}>
            Giving stars is switched off for your account. Ask the platform owner to turn it on.
          </p>
        )}
      </div>

      {!loading && rows.length === 0 && <p className="empty">No workers in this district yet.</p>}

      <div className="list">
        {rows.map((w) => (
          <div className="item worker" key={w.id}>
            <div className="wrow">
              {w.avatar_url ? (
                <img className="avatar" src={w.avatar_url} alt="" />
              ) : (
                <div className="avatar empty-avatar">{initials(w.full_name)}</div>
              )}
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0 }}>{w.full_name || "Worker"}</h3>
                <div className="meta">
                  {[w.age ? w.age + " yrs" : "", w.area, districts.find((d) => d.id === w.district_id)?.name]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                <div className="stars">{starText(w.stars)}</div>
                {!w.photo_ok && <span className="tag" style={{ color: "#fca5a5" }}>{w.avatar_url ? "Photo not checked" : "No photo yet"}</span>}
              </div>
            </div>
            {w.skills && <p style={{ margin: "8px 0 0", fontSize: 14 }}>{w.skills}</p>}
            {w.experience && <p className="sub" style={{ margin: "4px 0 0" }}>{w.experience}</p>}
            <div className="row" style={{ marginTop: 8 }}>
              {canStar &&
                (given[w.id] ? (
                  <button className="ghost" disabled>Star given</button>
                ) : (
                  <button disabled={busy === w.id} onClick={() => void giveStar(w)}>
                    {busy === w.id ? "Saving…" : "Give a star"}
                  </button>
                ))}
              {w.phone ? (
                <a className="call" href={"tel:" + w.phone} style={{ flex: 1 }}>Call {w.phone}</a>
              ) : (
                <button className="ghost" disabled>No number</button>
              )}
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
          <input type="file" accept="image/*" onChange={(e) => void addPhoto(e.target.files)} disabled={uploading} />
        </label>
      )}

      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}
      <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</button>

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
          <button className="ghost" disabled={busy} onClick={() => void setActive(!row.active)}>
            {row.active ? "Pause my listing" : "Reopen my listing"}
          </button>
        )}
      </div>
    </div>
  );
}

export function WorkPosts({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [mine, setMine] = useState<Job[]>([]);
  const [apps, setApps] = useState<Record<string, Application[]>>({});
  const [stars, setStars] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [openApps, setOpenApps] = useState<string | null>(null);

  const [workDate, setWorkDate] = useState(addDays(istToday(), 1));
  const [people, setPeople] = useState("");
  const [area, setArea] = useState(profile.area ?? "");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [work, setWork] = useState("");
  const [payNote, setPayNote] = useState("");
  const [phone, setPhone] = useState(profile.phone ?? "");

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    await supabase.rpc("close_past_jobs");
    const { data } = await supabase
      .from("jobs")
      .select("*")
      .eq("owner_id", profile.id)
      .order("work_date", { ascending: false })
      .limit(100);
    setMine((data as Job[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  const post = async () => {
    setErr("");
    setSaved("");
    if (!workDate) return setErr("Pick the date of the work");
    if (workDate < istToday()) return setErr("That date has passed. Pick today or a later date.");
    if (!people || Number(people) < 1) return setErr("How many people do you need?");
    if (!work.trim()) return setErr("Say what the work is");
    if (!area.trim()) return setErr("Which area is the work in?");
    setBusy(true);
    const { error } = await supabase.from("jobs").insert({
      owner_id: profile.id,
      work_date: workDate,
      people_needed: Number(people),
      district_id: districtId ? Number(districtId) : null,
      area: area.trim(),
      work: work.trim(),
      pay_note: payNote.trim() || null,
      contact_phone: phone.trim() || null,
      status: "open",
    });
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved("Posted. Workers in your district can see it now.");
    setWork("");
    setPeople("");
    setPayNote("");
    void load();
  };

  const closeJob = async (job: Job) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { error } = await supabase
      .from("jobs")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", job.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved("Post closed. It is off the workers' list, and you still have the record.");
    void load();
  };

  const loadApps = async (jobId: string) => {
    if (openApps === jobId) {
      setOpenApps(null);
      return;
    }
    setOpenApps(jobId);
    if (apps[jobId]) return;
    const { data, error } = await supabase
      .from("job_applications")
      .select("id,job_id,worker_id,message,status,created_at,profiles(full_name,area,phone,skills,experience,age)")
      .eq("job_id", jobId)
      .order("created_at");
    if (error) return setErr(error.message);
    const list = (data as unknown as Application[]) ?? [];
    setApps((p) => ({ ...p, [jobId]: list }));
    const map = await fetchWorkerStars(list.map((a) => a.worker_id));
    setStars((p) => ({ ...p, ...map }));
  };

  return (
    <div>
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}

      <div className="card">
        <h2>Post work</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          One post per requirement. A post closes itself the day after the work date.
        </p>
        <label>Work date</label>
        <input type="date" value={workDate} min={istToday()} onChange={(e) => setWorkDate(e.target.value)} />
        <div className="row">
          <div>
            <label>People needed</label>
            <input value={people} onChange={(e) => setPeople(e.target.value)} placeholder="4" inputMode="numeric" />
          </div>
          <div>
            <label>Area</label>
            <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Anna Nagar" />
          </div>
        </div>
        <label>District</label>
        <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
          <option value="">Choose</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <label>What is the work</label>
        <textarea value={work} onChange={(e) => setWork(e.target.value)} placeholder="Serving for a wedding lunch, 300 guests" />
        <div className="row">
          <div>
            <label>Pay note</label>
            <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="800 per day plus food" />
          </div>
          <div>
            <label>Contact number</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
          </div>
        </div>
        <button disabled={busy} onClick={() => void post()}>{busy ? "Posting…" : "Post this work"}</button>
      </div>

      <h2 style={{ margin: "18px 0 8px", fontSize: 18 }}>My posts</h2>
      {loading && <p className="sub">Loading…</p>}
      {!loading && mine.length === 0 && <p className="empty">No work posted yet.</p>}
      <div className="list">
        {mine.map((j) => {
          const closed = j.status === "closed" || isPast(j.work_date);
          const who = [j.area, districtName(j.district_id)].filter(Boolean).join(", ");
          return (
            <div className="item" key={j.id}>
              <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15 }}>{prettyDate(j.work_date)}</div>
              <h3 style={{ marginTop: 4 }}>{j.work}</h3>
              <div className="meta">{who} · {j.people_needed} people needed</div>
              {j.pay_note && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{j.pay_note}</p>}
              <div>
                <span className="tag" style={closed ? { color: "#fca5a5" } : { color: "var(--ok)" }}>
                  {j.status === "closed" ? "Closed" : isPast(j.work_date) ? "Date passed" : "Open"}
                </span>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="ghost" onClick={() => void loadApps(j.id)}>
                  {openApps === j.id ? "Hide applicants" : "Applicants"}
                </button>
                {!closed && (
                  <button className="ghost" disabled={busy} onClick={() => void closeJob(j)}>
                    Close this post
                  </button>
                )}
              </div>
              {openApps === j.id && (
                <div style={{ marginTop: 10, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                  {(apps[j.id] ?? []).length === 0 && <p className="sub" style={{ margin: 0 }}>No one has applied yet.</p>}
                  {(apps[j.id] ?? []).map((a) => (
                    <div key={a.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                      <b>{a.profiles?.full_name || "Worker"}</b>
                      {a.profiles?.age ? <span className="meta"> · {a.profiles.age} yrs</span> : null}
                      <div className="meta">{[a.profiles?.area, a.profiles?.skills].filter(Boolean).join(" · ")}</div>
                      <div className="stars">{starText(stars[a.worker_id] ?? 0)}</div>
                      {a.profiles?.phone && (
                        <a className="call" href={"tel:" + a.profiles.phone}>Call {a.profiles.phone}</a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
