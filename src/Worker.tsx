import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { fetchWorkerStars, initials, isPast, missingWorkerFields, prettyDate, starText, uploadWorkerPhoto } from "./types";
import type { District, Job, Profile } from "./types";

export function WorkerHome({
  profile,
  districts,
  mode,
  onProfileChange,
}: {
  profile: Profile;
  districts: District[];
  mode: "profile" | "work";
  onProfileChange: () => Promise<void>;
}) {
  const [stars, setStars] = useState<number | null>(null);

  useEffect(() => {
    void fetchWorkerStars([profile.id]).then((m) => setStars(m[profile.id] ?? 0));
  }, [profile.id]);

  if (mode === "work") return <OpenWork profile={profile} districts={districts} />;

  return <WorkerProfile profile={profile} districts={districts} stars={stars ?? 0} onProfileChange={onProfileChange} />;
}

function WorkerProfile({
  profile,
  districts,
  stars,
  onProfileChange,
}: {
  profile: Profile;
  districts: District[];
  stars: number;
  onProfileChange: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.full_name ?? "");
  const [age, setAge] = useState(profile.age ? String(profile.age) : "");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [skills, setSkills] = useState(profile.skills ?? "");
  const [experience, setExperience] = useState(profile.experience ?? "");
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url);
  const [photoOk, setPhotoOk] = useState(profile.photo_ok);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  const changePhoto = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErr("");
    try {
      const res = await uploadWorkerPhoto(files[0], profile.id);
      setAvatar(res.url);
      setPhotoOk(res.photoOk);
      if (!res.checked) setErr("Photo saved, but we could not check it here. The platform will look at it.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setUploading(false);
  };

  const save = async () => {
    setErr("");
    setSaved("");
    if (!name.trim()) return setErr("Put your name");
    const ageNum = Number(age);
    if (!age || Number.isNaN(ageNum) || ageNum < 14 || ageNum > 85) return setErr("Put your age (14 to 85)");
    if (!districtId) return setErr("Pick your district");
    if (!area.trim()) return setErr("Type your area");
    if (!avatar) return setErr("Add a photo of yourself. A worker profile is not complete without one.");
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: name.trim(),
        age: ageNum,
        district_id: Number(districtId),
        area: area.trim(),
        phone: phone.trim() || null,
        skills: skills.trim() || null,
        experience: experience.trim() || null,
        avatar_url: avatar,
        photo_ok: photoOk,
      })
      .eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved("Profile saved.");
    setEditing(false);
    await onProfileChange();
  };

  const missing = missingWorkerFields({
    full_name: name,
    age: age ? Number(age) : null,
    area,
    district_id: districtId ? Number(districtId) : null,
    phone,
    avatar_url: avatar,
    photo_ok: photoOk,
  });

  return (
    <div>
      <div className="card profile-card">        <div className="wrow">
          {avatar ? (
            <img className="avatar big" src={avatar} alt="" />
          ) : (
            <div className="avatar big empty-avatar">{initials(profile.full_name)}</div>
          )}
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0 }}>{profile.full_name || "Worker"}</h2>
            <div className="meta">
              {[profile.age ? profile.age + " yrs" : "", profile.area, districts.find((d) => d.id === profile.district_id)?.name]
                .filter(Boolean)
                .join(" · ")}
            </div>
            <div className="stars big-stars">{"★".repeat(Math.min(stars, 5))} {starText(stars)}</div>
          </div>
        </div>
        {profile.skills && <p style={{ margin: "10px 0 0", fontSize: 14 }}>{profile.skills}</p>}
        {profile.experience && <p className="sub" style={{ margin: "4px 0 0" }}>{profile.experience}</p>}
        <p className="sub" style={{ margin: "10px 0 0" }}>
          Contractors give stars for good work. More stars means more contractors call you.
        </p>
        {missing.length > 0 && (
          <div className="warn">
            <b>Profile incomplete</b>
            <p className="sub" style={{ margin: "2px 0 0" }}>Still needed: {missing.join(", ")}.</p>
          </div>
        )}
        <button className="ghost" onClick={() => setEditing(!editing)}>{editing ? "Close" : "Edit my profile"}</button>
      </div>

      {editing && (
        <div className="card">
          <label>Photo</label>
          <div className="thumbs">
            {avatar && (
              <div className="thumb">
                <img src={avatar} alt="" />
                <button type="button" className="link tiny" onClick={() => setAvatar(null)}>Remove</button>
              </div>
            )}
          </div>
          {!avatar && (
            <label className="upload">
              <span>{uploading ? "Uploading…" : "Add photo"}</span>
              <input type="file" accept="image/*" onChange={(e) => void changePhoto(e.target.files)} disabled={uploading} />
            </label>
          )}
          <label>Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
          <div className="row">
            <div>
              <label>Age</label>
              <input value={age} onChange={(e) => setAge(e.target.value)} placeholder="24" inputMode="numeric" />
            </div>
            <div>
              <label>Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
            </div>
          </div>
          <label>District</label>
          <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
            <option value="">Choose district</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <label>Area or town</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
          <label>What work you do</label>
          <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Serving, kitchen help, vessel washing" />
          <label>Experience</label>
          <textarea value={experience} onChange={(e) => setExperience(e.target.value)} placeholder="3 years of wedding catering work" />
          {err && <p className="err">{err}</p>}
          <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save profile"}</button>
        </div>
      )}
      {saved && <p className="ok">{saved}</p>}
    </div>
  );
}

