import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import type { ChatMessage, Profile } from "./types";
import { PREVIEW_SHORT, usePreview } from "./preview";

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
  const preview = usePreview();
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
      {preview && <p className="sub" style={{ margin: "6px 0 0" }}>{PREVIEW_SHORT}</p>}
    </div>
  );
}

type ThreadRow = { other: string; name: string; last: string; at: string; unread: number };

type PersonRow = { id: string; full_name: string | null; role: string };

export function MessagesScreen({ profile, isAdmin }: { profile: Profile; isAdmin?: boolean }) {
  const [rows, setRows] = useState<ThreadRow[]>([]);
  const [open, setOpen] = useState<ThreadRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [ownerId, setOwnerId] = useState("");
  const [pick, setPick] = useState("");
  const [q, setQ] = useState("");

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("messages")
      .select("id,from_id,to_id,body,created_at,read_at")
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

    // Admin can start a conversation with anyone; everyone can reach the site owner.
    const { data: all } = await supabase
      .from("profiles")
      .select("id,full_name,role,is_admin")
      .order("full_name")
      .limit(500);
    const list2 = (all as (PersonRow & { is_admin: boolean })[]) ?? [];
    setPeople(list2.filter((p) => p.id !== profile.id));
    const owner = list2.find((p) => p.is_admin && p.id !== profile.id);
    if (owner) setOwnerId(owner.id);
    else if (profile.is_admin) setOwnerId(profile.id);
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

  const needle = q.trim().toLowerCase();
  const shownPeople = people.filter((p) => !needle || (p.full_name || "").toLowerCase().includes(needle));

  return (
    <div>
      <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>Messages</h2>

      {isAdmin && (
        <div className="card">
          <h2>Message anyone</h2>
          <p className="sub" style={{ marginBottom: 8 }}>Every contractor, worker, incharge and customer on the site.</p>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" aria-label="Search people to message" />
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Choose a person">
            <option value="">Choose a person</option>
            {shownPeople.map((p) => (
              <option key={p.id} value={p.id}>
                {(p.full_name || "No name") + " · " + (p.role === "owner" ? "Contractor" : p.role.charAt(0).toUpperCase() + p.role.slice(1))}
              </option>
            ))}
          </select>
          <button
            disabled={!pick}
            onClick={() => {
              const person = people.find((p) => p.id === pick);
              if (!person) return;
              setOpen({ other: person.id, name: person.full_name || "Person", last: "", at: "", unread: 0 });
              setPick("");
            }}
          >
            Open conversation
          </button>
        </div>
      )}

      {!isAdmin && ownerId && (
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
