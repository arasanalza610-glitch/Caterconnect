import { useState } from "react";
import { supabase } from "./supabase";
import { SERVICE_TYPES, uploadPhoto, uploadWorkerPhoto } from "./types";
import type { Business, District, Profile, Role } from "./types";

export function AuthScreen() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setNote("");
    setBusy(true);
    if (mode === "up") {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() } },
      });
      setBusy(false);
      if (error) return setErr(error.message);
      if (!data.session) setNote("Account made. Check your email to confirm, then log in.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setErr(error.message);
  };

  return (
    <div className="app">
      <h1>CaterConnect</h1>
      <p className="sub">Catering customers, catering contractors and catering workers, district by district.</p>
      <form className="card" onSubmit={submit}>
        <h2>{mode === "in" ? "Log in" : "Create an account"}</h2>
        {mode === "up" && (
          <>
            <label>Your name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" required />
          </>
        )}
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
        <label>Password</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" autoComplete={mode === "in" ? "current-password" : "new-password"} required />
        {err && <p className="err">{err}</p>}
        {note && <p className="ok">{note}</p>}
        <button disabled={busy}>{busy ? "Please wait…" : mode === "in" ? "Log in" : "Create account"}</button>
        <button type="button" className="ghost" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); setNote(""); }}>
          {mode === "in" ? "New here? Create an account" : "Already have an account? Log in"}
        </button>
      </form>
    </div>
  );
}

function DistrictPicker({
  districts,
  districtId,
  setDistrictId,
}: {
  districts: District[];
  districtId: string;
  setDistrictId: (v: string) => void;
}) {
  return (
    <>
      <label>District</label>
      <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
        <option value="">Choose district</option>
        {districts.map((d) => (
          <option key={d.id} value={d.id}>{d.name}</option>
        ))}
      </select>
    </>
  );
}

