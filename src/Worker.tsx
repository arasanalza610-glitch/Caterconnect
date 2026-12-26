import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { whatsappShare } from "./share";
import { RoleGate } from "./Entry";
import { RoleSwitch } from "./RoleSwitch";
import { initials, isPast, missingWorkerFields, prettyDate, uploadPlainPhoto, uploadWorkerPhoto , shortDate , mineByRole } from "./types";
import { DistrictPicker, inDistricts, viewDistricts } from "./Districts";
import { CropSheet } from "./Crop";
import { ROLE_LABEL } from "./types";
import type { District, Job, Profile, Role } from "./types";
import { Thread } from "./Messages";
import { addressFor, currentSpot, fallbackAddress, type Spot } from "./Locate";
import { SpotMap } from "./SpotMap";
import { SpotPicker } from "./SpotPicker";


export function WorkerHome({
  profile,
  districts,
  mode,
  joinAsWorker,
  canVote,
  onProfileChange,
  onOpenProfile,
  onOpenSettings,
  focusJob,
  homeFeed,
}: {
  profile: Profile;
  districts: District[];
  mode: "profile" | "work";
  // On Home the list is the one step down the chain and never his own posts:
  // "owner" shows an agent's posts, "incharge" shows an incharge's posts.
  homeFeed?: "owner" | "incharge";
  joinAsWorker?: boolean;
  canVote?: boolean;
  onProfileChange: () => Promise<void>;
  onOpenProfile?: () => void;
  onOpenSettings?: () => void;
  focusJob?: string | null;
}) {
  if (mode === "work")
    return (
      <OpenWork
        profile={profile}
        districts={districts}
        canVote={canVote}
        onOpenProfile={onOpenProfile}
        focusJob={focusJob}
        homeFeed={homeFeed}
      />
    );

  return (
    <WorkerProfile
      profile={profile}
      districts={districts}
      joinAsWorker={joinAsWorker}
      onProfileChange={onProfileChange}
      onOpenSettings={onOpenSettings}
    />
  );
}

