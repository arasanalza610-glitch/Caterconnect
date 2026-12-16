import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { RoleGate } from "./Entry";
import { SettingsScreen } from "./Settings";
import { RoleSwitch } from "./RoleSwitch";
import { initials, isPast, missingWorkerFields, prettyDate, starText, uploadWorkerPhoto } from "./types";
import type { District, InchargeCard, Job, Profile } from "./types";
import { Thread } from "./Messages";


export function WorkerHome({
  profile,
  districts,
  mode,
  joinAsWorker,
  onProfileChange,
  onOpenProfile,
}: {
  profile: Profile;
  districts: District[];
  mode: "profile" | "work";
  joinAsWorker?: boolean;
  onProfileChange: () => Promise<void>;
  onOpenProfile?: () => void;
}) {
  if (mode === "work") return <OpenWork profile={profile} districts={districts} onOpenProfile={onOpenProfile} />;

  return (
    <WorkerProfile
      profile={profile}
      districts={districts}
      joinAsWorker={joinAsWorker}
      onProfileChange={onProfileChange}
    />
  );
}

function WorkerProfile({
  profile,
  districts,
  joinAsWorker,
  onProfileChange,
}: {
  profile: Profile;
  districts: District[];
  joinAsWorker?: boolean;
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
  const [settings, setSettings] = useState(false);
  const [addingRole, setAddingRole] = useState(false);
  const preview = false;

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
    const patch: {
      full_name: string;
      age: number;
      district_id: number;
      area: string;
      phone: string | null;
      skills: string | null;
      experience: string | null;
      avatar_url: string;
      photo_ok: boolean;
      role?: string;
    } = {
      full_name: name.trim(),
      age: ageNum,
      district_id: Number(districtId),
      area: area.trim(),
      phone: phone.trim() || null,
      skills: skills.trim() || null,
      experience: experience.trim() || null,
      avatar_url: avatar,
      photo_ok: photoOk,
    };
    const becomingWorker = joinAsWorker === true && profile.role !== "worker" && !preview;
    if (becomingWorker) patch.role = "worker";
    const { error } = await supabase.from("profiles").update(patch).eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved(
      becomingWorker
        ? "Profile saved. Your own account is a worker now, so it shows in Admin > Workers."
        : "Profile saved."
    );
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

  if (settings) return <SettingsScreen profile={profile} onBack={() => setSettings(false)} />;

  if (addingRole) {
    return (
      <RoleGate
        profile={profile}
        districts={districts}
        mode="add"
        onCancel={() => setAddingRole(false)}
        onDone={async () => {
          setAddingRole(false);
          await onProfileChange();
        }}
      />
    );
  }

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
          </div>
        </div>
        {profile.skills && <p style={{ margin: "10px 0 0", fontSize: 14 }}>{profile.skills}</p>}
        {profile.experience && <p className="sub" style={{ margin: "4px 0 0" }}>{profile.experience}</p>}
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
          {preview && (
            <p className="sub" style={{ marginTop: 8 }}>
              These worker details save on your own profile. You stay admin and contractor, and this is the same profile, not a second one.
            </p>
          )}
          {!preview && joinAsWorker && profile.role !== "worker" && (
            <p className="sub" style={{ marginTop: 8 }}>
              Saving here makes your own account a worker profile, so it shows up in Admin &gt; Workers. You stay admin.
            </p>
          )}
          <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save profile"}</button>
        </div>
      )}
      {saved && <p className="ok">{saved}</p>}

      <RoleSwitch profile={profile} onChanged={onProfileChange} onAddRole={() => setAddingRole(true)} />

      <div className="card">
        <h2>Settings</h2>
        <p className="sub" style={{ marginBottom: 8 }}>Messages to the owner, alerts, installing the app and logging out.</p>
        <button className="ghost" onClick={() => setSettings(true)}>Open settings</button>
      </div>
    </div>
  );
}

