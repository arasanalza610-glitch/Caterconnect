// An agent's profile gallery: three posts and three videos, Instagram style.
// The plus is the only way in, and it says the limit before anything is added.
import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import type { Profile } from "./types";

type Media = {
  id: string;
  kind: "post" | "video";
  media_url: string;
  tshirt_url: string | null;
  caption: string | null;
  service_name: string | null;
};

const MAX = 3;

export function ProfileMedia({ profile, isAgent }: { profile: Profile; isAgent: boolean }) {
  const [items, setItems] = useState<Media[]>([]);
  const [tab, setTab] = useState<"post" | "video">("post");
  const [ask, setAsk] = useState(false);
  const [making, setMaking] = useState<"post" | "video" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [service, setService] = useState("");
  const [caption, setCaption] = useState("");
  const [mainFile, setMainFile] = useState<File | null>(null);
  const [mainUrl, setMainUrl] = useState<string>("");
  const [shirtFile, setShirtFile] = useState<File | null>(null);
  const [shirtUrl, setShirtUrl] = useState<string>("");
  const [openItem, setOpenItem] = useState<Media | null>(null);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const vid = useRef<HTMLInputElement>(null);
  const shirtCam = useRef<HTMLInputElement>(null);

  const load = async () => {
    const { data } = await supabase
      .from("profile_posts")
      .select("id,kind,media_url,tshirt_url,caption,service_name")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false });
    setItems((data as Media[]) ?? []);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  if (!isAgent) return null;

  const posts = items.filter((i) => i.kind === "post");
  const videos = items.filter((i) => i.kind === "video");
  // The first two posts must carry the T-shirt photo and the service name.
  const shirtNeeded = tab === "post" && posts.length < 2;

  const reset = () => {
    setMaking(null);
    setService("");
    setCaption("");
    setMainFile(null);
    setMainUrl("");
    setShirtFile(null);
    setShirtUrl("");
    setErr("");
  };

  // Browsers cannot show every phone photo format (a Samsung or iPhone HEIC comes
  // out as a broken image). Every picture is turned into a JPEG before it is stored,
  // so what is saved is always something a browser can draw.
  const toJpeg = async (file: File): Promise<File> => {
    let bmp: ImageBitmap | null = null;
    try {
      bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      bmp = null;
    }
    if (!bmp) throw new Error("This photo format cannot be shown in the app. Take it with the camera, or pick a JPG.");
    const max = 1600;
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    if (!ctx) throw new Error("Could not read that photo.");
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/jpeg", 0.85));
    if (!blob) throw new Error("Could not read that photo.");
    return new File([blob], "photo.jpg", { type: "image/jpeg" });
  };

  const upload = async (file: File, kind: "post" | "video", tag: string) => {
    const ext = (file.name.split(".").pop() || (kind === "video" ? "mp4" : "jpg")).toLowerCase();
    const path = `profile/${profile.id}/${kind}-${tag}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("site").upload(path, file, { upsert: true, contentType: file.type });
    if (error) throw new Error(error.message);
    const { data } = supabase.storage.from("site").getPublicUrl(path);
    return data.publicUrl;
  };

  const takeMain = async (file: File) => {
    if (making === "video") {
      const ok = await new Promise<boolean>((res) => {
        const v = document.createElement("video");
        v.preload = "metadata";
        v.onloadedmetadata = () => {
          URL.revokeObjectURL(v.src);
          res(v.duration <= 181);
        };
        v.onerror = () => res(false);
        v.src = URL.createObjectURL(file);
      });
      if (!ok) return setErr("The video must be three minutes or shorter.");
    }
    if (making === "video") {
      setMainFile(file);
      setMainUrl(URL.createObjectURL(file));
      setErr("");
      return;
    }
    setErr("");
    try {
      const jpeg = await toJpeg(file);
      setMainFile(jpeg);
      setMainUrl(URL.createObjectURL(jpeg));
    } catch (e) {
      setMainFile(null);
      setMainUrl("");
      setErr(e instanceof Error ? e.message : "Could not read that photo.");
    }
  };

  const save = async () => {
    if (!mainFile) return setErr("Add the photo or video first.");
    if (!service.trim()) return setErr("Put the service name.");
    if (shirtNeeded && !shirtFile) return setErr("Add the T-shirt photo for your first two posts.");
    setBusy(true);
    setErr("");
    try {
      const media = await upload(mainFile, making ?? "post", "main");
      const shirt = shirtFile ? await upload(shirtFile, "post", "shirt") : "";
      const { error } = await supabase.from("profile_posts").insert({
        profile_id: profile.id,
        kind: making ?? "post",
        media_url: media,
        tshirt_url: shirt || null,
        caption: caption.trim() || null,
        service_name: service.trim(),
      });
      if (error) throw new Error(error.message);
      await load();
      reset();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save.");
    }
    setBusy(false);
  };

  const remove = async (m: Media) => {
    setOpenItem(null);
    await supabase.from("profile_posts").delete().eq("id", m.id);
    await load();
  };

  return (
    <div className="card">
      <div className="wrow" style={{ alignItems: "center" }}>
        <div className="mediatabs">
          <button className={tab === "post" ? "on" : "ghost"} onClick={() => setTab("post")}>
            {`Posts ${posts.length}`}
          </button>
          <button className={tab === "video" ? "on" : "ghost"} onClick={() => setTab("video")}>
            {`Videos ${videos.length}`}
          </button>
        </div>
        <button
          className="plus"
          style={{ marginLeft: "auto" }}
          aria-label="Add to profile"
          onClick={() => setAsk(true)}
        >
          +
        </button>
      </div>

      {items.filter((i) => i.kind === tab).length === 0 ? (
        <p className="sub" style={{ margin: "10px 0 0" }}>
          {tab === "post" ? "No posts yet. Tap + to add one." : "No videos yet. Tap + to add one."}
        </p>
      ) : (
        <div className="mediagrid">
          {items
            .filter((i) => i.kind === tab)
            .map((m) => (
              <button key={m.id} className="mediacell" onClick={() => setOpenItem(m)}>
                {m.kind === "video" ? (
                  <video src={m.media_url} muted playsInline preload="metadata" />
                ) : (
                  <img
                    src={m.media_url}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      const t = e.currentTarget.nextElementSibling;
                      if (t instanceof HTMLElement) t.style.display = "block";
                    }}
                  />
                )}
                <span className="mediafail" style={{ display: "none", fontSize: 11, color: "var(--muted)", padding: 4 }}>
                  Photo
                </span>
              </button>
            ))}
        </div>
      )}

      {ask && (
        <div className="sheet" onClick={() => setAsk(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: "0 0 6px" }}>Add to your profile</h2>
            <p className="sub" style={{ margin: "0 0 12px" }}>
              {`Posts ${posts.length}/3 · Videos ${videos.length}/3. Three posts and three videos in all.`}
            </p>
            <button
              type="button"
              style={{ width: "100%", marginBottom: 8 }}
              disabled={posts.length >= MAX}
              onClick={() => {
                setAsk(false);
                setTab("post");
                setMaking("post");
              }}
            >
              {posts.length >= MAX ? "Post (3 of 3 used)" : "Post"}
            </button>
            <button
              type="button"
              style={{ width: "100%", marginBottom: 8 }}
              disabled={videos.length >= MAX}
              onClick={() => {
                setAsk(false);
                setTab("video");
                setMaking("video");
              }}
            >
              {videos.length >= MAX ? "Video (3 of 3 used)" : "Video"}
            </button>
            <button type="button" className="ghost" style={{ width: "100%" }} onClick={() => setAsk(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {making && (
        <div className="sheet" onClick={reset}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: "0 0 10px" }}>{making === "video" ? "New video" : "New post"}</h2>
            <div className="wrow" style={{ gap: 10 }}>
              <button
                type="button"
                className="mediacell"
                style={{ width: 96, height: 96 }}
                onClick={() => {
                  if (making === "video") vid.current?.click();
                  else gal.current?.click();
                }}
              >
                {mainUrl ? (
                  making === "video" ? (
                    <video src={mainUrl} muted playsInline />
                  ) : (
                    <img src={mainUrl} alt="" />
                  )
                ) : (
                  <span className="meta">{making === "video" ? "Pick a video" : "Pick a photo"}</span>
                )}
              </button>
              {making === "video" && (
                <button type="button" className="ghost small" onClick={() => cam.current?.click()}>
                  Record
                </button>
              )}
            </div>
            <label>Service name</label>
            <input value={service} onChange={(e) => setService(e.target.value)} placeholder="Wedding catering" />
            <label>Caption</label>
            <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="What you do" />
            {shirtNeeded && (
              <>
                <label>{`T-shirt photo (needed for your first two posts)`}</label>
                <div className="wrow" style={{ gap: 10 }}>
                  <button
                    type="button"
                    className="mediacell"
                    style={{ width: 72, height: 72 }}
                    onClick={() => shirtCam.current?.click()}
                  >
                    {shirtUrl ? <img src={shirtUrl} alt="" /> : <span className="meta">Add</span>}
                  </button>
                </div>
              </>
            )}
            {making === "video" && <p className="sub" style={{ margin: "8px 0 0" }}>Up to three minutes.</p>}
            {err && <p className="err">{err}</p>}
            <div className="row" style={{ marginTop: 12 }}>
              <button type="button" className="ghost" onClick={reset}>
                Cancel
              </button>
              <button type="button" disabled={busy} onClick={() => void save()}>
                {busy ? "Saving…" : "Add"}
              </button>
            </div>
          </div>
        </div>
      )}

      {openItem && (
        <div className="sheet" onClick={() => setOpenItem(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            {openItem.kind === "video" ? (
              <video className="mediafull" src={openItem.media_url} controls playsInline />
            ) : (
              <img className="mediafull" src={openItem.media_url} alt="" />
            )}
            {openItem.service_name && <h2 style={{ margin: "10px 0 0" }}>{openItem.service_name}</h2>}
            {openItem.caption && <p className="sub" style={{ margin: "4px 0 0" }}>{openItem.caption}</p>}
            {openItem.tshirt_url && <img className="mediafull" style={{ marginTop: 8 }} src={openItem.tshirt_url} alt="" />}
            <div className="row" style={{ marginTop: 12 }}>
              <button type="button" className="ghost" onClick={() => setOpenItem(null)}>
                Close
              </button>
              <button type="button" className="danger" onClick={() => void remove(openItem)}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <input
        ref={cam}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void takeMain(f);
        }}
      />
      <input
        ref={gal}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void takeMain(f);
        }}
      />
      <input
        ref={vid}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void takeMain(f);
        }}
      />
      <input
        ref={shirtCam}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          void toJpeg(f)
            .then((jpeg) => {
              setShirtFile(jpeg);
              setShirtUrl(URL.createObjectURL(jpeg));
              setErr("");
            })
            .catch((er) => setErr(er instanceof Error ? er.message : "Could not read that photo."));
        }}
      />
    </div>
  );
}
