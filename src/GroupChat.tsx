import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { useBackHandler } from "./back";
import { CropSheet } from "./Crop";

// A group as the list shows it. The database builds this in one call, so the
// list needs no second round trip for the member count, the unread badge or the
// last line of the talk.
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
  muted: boolean;
  last_body: string | null;
  last_kind: string | null;
  last_sender: string | null;
  description: string | null;
  invite_code: string | null;
  pinned_message_id: string | null;
};

type Member = {
  id: string;
  full_name: string | null;
  photo: string | null;
  role: string;
  is_owner: boolean;
  is_admin: boolean;
  last_seen_at: string | null;
  last_read_at: string | null;
  typing_at: string | null;
  muted: boolean;
};

type Msg = {
  id: string;
  sender_id: string;
  body: string | null;
  audio_url: string | null;
  image_url: string | null;
  kind: string | null;
  created_at: string;
  reply_to: string | null;
  forwarded: boolean;
  edited_at: string | null;
  deleted: boolean;
  file_url: string | null;
  file_name: string | null;
  duration: number | null;
  // A message written on this phone and not yet in the database.
  local?: boolean;
  failed?: boolean;
};

const MSG_COLS =
  "id,sender_id,body,audio_url,image_url,kind,created_at,reply_to,forwarded,edited_at,deleted,file_url,file_name,duration";

// A voice message stops on its own at three minutes.
const VOICE_MAX = 180;
const mmss = (n: number) => Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

// The day line above a run of messages, the way a phone chat does it.
const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const same = (a: Date, b: Date) =>
    a.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) ===
    b.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  const y = new Date(today.getTime() - 86400000);
  if (same(d, today)) return "Today";
  if (same(d, y)) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
};
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });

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

// The bars of a voice note. They are drawn from the message id, so the same note
// keeps the same shape on every phone without storing a waveform.
function bars(seed: string, n = 26) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 100000;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    h = (h * 1103515245 + 12345) % 2147483648;
    out.push(0.25 + (h % 1000) / 1400);
  }
  return out;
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