function OpenWork({ profile, districts, onOpenProfile }: { profile: Profile; districts: District[]; onOpenProfile?: () => void }) {
  const preview = false;
  const [open, setOpen] = useState<Job[]>([]);
  const [incharges, setIncharges] = useState<InchargeCard[]>([]);
  const [openIncharge, setOpenIncharge] = useState<InchargeCard | null>(null);
  const [fill, setFill] = useState<Record<string, { confirmed: number; voted: number; needed: number }>>({});
  const [myApps, setMyApps] = useState<Record<string, string>>({});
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
    const { data: f } = await supabase.rpc("job_fill");
    const fmap: Record<string, { confirmed: number; voted: number; needed: number }> = {};
    ((f as { job_id: string; confirmed: number; voted: number; needed: number }[]) ?? []).forEach((r) => {
      fmap[r.job_id] = { confirmed: r.confirmed, voted: r.voted, needed: r.needed };
    });
    setFill(fmap);
    const { data: mine } = await supabase.from("job_applications").select("job_id,status").eq("worker_id", profile.id);
    const map: Record<string, string> = {};
    ((mine as { job_id: string; status: string }[]) ?? []).forEach((r) => {
      map[r.job_id] = r.status;
    });
    setMyApps(map);
    const { data: il } = await supabase.rpc("incharge_list", { p_district: districtId ? Number(districtId) : null });
    setIncharges((il as InchargeCard[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, districtId]);

  const vote = async (job: Job) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { data, error } = await supabase.rpc("vote_for_job", { p_job: job.id });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "full") return setErr("Catering full. This event has enough people now.");
    if (data === "closed") return setErr("This event is closed.");
    setMyApps((p) => ({ ...p, [job.id]: "applied" }));
    setSaved("நான் வரேன் noted. Your profile went to the incharge. They call you and add you to the event group.");
    void load();
  };

  // A worker's home is the work itself: what is coming up, and who runs it. Nothing
  // here creates a service point; only an incharge does that.
  return (
    <div>
      <div className="card">
        <h2>Work coming up</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          Service points your incharge puts up, by date, with the number of people needed. Tap நான் வரேன் and they get your profile.
        </p>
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
      {!loading && open.length === 0 && <p className="empty">No service point is up right now. Your incharge creates them by date, so check again later.</p>}

      <div className="list">
        {open.map((j) => {
          const who = [j.area, districtName(j.district_id)].filter(Boolean).join(", ");
          const f = fill[j.id];
          const full = f ? f.confirmed >= f.needed : false;
          const mine = myApps[j.id];
          return (
            <div className="item" key={j.id}>
              <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15 }}>{prettyDate(j.work_date)}</div>
              <h3 style={{ marginTop: 4 }}>{j.work}</h3>
              <div className="meta">{who} · {j.people_needed} people needed</div>
              {j.pay_note && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{j.pay_note}</p>}
              {f && (
                <div className="meta" style={{ marginTop: 4 }}>
                  {f.confirmed} of {f.needed} confirmed
                  {f.voted > f.confirmed ? " · " + f.voted + " said they will come" : ""}
                </div>
              )}
              {full && <p className="ok" style={{ margin: "6px 0 0" }}>Catering full</p>}
              {isPast(j.work_date) ? (
                <p className="sub" style={{ margin: "8px 0 0" }}>Date passed</p>
              ) : mine === "accepted" ? (
                <p className="ok" style={{ margin: "8px 0 0" }}>You are in the group for this event.</p>
              ) : mine ? (
                <p className="ok" style={{ margin: "8px 0 0" }}>
                  நான் வரேன் · waiting for the incharge to call and confirm
                </p>
              ) : full ? (
                <p className="sub" style={{ margin: "8px 0 0" }}>Votes are closed, this event is full.</p>
              ) : (
                <button style={{ marginTop: 10 }} disabled={busy || preview} onClick={() => void vote(j)}>
                  நான் வரேன் · I&apos;ll come
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h2>Incharges in your district</h2>
        <p className="sub" style={{ marginBottom: 0 }}>
          They run the workers and put up the service points. Call them or message them.
        </p>
      </div>

      {!loading && incharges.length === 0 && <p className="empty">No incharge in this district yet.</p>}

      <div className="list">
        {incharges.map((i) => (
          <div className="item" key={i.id}>
            <div className="wrow">
              <div className="avatar empty-avatar">{initials(i.full_name)}</div>
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0 }}>{i.full_name || "Incharge"}</h3>
                <div className="meta">{[i.area, districtName(i.district_id)].filter(Boolean).join(" · ")}</div>
                <div className="stars">{starText(i.stars)}</div>
              </div>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="ghost" onClick={() => setOpenIncharge(openIncharge?.id === i.id ? null : i)}>
                {openIncharge?.id === i.id ? "Close message" : "Message"}
              </button>
              {i.phone ? (
                <a className="call" href={"tel:" + i.phone} style={{ flex: 1 }}>Call {i.phone}</a>
              ) : (
                <button className="ghost" disabled>No number</button>
              )}
            </div>
            {openIncharge?.id === i.id && (
              <Thread profile={profile} other={i.id} otherName={i.full_name || "Incharge"} onClose={() => setOpenIncharge(null)} />
            )}
          </div>
        ))}
      </div>

      {onOpenProfile && (
        <div className="card" style={{ marginTop: 14 }}>
          <h2>Your worker profile</h2>
          <p className="sub" style={{ marginBottom: 8 }}>
            {profile.age && profile.area && profile.avatar_url
              ? "Your worker profile is ready. Your name, photo, place and work show here and to the incharge."
              : "You do not have a worker profile yet. Create it once and it is your own profile, the same one everywhere."}
          </p>
          <button className="small" onClick={onOpenProfile}>
            {profile.age && profile.area ? "Edit my worker profile" : "Create my worker profile"}
          </button>
        </div>
      )}
    </div>
  );
}