function OpenWork({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [open, setOpen] = useState<Job[]>([]);
  const [myApps, setMyApps] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    setErr("");
    await supabase.rpc("close_past_jobs");
    let q = supabase
      .from("jobs")
      .select("*")
      .eq("status", "open")
      .gte("work_date", new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }))
      .order("work_date", { ascending: true });
    if (districtId) q = q.eq("district_id", Number(districtId));
    const { data, error } = await q.limit(100);
    if (error) setErr(error.message);
    setOpen((data as Job[]) ?? []);
    const { data: mine } = await supabase.from("job_applications").select("job_id").eq("worker_id", profile.id);
    const map: Record<string, boolean> = {};
    ((mine as { job_id: string }[]) ?? []).forEach((r) => {
      map[r.job_id] = true;
    });
    setMyApps(map);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, districtId]);

  const apply = async (job: Job) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { error } = await supabase.from("job_applications").insert({ job_id: job.id, worker_id: profile.id });
    setBusy(false);
    if (error) return setErr(error.message);
    setMyApps((p) => ({ ...p, [job.id]: true }));
    setSaved("Applied. The contractor sees your name, area, stars and number.");
  };

  return (
    <div>
      <div className="card">
        <h2>Open work</h2>
        <p className="sub" style={{ marginBottom: 8 }}>Contractors post work by date. Apply and they call you.</p>
        <label>District</label>
        <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
          <option value="">All districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        {err && <p className="err">{err}</p>}
        {saved && <p className="ok">{saved}</p>}
      </div>

      {loading && <p className="sub">Loading…</p>}
      {!loading && open.length === 0 && <p className="empty">No open work right now. Contractors post by date, so check again later.</p>}

      <div className="list">
        {open.map((j) => {
          const who = [j.area, districtName(j.district_id)].filter(Boolean).join(", ");
          return (
            <div className="item" key={j.id}>
              <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15 }}>{prettyDate(j.work_date)}</div>
              <h3 style={{ marginTop: 4 }}>{j.work}</h3>
              <div className="meta">{who} · {j.people_needed} people needed</div>
              {j.pay_note && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{j.pay_note}</p>}
              {isPast(j.work_date) ? (
                <p className="sub" style={{ margin: "8px 0 0" }}>Date passed</p>
              ) : myApps[j.id] ? (
                <p className="ok" style={{ margin: "8px 0 0" }}>Applied</p>
              ) : (
                <button style={{ marginTop: 10 }} disabled={busy} onClick={() => void apply(j)}>Apply for this work</button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
