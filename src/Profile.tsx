import { useEffect, useState } from "react";
import { useBackHandler } from "./back";
import { supabase } from "./supabase";
import { CropSheet } from "./Crop";
import { PhotoTap } from "./PhotoInput";
import { ProfileMedia } from "./ProfileMedia";
import { RoleGate } from "./Entry";
import { RoleSwitch } from "./RoleSwitch";
import { ROLE_LABEL, initials, starText, uploadPlainPhoto, uploadWorkerPhoto } from "./types";
import { DistrictPicker, districtNames, viewDistricts } from "./Districts";
import { addressFor, currentSpot, fallbackAddress, type Spot } from "./Locate";
import { SpotMap } from "./SpotMap";
import { SpotPicker } from "./SpotPicker";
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
  onOpenSettings,
}: {
  profile: Profile;
  districts: District[];
  role: Role;
  business: Business | null;
  onProfileChange: () => Promise<void>;
  onOpenBusiness?: () => void;
  onOpenSettings?: () => void;
}) {
  const [name, setName] = useState(profile.full_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [area, setArea] = useState(profile.area ?? "");
  // One address box. Door number, street, area and landmark all live inside it.
  const [address, setAddress] = useState(
    [profile.address_door, profile.address_text, profile.address_landmark].filter(Boolean).join(", ")
  );
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    profile.lat != null && profile.lng != null ? { lat: Number(profile.lat), lng: Number(profile.lng) } : null
  );
  const [pending, setPending] = useState<Spot | null>(null);
  // The last place that was read out in full. A retry that fails must not leave him
  // with nothing: the last address stays on screen to be used.
  const [lastSpot, setLastSpot] = useState<Spot | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locErr, setLocErr] = useState<"" | "off" | "denied" | "timeout" | "unknown" | "noaddress">("");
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
  // Who gave them, so a star is a person's word and not an anonymous number.
  const [givers, setGivers] = useState<{ giver: string; giver_name: string; stars: number }[]>([]);
  // Read fresh, so a count that just went up on the last closed event shows here.
  const [eventsWorked, setEventsWorked] = useState(profile.events_worked ?? 0);
  // The QR the incharge scans to pay this worker.
  const [qr, setQr] = useState<string | null>(profile.payment_qr_url ?? null);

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
      // A giver can give one, two or three stars, so the total is the sum, not a row count.
      const { data: rows } = await supabase.from(table).select("stars").eq(col, profile.id);
      if (alive) setStars(((rows as { stars: number }[]) ?? []).reduce((n, r) => n + (r.stars ?? 1), 0));
      const { data: fresh } = await supabase.from("profiles").select("events_worked").eq("id", profile.id).maybeSingle();
      if (alive && fresh) setEventsWorked((fresh as { events_worked: number }).events_worked ?? 0);
      const { data: given } = await supabase.rpc("stars_received", { p_user: profile.id, p_role: role });
      if (alive) setGivers((given as { giver: string; giver_name: string; stars: number }[]) ?? []);
    })();
    return () => {
      alive = false;
    };
  }, [profile.id, role]);

  const isCustomer = role === "customer";
  const isContractor = role === "owner";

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

  // The payment QR goes up as it is: it is a QR, so it must not be cropped or turned.
  const uploadQr = async (file: File) => {
    setUploading(true);
    setErr("");
    try {
      const url = await uploadPlainPhoto(file, profile.id);
      setQr(url);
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
      const url = await uploadPlainPhoto(file, profile.id);
      const { error } = await supabase.from("profiles").update({ owner_photo_url: url }).eq("id", profile.id);
      if (error) throw new Error(error.message);
      setOwnerPhoto(url);
      await onProfileChange();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setOwnerBusy(false);
  };

  // Re-frame a photo that is already saved: it comes back in as if it were just
  // picked, so the same crop step runs and the new framing is what gets saved.
  const adjust = async (url: string | null, slot: "main" | "extra") => {
    if (!url) return;
    setErr("");
    try {
      const r = await fetch(url);
      const b = await r.blob();
      const f = new File([b], "photo.jpg", { type: b.type || "image/jpeg" });
      if (slot === "main") setPendingPhoto(f);
      else setPendingOwnerPhoto(f);
    } catch {
      setErr("Could not open that photo.");
    }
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

  const locate = async () => {
    setLocating(true);
    setLocErr("");
    const out = await currentSpot();
    setLocating(false);
    if (!out.ok) {
      // Try again keeps the address it already had: a failed second try is not a
      // reason to lose the place.
      setPending(lastSpot);
      return setLocErr(out.reason);
    }
    if (!out.spot.text) setLocErr("noaddress");
    setPending(out.spot);
    setLastSpot(out.spot);
  };

  // A pin he moved by hand is the truth: the address is read again from there.
  const movePin = async (lat: number, lng: number) => {
    setPending({ lat, lng, text: "" });
    const text = await addressFor(lat, lng);
    setPending({ lat, lng, text });
    if (text) setLastSpot({ lat, lng, text });
  };

  const keepSpot = () => {
    if (!pending) return;
    setAddress(pending.text || fallbackAddress(pending.lat, pending.lng, [area, districtNames(districts, districtIds)].filter(Boolean).join(", ")));
    setCoords({ lat: pending.lat, lng: pending.lng });
    setLastSpot(pending);
    setPending(null);
    setLocErr("");
  };

  // Not this place, and not the phone's place either: the location goes, what he
  // typed stays.
  const dropSpot = () => {
    setCoords(null);
    setPending(null);
    setLastSpot(null);
    setLocErr("");
  };

  const save = async () => {
    setErr("");
    setSaved("");
    
    if (!name.trim()) return setErr("Put your name");
    if (!isCustomer) {
      if (!area.trim()) return setErr("Type your area");
    }
    if (!isCustomer && !avatar) return setErr("Add your own photo first.");
    setBusy(true);
    const patch: {
      full_name: string;
      phone: string | null;
      area: string | null;
      district_id: number | null;
      district_ids: number[];
      skills: string | null;
      address_text: string | null;
      address_door: string | null;
      address_landmark: string | null;
      lat: number | null;
      lng: number | null;
      avatar_url?: string;
      photo_ok?: boolean;
      payment_qr_url?: string | null;
    } = {
      full_name: name.trim(),
      phone: phone.trim() || null,
      area: area.trim() || null,
      district_id: districtIds[0] ?? null,
      district_ids: districtIds,
      skills: isCustomer ? null : services.trim() || null,
      address_text: address.trim() || null,
      address_door: null,
      address_landmark: null,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      payment_qr_url: qr,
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
    // Saving is the end of the edit: it goes back to the profile by itself, so nobody
    // has to find Back after a save that already worked.
    setEditing(false);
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
        <></>
      )}
      {(
        <div className="thumbs">
          <PhotoTap disabled={uploading} onPick={(f) => setPendingPhoto(f)}>
            <div className="thumb">
              <img src={avatar || "./default-avatar.svg"} alt="" />
            </div>
          </PhotoTap>
          <div style={{ flex: 1, minWidth: 130 }}>
            <div className="photohint">
              {uploading ? "Uploading…" : avatar ? "Tap your photo to change it" : "Tap the photo, add your face"}
            </div>
            {avatar && (
              <button type="button" className="link tiny" style={{ display: "block", marginTop: 4 }} onClick={() => void adjust(avatar, "main")}>
                Adjust
              </button>
            )}
          </div>
        </div>
      )}
      {(
        <div className="thumbs" style={{ borderTop: "1px solid var(--line)", marginTop: 14, paddingTop: 12 }}>
          <PhotoTap disabled={ownerBusy} onPick={(f) => setPendingOwnerPhoto(f)}>
            {ownerPhoto ? (
              <img className="avatar big" src={ownerPhoto} alt="" />
            ) : (
              <div className="avatar big empty-avatar">{initials(profile.full_name)}</div>
            )}
          </PhotoTap>
          <div style={{ flex: 1, minWidth: 130 }}>
            <div className="photohint">
              {ownerBusy ? "Uploading…" : "Another photo: your work or your shop. Tap to add"}
            </div>
            {ownerPhoto && (
              <button type="button" className="link tiny" style={{ display: "block", marginTop: 4 }} onClick={() => void adjust(ownerPhoto, "extra")}>
                Adjust
              </button>
            )}
          </div>
        </div>
      )}
      {/* The QR the incharge scans to pay this worker. It goes up as it is. */}
      <div className="thumbs" style={{ borderTop: "1px solid var(--line)", marginTop: 14, paddingTop: 12 }}>
        <div className="thumb">
          {qr ? (
            <img src={qr} alt="Payment QR" style={{ width: 78, height: 78, objectFit: "contain", background: "#fff", borderRadius: 10 }} />
          ) : (
            <div className="avatar empty-avatar">QR</div>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 130 }}>
          <div className="photohint">{qr ? "Your payment QR" : "Add your payment QR"}</div>
          <label className="upload" style={{ marginTop: 6 }}>
            <span>{qr ? "Change QR" : "Upload QR"}</span>
            <input
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.currentTarget.value = "";
                if (f) void uploadQr(f);
              }}
            />
          </label>
        </div>
      </div>
      <label>Name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
      <label>Phone</label>
      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
      <div style={{ borderTop: "1px solid var(--line)", marginTop: 14, paddingTop: 12 }}>
        <label>Address</label>
        <textarea
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Door number, street, area, landmark"
        />
        {pending ? (
          <div className="card" style={{ background: "var(--card)", padding: 12, marginTop: 8 }}>
            <div style={{ fontWeight: 700 }}>Is this the right place?</div>
            <div style={{ marginTop: 6 }}>
              {pending.text || fallbackAddress(pending.lat, pending.lng, [area, districtNames(districts, districtIds)].filter(Boolean).join(", "))}
            </div>
            <SpotMap lat={pending.lat} lng={pending.lng} onMove={(la, ln) => void movePin(la, ln)} />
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
      </div>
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
      {pickerOpen && (
        <SpotPicker
          near={[area, districtNames(districts, districtIds)].filter(Boolean).join(", ")}
          start={pending ? { lat: pending.lat, lng: pending.lng } : coords}
          onCancel={() => setPickerOpen(false)}
          onUse={(spot) => {
            // The point he chose is the answer: it goes straight into the address
            // box, with no second question.
            if (spot.text) setAddress(spot.text);
            setCoords({ lat: spot.lat, lng: spot.lng });
            setLastSpot(spot);
            setPending(null);
            setLocErr("");
            setPickerOpen(false);
          }}
        />
      )}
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
            {(role === "worker" || role === "incharge" || role === "owner") && (
              <div className="meta" style={{ marginTop: 4 }}>
                {eventsWorked} event{eventsWorked === 1 ? "" : "s"} worked
              </div>
            )}
            {(role === "worker" || role === "incharge") && <div className="stars">{starText(stars)}</div>}
            {qr && (
              <div style={{ marginTop: 8 }}>
                <img
                  src={qr}
                  alt="Payment QR"
                  style={{ width: 96, height: 96, objectFit: "contain", background: "#fff", borderRadius: 10, padding: 4 }}
                />
                <div className="meta" style={{ fontSize: 11 }}>Payment QR</div>
              </div>
            )}
            {givers.length > 0 && (
              <div style={{ marginTop: 6 }}>
                {givers.slice(0, 4).map((g, i) => (
                  <div key={g.giver + i} className="meta" style={{ fontSize: 11 }}>
                    ★ {g.stars} · {g.giver_name || "Someone"}
                  </div>
                ))}
              </div>
            )}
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

      <ProfileMedia profile={profile} isAgent={role === "owner"} />

      {cropSheets}

      <div className="prof-actions">
        <button className="prof-act" aria-label="Edit profile" onClick={() => setEditing(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16z" />
            <path d="M13.5 6.5l4 4" />
          </svg>
          <span>Edit profile</span>
        </button>
        {/* Settings is the same kind of action as Edit, so it is the same kind of icon
            and it sits right beside it. */}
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

    </div>
  );
}