// A voice note with its own bars, play and pause, and a speed button.
function VoiceNote({ src, seed, duration, mine }: { src: string; seed: string; duration: number | null; mine: boolean }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);
  const [pos, setPos] = useState(0);
  const [rate, setRate] = useState(1);
  const [len, setLen] = useState(duration ?? 0);
  const shape = bars(seed);
  const total = len || duration || 0;
  const done = total > 0 ? Math.min(1, pos / total) : 0;

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    a.playbackRate = rate;
  }, [rate]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (on) {
      a.pause();
      setOn(false);
    } else {
      void a.play().then(() => setOn(true)).catch(() => setOn(false));
    }
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 190 }}>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setLen(e.currentTarget.duration);
        }}
        onEnded={() => {
          setOn(false);
          setPos(0);
        }}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={on ? "Pause the voice message" : "Play the voice message"}
        style={{
          width: 32,
          height: 32,
          flex: "0 0 auto",
          padding: 0,
          borderRadius: 999,
          background: mine ? "#0b1220" : "#1b2740",
          border: "1px solid var(--line)",
          color: "inherit",
        }}
      >
        {on ? "❚❚" : "▶"}
      </button>
      <div style={{ display: "flex", alignItems: "center", gap: 2, flex: 1, height: 26 }}>
        {shape.map((v, i) => {
          const past = i / shape.length <= done;
          return (
            <span
              key={i}
              style={{
                flex: 1,
                height: Math.round(v * 24) + 2,
                borderRadius: 2,
                background: past ? "#93c5fd" : mine ? "#7c4a2d" : "#334155",
              }}
            />
          );
        })}
      </div>
      <span className="bubble-time" style={{ marginTop: 0, flex: "0 0 auto" }}>
        {mmss(on || pos > 0 ? Math.max(0, total - pos) : total)}
      </span>
      <button
        type="button"
        className="link"
        style={{ width: "auto", margin: 0, padding: 0, flex: "0 0 auto", fontSize: 11 }}
        onClick={() => setRate(rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1)}
        aria-label="Playback speed"
      >
        {rate}x
      </button>
    </div>
  );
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
  const [infoTab, setInfoTab] = useState<"members" | "media" | "docs" | "links" | "starred">("members");
  const [busy, setBusy] = useState("");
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
  const [editAbout, setEditAbout] = useState("");
  const [about, setAbout] = useState(false);
  const [groupPhoto, setGroupPhoto] = useState<File | null>(null);
  const [openJoin, setOpenJoin] = useState(group.open_join);
  const [name, setName] = useState(group.name);
  const [photo, setPhoto] = useState(group.photo_url);
  const [desc, setDesc] = useState(group.description ?? "");
  // One message's own menu, the reply it answers, the photo on screen, the
  // message being edited, the forward picker, and the pinned banner.
  const [menu, setMenu] = useState<Msg | null>(null);
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [viewing, setViewing] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [editBody, setEditBody] = useState("");
  const [forwarding, setForwarding] = useState<Msg | null>(null);
  const [forwards, setForwards] = useState<{ id: string; name: string }[]>([]);
  const [deleting, setDeleting] = useState<Msg | null>(null);
  const [starred, setStarred] = useState<string[]>([]);
  const [pinId, setPinId] = useState<string | null>(group.pinned_message_id ?? null);
  const [atBottom, setAtBottom] = useState(true);
  const [attach, setAttach] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [copied, setCopied] = useState("");
  const [clock, setClock] = useState(Date.now());

  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<number | null>(null);
  const voicePickRef = useRef<HTMLInputElement | null>(null);
  const photoPickRef = useRef<HTMLInputElement | null>(null);
  const cameraPickRef = useRef<HTMLInputElement | null>(null);
  const filePickRef = useRef<HTMLInputElement | null>(null);
  const groupPhotoRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const stick = useRef(true);
  const agora = useRef<any>(null);
  const typingAt = useRef(0);
  const pressTimer = useRef<number | null>(null);
  const pressFrom = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const swipeFrom = useRef<{ id: string; x: number; y: number } | null>(null);

  useBackHandler("Back", onBack);

  const iAmCreator = group.created_by === me;
  const myAdmin = members.find((m) => m.id === me)?.is_admin || iAmCreator;
  const others = members.filter((m) => m.id !== me);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.full_name || "Member";
  const photoOf = (id: string) => members.find((m) => m.id === id)?.photo || "./default-avatar.svg";
  const typingNow = others.filter((m) => m.typing_at && clock - new Date(m.typing_at).getTime() < 6000);
  const onlineNow = others.filter((m) => m.last_seen_at && clock - new Date(m.last_seen_at).getTime() < 60000);

  // Ticks are real state, not decoration: a message is delivered when every other
  // member's phone has been seen since it was sent, and read when every other
  // member has read past it.
  const tickOf = (m: Msg) => {
    if (m.local) return m.failed ? "!" : "clock";
    if (others.length === 0) return "sent";
    const sent = new Date(m.created_at).getTime();
    const seen = (iso: string | null) => !!iso && new Date(iso).getTime() >= sent;
    if (others.every((o) => seen(o.last_read_at))) return "read";
    if (others.every((o) => seen(o.last_seen_at))) return "delivered";
    return "sent";
  };

  const scrollDown = (force = false) => {
    window.setTimeout(() => {
      const el = bodyRef.current;
      if (el && (force || stick.current)) el.scrollTop = el.scrollHeight;
    }, 40);
  };

  const load = async (quiet = false) => {
    const { data, error } = await supabase
      .from("group_messages")
      .select(MSG_COLS)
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

  const loadStars = async () => {
    const { data } = await supabase.rpc("group_my_stars", { p_group: group.id });
    setStarred((data as string[]) ?? []);
  };

  // The talk is opened: its messages, its people, its read mark and its stars.
  useEffect(() => {
    setRows([]);
    setMembers([]);
    setName(group.name);
    setPhoto(group.photo_url);
    setDesc(group.description ?? "");
    setPinId(group.pinned_message_id ?? null);
    setOpenJoin(group.open_join);
    void load();
    void loadMembers();
    void loadStars();
    void markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.id]);

  // A message from anyone lands here the moment it is written, and a slow poll
  // stands behind it for a phone that lost the live line.
  useEffect(() => {
    const ch = supabase
      .channel("group-" + group.id)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "group_messages", filter: `group_id=eq.${group.id}` },
        () => {
          void load(true);
          void markRead();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "group_members", filter: `group_id=eq.${group.id}` },
        () => void loadMembers()
      )
      .subscribe();
    const t = window.setInterval(() => {
      void load(true);
      void loadMembers();
    }, 10000);
    return () => {
      window.clearInterval(t);
      void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.id]);

  // Typing and "online" are only believable if the clock under them moves.
  useEffect(() => {
    const t = window.setInterval(() => setClock(Date.now()), 3000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (recording && secs >= VOICE_MAX) recRef.current?.stop();
  }, [recording, secs]);

  useEffect(() => {
    if (!info) return;
    void supabase
      .rpc("setting_text", { p_key: "agora_app_id" })
      .then(({ data }) => setAppId(typeof data === "string" ? data : ""));
    void loadStars();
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
    const { data, error } = await supabase.from("group_messages").insert(payload).select(MSG_COLS).maybeSingle();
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

  // Marking the talk read writes straight to this member's own row, so the ticks
  // on everyone else's screen are true: delivered when the phone has been seen,
  // blue when the talk has been read past.
  const markRead = async () => {
    const now = new Date().toISOString();
    await supabase
      .from("group_members")
      .update({ last_read_at: now, last_seen_at: now })
      .eq("group_id", group.id)
      .eq("member_id", me);
    void supabase.rpc("group_mark_read", { p_group: group.id });
  };

  const typed = () => {
    const now = Date.now();
    if (now - typingAt.current < 2500) return;
    typingAt.current = now;
    void supabase
      .from("group_members")
      .update({ typing_at: new Date().toISOString(), last_seen_at: new Date().toISOString() })
      .eq("group_id", group.id)
      .eq("member_id", me);
  };

  const sendText = async () => {
    const body = text.trim();
    if (!body) return;
    const reply = replyTo;
    setText("");
    setReplyTo(null);
    await insertMsg(
      {
        id: "local-" + Date.now(),
        sender_id: me,
        body,
        audio_url: null,
        image_url: null,
        kind: "text",
        created_at: new Date().toISOString(),
        reply_to: reply?.id ?? null,
        forwarded: false,
        edited_at: null,
        deleted: false,
        file_url: null,
        file_name: null,
        duration: null,
        local: true,
      },
      { group_id: group.id, sender_id: me, body, kind: "text", reply_to: reply?.id ?? null }
    );
  };

  const retry = async (m: Msg) => {
    setRows((prev) => prev.filter((x) => x.id !== m.id));
    if ((m.kind === "text" || !m.kind) && m.body) {
      setText(m.body);
      return;
    }
    setErr("Tap the attach button and send it again.");
  };

  const sendImage = async (file: File, cap: string) => {
    setErr("");
    const blob = await shrink(file);
    const localUrl = URL.createObjectURL(blob);
    const local: Msg = {
      id: "local-" + Date.now(),
      sender_id: me,
      body: cap.trim() || null,
      audio_url: null,
      image_url: localUrl,
      kind: "photo",
      created_at: new Date().toISOString(),
      reply_to: replyTo?.id ?? null,
      forwarded: false,
      edited_at: null,
      deleted: false,
      file_url: null,
      file_name: null,
      duration: null,
      local: true,
    };
    setRows((prev) => [...prev, local].sort(cmp));
    scrollDown(true);
    setBusy("photo");
    const path = me + "/g-" + Date.now() + ".jpg";
    const up = await supabase.storage.from("site").upload(path, blob, { contentType: "image/jpeg" });
    if (up.error) {
      setBusy("");
      setRows((prev) => prev.map((x) => (x.id === local.id ? { ...x, failed: true } : x)));
      return setErr("Photo not sent. Try again.");
    }
    const { data: pub } = supabase.storage.from("site").getPublicUrl(path);
    const { data, error } = await supabase
      .from("group_messages")
      .insert({
        group_id: group.id,
        sender_id: me,
        image_url: pub.publicUrl,
        kind: "photo",
        body: cap.trim() || null,
        reply_to: replyTo?.id ?? null,
      })
      .select(MSG_COLS)
      .maybeSingle();
    setBusy("");
    setReplyTo(null);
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
        await sendVoice(blob, "webm", secs);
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

  const sendVoice = async (blob: Blob, ext: string, seconds: number) => {
    const localUrl = URL.createObjectURL(blob);
    const local: Msg = {
      id: "local-" + Date.now(),
      sender_id: me,
      body: null,
      audio_url: localUrl,
      image_url: null,
      kind: "voice",
      created_at: new Date().toISOString(),
      reply_to: replyTo?.id ?? null,
      forwarded: false,
      edited_at: null,
      deleted: false,
      file_url: null,
      file_name: null,
      duration: seconds,
      local: true,
    };
    setRows((prev) => [...prev, local].sort(cmp));
    scrollDown(true);
    setBusy("voice");
    const path = me + "/voice-" + Date.now() + "." + ext;
    const up = await supabase.storage.from("site").upload(path, blob, { contentType: blob.type || "audio/webm" });
    if (up.error) {
      setBusy("");
      setRows((prev) => prev.map((x) => (x.id === local.id ? { ...x, failed: true } : x)));
      return setErr("Voice message not sent. Try again.");
    }
    const { data: pub } = supabase.storage.from("site").getPublicUrl(path);
    const { data, error } = await supabase
      .from("group_messages")
      .insert({ group_id: group.id, sender_id: me, audio_url: pub.publicUrl, kind: "voice", duration: seconds, reply_to: replyTo?.id ?? null })
      .select(MSG_COLS)
      .maybeSingle();
    setBusy("");
    setReplyTo(null);
    if (error || !data) {
      setRows((prev) => prev.map((x) => (x.id === local.id ? { ...x, failed: true } : x)));
      return setErr("Voice message not sent. Try again.");
    }
    setRows((prev) => prev.map((x) => (x.id === local.id ? (data as Msg) : x)));
    onChanged?.();
  };

  const sendFile = async (file: File) => {
    setBusy("file");
    const path = me + "/doc-" + Date.now() + "-" + file.name.replace(/[^\w.\-]/g, "_");
    const up = await supabase.storage.from("site").upload(path, file, { contentType: file.type || "application/octet-stream" });
    if (up.error) {
      setBusy("");
      return setErr("Document not sent. Try again.");
    }
    const { data: pub } = supabase.storage.from("site").getPublicUrl(path);
    const { error } = await supabase.from("group_messages").insert({
      group_id: group.id,
      sender_id: me,
      kind: "file",
      file_url: pub.publicUrl,
      file_name: file.name,
      reply_to: replyTo?.id ?? null,
    });
    setBusy("");
    setReplyTo(null);
    if (error) return setErr("Document not sent. Try again.");
    await load();
    onChanged?.();
  };

  const sendLocation = () => {
    setAttach(false);
    if (!navigator.geolocation) return setErr("This phone cannot share a location.");
    setBusy("loc");
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        const lat = p.coords.latitude.toFixed(6);
        const lon = p.coords.longitude.toFixed(6);
        await insertMsg(
          {
            id: "local-" + Date.now(),
            sender_id: me,
            body: lat + "," + lon,
            audio_url: null,
            image_url: null,
            kind: "location",
            created_at: new Date().toISOString(),
            reply_to: null,
            forwarded: false,
            edited_at: null,
            deleted: false,
            file_url: null,
            file_name: null,
            duration: null,
            local: true,
          },
          { group_id: group.id, sender_id: me, kind: "location", body: lat + "," + lon }
        );
        setBusy("");
      },
      () => {
        setBusy("");
        setErr("Location not shared. Allow it on the phone and try again.");
      },
      { timeout: 12000 }
    );
  };

  const join = async () => {
    setBusy("join");
    const { data, error } = await supabase.rpc("group_join", { p_group: group.id });
    setBusy("");
    if (error) return setErr(error.message);
    if (data === "joined" || data === "already") {
      await loadMembers();
      await load();
      onChanged?.();
      setErr("");
      return;
    }
    if (data === "other_district") return setErr("This group is for another area.");
    if (data === "closed") return setErr("This group is closed to new members.");
  };

  const leave = async () => {
    setBusy("leave");
    const { data, error } = await supabase.rpc("group_leave", { p_group: group.id });
    setBusy("");
    if (error) return setErr(error.message);
    setAskLeave(false);
    if (data === "owner") return setErr("The owner of a group cannot leave it.");
    onChanged?.();
    onBack();
  };

  const removeMember = async (id: string) => {
    setBusy("rm-" + id);
    const { data, error } = await supabase.rpc("group_remove_member", { p_group: group.id, p_user: id });
    setBusy("");
    if (error) return setErr(error.message);
    if (data === "not_admin") return setErr("Only a group admin can remove someone.");
    await loadMembers();
    await load();
    onChanged?.();
  };

  const setAdmin = async (id: string, on: boolean) => {
    setBusy("adm-" + id);
    const { data, error } = await supabase.rpc("group_set_admin", { p_group: group.id, p_user: id, p_on: on });
    setBusy("");
    if (error) return setErr(error.message);
    if (data !== "ok") return setErr("Only the group owner can make an admin.");
    await loadMembers();
  };

  const addPeople = async () => {
    if (addPicked.length === 0) return setAddingPeople(false);
    setBusy("add");
    const { data, error } = await supabase.rpc("group_add_members", { p_group: group.id, p_users: addPicked });
    setBusy("");
    setAddPicked([]);
    setAddingPeople(false);
    if (error) return setErr(error.message);
    if (data !== "ok") return setErr("Only a group admin can add people.");
    await loadMembers();
    await load();
    onChanged?.();
  };

  const saveInfo = async (patch: { name?: string; description?: string; photo?: string }) => {
    setBusy("info");
    const { data, error } = await supabase.rpc("group_set_info", {
      p_group: group.id,
      p_name: patch.name ?? null,
      p_description: patch.description ?? null,
      p_photo: patch.photo ?? null,
    });
    setBusy("");
    if (error) return setErr(error.message);
    if (data !== "ok") return setErr("Only a group admin can change this.");
    if (patch.name) setName(patch.name);
    if (patch.description !== undefined) setDesc(patch.description);
    if (patch.photo) setPhoto(patch.photo);
    await load(true);
    onChanged?.();
  };

  const saveName = async () => {
    const n = editName.trim();
    if (!n) return;
    await saveInfo({ name: n });
    setNaming(false);
  };

  const saveAbout = async () => {
    await saveInfo({ description: editAbout.trim() });
    setAbout(false);
  };

  const changePhoto = async (blob: Blob) => {
    setBusy("photo");
    const path = me + "/group-" + group.id + "-" + Date.now() + ".jpg";
    const up = await supabase.storage.from("site").upload(path, blob, { contentType: "image/jpeg" });
    if (up.error) {
      setBusy("");
      return setErr("Photo not changed. Try again.");
    }
    const { data: pub } = supabase.storage.from("site").getPublicUrl(path);
    await saveInfo({ photo: pub.publicUrl });
  };

  const saveOpenJoin = async (v: boolean) => {
    setOpenJoin(v);
    const { error } = await supabase.from("groups").update({ open_join: v }).eq("id", group.id);
    if (error) {
      setOpenJoin(!v);
      setErr(error.message);
    }
  };

  const setMute = async (v: boolean) => {
    setMembers((prev) => prev.map((m) => (m.id === me ? { ...m, muted: v } : m)));
    const { error } = await supabase.rpc("group_mute", { p_group: group.id, p_on: v });
    if (error) setErr(error.message);
    onChanged?.();
  };

  const invite = async () => {
    const { data, error } = await supabase.rpc("group_invite", { p_group: group.id });
    if (error) return setErr(error.message);
    const code = (data as string) || "";
    if (!code) return setErr("Only a group admin can invite.");
    const url = window.location.origin + window.location.pathname + "?join=" + code;
    try {
      await navigator.clipboard.writeText(url);
      setCopied("Invite link copied");
    } catch {
      setCopied(url);
    }
    window.setTimeout(() => setCopied(""), 4000);
    onChanged?.();
  };

  const dropGroup = async () => {
    setBusy("drop");
    const { error } = await supabase.from("groups").delete().eq("id", group.id);
    setBusy("");
    if (error) return setErr(error.message);
    setAskDelete(false);
    onChanged?.();
    onBack();
  };

  // ---- one message's own actions ----
  const replyToMsg = (m: Msg) => {
    setReplyTo(m);
    setMenu(null);
    setInfo(false);
  };

  const copyMsg = async (m: Msg) => {
    const t = m.body || m.file_name || "";
    try {
      await navigator.clipboard.writeText(t);
      setCopied("Copied");
    } catch {
      setCopied(t);
    }
    setMenu(null);
    window.setTimeout(() => setCopied(""), 2000);
  };

  const starMsg = async (m: Msg) => {
    const on = !starred.includes(m.id);
    setStarred((prev) => (on ? [...prev, m.id] : prev.filter((x) => x !== m.id)));
    setMenu(null);
    await supabase.rpc("group_star", { p_id: m.id, p_on: on });
  };

  const pinMsg = async (m: Msg | null) => {
    setBusy("pin");
    const { data, error } = await supabase.rpc("group_pin", { p_group: group.id, p_id: m ? m.id : null });
    setBusy("");
    if (error) return setErr(error.message);
    if (data !== "ok") return setErr("Only a group admin can pin a message.");
    setPinId(m ? m.id : null);
    setMenu(null);
    onChanged?.();
  };

  const saveEdit = async () => {
    if (!editing) return;
    const body = editBody.trim();
    if (!body) return;
    setBusy("edit");
    const { data, error } = await supabase.rpc("group_edit_message", { p_id: editing.id, p_body: body });
    setBusy("");
    if (error) return setErr(error.message);
    if (data !== "ok") return setErr("Only your own message can be edited.");
    setRows((prev) => prev.map((x) => (x.id === editing.id ? { ...x, body, edited_at: new Date().toISOString() } : x)));
    setEditing(null);
  };

  const deleteMsg = async (m: Msg, everyone: boolean) => {
    setBusy("del");
    const { data, error } = await supabase.rpc("group_delete_message", { p_id: m.id, p_everyone: everyone });
    setBusy("");
    if (error) return setErr(error.message);
    if (data !== "ok") return setErr("You cannot delete this one for everyone.");
    setDeleting(null);
    setMenu(null);
    if (everyone) {
      setRows((prev) =>
        prev.map((x) =>
          x.id === m.id
            ? { ...x, deleted: true, body: null, image_url: null, audio_url: null, file_url: null, file_name: null }
            : x
        )
      );
      if (pinId === m.id) setPinId(null);
    } else {
      setRows((prev) => prev.filter((x) => x.id !== m.id));
    }
  };

  const openForward = async (m: Msg) => {
    setForwarding(m);
    setMenu(null);
    const { data } = await supabase.rpc("my_groups");
    const list = ((data as GroupRow[]) ?? []).filter((g) => g.joined && g.id !== group.id);
    setForwards(list.map((g) => ({ id: g.id, name: g.name })));
  };

  const forwardTo = async (target: string) => {
    const m = forwarding;
    if (!m) return;
    setForwarding(null);
    setBusy("fwd");
    const { error } = await supabase.from("group_messages").insert({
      group_id: target,
      sender_id: me,
      body: m.body,
      kind: m.kind === "system" ? "text" : m.kind,
      image_url: m.image_url,
      audio_url: m.audio_url,
      file_url: m.file_url,
      file_name: m.file_name,
      duration: m.duration,
      forwarded: true,
    });
    setBusy("");
    if (error) return setErr(error.message);
    setCopied("Forwarded");
    window.setTimeout(() => setCopied(""), 2000);
  };

  // ---- the call ----
  const startCall = async () => {
    if (!appId) return;
    setAskCall(false);
    setBusy("call");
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
    setBusy("");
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

  // ---- a long press on a message opens its menu; a short drag right replies ----
  const startPress = (m: Msg, x: number, y: number) => {
    if (m.deleted || m.kind === "system") return;
    held.current = false;
    pressFrom.current = { x, y };
    swipeFrom.current = { id: m.id, x, y };
    window.clearTimeout(pressTimer.current ?? undefined);
    pressTimer.current = window.setTimeout(() => {
      held.current = true;
      setMenu(m);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 450);
  };
  const movePress = (x: number, y: number) => {
    const from = pressFrom.current;
    if (!from) return;
    if (Math.abs(x - from.x) > 12 || Math.abs(y - from.y) > 12) window.clearTimeout(pressTimer.current ?? undefined);
  };
  const endPress = (m: Msg, x: number, y: number) => {
    window.clearTimeout(pressTimer.current ?? undefined);
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (!from || from.id !== m.id) return;
    if (!held.current && x - from.x > 55 && Math.abs(y - from.y) < 40) replyToMsg(m);
    pressFrom.current = null;
  };

  const pickable = (candidates ?? []).filter((c) => !members.some((m) => m.id === c.id));
  const pinMsgRow = pinId ? rows.find((r) => r.id === pinId) : null;
  const media = rows.filter((r) => r.kind === "photo" && !r.deleted);
  const docs = rows.filter((r) => r.kind === "file" && !r.deleted);
  const links = rows.filter((r) => (r.body || "").match(/https?:\/\//) && !r.deleted);
  const starredRows = rows.filter((r) => starred.includes(r.id));
  const lineOf = (m: Msg) =>
    m.deleted
      ? "This message was deleted"
      : m.kind === "photo"
      ? "Photo" + (m.body ? " · " + m.body : "")
      : m.kind === "voice"
      ? "Voice message"
      : m.kind === "file"
      ? m.file_name || "Document"
      : m.kind === "location"
      ? "Location"
      : m.body || "";

  const Tick = ({ m }: { m: Msg }) => {
    const t = tickOf(m);
    if (m.sender_id !== me) return null;
    if (t === "clock") return <span className="gtick" aria-label="Sending">◷</span>;
    if (t === "sent") return <span className="gtick" aria-label="Sent">✓</span>;
    if (t === "delivered") return <span className="gtick" aria-label="Delivered">✓✓</span>;
    return (
      <span className="gtick read" aria-label="Read">
        ✓✓
      </span>
    );
  };

  return (
    <div className="thread">
      <div className="thread-head">
        <div className="wrow" style={{ gap: 10, minWidth: 0, flex: 1 }}>
          <button className="link tiny" onClick={onBack} aria-label="Back to groups">‹</button>
          <button
            className="thread-open"
            style={{ background: "transparent", border: 0, padding: 0, margin: 0, display: "flex", alignItems: "center", gap: 10, minWidth: 0, color: "inherit", textAlign: "left", width: "auto", flex: 1 }}
            onClick={() => setInfo(true)}
            aria-label={"Group settings for " + name}
          >
            {photo ? (
              <img className="avatar" style={{ width: 34, height: 34 }} src={photo} alt="" />
            ) : (
              <span className="avatar empty-avatar" style={{ width: 34, height: 34, fontSize: 14 }} aria-hidden="true" />
            )}
            <div style={{ minWidth: 0 }}>
              <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</b>
              <span className="meta" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {typingNow.length > 0
                  ? typingNow.map((m) => m.full_name || "Someone").join(", ") + (typingNow.length === 1 ? " is typing…" : " are typing…")
                  : onlineNow.length > 0
                  ? onlineNow.map((m) => m.full_name || "Someone").join(", ") + " online"
                  : (members.length || group.member_count) + ((members.length || group.member_count) === 1 ? " member" : " members")}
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
      {copied && <p className="ok">{copied}</p>}

      {!group.joined && (
        <button className="small" disabled={busy === "join"} onClick={() => void join()} style={{ marginBottom: 8 }}>
          {busy === "join" ? "Joining…" : "Join this group"}
        </button>
      )}

      {pinMsgRow && (
        <button
          type="button"
          className="gpin"
          onClick={() => {
            const el = document.getElementById("m-" + pinMsgRow.id);
            el?.scrollIntoView({ block: "center", behavior: "smooth" });
          }}
          aria-label="Pinned message"
        >
          <span style={{ flexShrink: 0 }}>📌</span>
          <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "left" }}>
            <b style={{ display: "block", fontSize: 11, color: "#93c5fd" }}>Pinned message</b>
            {lineOf(pinMsgRow)}
          </span>
          {myAdmin && (
            <span
              className="link"
              role="button"
              style={{ marginLeft: "auto", flexShrink: 0, fontSize: 11 }}
              onClick={(e) => {
                e.stopPropagation();
                void pinMsg(null);
              }}
            >
              Unpin
            </span>
          )}
        </button>
      )}

      <div style={{ position: "relative" }}>
        <div
          className="thread-body"
          ref={bodyRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
            stick.current = bottom;
            setAtBottom(bottom);
          }}
          style={{ maxHeight: "58vh", minHeight: 240 }}
        >
          {rows.length === 0 && <span className="sub">No message yet.</span>}
          {rows.map((m, i) => {
            const mine = m.sender_id === me;
            const sys = m.kind === "system";
            const newDay = i === 0 || dayKey(rows[i - 1].created_at) !== dayKey(m.created_at);
            const prev = i > 0 ? rows[i - 1] : null;
            const grouped = !!prev && prev.sender_id === m.sender_id && !sys && !newDay && !prev.deleted;
            const target = m.reply_to ? rows.find((r) => r.id === m.reply_to) : null;
            if (sys) {
              return (
                <div key={m.id}>
                  {newDay && <div className="gdate">{dayLabel(m.created_at)}</div>}
                  <div className="gsys">{m.body}</div>
                </div>
              );
            }
            return (
              <div key={m.id} id={"m-" + m.id}>
                {newDay && <div className="gdate">{dayLabel(m.created_at)}</div>}
                <div
                  style={{
                    display: "flex",
                    justifyContent: mine ? "flex-end" : "flex-start",
                    gap: 6,
                    alignItems: "flex-end",
                    maxWidth: "100%",
                    marginTop: grouped ? -2 : 4,
                  }}
                >
                  {!mine && (
                    <img
                      className="avatar"
                      style={{ width: 26, height: 26, visibility: grouped ? "hidden" : "visible" }}
                      src={photoOf(m.sender_id)}
                      alt=""
                    />
                  )}
                  <div
                    className={"bubble" + (mine ? " mine" : "")}
                    style={{ alignSelf: "auto", opacity: m.local && !m.failed ? 0.8 : 1, maxWidth: "82%", touchAction: "pan-y" }}
                    onTouchStart={(e) => startPress(m, e.touches[0].clientX, e.touches[0].clientY)}
                    onTouchMove={(e) => movePress(e.touches[0].clientX, e.touches[0].clientY)}
                    onTouchEnd={(e) => endPress(m, e.changedTouches[0].clientX, e.changedTouches[0].clientY)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!m.deleted) setMenu(m);
                    }}
                    onClick={() => {
                      if (held.current) {
                        held.current = false;
                        return;
                      }
                      if (m.failed) void retry(m);
                      else if (m.kind === "photo" && m.image_url) setViewing(m);
                    }}
                  >
                    {!mine && !grouped && (
                      <b style={{ fontSize: 11, color: "#93c5fd", display: "block", marginBottom: 2 }}>{nameOf(m.sender_id)}</b>
                    )}
                    {m.forwarded && <span className="gfwd">↪ Forwarded</span>}
                    {target && (
                      <div className="gquote">
                        <b>{nameOf(target.sender_id)}</b>
                        <span>{lineOf(target)}</span>
                      </div>
                    )}
                    {m.deleted ? (
                      <div className="sub" style={{ fontStyle: "italic" }}>This message was deleted</div>
                    ) : m.image_url ? (
                      <>
                        <img
                          src={m.image_url}
                          alt={m.body || "Photo"}
                          style={{ maxWidth: "100%", borderRadius: 8, display: "block", maxHeight: 280 }}
                        />
                        {m.body && <div style={{ marginTop: 4 }}>{m.body}</div>}
                      </>
                    ) : m.audio_url ? (
                      <VoiceNote src={m.audio_url} seed={m.id} duration={m.duration} mine={mine} />
                    ) : m.kind === "file" ? (
                      <a href={m.file_url ?? "#"} target="_blank" rel="noreferrer" style={{ color: "#bfdbfe" }}>
                        📄 {m.file_name || "Document"}
                      </a>
                    ) : m.kind === "location" ? (
                      <a
                        href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(m.body ?? "")}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "#bfdbfe" }}
                      >
                        📍 Location{m.body ? " · " + m.body : ""}
                      </a>
                    ) : (
                      <div style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
                    )}
                    <span className="bubble-time">
                      {hhmm(m.created_at)}
                      {m.edited_at && !m.deleted ? " · edited" : ""}
                      {starred.includes(m.id) ? " · ★" : ""}{" "}
                      <Tick m={m} />
                      {m.failed ? " · not sent, tap to try again" : ""}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {!atBottom && (
          <button
            type="button"
            className="gscroll"
            aria-label="Go to the newest message"
            onClick={() => {
              stick.current = true;
              scrollDown(true);
              setAtBottom(true);
            }}
          >
            ↓
          </button>
        )}
      </div>

      {group.joined ? (
        <>
          {replyTo && (
            <div className="gquote" style={{ marginTop: 8 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <b style={{ fontSize: 11, color: "#93c5fd" }}>{nameOf(replyTo.sender_id)}</b>
                <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {lineOf(replyTo)}
                </span>
              </div>
              <button className="link" style={{ width: "auto", margin: 0 }} onClick={() => setReplyTo(null)} aria-label="Cancel the reply">
                ✕
              </button>
            </div>
          )}
          <div className="row" style={{ marginTop: 8 }}>
            <button
              className="ghost small"
              style={{ flex: "0 0 auto" }}
              aria-label="Attach"
              disabled={!!busy}
              onClick={() => setAttach(true)}
            >
              ＋
            </button>
            <input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                typed();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void sendText();
              }}
              placeholder="Write a message"
              aria-label="Write a message"
            />
            {text.trim() ? (
              <button style={{ flex: "0 0 auto" }} disabled={!!busy} onClick={() => void sendText()} aria-label="Send">
                Send
              </button>
            ) : (
              <button
                className={recording ? "small" : "ghost small"}
                style={{ flex: "0 0 auto" }}
                disabled={!!busy}
                onClick={() =>
                  recording ? recRef.current?.stop() : micBlocked ? voicePickRef.current?.click() : void startRecording()
                }
                aria-label={recording ? "Stop recording" : "Record a voice message"}
              >
                {recording ? "⏹ " + mmss(secs) : "🎤"}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="sub" style={{ marginTop: 10 }}>Join the group to write in it.</p>
      )}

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
          void sendVoice(f, ext, 0);
        }}
      />
      <input
        ref={photoPickRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.currentTarget.value = "";
          if (!f) return;
          setAttach(false);
          setCaption("");
          setPendingPhoto({ blob: f, url: URL.createObjectURL(f) });
        }}
      />
      <input
        ref={cameraPickRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.currentTarget.value = "";
          if (!f) return;
          setAttach(false);
          setCaption("");
          setPendingPhoto({ blob: f, url: URL.createObjectURL(f) });
        }}
      />
      <input
        ref={filePickRef}
        type="file"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.currentTarget.value = "";
          setAttach(false);
          if (f) void sendFile(f);
        }}
      />
      <input
        ref={groupPhotoRef}
        id="group-photo-input"
        className="pickfile"
        type="file"
        accept="image/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.currentTarget.value = "";
          if (f) setGroupPhoto(f);
        }}
      />

      {attach && (
        <div className="sheet" onClick={() => setAttach(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Attach</h3>
            <button className="ghost" onClick={() => photoPickRef.current?.click()}>📷 Photo</button>
            <button className="ghost" onClick={() => cameraPickRef.current?.click()}>📸 Camera</button>
            <button className="ghost" onClick={() => filePickRef.current?.click()}>📄 Document</button>
            <button className="ghost" disabled={busy === "loc"} onClick={() => sendLocation()}>
              📍 Location
            </button>
            <button className="ghost" onClick={() => setAttach(false)}>Close</button>
          </div>
        </div>
      )}

      {pendingPhoto && (
        <div className="sheet" onClick={() => setPendingPhoto(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <img src={pendingPhoto.url} alt="" style={{ width: "100%", borderRadius: 10, maxHeight: "46vh", objectFit: "contain" }} />
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption"
              aria-label="Caption"
              style={{ marginTop: 10 }}
            />
            <div className="row" style={{ marginTop: 10 }}>
              <button className="ghost" onClick={() => setPendingPhoto(null)}>Cancel</button>
              <button
                disabled={busy === "photo"}
                onClick={() => {
                  const p = pendingPhoto;
                  setPendingPhoto(null);
                  void sendImage(p.blob as File, caption);
                }}
              >
                {busy === "photo" ? "Sending…" : "Send"}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewing && (
        <div className="gviewer" onClick={() => setViewing(null)}>
          <img src={viewing.image_url ?? ""} alt={viewing.body || "Photo"} />
          <div style={{ color: "#e2e8f0", fontSize: 13, marginTop: 10, textAlign: "center" }}>
            {viewing.body || ""}
          </div>
          <div style={{ color: "#94a3b8", fontSize: 12, marginTop: 4 }}>
            {nameOf(viewing.sender_id)} · {hhmm(viewing.created_at)}
          </div>
        </div>
      )}

      {menu && (
        <div className="sheet" onClick={() => setMenu(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="gquote" style={{ marginTop: 0 }}>
              <div style={{ minWidth: 0 }}>
                <b style={{ fontSize: 11, color: "#93c5fd" }}>{nameOf(menu.sender_id)}</b>
                <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lineOf(menu)}</span>
              </div>
            </div>
            <button className="ghost" onClick={() => replyToMsg(menu)}>Reply</button>
            <button className="ghost" onClick={() => void openForward(menu)}>Forward</button>
            <button className="ghost" onClick={() => void copyMsg(menu)}>Copy</button>
            <button className="ghost" onClick={() => void starMsg(menu)}>
              {starred.includes(menu.id) ? "Remove the star" : "Star"}
            </button>
            {myAdmin && (
              <button className="ghost" disabled={busy === "pin"} onClick={() => void pinMsg(pinId === menu.id ? null : menu)}>
                {pinId === menu.id ? "Unpin" : "Pin"}
              </button>
            )}
            {menu.sender_id === me && (menu.kind === "text" || !menu.kind) && (
              <button
                className="ghost"
                onClick={() => {
                  setEditing(menu);
                  setEditBody(menu.body ?? "");
                  setMenu(null);
                }}
              >
                Edit
              </button>
            )}
            <button className="ghost" onClick={() => { setDeleting(menu); setMenu(null); }}>Delete</button>
            <button className="ghost" onClick={() => { setInfo(true); setInfoTab("members"); setMenu(null); }}>
              Info
            </button>
            <button className="ghost" onClick={() => setMenu(null)}>Close</button>
          </div>
        </div>
      )}

      {editing && (
        <div className="sheet" onClick={() => setEditing(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Edit the message</h3>
            <input value={editBody} onChange={(e) => setEditBody(e.target.value)} aria-label="Message" />
            <div className="row" style={{ marginTop: 10 }}>
              <button className="ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button disabled={busy === "edit" || !editBody.trim()} onClick={() => void saveEdit()}>
                {busy === "edit" ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleting && (
        <div className="sheet" onClick={() => setDeleting(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete this message?</h3>
            <button className="ghost" disabled={busy === "del"} onClick={() => void deleteMsg(deleting, false)}>
              Delete for me
            </button>
            {(deleting.sender_id === me || myAdmin) && (
              <button disabled={busy === "del"} onClick={() => void deleteMsg(deleting, true)}>
                Delete for everyone
              </button>
            )}
            <button className="ghost" onClick={() => setDeleting(null)}>Cancel</button>
          </div>
        </div>
      )}

      {forwarding && (
        <div className="sheet" onClick={() => setForwarding(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Forward to</h3>
            {forwards.length === 0 && <p className="sub">No other group to forward to.</p>}
            {forwards.map((f) => (
              <button key={f.id} className="ghost" disabled={busy === "fwd"} onClick={() => void forwardTo(f.id)}>
                {f.name}
              </button>
            ))}
            <button className="ghost" onClick={() => setForwarding(null)}>Cancel</button>
          </div>
        </div>
      )}

      {groupPhoto && (
        <CropSheet
          file={groupPhoto}
          title="Frame the group photo"
          onCancel={() => setGroupPhoto(null)}
          onDone={(b) => {
            setGroupPhoto(null);
            void changePhoto(b);
          }}
        />
      )}

      {info && (
        <div className="sheet" onClick={() => setInfo(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <label
                htmlFor={myAdmin ? "group-photo-input" : undefined}
                style={{ background: "transparent", border: 0, padding: 0, margin: 0, width: "auto", position: "relative", display: "inline-block", cursor: myAdmin ? "pointer" : "default" }}
                aria-label={myAdmin ? "Change the group photo" : "Group photo"}
              >
                {photo ? (
                  <img className="avatar big" src={photo} alt="" />
                ) : (
                  <span className="avatar big empty-avatar" aria-hidden="true" />
                )}
                {myAdmin && <span style={{ position: "absolute", right: -2, bottom: -2, fontSize: 13 }}>✎</span>}
              </label>
              <div style={{ minWidth: 0, flex: 1 }}>
                {naming ? (
                  <div className="row" style={{ marginTop: 0 }}>
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} aria-label="Group name" />
                    <button className="small" disabled={busy === "info"} onClick={() => void saveName()}>Save</button>
                  </div>
                ) : (
                  <b style={{ fontSize: 17 }} onClick={() => { if (myAdmin) { setEditName(name); setNaming(true); } }}>
                    {name}
                  </b>
                )}
                <div className="meta">
                  Group · {members.length} {members.length === 1 ? "member" : "members"}
                  {group.event_date ? " · " + group.event_date : ""}
                </div>
              </div>
            </div>

            {about ? (
              <div style={{ marginTop: 10 }}>
                <input value={editAbout} onChange={(e) => setEditAbout(e.target.value)} placeholder="What is this group for?" aria-label="Description" />
                <button className="small" style={{ marginTop: 8 }} disabled={busy === "info"} onClick={() => void saveAbout()}>Save</button>
              </div>
            ) : (
              <p className="sub" style={{ marginTop: 10 }} onClick={() => { if (myAdmin) { setEditAbout(desc); setAbout(true); } }}>
                {desc || (myAdmin ? "Tap to add what this group is for" : "No description")}
              </p>
            )}

            <div className="row" style={{ marginTop: 10 }}>
              <button
                className="ghost small"
                style={{ flex: 1 }}
                onClick={() => void setMute(!(members.find((m) => m.id === me)?.muted ?? false))}
              >
                {members.find((m) => m.id === me)?.muted ? "🔕 Unmute" : "🔔 Mute"}
              </button>
              {myAdmin && (
                <button className="ghost small" style={{ flex: 1 }} onClick={() => void invite()}>
                  🔗 Invite link
                </button>
              )}
            </div>

            <div className="row" style={{ marginTop: 10, gap: 6 }}>
              {([
                ["members", "Members"],
                ["media", "Media"],
                ["docs", "Docs"],
                ["links", "Links"],
                ["starred", "Starred"],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={infoTab === k ? "chip on" : "chip"}
                  style={{ margin: 0 }}
                  onClick={() => setInfoTab(k)}
                  aria-pressed={infoTab === k}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {infoTab === "members" && (
              <div style={{ marginTop: 10 }}>
                {members.map((m) => (
                  <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
                    <img className="avatar" style={{ width: 34, height: 34 }} src={m.photo || "./default-avatar.svg"} alt="" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {m.full_name || "Member"}
                        {m.id === me ? " (you)" : ""}
                      </b>
                      <span className="meta">
                        {m.is_owner ? "Group owner" : m.is_admin ? "Group admin" : m.role}
                        {m.typing_at && clock - new Date(m.typing_at).getTime() < 6000 ? " · typing…" : ""}
                      </span>
                    </div>
                    {iAmCreator && m.id !== me && !m.is_owner && (
                      <button
                        className="link"
                        style={{ width: "auto", margin: 0, fontSize: 12, flexShrink: 0 }}
                        disabled={busy === "adm-" + m.id}
                        onClick={() => void setAdmin(m.id, !m.is_admin)}
                      >
                        {m.is_admin ? "Dismiss admin" : "Make admin"}
                      </button>
                    )}
                    {myAdmin && m.id !== me && !m.is_owner && (
                      <button className="ghost rowclear" disabled={busy === "rm-" + m.id} onClick={() => void removeMember(m.id)}>
                        Remove
                      </button>
                    )}
                  </div>
                ))}

                {myAdmin && pickable.length > 0 && (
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
                        <button className="small" disabled={busy === "add"} onClick={() => void addPeople()}>
                          {busy === "add" ? "Adding…" : "Add selected"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {infoTab === "media" && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {media.length === 0 && <p className="sub">No photo yet.</p>}
                {media.map((m) => (
                  <img
                    key={m.id}
                    src={m.image_url ?? ""}
                    alt={m.body || "Photo"}
                    onClick={() => { setInfo(false); setViewing(m); }}
                    style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 8 }}
                  />
                ))}
              </div>
            )}

            {infoTab === "docs" && (
              <div style={{ marginTop: 10 }}>
                {docs.length === 0 && <p className="sub">No document yet.</p>}
                {docs.map((m) => (
                  <a key={m.id} href={m.file_url ?? "#"} target="_blank" rel="noreferrer" className="sub" style={{ display: "block", padding: "6px 0" }}>
                    📄 {m.file_name || "Document"} · {nameOf(m.sender_id)}
                  </a>
                ))}
              </div>
            )}

            {infoTab === "links" && (
              <div style={{ marginTop: 10 }}>
                {links.length === 0 && <p className="sub">No link yet.</p>}
                {links.map((m) => (
                  <div key={m.id} className="sub" style={{ padding: "6px 0" }}>
                    {nameOf(m.sender_id)}: {m.body}
                  </div>
                ))}
              </div>
            )}

            {infoTab === "starred" && (
              <div style={{ marginTop: 10 }}>
                {starredRows.length === 0 && <p className="sub">No starred message.</p>}
                {starredRows.map((m) => (
                  <div key={m.id} className="sub" style={{ padding: "6px 0" }}>
                    ★ {nameOf(m.sender_id)}: {lineOf(m)}
                  </div>
                ))}
              </div>
            )}

            {myAdmin && (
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
                <button className="ghost" style={{ color: "#fca5a5" }} disabled={busy === "drop"} onClick={() => setAskDelete(true)}>
                  Delete group
                </button>
              ) : group.joined ? (
                <button className="ghost" style={{ color: "#fca5a5" }} disabled={busy === "leave"} onClick={() => setAskLeave(true)}>
                  Exit group
                </button>
              ) : (
                <button disabled={busy === "join"} onClick={() => void join()}>
                  Join this group
                </button>
              )}
              <button className="ghost" onClick={() => setInfo(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {askCall && (
        <div className="sheet" onClick={() => setAskCall(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{name} call</h3>
            {appId ? (
              <button disabled={busy === "call"} onClick={() => void startCall()}>
                {busy === "call" ? "Starting…" : "Start a voice call"}
              </button>
            ) : (
              <p className="sub" style={{ marginTop: 0 }}>Calls are not set up yet.</p>
            )}
            <button className="ghost" onClick={() => setAskCall(false)}>Close</button>
          </div>
        </div>
      )}

      {callOn && (
        <div className="sheet" style={{ alignItems: "center" }}>
          <div className="sheet-card" style={{ borderRadius: 16 }}>
            <h3 style={{ marginTop: 0 }}>{name}</h3>
            <p className="sub" style={{ marginTop: 0 }}>You are in the call.</p>
            <div className="row">
              <button className="ghost" onClick={toggleMute}>{muted ? "Unmute" : "Mute"}</button>
              <button onClick={endCall}>Leave call</button>
            </div>
          </div>
        </div>
      )}

      {askLeave && (
        <div className="sheet" onClick={() => setAskLeave(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Exit this group?</h3>
            <p className="sub">You can join again if it is open.</p>
            <div className="row">
              <button className="ghost" onClick={() => setAskLeave(false)}>Stay</button>
              <button disabled={busy === "leave"} onClick={() => void leave()}>Exit</button>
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
              <button disabled={busy === "drop"} onClick={() => void dropGroup()}>
                {busy === "drop" ? "Deleting…" : "Delete group"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// The time a list row shows: the clock for today, the day for anything older.
function listTime(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const same = (a: Date, b: Date) =>
    a.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) ===
    b.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  if (same(d, now)) return hhmm(iso);
  if (same(d, new Date(now.getTime() - 86400000))) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Asia/Kolkata" });
}

// One group in a list: its face, its name, the last line of the talk, when it
// was, and how many are waiting. A muted group keeps its count but loses the green.
export function GroupLine({ g, onOpen }: { g: GroupRow; onOpen: () => void }) {
  const preview = g.last_body
    ? (g.last_kind === "system" ? g.last_body : (g.last_sender ? g.last_sender.split(" ")[0] + ": " : "") + g.last_body)
    : g.member_count + (g.member_count === 1 ? " member" : " members");
  return (
    <div className="item thread-row" style={{ gap: 10 }}>
      <button
        className="thread-open"
        style={{ flex: "1 1 0", minWidth: 0, display: "flex", alignItems: "center", gap: 10, background: "transparent", border: 0, padding: 0, margin: 0, color: "inherit", textAlign: "left" }}
        onClick={onOpen}
        aria-label={"Open " + g.name}
      >
        {g.photo_url ? (
          <img className="avatar" style={{ width: 44, height: 44 }} src={g.photo_url} alt="" />
        ) : (
          <span className="avatar empty-avatar" style={{ width: 44, height: 44, fontSize: 15 }} aria-hidden="true" />
        )}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {g.name}
              {g.muted ? " 🔕" : ""}
            </b>
            {g.last_at && (
              <span className="meta" style={{ flexShrink: 0 }}>{listTime(g.last_at)}</span>
            )}
          </div>
          <span
            className="meta"
            style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}
          >
            {preview}
          </span>
        </div>
      </button>
      {g.unread > 0 && (
        <span
          style={{
            flexShrink: 0,
            minWidth: 20,
            height: 20,
            padding: "0 6px",
            borderRadius: 999,
            background: g.muted ? "#334155" : "#22c55e",
            color: g.muted ? "#e2e8f0" : "#052e16",
            fontSize: 12,
            fontWeight: 800,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {g.unread}
        </span>
      )}
    </div>
  );
}
