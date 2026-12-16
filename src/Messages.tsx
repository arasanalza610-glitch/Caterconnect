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
    const { error } = await supabase.from("messages").insert({ from_id: profile.id, to_id: other, body: text.trim() });
    setBusy(false);
    if (error) return setErr(error.message);
    setText("");
    await load();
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
        {rows.length === 0 && <p className="sub" style={{ margin: 0 }}>No messages yet. Say hello.</p>}
        {rows.map((m) => (
          <div key={m.id} className={m.from_id === profile.id ? "bubble mine" : "bubble"}>
            {m.body}
            <span className="bubble-time">{timeShort(m.created_at)}</span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {err && <p className="err">{err}</p>}
      {readOnly && <p className="sub" style={{ margin: "0 0 6px" }}>Read only. This is a conversation between two other people.</p>}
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

type PersonRow = { id: string; full_name: string | null; role: string };

export function MessagesScreen({ profile }: { profile: Profile }) {
  const [rows, setRows] = useState<ThreadRow[]>([]);
  const [open, setOpen] = useState<ThreadRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [ownerId, setOwnerId] = useState("");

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

    // Everyone can reach the site owner. The owner has no one above them to reach here.
    const { data: all } = await supabase
      .from("profiles")
      .select("id,full_name,role,is_admin")
      .order("full_name")
      .limit(500);
    const list2 = (all as (PersonRow & { is_admin: boolean })[]) ?? [];
    const owner = list2.find((p) => p.is_admin && p.id !== profile.id);
    if (owner) setOwnerId(owner.id);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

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
      <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>Messages</h2>

      {ownerId && (
        <div className="card">
          <h2>Contact owner</h2>
          <p className="sub" style={{ marginBottom: 8 }}>Reach the CaterConnect owner directly. They read these themselves.</p>
          <button
            onClick={() =>
              setOpen({
                other: ownerId,
                name: "CaterConnect owner",
                last: "",
                at: "",
                unread: 0,
              })
            }
          >
            Message the owner
          </button>
        </div>
      )}

      {loading && <p className="sub">Loading…</p>}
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
