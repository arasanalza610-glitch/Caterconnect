// Nobody gets past this screen with half a profile. It is the same information the
// app already asks for, in one place, and it only lets go when every part is there.
import { useState } from "react";
import { supabase } from "./supabase";
import { uploadPlainPhoto, uploadWorkerPhoto, type District, type Profile } from "./types";
import { DistrictPicker } from "./Districts";
import { PhotoTap } from "./PhotoInput";
import { CropSheet } from "./Crop";
import { currentSpot } from "./Locate";

// A face is checked for the roles that meet people in person. A customer's photo is
// whatever picture they want.
const needsFace = (role: string) => role === "worker" || role === "incharge";

export function missingProfileFields(p: Profile): string[] {
  const m: string[] = [];
  if (!p.full_name || !p.full_name.trim()) m.push("your name");
  if (!p.phone || !p.phone.trim()) m.push("your phone number");
  if (!p.district_id) m.push("your district");
  if (!p.area || !p.area.trim()) m.push("your area or town");
  if (!p.address_text || !p.address_text.trim()) m.push("your address");
  if (!p.avatar_url) m.push("a photo of yourself");
  else if (!p.photo_ok) m.push("a clear photo of your face");
  if (p.role === "worker" && !p.age) m.push("your age");
  return m;
}

export function CompleteProfile({
  profile,
  districts,
  onDone,
}: {
  profile: Profile;
  districts: District[];
  onDone: () => Promise<void> | void;
}) {
  const [name, setName] = useState(profile.full_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [age, setAge] = useState(profile.age ? String(profile.age) : "");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [address, setAddress] = useState(profile.address_text ?? "");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    profile.lat != null && profile.lng != null ? { lat: Number(profile.lat), lng: Number(profile.lng) } : null
  );
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url);
  // A worker is paid through this QR, so a new signup cannot save without it.
  const [qr, setQr] = useState<string | null>(profile.payment_qr_url ?? null);
  const [photoOk, setPhotoOk] = useState(profile.photo_ok);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [err, setErr] = useState("");

  const face = needsFace(profile.role);
  const isWorkerRole = profile.role === "worker";

  const upload = async (file: File) => {
    setBusy(true);
    setErr("");
    try {
      if (face) {
        const res = await uploadWorkerPhoto(file, profile.id);
        setAvatar(res.url);
        setPhotoOk(res.photoOk);
      } else {
        const url = await uploadPlainPhoto(file, profile.id);
        setAvatar(url);
        setPhotoOk(true);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setBusy(false);
  };

  const uploadQr = async (file: File) => {
    setBusy(true);
    setErr("");
    try {
      const url = await uploadPlainPhoto(file, profile.id);
      setQr(url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    }
    setBusy(false);
  };

  const usePlace = async () => {
    setLocating(true);
    setErr("");
    const out = await currentSpot();
    setLocating(false);
    if (!out.ok) return setErr("The phone could not find your place. Type your address.");
    if (out.spot.text) setAddress(out.spot.text);
    setCoords({ lat: out.spot.lat, lng: out.spot.lng });
  };

  const save = async () => {
    setErr("");
    if (!name.trim()) return setErr("Put your name.");
    if (!phone.trim()) return setErr("Put your phone number.");
    if (profile.role === "worker" && !Number(age)) return setErr("Put your age.");
    if (!districtId) return setErr("Pick your district.");
    if (!area.trim()) return setErr("Type your area or town.");
    if (!address.trim()) return setErr("Put your address.");
    if (!avatar) return setErr("Add a photo of yourself.");
    if (!photoOk) return setErr("Add a clear photo of your face.");
    if (isWorkerRole && !qr) return setErr("Add your payment QR.");
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: name.trim(),
        phone: phone.trim(),
        age: profile.role === "worker" ? Number(age) : profile.age,
        district_id: Number(districtId),
        area: area.trim(),
        address_text: address.trim(),
        lat: coords?.lat ?? profile.lat ?? null,
        lng: coords?.lng ?? profile.lng ?? null,
        avatar_url: avatar,
        photo_ok: photoOk,
        payment_qr_url: qr,
      })
      .eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    await onDone();
  };

  return (
    <div className="app">
      <div className="head">
        <div>
          <h1>Complete your profile</h1>
          <div className="who">This is needed before you can post, take work or message.</div>
        </div>
      </div>

      <div className="card">
        <div className="thumbs">
          <PhotoTap disabled={busy} onPick={(f) => setPendingPhoto(f)}>
            {avatar ? (
              <img className="avatar big" src={avatar} alt="" />
            ) : (
              <div className="avatar big empty-avatar">+</div>
            )}
          </PhotoTap>
          <div style={{ flex: 1, minWidth: 130 }}>
            <div className="photohint">
              {busy ? "Working…" : avatar ? "Tap your photo to change it" : "Tap to add your photo"}
            </div>
          </div>
        </div>

        {isWorkerRole && (
          <div className="thumbs" style={{ borderTop: "1px solid var(--line)", marginTop: 12, paddingTop: 12 }}>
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
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.currentTarget.value = "";
                    if (f) void uploadQr(f);
                  }}
                />
              </label>
            </div>
          </div>
        )}
        <label>Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <label>Phone</label>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
        {profile.role === "worker" && (
          <>
            <label>Age</label>
            <input value={age} onChange={(e) => setAge(e.target.value)} placeholder="Age" inputMode="numeric" />
          </>
        )}
        <DistrictPicker
          districts={districts}
          value={districtId ? [Number(districtId)] : []}
          onChange={(v) => setDistrictId(v.length ? String(v[v.length - 1]) : "")}
        />
        <label>Area or town</label>
        <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="For example, Anna Nagar" />
        <label>Address</label>
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Door number, street, landmark" />
        <button type="button" className="ghost small" style={{ marginTop: 8 }} disabled={locating} onClick={() => void usePlace()}>
          {locating ? "Finding your place…" : "Use my current location"}
        </button>

        {err && <p className="err">{err}</p>}
        <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save and continue"}</button>
      </div>

      {pendingPhoto && (
        <CropSheet
          file={pendingPhoto}
          onCancel={() => setPendingPhoto(null)}
          onDone={(b) => {
            setPendingPhoto(null);
            void upload(new File([b], "photo.jpg", { type: "image/jpeg" }));
          }}
        />
      )}
    </div>
  );
}
