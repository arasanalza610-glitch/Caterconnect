import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import type { ChatMessage, Profile } from "./types";


function timeShort(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

// One conversation with one person. Used inline from lists and from the Messages tab.
export function Thread({
  profile,
  other,
  otherName,
  onClose,
  readOnly,
}: {
  profile: Profile;
  other: string;
  otherName: string;
  onClose?: () => void;
  readOnly?: boolean;
}) {
  const preview = false;
  const [rows, setRows] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  const load = async () => {
    const { data, error } = await supabase
      .from("messages")
      .select("id,from_id,to_id,body,created_at,read_at")
      .or(`and(from_id.eq.${profile.id},to_id.eq.${other}),and(from_id.eq.${other},to_id.eq.${profile.id})`)
      .order("created_at");
    if (error) return setErr(error.message);
    setRows((data as ChatMessage[]) ?? []);
    const unread = ((data as ChatMessage[]) ?? []).filter((m) => m.to_id === profile.id && !m.read_at);
    for (const m of unread) {
      await supabase.from("messages").update({ read_at: new Date().toISOString() }).eq("id", m.id);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [other, profile.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [rows.length]);

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setErr("");
    // The person may have left while this chat was open. Say that in words instead
    // of showing a database error about a foreign key.
    const { data: who } = await supabase.from("profiles").select("id").eq("id", other).maybeSingle();
    if (!who) {
      setBusy(false);
      return setErr("This person is no longer on heartyhands.");
    }
    const { error } = await supabase.from("messages").insert({ from_id: profile.id, to_id: other, body: text.trim() });
    setBusy(false);
    if (error) {
      if (error.code === "23503") return setErr("This person is no longer on heartyhands.");
      return setErr(error.message);
    }
    setText("");
    await load();
    // Sent is done with the conversation: go back to the list it came from.
    onClose?.();
  };

  return (
    <div className="thread">
      <div className="thread-head">
        <b>{otherName}</b>
        {onClose && (
          <button className="link tiny" onClick={onClose}>
            Close
          </button>
        )}
      </div>
      <div className="thread-body">
        {rows.length === 0 && <></>}
        {rows.map((m) => (
          <div key={m.id} className={m.from_id === profile.id ? "bubble mine" : "bubble"}>
            {m.body}
            <span className="bubble-time">{timeShort(m.created_at)}</span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {err && <p className="err">{err}</p>}
      {readOnly && <></>}
      {!readOnly && <div className="thread-send">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write a message"
          disabled={preview}
          onKeyDown={(e) => {
            if (e.key === "Enter") void send();
          }}
        />
        <button className="small" disabled={busy || preview} onClick={() => void send()}>
          Send
        </button>
      </div>}
      
    </div>
  );
}

type ThreadRow = { other: string; name: string; last: string; at: string; unread: number };


export function MessagesScreen({
  profile,
  openWith,
  onOpened,
}: {
  profile: Profile;
  openWith?: string | null;
  onOpened?: () => void;
}) {
  const [rows, setRows] = useState<ThreadRow[]>([]);
  const [open, setOpen] = useState<ThreadRow | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    // Only this person's own conversations, whatever the account's permissions are.
    const { data } = await supabase
      .from("messages")
      .select("id,from_id,to_id,body,created_at,read_at")
      .or(`from_id.eq.${profile.id},to_id.eq.${profile.id}`)
      .order("created_at", { ascending: false })
      .limit(300);
    const list = (data as ChatMessage[]) ?? [];
    const map = new Map<string, ThreadRow>();
    for (const m of list) {
      const other = m.from_id === profile.id ? m.to_id : m.from_id;
      const cur = map.get(other);
      const unread = m.to_id === profile.id && !m.read_at ? 1 : 0;
      if (!cur) map.set(other, { other, name: "", last: m.body, at: m.created_at, unread });
      else cur.unread += unread;
    }
    for (const row of Array.from(map.values())) {
      const { data: nm } = await supabase.rpc("chat_name", { p_id: row.other });
      if (typeof nm === "string") row.name = nm;
    }
    setRows(Array.from(map.values()));

    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // Coming from a notification: open that conversation straight away.
  useEffect(() => {
    if (!openWith) return;
    let alive = true;
    (async () => {
      const { data } = await supabase.rpc("chat_name", { p_id: openWith });
      if (!alive) return;
      setOpen({ other: openWith, name: typeof data === "string" ? data : "Conversation", last: "", at: "", unread: 0 });
      onOpened?.();
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openWith]);

  if (open) {
    return (
      <Thread
        profile={profile}
        other={open.other}
        otherName={open.name || "Conversation"}
        onClose={() => {
          setOpen(null);
          void load();
        }}
      />
    );
  }

  return (
    <div>
      {loading && <></>}
      {!loading && rows.length === 0 && <p className="empty">No messages yet.</p>}
      <div className="list">
        {rows.map((r) => (
          <button key={r.other} className="item thread-row" onClick={() => setOpen(r)}>
            <div style={{ minWidth: 0 }}>
              <b>{r.name || "Conversation"}</b>
              <div className="meta">{r.last.slice(0, 80)}</div>
            </div>
            {r.unread > 0 && <span className="dot" />}
          </button>
        ))}
      </div>
    </div>
  );
}
