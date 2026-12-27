import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { useBackHandler } from "./back";

// A group as the list shows it. The database builds this in one call, so the
// list needs no second round trip for the member count or the unread badge.
export type GroupRow = {
  id: string;
  name: string;
  photo_url: string | null;
  event_date: string | null;
  auto_delete: boolean;
  created_by: string;
  created_at: string;
  member_count: number;
  joined: boolean;
  open_join: boolean;
  district_id: number | null;
  last_at: string | null;
  unread: number;
};

type Member = { id: string; full_name: string | null; photo: string | null; role: string; is_owner: boolean };

type Msg = {
  id: string;
  sender_id: string;
  body: string | null;
  audio_url: string | null;
  image_url: string | null;
  kind: string | null;
  created_at: string;
  // A message written on this phone and not yet in the database. It shows the
  // moment Send is tapped, so the talk never looks stuck.
  local?: boolean;
  failed?: boolean;
};

// A voice message stops on its own at three minutes.
const VOICE_MAX = 180;
const mmss = (n: number) => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

const cmp = (a: Msg, b: Msg) =>
  a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

// A photo from a phone is many megabytes. A picture in a chat goes at 1280px.
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, w, h);
    const out: Blob | null = await new Promise((res) => cv.toBlob((b) => res(b), "image/jpeg", 0.82));
    return out ?? file;
  } catch {
    return file;
  }
}

// A group call runs on Agora. Its App ID lives in the app settings, so nothing
// here is hard-coded and the owner can add it without a new build.
function loadAgora(): Promise<any> {
  return new Promise((resolve, reject) => {
    const w = window as any;
    if (w.AgoraRTC) return resolve(w.AgoraRTC);
    const s = document.createElement("script");
    s.src = "https://download.agora.io/sdk/release/AgoraRTC_N-4.20.0.js";
    s.async = true;
    s.onload = () => (w.AgoraRTC ? resolve(w.AgoraRTC) : reject(new Error("call failed")));
    s.onerror = () => reject(new Error("call failed"));
    document.head.appendChild(s);
  });
}

