import { useEffect, useState } from "react";
import { useBackHandler } from "./back";
import { supabase } from "./supabase";
import { CropSheet } from "./Crop";
import { RoleGate } from "./Entry";
import { RoleSwitch } from "./RoleSwitch";
import { ROLE_LABEL, initials, starText, uploadWorkerPhoto } from "./types";
import { DistrictPicker, districtNames, viewDistricts } from "./Districts";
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
  const [districtIds, setDistrictIds] = useState<number[]>(viewDistricts(profile));
  const [services, setServices] = useState(profile.skills ?? "");
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url);
  const [photoOk, setPhotoOk] = useState(profile.photo_ok);
  const [uploading, setUploading] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [ownerPhoto, setOwnerPhoto] = useState<string | null>(profile.owner_photo_url ?? null);
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [pendingOwnerPhoto, setPendingOwnerPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  const [stars, setStars] = useState(0);

  useEffect(() => {
    let alive = true;
    void supabase
      .from("profile_roles")
      .select("role")
      .eq("user_id", profile.id)
      .then(({ data }) => {
        if (!alive) return;
        setHeldRoles(((data as { role: string }[]) ?? []).map((r) => r.role));
      });
    return () => {
      alive = false;
    };
  }, [profile.id, profile.role]);
  const [editing, setEditing] = useState(false);
  const [addingRole, setAddingRole] = useState(false);
  const [heldRoles, setHeldRoles] = useState<string[]>([]);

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

  const changePhoto = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErr("");
    setPendingPhoto(files[0]);
  };

  const uploadFramed = async (file: File) => {
    setUploading(true);
    setErr("");
    try {
      const res = await uploadWorkerPhoto(file, profile.id);
      setAvatar(res.url);
      setPhotoOk(res.photoOk);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setUploading(false);
  };

  // The owner's own photo: a real picture, so a service page shows who runs it.
  const uploadOwner = async (file: File) => {
    setOwnerBusy(true);
    setErr("");
    try {
      const res = await uploadWorkerPhoto(file, profile.id);
      const { error } = await supabase.from("profiles").update({ owner_photo_url: res.url }).eq("id", profile.id);
      if (error) throw new Error(error.message);
      setOwnerPhoto(res.url);
      await onProfileChange();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setOwnerBusy(false);
  };

  const cropSheets = (
    <>
      {pendingPhoto && (
        <CropSheet
          file={pendingPhoto}
          onCancel={() => setPendingPhoto(null)}
          onDone={(b) => {
            const f = new File([b], "photo.jpg", { type: "image/jpeg" });
            setPendingPhoto(null);
            void uploadFramed(f);
          }}
        />
      )}
      {pendingOwnerPhoto && (
        <CropSheet
          file={pendingOwnerPhoto}
          onCancel={() => setPendingOwnerPhoto(null)}
          onDone={(b) => {
            const f = new File([b], "photo.jpg", { type: "image/jpeg" });
            setPendingOwnerPhoto(null);
            void uploadOwner(f);
          }}
        />
      )}
    </>
  );

  const save = async () => {
    setErr("");
    setSaved("");
    
    if (!name.trim()) return setErr("Put your name");
    if (!isCustomer) {
      if (!area.trim()) return setErr("Type your area");
    }
    if (isContractor && !avatar) return setErr("An agent needs a profile photo. Add one of yourself.");
    setBusy(true);
    const patch: {
      full_name: string;
      phone: string | null;
      area: string | null;
      district_id: number | null;
      district_ids: number[];
      skills: string | null;
      avatar_url?: string;
      photo_ok?: boolean;
    } = {
      full_name: name.trim(),
      phone: phone.trim() || null,
      area: area.trim() || null,
      district_id: districtIds[0] ?? null,
      district_ids: districtIds,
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

  useBackHandler(
    "Back to profile",
    editing ? () => setEditing(false) : null,
    editing ? "Edit my profile" : undefined
  );


  if (addingRole) {
    return (
      <RoleGate
        profile={profile}
        districts={districts}
        held={heldRoles}
        mode="add"
        onCancel={() => setAddingRole(false)}
        onDone={async () => {
          setAddingRole(false);
          await onProfileChange();
        }}
      />
    );
  }

  const details = (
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
          <DistrictPicker districts={districts} value={districtIds} onChange={setDistrictIds} />
          <label>Area or town</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
          <label>{isContractor ? "What services you take" : "What work you take"}</label>
          <input value={services} onChange={(e) => setServices(e.target.value)} placeholder="Wedding catering, serving, kitchen help" />
        </>
      )}
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}
      <button
        disabled={busy || uploading}
        onClick={() => {
          void save();
        }}
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </div>
  );

  if (editing) {
    return (
      <div>
        {details}
        {cropSheets}
      </div>
    );
  }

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
              {[area, districtNames(districts, districtIds)].filter(Boolean).join(" · ")}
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

      <RoleSwitch profile={profile} onChanged={onProfileChange} onAddRole={() => setAddingRole(true)} />

      {isContractor && (
        <div className="card">
          <h2>Your own photo</h2>
          <p className="sub" style={{ marginBottom: 10 }}>
            Customers see your service first. Swipe on your service page and they see you.
          </p>
          <div className="wrow">
            {ownerPhoto ? (
              <img className="avatar big" src={ownerPhoto} alt="" />
            ) : (
              <div className="avatar big empty-avatar">{initials(profile.full_name)}</div>
            )}
            <label className="upload" style={{ flex: 1 }}>
              <span>{ownerBusy ? "Uploading…" : ownerPhoto ? "Change photo" : "Add your photo"}</span>
              <input
                type="file"
                accept="image/*"
                capture="user"
                disabled={ownerBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPendingOwnerPhoto(f);
                }}
              />
            </label>
          </div>
        </div>
      )}

      {cropSheets}

      <div className="prof-actions">
        <button className="prof-act" aria-label="Edit profile" onClick={() => setEditing(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16z" />
            <path d="M13.5 6.5l4 4" />
          </svg>
          <span>Edit profile</span>
        </button>
      </div>

    </div>
  );
}
