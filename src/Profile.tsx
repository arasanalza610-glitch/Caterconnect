import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { SettingsScreen } from "./Settings";
import { ROLE_LABEL, initials, starText, uploadWorkerPhoto } from "./types";
import type { Business, District, Profile, Role } from "./types";


// The profile behind the corner circle. Each role sees its own, with the
// place and the services that role carries.
export function MyProfile({
  profile,
  districts,
  role,
  business,
  onProfileChange,
  onOpenBusiness,
}: {
  profile: Profile;
  districts: District[];
  role: Role;
  business: Business | null;
  onProfileChange: () => Promise<void>;
  onOpenBusiness?: () => void;
}) {
  const [name, setName] = useState(profile.full_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [area, setArea] = useState(profile.area ?? "");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [services, setServices] = useState(profile.skills ?? "");
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url);
  const [photoOk, setPhotoOk] = useState(profile.photo_ok);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  const [stars, setStars] = useState(0);
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const table = role === "incharge" ? "incharge_stars" : "worker_stars";
      const col = role === "incharge" ? "incharge_id" : "worker_id";
      const { count } = await supabase.from(table).select("id", { count: "exact", head: true }).eq(col, profile.id);
      if (alive) setStars(count ?? 0);
    })();
    return () => {
      alive = false;
    };
  }, [profile.id, role]);

  const isCustomer = role === "customer";
  const isContractor = role === "owner";

  const changePhoto = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErr("");
    try {
      const res = await uploadWorkerPhoto(files[0], profile.id);
      setAvatar(res.url);
      setPhotoOk(res.photoOk);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setUploading(false);
  };

  const save = async () => {
    setErr("");
    setSaved("");
    
    if (!name.trim()) return setErr("Put your name");
    if (!isCustomer) {
      if (!districtId) return setErr("Pick your district");
      if (!area.trim()) return setErr("Type your area");
    }
    if (isContractor && !avatar) return setErr("A contractor needs a profile photo. Add one of yourself.");
    setBusy(true);
    const patch: {
      full_name: string;
      phone: string | null;
      area: string | null;
      district_id: number | null;
      skills: string | null;
      avatar_url?: string;
      photo_ok?: boolean;
    } = {
      full_name: name.trim(),
      phone: phone.trim() || null,
      area: area.trim() || null,
      district_id: districtId ? Number(districtId) : null,
      skills: isCustomer ? null : services.trim() || null,
    };
    if (avatar) {
      patch.avatar_url = avatar;
      patch.photo_ok = photoOk;
    }
    const { error } = await supabase.from("profiles").update(patch).eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved("Saved.");
    await onProfileChange();
  };

  if (settings) return <SettingsScreen profile={profile} onBack={() => setSettings(false)} />;

  return (
    <div>
      <div className="card profile-card">
        <div className="wrow">
          {avatar ? (
            <img className="avatar big" src={avatar} alt="" />
          ) : (
            <div className="avatar big empty-avatar">{initials(profile.full_name)}</div>
          )}
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0 }}>{profile.full_name || "Your profile"}</h2>
            <div className="meta">{ROLE_LABEL[role]}</div>
            <div className="meta">
              {[area, districts.find((d) => d.id === Number(districtId))?.name].filter(Boolean).join(" · ")}
            </div>
            {(role === "worker" || role === "incharge") && <div className="stars">{starText(stars)}</div>}
          </div>
        </div>
        {isContractor && business && (
          <>
            <p className="sub" style={{ margin: "10px 0 0" }}>
              {business.name} · {[business.area, districts.find((d) => d.id === business.district_id)?.name].filter(Boolean).join(", ")}
            </p>
            <div>
              {business.service_types?.map((t) => (
                <span className="tag" key={t}>{t}</span>
              ))}
            </div>
            {onOpenBusiness && (
              <button className="ghost small" onClick={onOpenBusiness}>Open my business</button>
            )}
          </>
        )}
      </div>

      <div className="card">
        <h2>{isCustomer ? "My details" : "Edit my profile"}</h2>
        {isCustomer && (
          <p className="sub" style={{ marginBottom: 8 }}>
            You do not need a profile to use CaterConnect. Your name and number are only so a caterer can call you back.
          </p>
        )}
        {isContractor && <label>Profile photo</label>}
        {isContractor && (
          <div className="thumbs">
            {avatar && (
              <div className="thumb">
                <img src={avatar} alt="" />
              </div>
            )}
          </div>
        )}
        {isContractor && (
          <label className="upload">
            <span>{uploading ? "Uploading…" : avatar ? "Change photo" : "Add your photo"}</span>
            <input type="file" accept="image/*" onChange={(e) => void changePhoto(e.target.files)} disabled={uploading} />
          </label>
        )}
        <label>Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <label>Phone</label>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
        {!isCustomer && (
          <>
            <label>District</label>
            <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
              <option value="">Choose district</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <label>Area or town</label>
            <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
            <label>{isContractor ? "What services you take" : "What work you take"}</label>
            <input value={services} onChange={(e) => setServices(e.target.value)} placeholder="Wedding catering, serving, kitchen help" />
          </>
        )}
        {err && <p className="err">{err}</p>}
        {saved && <p className="ok">{saved}</p>}
        <button disabled={busy || uploading} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
      </div>

      <div className="card">
        <h2>Settings</h2>
        <p className="sub" style={{ marginBottom: 8 }}>Messages to the owner, alerts, installing the app and logging out.</p>
        <button className="ghost" onClick={() => setSettings(true)}>Open settings</button>
      </div>
    </div>
  );
}