function WorkerProfile({
  profile,
  districts,
  joinAsWorker,
  onProfileChange,
  onOpenSettings,
}: {
  profile: Profile;
  districts: District[];
  joinAsWorker?: boolean;
  onProfileChange: () => Promise<void>;
  onOpenSettings?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.full_name ?? "");
  const [age, setAge] = useState(profile.age ? String(profile.age) : "");
  const [districtIds, setDistrictIds] = useState<number[]>(viewDistricts(profile));
  const [area, setArea] = useState(profile.area ?? "");
  // One address box, the same as every other role has: door number, street and
  // landmark in a line, filled by the phone's own place when he taps for it.
  const [address, setAddress] = useState(
    [profile.address_door, profile.address_text, profile.address_landmark].filter(Boolean).join(", ")
  );
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    profile.lat != null && profile.lng != null ? { lat: Number(profile.lat), lng: Number(profile.lng) } : null
  );
  const [pendingSpot, setPendingSpot] = useState<Spot | null>(null);
  // The last place read out in full: a failed retry keeps it on screen.
  const [lastSpot, setLastSpot] = useState<Spot | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locErr, setLocErr] = useState<"" | "off" | "denied" | "timeout" | "unknown" | "noaddress">("");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [skills, setSkills] = useState(profile.skills ?? "");
  const [experience, setExperience] = useState(profile.experience ?? "");
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url);
  // The second slot: any photo they want beside their own.
  const [extraPhoto, setExtraPhoto] = useState<string | null>(profile.owner_photo_url ?? null);
  const [extraBusy, setExtraBusy] = useState(false);
  const [pendingMain, setPendingMain] = useState<File | null>(null);
  const [pendingExtra, setPendingExtra] = useState<File | null>(null);
  const [photoOk, setPhotoOk] = useState(profile.photo_ok);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [addingRole, setAddingRole] = useState(false);
  const preview = false;

  // Every photo is framed first, so a head cannot be cut off by the round avatar.
  const changePhoto = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPendingMain(files[0]);
  };

  const uploadMain = async (file: File) => {
    setUploading(true);
    setErr("");
    try {
      const res = await uploadWorkerPhoto(file, profile.id);
      setAvatar(res.url);
      setPhotoOk(res.photoOk);
      if (!res.checked) setErr("Photo saved, but we could not check it here. The platform will look at it.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setUploading(false);
  };

  const changeExtra = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setPendingExtra(f);
  };

  const uploadExtra = async (file: File) => {
    setExtraBusy(true);
    setErr("");
    try {
      const url = await uploadPlainPhoto(file, profile.id);
      const { error } = await supabase.from("profiles").update({ owner_photo_url: url }).eq("id", profile.id);
      if (error) throw new Error(error.message);
      setExtraPhoto(url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setExtraBusy(false);
  };

  const adjust = async (url: string | null, slot: "main" | "extra") => {
    if (!url) return;
    setErr("");
    try {
      const r = await fetch(url);
      const b = await r.blob();
      const f = new File([b], "photo.jpg", { type: b.type || "image/jpeg" });
      if (slot === "main") setPendingMain(f);
      else setPendingExtra(f);
    } catch {
      setErr("Could not open that photo.");
    }
  };

  const locate = async () => {
    setLocating(true);
    setLocErr("");
    const out = await currentSpot();
    setLocating(false);
    if (!out.ok) {
      // Try again keeps the address it already had.
      setPendingSpot(lastSpot);
      return setLocErr(out.reason);
    }
    if (!out.spot.text) setLocErr("noaddress");
    setPendingSpot(out.spot);
    setLastSpot(out.spot);
  };

  // A pin he moved by hand is the truth: the address is read again from there.
  const movePin = async (lat: number, lng: number) => {
    setPendingSpot({ lat, lng, text: "" });
    const text = await addressFor(lat, lng);
    setPendingSpot({ lat, lng, text });
    if (text) setLastSpot({ lat, lng, text });
  };

  const keepSpot = () => {
    if (!pendingSpot) return;
    setAddress(pendingSpot.text || fallbackAddress(pendingSpot.lat, pendingSpot.lng, [area, districts.find((d) => d.id === (districtIds[0] ?? -1))?.name].filter(Boolean).join(", ")));
    setCoords({ lat: pendingSpot.lat, lng: pendingSpot.lng });
    setLastSpot(pendingSpot);
    setPendingSpot(null);
    setLocErr("");
  };

  // Not this place, and not the phone's place either: the location goes, what he
  // typed stays.
  const dropSpot = () => {
    setCoords(null);
    setPendingSpot(null);
    setLastSpot(null);
    setLocErr("");
  };

  const save = async () => {
    setErr("");
    setSaved("");
    if (!name.trim()) return setErr("Put your name");
    const ageNum = Number(age);
    if (!age || Number.isNaN(ageNum) || ageNum < 14 || ageNum > 85) return setErr("Put your age (14 to 85)");
    if (!area.trim()) return setErr("Type your area");
    if (!avatar) return setErr("Add a photo of yourself. A worker profile is not complete without one.");
    setBusy(true);
    const patch: {
      full_name: string;
      age: number;
      district_id: number | null;
      district_ids: number[];
      area: string;
      phone: string | null;
      skills: string | null;
      experience: string | null;
      address_text: string | null;
      address_door: string | null;
      address_landmark: string | null;
      lat: number | null;
      lng: number | null;
      avatar_url: string;
      photo_ok: boolean;
      role?: string;
    } = {
      full_name: name.trim(),
      age: ageNum,
      district_id: districtIds[0] ?? null,
      district_ids: districtIds,
      area: area.trim(),
      phone: phone.trim() || null,
      skills: skills.trim() || null,
      experience: experience.trim() || null,
      address_text: address.trim() || null,
      address_door: null,
      address_landmark: null,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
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
        ? "Profile saved. Your worker profile shows in Admin > Workers."
        : "Profile saved."
    );
    setEditing(false);
    await onProfileChange();
  };

  const missing = missingWorkerFields({
    full_name: name,
    age: age ? Number(age) : null,
    area,
    district_id: districtIds[0] ?? null,
    phone,
    avatar_url: avatar,
    photo_ok: photoOk,
  });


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
      </div>

      {/* Edit and Settings are the same kind of action, so they are the same kind of
          icon, the same size, side by side — here and on every other profile. */}
      <div className="prof-actions">
        <button
          className="prof-act"
          aria-label={editing ? "Close" : "Edit my profile"}
          onClick={() => setEditing(!editing)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16z" />
            <path d="M13.5 6.5l4 4" />
          </svg>
          <span>{editing ? "Close" : "Edit my profile"}</span>
        </button>
        {onOpenSettings && (
          <button className="prof-act" aria-label="Settings" onClick={onOpenSettings}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="3.2" />
              <path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6" />
            </svg>
            <span>Settings</span>
          </button>
        )}
      </div>

      {pendingMain && (
        <CropSheet
          file={pendingMain}
          onCancel={() => setPendingMain(null)}
          onDone={(b) => {
            const f = new File([b], "photo.jpg", { type: "image/jpeg" });
            setPendingMain(null);
            void uploadMain(f);
          }}
        />
      )}
      {pendingExtra && (
        <CropSheet
          file={pendingExtra}
          onCancel={() => setPendingExtra(null)}
          onDone={(b) => {
            const f = new File([b], "photo.jpg", { type: "image/jpeg" });
            setPendingExtra(null);
            void uploadExtra(f);
          }}
        />
      )}
      {editing && (
        <div className="card">
          <label>Your photo</label>
          <div className="thumbs">
            <div className="thumb">
              <img src={avatar || "./default-avatar.svg"} alt="" />
              {avatar && (
                <>
                  <button type="button" className="link tiny" onClick={() => void adjust(avatar, "main")}>Adjust</button>
                  <button type="button" className="link tiny" onClick={() => setAvatar(null)}>Remove</button>
                </>
              )}
            </div>
            {!avatar && (
              <p className="sub" style={{ margin: "6px 0 0", fontSize: 12, lineHeight: 1.35 }}>
                Add a clear photo of your own face. Not a random picture.
              </p>
            )}
          </div>
          {!avatar && (
            <label className="upload">
              <span>{uploading ? "Uploading…" : "Add photo"}</span>
              <input type="file" accept="image/*" onChange={(e) => void changePhoto(e.target.files)} disabled={uploading} />
            </label>
          )}
          <label>Another photo</label>
          <div className="thumbs">
            {extraPhoto && (
              <div className="thumb">
                <img src={extraPhoto} alt="" />
                <button type="button" className="link tiny" onClick={() => void adjust(extraPhoto, "extra")}>Adjust</button>
              </div>
            )}
          </div>
          {!extraPhoto && (
            <label className="upload">
              <span>{extraBusy ? "Uploading…" : "Add a photo"}</span>
              <input type="file" accept="image/*" onChange={(e) => void changeExtra(e.target.files)} disabled={extraBusy} />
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
          <DistrictPicker districts={districts} value={districtIds} onChange={setDistrictIds} />
          <label>Area or town</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
          <label>Address</label>
          <textarea
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Door number, street, area, landmark"
          />
          {pendingSpot ? (
            <div className="card" style={{ background: "var(--card)", padding: 12, marginTop: 8 }}>
              <div style={{ fontWeight: 700 }}>Is this the right place?</div>
              <div style={{ marginTop: 6 }}>
                {pendingSpot.text || fallbackAddress(pendingSpot.lat, pendingSpot.lng, [area, districts.find((d) => d.id === (districtIds[0] ?? -1))?.name].filter(Boolean).join(", "))}
              </div>
              <SpotMap lat={pendingSpot.lat} lng={pendingSpot.lng} onMove={(la, ln) => void movePin(la, ln)} />
              <div className="sub" style={{ margin: "6px 0 0", fontSize: 12 }}>
                Drag the pin, or tap the map, to move it to the exact spot.
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <button type="button" disabled={locating} onClick={keepSpot}>
                  Use this address
                </button>
                <button type="button" className="ghost" disabled={locating} onClick={dropSpot}>
                  Don't use location
                </button>
              </div>
              <button
                type="button"
                className="link tiny"
                style={{ display: "block", marginTop: 8 }}
                disabled={locating}
                onClick={() => void locate()}
              >
                {locating ? "Finding your place…" : "Try again"}
              </button>
            </div>
          ) : (
            <div className="row" style={{ marginTop: 8 }}>
              <button type="button" className="ghost" disabled={locating} onClick={() => void locate()}>
                {locating ? "Finding your place…" : coords ? "Set location again" : "Use my current location"}
              </button>
              <button type="button" className="ghost" disabled={locating} onClick={() => setPickerOpen(true)}>
                Pick on the map
              </button>
            </div>
          )}
          {locErr && (
            <p className="sub" style={{ margin: "8px 0 0", color: "#fca5a5" }}>
              {locErr === "denied"
                ? "Location is not allowed for this app. Turn it on for the browser, or type the address above."
                : locErr === "off"
                  ? "This phone has no location. Type the address above."
                  : locErr === "timeout"
                    ? "The phone took too long to find the place. Try again, or type the address above."
                    : locErr === "noaddress"
                      ? "The map could not name this place. Type the street above, or try again."
                      : "The place could not be read. Try again, or type the address above."}
            </p>
          )}
          <label>What work you do</label>
          <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Serving, kitchen help, vessel washing" />
          <label>Experience</label>
          <textarea value={experience} onChange={(e) => setExperience(e.target.value)} placeholder="3 years of wedding catering work" />
          {err && <p className="err">{err}</p>}
          {pickerOpen && (
            <SpotPicker
              near={[area, districts.find((d) => d.id === (districtIds[0] ?? -1))?.name].filter(Boolean).join(", ")}
              start={pendingSpot ? { lat: pendingSpot.lat, lng: pendingSpot.lng } : coords}
              onCancel={() => setPickerOpen(false)}
              onUse={(spot) => {
                // The point he chose is the answer: it goes straight into the address
                // box, with no second question.
                if (spot.text) setAddress(spot.text);
                setCoords({ lat: spot.lat, lng: spot.lng });
                setLastSpot(spot);
                setPendingSpot(null);
                setLocErr("");
                setPickerOpen(false);
              }}
            />
          )}
          {preview && (
            <></>
          )}
          {!preview && joinAsWorker && profile.role !== "worker" && (
            <></>
          )}
          <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save profile"}</button>
        </div>
      )}
      {saved && <p className="ok">{saved}</p>}

      <RoleSwitch profile={profile} onChanged={onProfileChange} onAddRole={() => setAddingRole(true)} />
    </div>
  );
}

function OpenWork({
  profile,
  districts,
  canVote = true,
  focusJob,
  homeFeed,
}: {
  profile: Profile;
  districts: District[];
  homeFeed?: "owner" | "incharge";
  // Only a worker says "I will come" to a job. Everyone else reads the same list.
  canVote?: boolean;
  onOpenProfile?: () => void;
  // The job a notification opened, which is shown first and ringed.
  focusJob?: string | null;
}) {
  const preview = false;
  const isIncharge = profile.role === "incharge";
  // A worker gets two doors: the points an incharge made for him to take, and the
  // work the agents handed down, which he can look at but not take from here.
  const isWorkerRole = profile.role === "worker";
  const isAgentRole = profile.role === "owner";
  const [door] = useState<"work" | "agent">("work");
  const [open, setOpen] = useState<Job[]>([]);
  const [fill, setFill] = useState<Record<string, { confirmed: number; voted: number; needed: number }>>({});
  const [myApps, setMyApps] = useState<Record<string, string>>({});
  // Who made each point: name, photo, and the role he made it in. It comes through a
  // function, because one role cannot read another role's profile row.
  const [creators, setCreators] = useState<Record<string, { name: string; avatar: string | null; role: string }>>({});
  // The event address, for the works this worker has been added to.
  const [addresses, setAddresses] = useState<Record<string, string>>({});
  // The number the agent put on the work, so the incharge can call him about it.
  const [phones, setPhones] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  // The agent's key on the work he passes down: it is his until the incharge accepts
  // it, and only then can the incharge lock the work as his own.
  const [jobKeys, setJobKeys] = useState<Record<string, { accepted: boolean }>>({});
  // Until the keys are read, the card says nothing about them: it must not say
  // "waiting for the agent's key" over a key that is already there.
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [threadWith, setThreadWith] = useState<{ id: string; name: string } | null>(null);
  // Every work card is small by default; a tap opens the rest of it.
  const [openCard, setOpenCard] = useState<string | null>(null);

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    setErr("");
    await supabase.rpc("close_past_jobs");
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    // An agent's work is his own points: every one he put up, open or over, newest
    // first. A worker's list is what is open to take.
    let rows: Job[] = [];
    if (isAgentRole) {
      const { data, error } = await supabase
        .from("jobs")
        .select("*")
        .eq("owner_id", profile.id)
        .order("work_date", { ascending: false })
        .limit(100);
      if (error) setErr(error.message);
      rows = (data as Job[]) ?? [];
    } else if (isIncharge) {
      // An incharge's work is the agent work passed down to him AND the points he
      // makes himself: his own point must never vanish from the list he runs.
      const [own, passed] = await Promise.all([
        supabase.from("jobs").select("*").eq("owner_id", profile.id).order("work_date", { ascending: true }).limit(100),
        supabase
          .from("jobs")
          .select("*")
          .eq("status", "open")
          .gte("work_date", today)
          .eq("created_by_role", "owner")
          .order("work_date", { ascending: true })
          .limit(100),
      ]);
      if (own.error) setErr(own.error.message);
      if (passed.error) setErr(passed.error.message);
      const seen: Record<string, boolean> = {};
      rows = [...((own.data as Job[]) ?? []), ...((passed.data as Job[]) ?? [])].filter((j) => {
        if (seen[j.id]) return false;
        seen[j.id] = true;
        return true;
      });
      rows.sort((a, b) => (a.work_date < b.work_date ? -1 : a.work_date > b.work_date ? 1 : 0));
    } else {
      const { data, error } = await supabase
        .from("jobs")
        .select("*")
        .eq("status", "open")
        .gte("work_date", today)
        .order("work_date", { ascending: true })
        .limit(100);
      if (error) setErr(error.message);
      rows = (data as Job[]) ?? [];
    }
    // Home shows the one step down the chain and never his own posts: those live in
    // My posts alone.
    if (homeFeed) {
      rows = rows.filter(
        (j) => (j.created_by_role ?? "owner") === homeFeed && !mineByRole(j, profile)
      );
    }
    // Only the districts this person picked, the same rule the whole app follows. His
    // own points are his whatever district they are in, so they are not cut.
    const jobs =
      isAgentRole || isIncharge
        ? rows.filter((j) => mineByRole(j, profile) || viewDistricts(profile).length === 0 || viewDistricts(profile).includes(j.district_id ?? -1))
        : inDistricts(rows, viewDistricts(profile), (j) => j.district_id);
    setOpen(jobs);
    if (jobs.length > 0) {
      const { data: cr } = await supabase.rpc("work_creators", { p_kind: "job", p_ids: jobs.map((j) => j.id) });
      const cmap: Record<string, { name: string; avatar: string | null; role: string }> = {};
      ((cr as { id: string; full_name: string | null; avatar_url: string | null; owner_photo_url: string | null; role: string }[]) ?? []).forEach((r) => {
        cmap[r.id] = { name: r.full_name || "", avatar: r.avatar_url ?? r.owner_photo_url ?? null, role: r.role };
      });
      setCreators(cmap);
    }
    if (jobs.length > 0) {
      const { data: ad } = await supabase
        .from("job_address")
        .select("job_id,address_text,address_door,address_landmark")
        .in("job_id", jobs.map((j) => j.id));
      const amap: Record<string, string> = {};
      ((ad as { job_id: string; address_text: string | null; address_door: string | null; address_landmark: string | null }[]) ?? []).forEach((r) => {
        const line = [r.address_door, r.address_text, r.address_landmark].filter(Boolean).join(", ");
        if (line) amap[r.job_id] = line;
      });
      setAddresses(amap);
      const { data: jc } = await supabase
        .from("job_contact")
        .select("job_id,phone")
        .in("job_id", jobs.map((j) => j.id));
      const pmap: Record<string, string> = {};
      ((jc as { job_id: string; phone: string | null }[]) ?? []).forEach((r) => {
        if (r.phone) pmap[r.job_id] = r.phone;
      });
      setPhones(pmap);
    }
    const { data: jk } = await supabase
      .from("job_keys")
      .select("job_id,accepted_at")
      .eq("incharge_id", profile.id);
    const kmap: Record<string, { accepted: boolean }> = {};
    ((jk as { job_id: string; accepted_at: string | null }[]) ?? []).forEach((r) => {
      kmap[r.job_id] = { accepted: r.accepted_at !== null };
    });
    setJobKeys(kmap);
    setKeysLoaded(true);
    const { data: f } = await supabase.rpc("job_fill");
    const fmap: Record<string, { confirmed: number; voted: number; needed: number }> = {};
    ((f as { job_id: string; confirmed: number; voted: number; needed: number }[]) ?? []).forEach((r) => {
      fmap[r.job_id] = { confirmed: r.confirmed, voted: r.voted, needed: r.needed };
    });
    setFill(fmap);
    // A removed row is not a vote: the worker can say I'll come again.
    const { data: mine } = await supabase
      .from("job_applications")
      .select("job_id,status")
      .eq("worker_id", profile.id)
      .in("status", ["applied", "accepted"]);
    const map: Record<string, string> = {};
    ((mine as { job_id: string; status: string }[]) ?? []).forEach((r) => {
      map[r.job_id] = r.status;
    });
    setMyApps(map);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  const vote = async (job: Job) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { data, error } = await supabase.rpc("vote_for_job", { p_job: job.id });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "full") return setErr("Catering full. This event has enough people now.");
    if (data === "closed") return setErr("This event is closed.");
    // Never say it is noted unless the server really took it: reload and show the truth.
    if (data !== "ok") {
      void load();
      return setErr(data === "already" ? "You have already said you will come for this one." : "Could not save this. Please try again.");
    }
    setMyApps((p) => ({ ...p, [job.id]: "applied" }));
    setSaved("Noted. The incharge will message you to confirm, and then add you to the event group.");
    void load();
  };

  // The same button has to work the other way: a worker who tapped by mistake, or who
  // cannot come after all, takes his name back off the event.
  // An incharge takes a piece of work that came down the chain, and it is his from
  // then on: nobody else is offered it while it is taken.
  const claim = async (job: Job) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { data, error } = await supabase.rpc("claim_job", { p_job: job.id });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "taken") return setErr("Another incharge took this work already.");
    if (data === "closed") return setErr("This work is closed.");
    // Only the work an agent passes down carries that key: another incharge's own point
    // is not his to take.
    if (data === "not-agent-work") return setErr("Only the work an agent passes down can be taken. This post was written by an incharge.");
    if (data === "not-accepted") return setErr("Accept the agent's key first, then the work is yours to lock.");
    setSaved("This work is yours now. Other incharges still see it, marked taken, and cannot take it from you.");
    void load();
  };

  const unvote = async (job: Job) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { data, error } = await supabase.rpc("unvote_for_job", { p_job: job.id });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "denied") return setErr("The incharge already added you to this event group. Message him to take you out.");
    setMyApps((p) => {
      const next = { ...p };
      delete next[job.id];
      return next;
    });
    setSaved("Noted. You can say I will come again any time.");
    void load();
  };

  // A worker's home is the work itself: what is coming up, and who runs it. Nothing
  // here creates a service point; only an incharge does that.
  // No doors and no chips: every point open to him sits in one list.
  const shown = open;

  return (
    <div>
      {(err || saved) && (
        <div className="card">
          {err && <p className="err">{err}</p>}
          {saved && <p className="ok">{saved}</p>}
        </div>
      )}

      {loading && <></>}
      {/* An empty list says nothing here: only a worker with no district is told why
          nothing can reach him, because that one needs his own fix. */}
      {!loading && shown.length === 0 && isWorkerRole && viewDistricts(profile).length === 0 && (
        <p className="empty">
          Your profile has no district, so no work can reach you. Add your district in your profile.
        </p>
      )}

      <div className="list">
        {(focusJob ? [...shown].sort((a, b) => (a.id === focusJob ? -1 : b.id === focusJob ? 1 : 0)) : shown).map((j) => {
          const who = [j.area, districtName(j.district_id)].filter(Boolean).join(", ");
          const f = fill[j.id];
          const full = f ? f.confirmed >= f.needed : false;
          const mine = myApps[j.id];
          // Agent work is for looking at: no creator's profile and no buttons.
          const agentDoor = isWorkerRole && door === "agent";
          const opened = openCard === j.id;
          // Work this incharge has locked is his: it goes small and says so, and the
          // talk with the agent stays one tap away.
          const lockedMine = isIncharge && j.claimed_by === profile.id && !isPast(j.work_date);
          if (lockedMine && !opened) {
            return (
              <div className={j.id === focusJob ? "item focus-item" : "item"} key={j.id}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div
                    onClick={() => setOpenCard(j.id)}
                    style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                  >
                    <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 13 }}>
                      {[shortDate(j.work_date), j.time_slot ?? ""].filter(Boolean).join(" · ")}
                    </div>
                    <h3 style={{ margin: "2px 0 0", fontSize: 15 }}>{"\u{1F512} "}{j.work}</h3>
                    <div className="meta">{"Locked \u00b7 yours"}</div>
                  </div>
                  <button
                    className="ghost small"
                    style={{ width: "auto" }}
                    onClick={() => setThreadWith({ id: j.owner_id, name: creators[j.id]?.name || "Agent" })}
                  >
                    Message
                  </button>
                </div>
              </div>
            );
          }
          return (
            <div className={j.id === focusJob ? "item focus-item" : "item"} key={j.id}>
              {/* Small by default: the day, the work and who runs it. The rest opens on
                  a tap, the same on every card in the app. */}
              <div onClick={() => setOpenCard(opened ? null : j.id)} style={{ cursor: "pointer" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15, flex: 1 }}>
                    {[shortDate(j.work_date), j.time_slot ?? ""].filter(Boolean).join(" · ")}
                  </div>
                  <span className="tag" style={{ color: "var(--muted)" }}>{opened ? "\u2303" : "\u2304"}</span>
                </div>
                <h3 style={{ marginTop: 4 }}>{j.work}</h3>
                <div className="meta">{who} · {j.people_needed} people needed</div>
              </div>
              {/* Who put this point up: his photo, his name and the role he made it in.
                  Agent work carries no agent profile: the worker only sees the work. */}
              {opened && !agentDoor && (
              <div className="meta" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                {creators[j.id]?.avatar ? (
                  <img className="avatar" style={{ width: 28, height: 28 }} src={creators[j.id].avatar ?? ""} alt="" />
                ) : (
                  <div className="avatar empty-avatar" style={{ width: 28, height: 28, fontSize: 12 }}>
                    {initials(creators[j.id]?.name || "?")}
                  </div>
                )}
                <span>{creators[j.id]?.name || "heartyhands"}</span>
                <span className="tag">{ROLE_LABEL[(creators[j.id]?.role ?? "incharge") as Role]}</span>
              </div>
              )}
              {opened && addresses[j.id] && (
                <div className="meta" style={{ marginTop: 2 }}>
                  <span style={{ color: "var(--text)" }}>Event address: </span>
                  {addresses[j.id]}
                </div>
              )}
              {j.rate_per_person ? (
                <div className="meta" style={{ marginTop: 4, fontWeight: 600 }}>
                  {`Your pay ₹${Number(j.rate_per_person).toLocaleString("en-IN")} · ${j.people_needed} people for this event`}
                </div>
              ) : null}
              {/* Same line as on Points: no fare says so instead of vanishing. */}
              {opened && (
                <div className="meta" style={{ marginTop: 2 }}>
                  {j.travel_fare === null || j.travel_fare === undefined || Number(j.travel_fare) === 0
                    ? "No bus fare"
                    : `Travel fare ₹${Number(j.travel_fare).toLocaleString("en-IN")} per person`}
                </div>
              )}
              {opened && j.pay_note && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{j.pay_note}</p>}
              {opened && !agentDoor && f && (
                <div className="meta" style={{ marginTop: 4 }}>
                  {`${f.confirmed} of ${f.needed} confirmed`}
                  {f.voted > f.confirmed ? ` · ${f.voted} said they will come` : ""}
                </div>
              )}
              {opened && !agentDoor && full && <p className="ok" style={{ margin: "6px 0 0" }}>Catering full</p>}
              {!agentDoor && isIncharge && !isPast(j.work_date) && (
                j.claimed_by === profile.id ? (
                  <p className="ok" style={{ margin: "8px 0 0" }}>
                    {j.assigned_by ? "Given to you by the agent · yours to run" : "Taken by you as Incharge"}
                  </p>
                ) : j.claimed_by ? (
                  <p className="meta" style={{ margin: "8px 0 0" }}>Taken by another incharge</p>
                ) : mineByRole(j, profile) ? (
                  <p className="meta" style={{ margin: "8px 0 0" }}>Your own work</p>
                ) : jobKeys[j.id] && !jobKeys[j.id].accepted ? (
                  // The key is taken in the chat it arrived in, never on a card.
                  <p className="meta" style={{ margin: "8px 0 0" }}>
                    🔑 The agent sent you the key. Accept it in your chat with him.
                  </p>
                ) : jobKeys[j.id] && jobKeys[j.id].accepted ? (
                  <button style={{ marginTop: 10 }} disabled={busy || preview} onClick={() => void claim(j)}>
                    🔒 Lock this work
                  </button>
                ) : keysLoaded ? (
                  <p className="meta" style={{ margin: "8px 0 0" }}>Waiting for the agent&apos;s key</p>
                ) : (
                  <></>
                )
              )}
              <a
                className="ghost small"
                style={{ display: "block", textAlign: "center", marginTop: 10, textDecoration: "none" }}
                href={whatsappShare([
                  `heartyhands · ${j.work}`,
                  [prettyDate(j.work_date), j.time_slot ?? ""].filter(Boolean).join(" · "),
                  [j.area, districtName(j.district_id)].filter(Boolean).join(", "),
                  addresses[j.id] ? `Place: ${addresses[j.id]}` : "",
                  `${j.people_needed} people`,
                  j.rate_per_person ? `\u20b9${Number(j.rate_per_person).toLocaleString("en-IN")} per person` : "",
                  "https://arasanalza610-glitch.github.io/Caterconnect/",
                ])}
                target="_blank"
                rel="noreferrer"
              >
                Share on WhatsApp
              </a>
              {/* The same two things the customer has with the agent: his number to
                  call, and the talk. Then the key, then the lock. */}
              {isIncharge && j.created_by_role === "owner" && !mineByRole(j, profile) && (
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  {phones[j.id] && (
                    <a className="call" href={"tel:" + phones[j.id]} style={{ flex: 1 }}>
                      {`Call ${phones[j.id]}`}
                    </a>
                  )}
                  <button
                    className="ghost small"
                    style={{ flex: 1 }}
                    onClick={() => setThreadWith({ id: j.owner_id, name: creators[j.id]?.name || "Agent" })}
                  >
                    Message
                  </button>
                </div>
              )}
              {agentDoor ? (
                <></>
              ) : isPast(j.work_date) ? (
                <></>
              ) : mine === "accepted" ? (
                // The group is joined as the worker role. Any other role on the card
                // says nothing about it, so one role never speaks for another.
                profile.role === "worker" ? (
                  <p className="ok" style={{ margin: "8px 0 0" }}>You are in the group for this event.</p>
                ) : (
                  <></>
                )
              ) : mine && canVote ? (
                <div style={{ marginTop: 10 }}>
                  <p className="ok" style={{ margin: "0 0 8px" }}>
                    You&apos;re coming · waiting for the incharge to confirm
                  </p>
                  <button className="ghost small" disabled={busy || preview} onClick={() => void unvote(j)}>
                    I&apos;m not coming
                  </button>
                </div>
              ) : mine ? (
                <p className="ok" style={{ margin: "8px 0 0" }}>
                  I&apos;ll come · waiting for the incharge to message and confirm
                </p>
              ) : full || !canVote ? (
                <></>
              ) : (
                <button style={{ marginTop: 10 }} disabled={busy || preview} onClick={() => void vote(j)}>
                  I&apos;ll come
                </button>
              )}
            </div>
          );
        })}
      </div>

      {threadWith && (
        <div className="sheet" onClick={() => setThreadWith(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <Thread
              profile={profile}
              other={threadWith.id}
              otherName={threadWith.name}
              otherRole="owner"
              onClose={() => setThreadWith(null)}
            />
          </div>
        </div>
      )}

    </div>
  );
}