// The talk itself: every message of one group, a box to write in, and the
// group's own settings behind its name.
export function GroupChat({
  group,
  me,
  onBack,
  onChanged,
  candidates,
}: {
  group: GroupRow;
  me: string;
  onBack: () => void;
  onChanged?: () => void;
  candidates?: { id: string; full_name: string | null }[];
}) {
  const [rows, setRows] = useState<Msg[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [micBlocked, setMicBlocked] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [askLeave, setAskLeave] = useState(false);
  const [askCall, setAskCall] = useState(false);
  const [appId, setAppId] = useState<string>("");
  const [callOn, setCallOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [addingPeople, setAddingPeople] = useState(false);
  const [addPicked, setAddPicked] = useState<string[]>([]);
  const [editName, setEditName] = useState("");
  const [naming, setNaming] = useState(false);
  const [openJoin, setOpenJoin] = useState(group.open_join);

  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<number | null>(null);
  const voicePickRef = useRef<HTMLInputElement | null>(null);
  const photoPickRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const stick = useRef(true);
  const agora = useRef<any>(null);

  useBackHandler("Back", onBack);

  const iAmCreator = group.created_by === me;
  const nameOf = (id: string) => members.find((m) => m.id === id)?.full_name || "Member";
  const photoOf = (id: string) => members.find((m) => m.id === id)?.photo || "./default-avatar.svg";

  const scrollDown = (force = false) => {
    window.setTimeout(() => {
      const el = bodyRef.current;
      if (el && (force || stick.current)) el.scrollTop = el.scrollHeight;
    }, 30);
  };

  const load = async (quiet = false) => {
    const { data, error } = await supabase
      .from("group_messages")
      .select("id,sender_id,body,audio_url,image_url,kind,created_at")
      .eq("group_id", group.id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(400);
    if (error) {
      if (!quiet) setErr(error.message);
      return;
    }
    const server = (data as Msg[]) ?? [];
    setRows((prev) => {
      const keep = prev.filter((r) => r.local);
      const ids = new Set(server.map((s) => s.id));
      return [...server, ...keep.filter((k) => !ids.has(k.id))].sort(cmp);
    });
    scrollDown();
  };

  const loadMembers = async () => {
    const { data } = await supabase.rpc("group_members_detail", { p_group: group.id });
    const list = (data as Member[]) ?? [];
    setMembers(list);
    return list;
  };

  // The talk is opened: its messages, its people, and its read mark.
  useEffect(() => {
    setRows([]);
    setMembers([]);
    void load();
    void loadMembers();
    void supabase.rpc("group_mark_read", { p_group: group.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.id]);

  // A message from anyone lands here the moment it is written, and a slow poll
  // stands behind it for a phone that lost the live line.
  useEffect(() => {
    const ch = supabase
      .channel("group-" + group.id)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "group_messages", filter: `group_id=eq.${group.id}` },
        (p) => {
          const m = p.new as Msg;
          setRows((prev) => (prev.some((r) => r.id === m.id) ? prev : [...prev, m].sort(cmp)));
          void supabase.rpc("group_mark_read", { p_group: group.id });
          scrollDown();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "group_members", filter: `group_id=eq.${group.id}` },
        () => void loadMembers()
      )
      .subscribe();
    const t = window.setInterval(() => void load(true), 12000);
    return () => {
      window.clearInterval(t);
      void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.id]);

  useEffect(() => {
    if (recording && secs >= VOICE_MAX) recRef.current?.stop();
  }, [recording, secs]);

  useEffect(() => {
    if (!info) return;
    void supabase
      .rpc("setting_text", { p_key: "agora_app_id" })
      .then(({ data }) => setAppId(typeof data === "string" ? data : ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info]);

  // A call ends when the page leaves it.
  useEffect(() => {
    return () => {
      const c = agora.current;
      if (c) {
        try {
          c.leave();
        } catch {
          /* already gone */
        }
        agora.current = null;
      }
    };
  }, []);

  const insertMsg = async (local: Msg, payload: Record<string, unknown>) => {
    setRows((prev) => [...prev, local].sort(cmp));
    scrollDown(true);
    const { data, error } = await supabase
      .from("group_messages")
      .insert(payload)
      .select("id,sender_id,body,audio_url,image_url,kind,created_at")
      .maybeSingle();
    if (error || !data) {
      setRows((prev) => prev.map((x) => (x.id === local.id ? { ...x, failed: true } : x)));
      setErr("Not sent. Tap the message to try again.");
      return false;
    }
    setRows((prev) => prev.map((x) => (x.id === local.id ? (data as Msg) : x)));
    setErr("");
    onChanged?.();
    scrollDown(true);
    return true;
  };

  const sendText = async () => {
    const body = text.trim();
    if (!body) return;
    setText("");
    await insertMsg(
      {
        id: "local-" + Date.now(),
        sender_id: me,
        body,
        audio_url: null,
        image_url: null,
        kind: "text",
        created_at: new Date().toISOString(),
        local: true,
      },
      { group_id: group.id, sender_id: me, body, kind: "text" }
    );
  };

  const retry = async (m: Msg) => {
    if (m.kind === "text" || !m.kind) {
      setRows((prev) => prev.filter((x) => x.id !== m.id));
      if (m.body) {
        setText(m.body);
        await sendText();
      }
      return;
    }
    setErr("Tap the photo or voice button and send it again.");
    setRows((prev) => prev.filter((x) => x.id !== m.id));
  };

  const sendImage = async (file: File) => {
    setErr("");
    const blob = await shrink(file);
    const localUrl = URL.createObjectURL(blob);
    const local: Msg = {
      id: "local-" + Date.now(),
      sender_id: me,
      body: null,
      audio_url: null,
      image_url: localUrl,
      kind: "photo",
      created_at: new Date().toISOString(),
      local: true,
    };
    setRows((prev) => [...prev, local].sort(cmp));
    scrollDown(true);
    setBusy(true);
    const path = me + "/g-" + Date.now() + ".jpg";
    const up = await supabase.storage.from("site").upload(path, blob, { contentType: "image/jpeg" });
    if (up.error) {
      setBusy(false);
      setRows((prev) => prev.map((x) => (x.id === local.id ? { ...x, failed: true } : x)));
      return setErr("Photo not sent. Try again.");
    }
    const { data: pub } = supabase.storage.from("site").getPublicUrl(path);
    const { data, error } = await supabase
      .from("group_messages")
      .insert({ group_id: group.id, sender_id: me, image_url: pub.publicUrl, kind: "photo" })
      .select("id,sender_id,body,audio_url,image_url,kind,created_at")
      .maybeSingle();
    setBusy(false);
    if (error || !data) {
      setRows((prev) => prev.map((x) => (x.id === local.id ? { ...x, failed: true } : x)));
      return setErr("Photo not sent. Try again.");
    }
    setRows((prev) => prev.map((x) => (x.id === local.id ? (data as Msg) : x)));
    onChanged?.();
  };

  const startRecording = async () => {
    setErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (tickRef.current) window.clearInterval(tickRef.current);
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 800) return;
        await sendVoice(blob, "webm");
      };
      rec.start();
      recRef.current = rec;
      setSecs(0);
      setRecording(true);
      tickRef.current = window.setInterval(() => setSecs((n) => n + 1), 1000);
    } catch {
      setMicBlocked(true);
      voicePickRef.current?.click();
    }
  };

  const sendVoice = async (blob: Blob, ext: string) => {
    const localUrl = URL.createObjectURL(blob);
    const local: Msg = {
      id: "local-" + Date.now(),
      sender_id: me,
      body: null,
      audio_url: localUrl,
      image_url: null,
      kind: "voice",
      created_at: new Date().toISOString(),
      local: true,
    };
    setRows((prev) => [...prev, local].sort(cmp));
    scrollDown(true);
    setBusy(true);
    const path = me + "/voice-" + Date.now() + "." + ext;
    const up = await supabase.storage.from("site").upload(path, blob, { contentType: blob.type || "audio/webm" });
    if (up.error) {
      setBusy(false);
      setRows((prev) => prev.map((x) => (x.id === local.id ? { ...x, failed: true } : x)));
      return setErr("Voice message not sent. Try again.");
    }
    const { data: pub } = supabase.storage.from("site").getPublicUrl(path);
    const { data, error } = await supabase
      .from("group_messages")
      .insert({ group_id: group.id, sender_id: me, audio_url: pub.publicUrl, kind: "voice" })
      .select("id,sender_id,body,audio_url,image_url,kind,created_at")
      .maybeSingle();
    setBusy(false);
    if (error || !data) {
      setRows((prev) => prev.map((x) => (x.id === local.id ? { ...x, failed: true } : x)));
      return setErr("Voice message not sent. Try again.");
    }
    setRows((prev) => prev.map((x) => (x.id === local.id ? (data as Msg) : x)));
    onChanged?.();
  };

  const join = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc("group_join", { p_group: group.id });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "joined" || data === "already") {
      await loadMembers();
      await load();
      onChanged?.();
      setErr("");
    } else if (data === "other_district") setErr("This group is for another area.");
    else if (data === "closed") setErr("This group is closed to new members.");
  };

  const leave = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc("group_leave", { p_group: group.id });
    setBusy(false);
    if (error) return setErr(error.message);
    setAskLeave(false);
    if (data === "owner") return setErr("The owner of a group cannot leave it.");
    onChanged?.();
    onBack();
  };

  const removeMember = async (id: string) => {
    setBusy(true);
    const { error } = await supabase.from("group_members").delete().eq("group_id", group.id).eq("member_id", id);
    setBusy(false);
    if (error) return setErr(error.message);
    await loadMembers();
    onChanged?.();
  };

  const addPeople = async () => {
    if (addPicked.length === 0) return setAddingPeople(false);
    setBusy(true);
    const { error } = await supabase
      .from("group_members")
      .insert(addPicked.map((id) => ({ group_id: group.id, member_id: id, added_by: me })));
    setBusy(false);
    setAddPicked([]);
    setAddingPeople(false);
    if (error) return setErr(error.message);
    await loadMembers();
    onChanged?.();
  };

  const saveName = async () => {
    const n = editName.trim();
    if (!n) return;
    setBusy(true);
    const { error } = await supabase.from("groups").update({ name: n }).eq("id", group.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setNaming(false);
    onChanged?.();
  };

  const saveOpenJoin = async (v: boolean) => {
    setOpenJoin(v);
    const { error } = await supabase.from("groups").update({ open_join: v }).eq("id", group.id);
    if (error) {
      setOpenJoin(!v);
      setErr(error.message);
    }
  };

  const dropGroup = async () => {
    setBusy(true);
    const { error } = await supabase.from("groups").delete().eq("id", group.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setAskDelete(false);
    onChanged?.();
    onBack();
  };

  // One tap joins the group's voice call. The App ID comes from the app settings.
  const startCall = async () => {
    if (!appId) return;
    setAskCall(false);
    setBusy(true);
    try {
      const RTC = await loadAgora();
      const client = RTC.createClient({ mode: "rtc", codec: "vp8" });
      agora.current = client;
      await client.join(appId, "grp_" + group.id.replace(/-/g, ""), null, null);
      const mic = await RTC.createMicrophoneAudioTrack();
      await client.publish([mic]);
      client.on("user-published", async (user: any, mediaType: string) => {
        await client.subscribe(user, mediaType);
        if (mediaType === "audio") user.audioTrack?.play();
      });
      setCallOn(true);
      setMuted(false);
    } catch {
      setErr("Call could not start.");
      const c = agora.current;
      agora.current = null;
      try {
        c?.leave();
      } catch {
        /* nothing to leave */
      }
    }
    setBusy(false);
  };

  const endCall = () => {
    const c = agora.current;
    agora.current = null;
    try {
      c?.leave();
    } catch {
      /* nothing to leave */
    }
    setCallOn(false);
  };

  const toggleMute = () => {
    const c = agora.current;
    const track = c?.localTracks?.audioTrack;
    if (track) {
      if (muted) void track.setEnabled(true);
      else void track.setEnabled(false);
    }
    setMuted(!muted);
  };

  const pickable = (candidates ?? []).filter((c) => !members.some((m) => m.id === c.id));

  return (
    <div className="thread">
      <div className="thread-head">
        <div className="wrow" style={{ gap: 10, minWidth: 0, flex: 1 }}>
          <button className="link tiny" onClick={onBack} aria-label="Back to groups">‹</button>
          <button
            className="thread-open"
            style={{ background: "transparent", border: 0, padding: 0, margin: 0, display: "flex", alignItems: "center", gap: 10, minWidth: 0, color: "inherit", textAlign: "left", width: "auto", flex: 1 }}
            onClick={() => setInfo(true)}
            aria-label={"Group settings for " + group.name}
          >
            {group.photo_url ? (
              <img className="avatar" style={{ width: 34, height: 34 }} src={group.photo_url} alt="" />
            ) : (
              <span className="avatar empty-avatar" style={{ width: 34, height: 34, fontSize: 14 }} aria-hidden="true" />
            )}
            <div style={{ minWidth: 0 }}>
              <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{group.name}</b>
              <span className="meta">
                {(members.length || group.member_count) + ((members.length || group.member_count) === 1 ? " member" : " members")}
              </span>
            </div>
          </button>
        </div>
        <button className="iconbtn" aria-label="Group call" onClick={() => setAskCall(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z" />
          </svg>
        </button>
      </div>

      {err && <p className="err">{err}</p>}

      {!group.joined && (
        <button className="small" disabled={busy} onClick={() => void join()} style={{ marginBottom: 8 }}>
          {busy ? "Joining…" : "Join this group"}
        </button>
      )}

      <div
        className="thread-body"
        ref={bodyRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        style={{ maxHeight: "58vh", minHeight: 220 }}
      >
        {rows.length === 0 && <span className="sub">No message yet.</span>}
        {rows.map((m) => {
          const mine = m.sender_id === me;
          return (
            <div
              key={m.id}
              style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start", gap: 6, alignItems: "flex-end", maxWidth: "100%" }}
            >
              {!mine && <img className="avatar" style={{ width: 26, height: 26 }} src={photoOf(m.sender_id)} alt="" />}
              <div
                className={"bubble" + (mine ? " mine" : "")}
                style={{ alignSelf: "auto", opacity: m.local && !m.failed ? 0.75 : 1 }}
                onClick={() => {
                  if (m.failed) void retry(m);
                }}
              >
                {!mine && (
                  <b style={{ fontSize: 11, color: "#93c5fd", display: "block", marginBottom: 2 }}>{nameOf(m.sender_id)}</b>
                )}
                {m.image_url ? (
                  <img
                    src={m.image_url}
                    alt="Photo"
                    style={{ maxWidth: "100%", borderRadius: 8, display: "block", maxHeight: 260 }}
                  />
                ) : m.audio_url ? (
                  <audio controls preload="metadata" src={m.audio_url} style={{ maxWidth: "100%", height: 36 }} />
                ) : (
                  <div>{m.body}</div>
                )}
                <span className="bubble-time">
                  {hhmm(m.created_at)}
                  {m.local && !m.failed ? " · sending" : ""}
                  {m.failed ? " · not sent, tap to try again" : ""}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {group.joined ? (
        <div className="row" style={{ marginTop: 10 }}>
          <button
            className="ghost small"
            style={{ flex: "0 0 auto" }}
            aria-label="Send a photo"
            disabled={busy}
            onClick={() => photoPickRef.current?.click()}
          >
            📷
          </button>
          <input
            ref={photoPickRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.currentTarget.value = "";
              if (f) void sendImage(f);
            }}
          />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void sendText();
            }}
            placeholder="Write a message"
            aria-label="Write a message"
          />
          <button
            className={recording ? "small" : "ghost small"}
            style={{ flex: "0 0 auto" }}
            disabled={busy}
            onClick={() =>
              recording ? recRef.current?.stop() : micBlocked ? voicePickRef.current?.click() : void startRecording()
            }
            aria-label={recording ? "Stop recording" : "Record a voice message"}
          >
            {recording ? "⏹ " + mmss(secs) : "🎤"}
          </button>
          <input
            ref={voicePickRef}
            type="file"
            accept="audio/*"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.currentTarget.value = "";
              if (!f) return;
              const ext = (f.name.split(".").pop() || "m4a").toLowerCase();
              void sendVoice(f, ext);
            }}
          />
          <button disabled={busy || !text.trim()} onClick={() => void sendText()} aria-label="Send">
            Send
          </button>
        </div>
      ) : (
        <p className="sub" style={{ marginTop: 10 }}>Join the group to write in it.</p>
      )}

      {info && (
        <div className="sheet" onClick={() => setInfo(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              {group.photo_url ? (
                <img className="avatar big" src={group.photo_url} alt="" />
              ) : (
                <span className="avatar big empty-avatar" aria-hidden="true" />
              )}
              <div style={{ minWidth: 0 }}>
                <b style={{ fontSize: 17 }}>{group.name}</b>
                <div className="meta">
                  {members.length} {members.length === 1 ? "member" : "members"}
                  {group.event_date ? " · " + group.event_date : ""}
                </div>
              </div>
            </div>

            {iAmCreator && (
              <div style={{ marginTop: 12 }}>
                {naming ? (
                  <div className="row">
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} aria-label="Group name" />
                    <button className="small" disabled={busy} onClick={() => void saveName()}>
                      Save
                    </button>
                  </div>
                ) : (
                  <button
                    className="ghost small"
                    onClick={() => {
                      setEditName(group.name);
                      setNaming(true);
                    }}
                  >
                    Change the name
                  </button>
                )}
              </div>
            )}

            <div className="meta" style={{ marginTop: 14 }}>Members</div>
            <div style={{ marginTop: 6 }}>
              {members.map((m) => (
                <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
                  <img className="avatar" style={{ width: 34, height: 34 }} src={m.photo || "./default-avatar.svg"} alt="" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {m.full_name || "Member"}
                      {m.id === me ? " (you)" : ""}
                    </b>
                    <span className="meta">{m.is_owner ? "Group owner" : m.role}</span>
                  </div>
                  {iAmCreator && m.id !== me && (
                    <button className="ghost rowclear" disabled={busy} onClick={() => void removeMember(m.id)}>
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>

            {iAmCreator && pickable.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <button className="ghost small" onClick={() => setAddingPeople(!addingPeople)}>
                  {addingPeople ? "Close" : "Add people"}
                </button>
                {addingPeople && (
                  <div style={{ marginTop: 8 }}>
                    {pickable.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={addPicked.includes(p.id) ? "chip on" : "chip"}
                        aria-pressed={addPicked.includes(p.id)}
                        onClick={() =>
                          setAddPicked(addPicked.includes(p.id) ? addPicked.filter((x) => x !== p.id) : [...addPicked, p.id])
                        }
                      >
                        {p.full_name || "No name"}
                      </button>
                    ))}
                    <button className="small" disabled={busy} onClick={() => void addPeople()}>
                      {busy ? "Adding…" : "Add selected"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {iAmCreator && (
              <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 14 }}>
                <input
                  type="checkbox"
                  style={{ width: "auto" }}
                  checked={openJoin}
                  onChange={(e) => void saveOpenJoin(e.target.checked)}
                />
                <span>Anyone in this area can join</span>
              </label>
            )}

            <div className="row" style={{ marginTop: 14 }}>
              {iAmCreator ? (
                <button className="ghost" style={{ color: "#fca5a5" }} disabled={busy} onClick={() => setAskDelete(true)}>
                  Delete group
                </button>
              ) : group.joined ? (
                <button className="ghost" style={{ color: "#fca5a5" }} disabled={busy} onClick={() => setAskLeave(true)}>
                  Leave group
                </button>
              ) : (
                <button disabled={busy} onClick={() => void join()}>
                  Join this group
                </button>
              )}
              <button className="ghost" onClick={() => setInfo(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {askCall && (
        <div className="sheet" onClick={() => setAskCall(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{group.name} call</h3>
            {appId ? (
              <button disabled={busy} onClick={() => void startCall()}>
                {busy ? "Starting…" : "Start a voice call"}
              </button>
            ) : (
              <p className="sub" style={{ marginTop: 0 }}>Calls are not set up yet.</p>
            )}
            <button className="ghost" onClick={() => setAskCall(false)}>
              Close
            </button>
          </div>
        </div>
      )}

      {callOn && (
        <div className="sheet" style={{ alignItems: "center" }}>
          <div className="sheet-card" style={{ borderRadius: 16 }}>
            <h3 style={{ marginTop: 0 }}>{group.name}</h3>
            <p className="sub" style={{ marginTop: 0 }}>You are in the call.</p>
            <div className="row">
              <button className="ghost" onClick={toggleMute}>
                {muted ? "Unmute" : "Mute"}
              </button>
              <button onClick={endCall}>Leave call</button>
            </div>
          </div>
        </div>
      )}

      {askLeave && (
        <div className="sheet" onClick={() => setAskLeave(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Leave this group?</h3>
            <p className="sub">You can join again if it is open.</p>
            <div className="row">
              <button className="ghost" onClick={() => setAskLeave(false)}>Stay</button>
              <button disabled={busy} onClick={() => void leave()}>Leave</button>
            </div>
          </div>
        </div>
      )}

      {askDelete && (
        <div className="sheet" onClick={() => setAskDelete(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete this group?</h3>
            <p className="sub">The group and every message in it go away for everyone in it. This cannot be undone.</p>
            <div className="row">
              <button className="ghost" onClick={() => setAskDelete(false)}>Keep it</button>
              <button disabled={busy} onClick={() => void dropGroup()}>{busy ? "Deleting…" : "Delete group"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
