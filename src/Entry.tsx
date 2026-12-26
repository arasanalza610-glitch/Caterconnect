import { useState } from "react";
import { useBackHandler } from "./back";
import { ROLE_LABEL } from "./types";
import { supabase } from "./supabase";
import { canInstall, isIosDevice, promptInstall } from "./install";
import { CropSheet } from "./Crop";
import { PhotoInput } from "./PhotoInput";
import { SERVICE_TYPES, uploadPhoto, uploadWorkerPhoto } from "./types";
import { LANG_LABEL, useLang } from "./i18n";
import type { Lang } from "./i18n";
import type { Business, District, Profile, Role } from "./types";

export function AuthScreen({
  recovery,
  onRecoveryDone,
}: {
  recovery?: boolean;
  onRecoveryDone?: () => void;
} = {}) {
  // A brand-new person opens on the sign-up form; someone who already has an account
  // is one tap away on "Already have an account? Log in".
  const [mode, setMode] = useState<"in" | "up" | "reset">(recovery ? "in" : "up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  // The password can be looked at while it is typed: a hidden typo is the most
  // common reason a right password will not let a person in.
  const [showPw, setShowPw] = useState(false);

  const plain = (message: string) =>
    /invalid login credentials/i.test(message) ? "Wrong email or password." : message;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setNote("");
    setBusy(true);
    // One rule only: six characters. No capital, symbol or number needed.
    if ((mode === "up" || recovery) && password.length < 6) {
      setBusy(false);
      return setErr("Password must be at least 6 characters.");
    }
    if (recovery) {
      const { error } = await supabase.auth.updateUser({ password });
      setBusy(false);
      if (error) return setErr(error.message);
      setNote("Password changed.");
      onRecoveryDone?.();
      return;
    }
    if (mode === "reset") {
      const back = window.location.origin + window.location.pathname;
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: back });
      setBusy(false);
      if (error) return setErr(error.message);
      return setNote("A reset link is on its way to that email.");
    }
    if (mode === "up") {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() } },
      });
      setBusy(false);
      if (error) return setErr(plain(error.message));
      if (!data.session) setNote("Account made. Check your email to confirm, then log in.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setErr(plain(error.message));
  };

  const heading = recovery ? "Set a new password" : mode === "up" ? "Create an account" : mode === "reset" ? "Reset your password" : "Log in";
  const action = recovery ? "Save password" : mode === "up" ? "Create account" : mode === "reset" ? "Send reset link" : "Log in";

  return (
    // The way in is English on purpose: the language is picked after the account
    // is made, so these screens must not be translated.
    <div className="app" data-no-i18n>
      <h1>heartyhands</h1>
      <></>
      <form className="card" onSubmit={submit}>
        <h2>{heading}</h2>
        {mode === "up" && !recovery && (
          <>
            <label>Your name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" required />
          </>
        )}
        {!recovery && (
          <>
            <label>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
            />
          </>
        )}
        {mode !== "reset" && (
          <>
            <label>Password</label>
            <input
              type={showPw ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "in" && !recovery ? "Your password" : "At least 6 characters"}
              autoComplete={mode === "in" && !recovery ? "current-password" : "new-password"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
            />
            <button type="button" className="link tiny" style={{ width: "auto", margin: "4px 0 0" }} onClick={() => setShowPw(!showPw)}>
              {showPw ? "Hide password" : "Show password"}
            </button>
          </>
        )}
        {err && <p className="err">{err}</p>}
        {note && <p className="ok">{note}</p>}
        <button disabled={busy}>{busy ? "Please wait…" : action}</button>
        {!recovery && mode === "in" && (
          <button type="button" className="ghost" onClick={() => { setMode("reset"); setErr(""); setNote(""); }}>
            Forgot password?
          </button>
        )}
        {!recovery && (
          <button
            type="button"
            className="ghost"
            onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); setNote(""); }}
          >
            {mode === "in" ? "New here? Create an account" : "Already have an account? Log in"}
          </button>
        )}
        {/* A first visitor on a phone gets the install offer here, before signing up:
            the app on the home screen is what he came for. */}
        {!recovery && (
          <button
            type="button"
            className="ghost"
            onClick={async () => {
              const out = await promptInstall();
              setErr("");
              setNote(
                out === "ok"
                  ? ""
                  : isIosDevice()
                  ? "On an iPhone: tap the Share button at the bottom, then Add to Home Screen."
                  : "Open the browser menu (three dots) and tap Install app or Add to Home screen."
              );
            }}
          >
            {canInstall() ? "Install the app" : "How to install"}
          </button>
        )}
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
  const [pending, setPending] = useState<File | null>(null);

  const upload = async (file: File) => {
    setBusy(true);
    setErr("");
    setNote("");
    try {
      const { data } = await supabase.auth.getUser();
      const uid = data.user?.id;
      if (!uid) throw new Error("Please log in again");
      const next: string[] = [];
      if (person) {
        const res = await uploadWorkerPhoto(file, uid);
        next.push(res.url);
        onPhotoOk?.(res.photoOk);
        if (!res.checked) setNote("Photo saved, but we could not check it here. The platform will look at it.");
      } else {
        next.push(await uploadPhoto(file, uid));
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
        <PhotoInput label={busy ? "Checking photo…" : "Add photo"} disabled={busy} onPick={(f) => setPending(f)} />
      )}
      {pending && (
        <CropSheet
          file={pending}
          onCancel={() => setPending(null)}
          onDone={(blob) => {
            const framed = new File([blob], "photo.jpg", { type: "image/jpeg" });
            setPending(null);
            void upload(framed);
          }}
        />
      )}
      {person && <></>}
      {note && <p className="ok">{note}</p>}
      {err && <p className="err">{err}</p>}
    </div>
  );
}