function PhotoPicker({
  photos,
  setPhotos,
  max,
  person,
  onPhotoOk,
}: {
  photos: string[];
  setPhotos: (v: string[]) => void;
  max: number;
  person?: boolean;
  onPhotoOk?: (v: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const add = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setErr("");
    setNote("");
    try {
      const { data } = await supabase.auth.getUser();
      const uid = data.user?.id;
      if (!uid) throw new Error("Please log in again");
      const next: string[] = [];
      for (const file of Array.from(files).slice(0, max - photos.length)) {
        if (person) {
          const res = await uploadWorkerPhoto(file, uid);
          next.push(res.url);
          onPhotoOk?.(res.photoOk);
          if (!res.checked) setNote("Photo saved, but we could not check it here. The platform will look at it.");
        } else {
          next.push(await uploadPhoto(file, uid));
        }
      }
      setPhotos([...photos, ...next].slice(0, max));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setBusy(false);
  };

  return (
    <div>
      <label>{max === 1 ? (person ? "Photo of yourself" : "Your photo") : "Photos (1 or 2)"}</label>
      <div className="thumbs">
        {photos.map((p) => (
          <div className="thumb" key={p}>
            <img src={p} alt="" />
            <button
              type="button"
              className="link tiny"
              onClick={() => {
                setPhotos(photos.filter((x) => x !== p));
                if (person) onPhotoOk?.(false);
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      {photos.length < max && (
        <label className="upload">
          <span>{busy ? "Checking photo…" : "Add photo"}</span>
          <input type="file" accept="image/*" capture="user" onChange={(e) => void add(e.target.files)} disabled={busy} />
        </label>
      )}
      {person && <p className="sub" style={{ margin: "6px 0 0" }}>Use a real photo of your face. A picture of a shop, a logo or a dish is not accepted.</p>}
      {note && <p className="ok">{note}</p>}
      {err && <p className="err">{err}</p>}
    </div>
  );
}

export function RoleGate({
  profile,
  districts,
  onDone,
}: {
  profile: Profile;
  districts: District[];
  onDone: () => Promise<void>;
}) {
  const [picked, setPicked] = useState<Role | null>(null);

  if (picked === "worker") return <WorkerSetup profile={profile} districts={districts} onDone={onDone} onBack={() => setPicked(null)} />;
  if (picked === "customer") return <CustomerSetup profile={profile} onDone={onDone} onBack={() => setPicked(null)} />;
  if (picked === "owner") return <ContractorApply profile={profile} districts={districts} onDone={onDone} onBack={() => setPicked(null)} />;

  return (
    <div className="app">
      <h1>Who are you?</h1>
      <p className="sub">Pick one to continue. This decides what you see inside CaterConnect.</p>

      <button className="choice" onClick={() => setPicked("worker")}>
        <span className="choice-ico">👷</span>
        <span>
          <b>Worker</b>
          <span className="choice-sub">I work in catering jobs. Join straight away, no approval needed.</span>
        </span>
      </button>

      <button className="choice" onClick={() => setPicked("owner")}>
        <span className="choice-ico">🍲</span>
        <span>
          <b>Contractor</b>
          <span className="choice-sub">I take catering contracts. Your shop details go to the platform for approval first.</span>
        </span>
      </button>

      <button className="choice" onClick={() => setPicked("customer")}>
        <span className="choice-ico">📞</span>
        <span>
          <b>Customer</b>
          <span className="choice-sub">I need catering. Just your name and phone, then straight in.</span>
        </span>
      </button>

      <p className="sub" style={{ marginTop: 16 }}>You are signed in as {profile.full_name || "your account"}.</p>
    </div>
  );
}

function BackBar({ onBack }: { onBack?: () => void }) {
  if (!onBack) return null;
  return (
    <button className="link" onClick={onBack} style={{ marginBottom: 8 }}>
      Back
    </button>
  );
}

function WorkerSetup({
  profile,
  districts,
  onDone,
  onBack,
}: {
  profile: Profile;
  districts: District[];
  onDone: () => Promise<void>;
  onBack?: () => void;
}) {
  const [name, setName] = useState(profile.full_name ?? "");
  const [age, setAge] = useState(profile.age ? String(profile.age) : "");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [skills, setSkills] = useState(profile.skills ?? "");
  const [experience, setExperience] = useState(profile.experience ?? "");
  const [photos, setPhotos] = useState<string[]>(profile.avatar_url ? [profile.avatar_url] : []);
  const [photoOk, setPhotoOk] = useState(profile.photo_ok);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const save = async () => {
    setErr("");
    if (!name.trim()) return setErr("Put your name");
    const ageNum = Number(age);
    if (!age || Number.isNaN(ageNum) || ageNum < 14 || ageNum > 85) return setErr("Put your age (14 to 85)");
    if (!districtId) return setErr("Pick your district");
    if (!area.trim()) return setErr("Type your area or town");
    if (!phone.trim()) return setErr("Put a phone number so contractors can reach you");
    if (!photos[0]) return setErr("Add a photo of yourself. A worker cannot join without one.");
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: name.trim(),
        age: ageNum,
        district_id: Number(districtId),
        area: area.trim(),
        phone: phone.trim(),
        skills: skills.trim() || null,
        experience: experience.trim() || null,
        avatar_url: photos[0] ?? null,
        photo_ok: photoOk,
        role: "worker",
        role_chosen: true,
      })
      .eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    await onDone();
  };

  return (
    <div className="app">
      <BackBar onBack={onBack} />
      <h1>Your worker profile</h1>
      <p className="sub">All of these are needed to join as a worker: a photo of yourself, your name, age, district, area and phone.</p>
      <div className="card">
        <PhotoPicker photos={photos} setPhotos={setPhotos} max={1} person onPhotoOk={setPhotoOk} />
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
        <DistrictPicker districts={districts} districtId={districtId} setDistrictId={setDistrictId} />
        <label>Area or town</label>
        <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="For example, Anna Nagar" />
        <label>What work you do</label>
        <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Serving, kitchen help, vessel washing" />
        <label>Experience</label>
        <textarea value={experience} onChange={(e) => setExperience(e.target.value)} placeholder="3 years of wedding catering work" />
        {err && <p className="err">{err}</p>}
        <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Join as a worker"}</button>
      </div>
    </div>
  );
}

function CustomerSetup({
  profile,
  onDone,
  onBack,
}: {
  profile: Profile;
  onDone: () => Promise<void>;
  onBack?: () => void;
}) {
  const [name, setName] = useState(profile.full_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const save = async () => {
    setErr("");
    if (!name.trim()) return setErr("Put your name");
    if (!phone.trim()) return setErr("Put your phone number so contractors can call you");
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: name.trim(), phone: phone.trim(), role: "customer", role_chosen: true })
      .eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    await onDone();
  };

  return (
    <div className="app">
      <BackBar onBack={onBack} />
      <h1>Your details</h1>
      <p className="sub">Only your name and phone. That is all we need, so the caterer can call you back.</p>
      <div className="card">
        <label>Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <label>Phone</label>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
        {err && <p className="err">{err}</p>}
        <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Continue"}</button>
      </div>
    </div>
  );
}

export function ContractorApply({
  profile,
  districts,
  onDone,
  onBack,
}: {
  profile: Profile;
  districts: District[];
  onDone: () => Promise<void>;
  onBack?: () => void;
}) {
  const [name, setName] = useState("");
  const [ownerName, setOwnerName] = useState(profile.full_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [description, setDescription] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [minPlates, setMinPlates] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [proofNote, setProofNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const toggleType = (t: string) => setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const submit = async () => {
    setErr("");
    if (!name.trim()) return setErr("Your shop or business name is the main thing. Put it in.");
    if (!ownerName.trim()) return setErr("Put your name");
    if (!phone.trim()) return setErr("Put a phone number customers can call");
    if (!districtId) return setErr("Pick your district");
    if (!area.trim()) return setErr("Type your area");
    if (photos.length === 0) return setErr("Add at least one photo of your shop or your work as proof");
    setBusy(true);

    const { error: pErr } = await supabase
      .from("profiles")
      .update({
        full_name: ownerName.trim(),
        phone: phone.trim(),
        district_id: Number(districtId),
        area: area.trim(),
        role: "owner",
        role_chosen: true,
      })
      .eq("id", profile.id);
    if (pErr) {
      setBusy(false);
      return setErr(pErr.message);
    }

    const { error } = await supabase.from("businesses").insert({
      owner_id: profile.id,
      name: name.trim(),
      description: description.trim() || null,
      district_id: Number(districtId),
      area: area.trim(),
      phone: phone.trim(),
      service_types: types,
      min_plates: minPlates ? Number(minPlates) : null,
      active: true,
      photos,
      proof_note: proofNote.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(error.message);
    await onDone();
  };

  return (
    <div className="app">
      <BackBar onBack={onBack} />
      <h1>Contractor sign up</h1>
      <p className="sub">
        Fill your shop details and add a photo as proof. After you send it, the platform owner checks it and lets you in.
        You cannot get inside until it is approved.
      </p>
      <div className="card">
        <label>Shop or business name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="For example, Sri Balaji Catering" />
        <label>Your name</label>
        <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Your name" />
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
        <DistrictPicker districts={districts} districtId={districtId} setDistrictId={setDistrictId} />
        <label>Area</label>
        <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
        <label>What you cook</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Veg and non-veg, wedding feasts, 200 to 2000 plates" />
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
        <PhotoPicker photos={photos} setPhotos={setPhotos} max={2} />
        <label>Anything the platform should know</label>
        <input value={proofNote} onChange={(e) => setProofNote(e.target.value)} placeholder="FSSAI number, years in business, area of work" />
        {err && <p className="err">{err}</p>}
        <button disabled={busy} onClick={() => void submit()}>{busy ? "Sending…" : "Send for approval"}</button>
      </div>
    </div>
  );
}

export function PendingHold({ profile, business }: { profile: Profile; business: Business }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const rejected = business.status === "rejected";

  const resubmit = async () => {
    setBusy(true);
    setErr("");
    const { error } = await supabase.rpc("resubmit_business", { business_id: business.id });
    setBusy(false);
    if (error) return setErr(error.message);
    window.location.reload();
  };

  return (
    <div className="app">
      <div className="head">
        <div>
          <h1>CaterConnect</h1>
          <div className="who">{profile.full_name || "You"} · Contractor</div>
        </div>
        <button className="link" onClick={() => void supabase.auth.signOut()}>Sign out</button>
      </div>
      <div className="card">
        <h2>{rejected ? "Your request was not accepted" : "Your request has been sent"}</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          {rejected
            ? "The platform owner did not approve " + business.name + ". You cannot get inside the site until it is approved."
            : "We sent " + business.name + " to the platform owner. Once they accept it, you can get inside. Until then you cannot see the site."}
        </p>
        <p className="sub" style={{ margin: 0 }}>
          Status: <b style={{ color: "#fca5a5" }}>{rejected ? "Not approved" : "Waiting for the owner to accept"}</b>
        </p>
        {err && <p className="err">{err}</p>}
        {rejected && (
          <button disabled={busy} onClick={() => void resubmit()}>{busy ? "Sending…" : "Send for approval again"}</button>
        )}
      </div>
    </div>
  );
}

export function RemovedScreen({ onSignOut }: { onSignOut: () => void }) {
  return (
    <div className="app">
      <h1>CaterConnect</h1>
      <div className="card">
        <h2>Your account was removed</h2>
        <p className="sub" style={{ margin: 0 }}>
          The platform owner removed this account from CaterConnect. If you think this is a mistake, contact the platform.
        </p>
        <button className="ghost" onClick={onSignOut}>Sign out</button>
      </div>
    </div>
  );
}