// The one screen a new account sees before anything else: the language it will be
// read in. Tapping a row is the whole choice, and the page switches as it is tapped.
export function LanguageGate({ profile, onDone }: { profile: Profile; onDone: () => void | Promise<void> }) {
  const { lang, setLang } = useLang();
  const [busy, setBusy] = useState(false);
  const pick = async (l: Lang) => {
    setLang(l);
    if (busy) return;
    setBusy(true);
    await supabase.from("profiles").update({ language: l, language_chosen: true }).eq("id", profile.id);
    await onDone();
  };
  return (
    <div className="app">
      <h1>Choose your language</h1>
      <div className="setlist" data-no-i18n>
        {(["ta", "en", "mix"] as Lang[]).map((l) => (
          <button
            key={l}
            type="button"
            className="setrow"
            aria-pressed={l === lang}
            disabled={busy}
            onClick={() => void pick(l)}
          >
            <span>{LANG_LABEL[l]}</span>
            {l === lang ? <span className="setval">✓</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

export function RoleGate({
  profile,
  districts,
  onDone,
  mode = "signup",
  held = [],
  onCancel,
}: {
  profile: Profile;
  districts: District[];
  onDone: () => Promise<void>;
  mode?: "signup" | "add";
  held?: string[];
  onCancel?: () => void;
}) {
  const [picked, setPicked] = useState<Role[]>([]);
  const [queue, setQueue] = useState<Role[]>([]);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // One line per role, written in English: the language layer turns it into Tamil
  // when Tamil is the chosen language, so nothing is shown twice.
  const offers: { role: Role; title: string; titleTa: string; sub: string; subTa: string; ico: string }[] = [
    {
      role: "owner",
      title: "Agent",
      titleTa: "Agent",
      sub: "I take catering contracts. Your shop details go to the platform for approval first.",
      subTa: "I take catering contracts. Your shop details go to the platform for approval first.",
      ico: "🍲",
    },
    {
      role: "worker",
      title: "Worker",
      titleTa: "Worker",
      sub: "I work in catering jobs. Join straight away, no approval needed.",
      subTa: "I work in catering jobs. Join straight away, no approval needed.",
      ico: "👷",
    },
    // The Add role list keeps the word Customer here; everywhere else the role is
    // labelled Work.
    {
      role: "customer",
      title: "Customer",
      titleTa: "Customer",
      sub: "I need catering. Straight in, no profile to fill.",
      subTa: "I need catering. Straight in, no profile to fill.",
      ico: "📞",
    },
  ];
  // One more way to come in as a customer. The name for it is not decided yet, so it
  // shows as a placeholder and cannot be picked.
  const extraOffer = { title: "New role", sub: "Coming soon", ico: "✨" };
  const available = offers.filter((o) => !held.includes(o.role));

  const toggle = (role: Role) =>
    setPicked((prev) => (prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]));

  // The queue is passed in rather than read from state: a fresh pick has not landed
  // in state yet, and reading the old empty queue skipped every role's own form.
  const finishAll = async (q: Role[]) => {
    // Land in a role that is usable straight away: a contractor still waiting for
    // approval should not be the role the app opens on.
    const ready = q.find((r) => r !== "owner") ?? q[0];
    if (ready) await supabase.rpc("set_active_role", { p_role: ready });
    await onDone();
  };

  const runFrom = async (q: Role[], start: number) => {
    let i = start;
    while (i < q.length && q[i] === "customer") {
      await supabase.from("profiles").update({ role: "customer", role_chosen: true }).eq("id", profile.id);
      i += 1;
    }
    if (i >= q.length) {
      await finishAll(q);
      return;
    }
    setStep(i);
  };

  const start = async () => {
    setErr("");
    if (picked.length === 0) return setErr("Pick at least one");
    setBusy(true);
    const order: Role[] = (["owner", "worker", "customer"] as Role[]).filter((r) => picked.includes(r));
    setQueue(order);
    setBusy(false);
    await runFrom(order, 0);
  };

  if (queue.length > 0) {
    const current = queue[step];
    if (current === "worker") {
      return <WorkerSetup profile={profile} districts={districts} onDone={() => runFrom(queue, step + 1)} onBack={mode === "add" ? onCancel : undefined} />;
    }
    if (current === "owner") {
      return <ContractorApply profile={profile} districts={districts} onDone={() => runFrom(queue, step + 1)} onBack={mode === "add" ? onCancel : undefined} />;
    }
  }

  return (
    <div className="app">
      <h1>{mode === "add" ? "Add a role" : "Who are you?"}</h1>
      <p className="sub">
        {mode === "add"
          ? "Pick what else you want to do on heartyhands. Each one has its own details, one at a time."
          : "Pick everything you do. You can pick more than one, and switch between them later."}
      </p>

      {available.map((o) => (
        <button
          key={o.role}
          className={picked.includes(o.role) ? "choice on" : "choice"}
          aria-pressed={picked.includes(o.role)}
          onClick={() => toggle(o.role)}
        >
          <span className="choice-ico">{o.ico}</span>
          <span>
            <b>
              {o.title}
              {picked.includes(o.role) ? " ✓" : ""}
            </b>
            <span className="choice-sub">{o.sub}</span>
          </span>
        </button>
      ))}

      <button type="button" className="choice" disabled aria-disabled="true">
        <span className="choice-ico">{extraOffer.ico}</span>
        <span>
          <b>{extraOffer.title}</b>
          <span className="choice-sub">{extraOffer.sub}</span>
        </span>
      </button>

      {available.length === 0 && <></>}

      {err && <p className="err">{err}</p>}
      <button disabled={busy || picked.length === 0} onClick={() => void start()}>
        {busy ? "Starting…" : mode === "add" ? "Add" : "Continue"}
      </button>
      {mode === "add" && onCancel && (
        <button className="ghost" onClick={onCancel}>Cancel</button>
      )}
      <p className="sub" style={{ marginTop: 16 }}>
        {`Signed in as ${profile.full_name || "your account"}.`}
      </p>
    </div>
  );
}

function useBackBar(onBack?: () => void) {
  useBackHandler("Back", onBack);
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

  useBackBar(onBack);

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
      {null}
      <h1>Your worker profile</h1>
      <></>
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
  const [photos, setPhotos] = useState<string[]>([]);
  const [proofNote, setProofNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useBackBar(onBack);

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
        avatar_url: photos[0] ?? null,
        photo_ok: false,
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

      <h1>Agent sign up</h1>
      <></>
      <div className="card">
        <label>Shop or business name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="For example, Sri Balaji Catering" />
        <label>Your name</label>
        <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Your name" />
        <label>Phone</label>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
        <DistrictPicker districts={districts} districtId={districtId} setDistrictId={setDistrictId} />
        <label>Area</label>
        <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
        <label>Bio</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Family catering since 2010, wedding feasts, veg and non-veg" />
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

export function PendingHold({
  profile,
  business,
  others = [],
  onSwitch,
}: {
  profile: Profile;
  business: Business;
  others?: string[];
  onSwitch?: (role: string) => void;
}) {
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
          <h1>heartyhands</h1>
          <div className="who">{profile.full_name || "You"} · Agent</div>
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
      {others.length > 0 && onSwitch && (
        <div className="card">
          <h2>Use heartyhands meanwhile</h2>
          <></>
          <div>
            {others.map((r) => (
              <button key={r} type="button" className="chip" onClick={() => onSwitch(r)}>
                {ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? r}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function RemovedScreen({ onSignOut }: { onSignOut: () => void }) {
  return (
    <div className="app">
      <h1>heartyhands</h1>
      <div className="card">
        <h2>Your account was removed</h2>
        <></>
        <button className="ghost" onClick={onSignOut}>Sign out</button>
      </div>
    </div>
  );
}
