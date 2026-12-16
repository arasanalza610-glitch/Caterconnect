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
  postId,
  readOnly,
}: {
  profile: Profile;
  other: string;
  otherName: string;
  onClose?: () => void;
  // The post this chat is about. A key is given for one post, so the key button
  // only exists on a chat opened from a post.
  postId?: string;
  readOnly?: boolean;
}) {
  const preview = false;
  const [rows, setRows] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // The key a customer hands over so an agent can take his post.
  const [otherRoles, setOtherRoles] = useState<string[]>([]);
  const [askKey, setAskKey] = useState(false);
  const [keyGiven, setKeyGiven] = useState(false);
  // Which of the customer's posts this key is for. Opened from a post it is known;
  // opened from the message list the customer picks the post first, because a key
  // belongs to one post.
  const [post, setPost] = useState(postId ?? "");
  const [askPost, setAskPost] = useState(false);
  const [myPosts, setMyPosts] = useState<{ id: string; event: string | null }[]>([]);
  const [postsLoaded, setPostsLoaded] = useState(false);
  // The three-dot menu on one of my own messages: change the words, or take it away.
  const [msgMenu, setMsgMenu] = useState<ChatMessage | null>(null);
  const [msgEdit, setMsgEdit] = useState<ChatMessage | null>(null);
  const [editText, setEditText] = useState("");
  const [msgDelete, setMsgDelete] = useState<ChatMessage | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const load = async () => {
    const { data, error } = await supabase
      .from("messages")
      .select("id,from_id,to_id,from_role,body,kind,created_at,edited_at,read_at")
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
  }, [other, profile.id, post]);

  // Who is on the other side, and whether this customer already handed him the key.
  useEffect(() => {
    let alive = true;
    // A customer cannot read an agent's profile row, and an agent cannot read a
    // customer's, so the role comes through a function that answers just this.
    // The key is offered to someone who can take a post, so the question is which
    // roles he holds, not which one he happens to be in right now: an agent sitting
    // in his customer role is still an agent.
    void supabase.rpc("person_roles", { p: other }).then(({ data }) => {
      if (alive) setOtherRoles(((data as string[] | null) ?? []) as string[]);
    });
    void supabase
      .from("agent_keys")
      .select("agent_id")
      .eq("customer_id", profile.id)
      .eq("agent_id", other)
      .eq("post_id", post)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setKeyGiven(!!data);
      });
    return () => {
      alive = false;
    };
  }, [other, profile.id]);

  // The customer's own posts, so a key given from the message list can name one.
  useEffect(() => {
    if (profile.role !== "customer" || postId) return;
    let alive = true;
    void supabase
      .from("customer_posts")
      .select("id,event")
      .eq("customer_id", profile.id)
      .is("locked_by", null)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (!alive) return;
        setMyPosts((data as { id: string; event: string | null }[]) ?? []);
        setPostsLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [profile.id, profile.role, postId]);

  const giveKey = async () => {
    setAskKey(false);
    setBusy(true);
    setErr("");
    // One key per work and per agent. A second tap says so in words instead of
    // writing the row again: the table has no update path, so a repeated upsert
    // came back as a raw policy error.
    const { data: already } = await supabase
      .from("agent_keys")
      .select("agent_id")
      .eq("customer_id", profile.id)
      .eq("agent_id", other)
      .eq("post_id", post)
      .maybeSingle();
    if (already) {
      setBusy(false);
      setKeyGiven(true);
      return setErr("Key already given for this work.");
    }
    const { error } = await supabase
      .from("agent_keys")
      .insert({ customer_id: profile.id, agent_id: other, post_id: post });
    if (error) {
      setBusy(false);
      if (error.code === "23505") {
        setKeyGiven(true);
        return setErr("Key already given for this work.");
      }
      return setErr(error.message);
    }
    const { error: msgErr } = await supabase
      .from("messages")
      .insert({ from_id: profile.id, to_id: other, from_role: profile.role, body: "Key given", kind: "key" });
    setBusy(false);
    if (msgErr) return setErr(msgErr.message);
    setKeyGiven(true);
    await load();
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [rows.length]);

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setErr("");
    // The person may have left while this chat was open. Say that in words instead
    // of showing a database error about a foreign key.
    const { data: who } = await supabase.rpc("person_exists", { p: other });
    if (who !== true) {
      setBusy(false);
      return setErr("This person is no longer on heartyhands.");
    }
    const { error } = await supabase.from("messages").insert({ from_id: profile.id, to_id: other, from_role: profile.role, body: text.trim() });
    setBusy(false);
    if (error) {
      if (error.code === "23503") return setErr("This person is no longer on heartyhands.");
      return setErr(error.message);
    }
    setText("");
    await load();
    // Sending keeps you in the conversation: the message lands in the thread and the
    // box is empty for the next one. Only the back arrow leaves.
  };

  const saveEdit = async () => {
    if (!msgEdit || !editText.trim()) return;
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc("edit_my_message", { p_id: msgEdit.id, p_body: editText.trim() });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data !== "edited") return setErr("This message cannot be changed.");
    setMsgEdit(null);
    setEditText("");
    await load();
  };

  const removeMessage = async (m: ChatMessage) => {
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc("delete_my_message", { p_id: m.id });
    setBusy(false);
    if (error) return setErr(error.message);
    setMsgDelete(null);
    if (data !== "deleted") return setErr("This message cannot be removed.");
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
        {rows.length === 0 && <></>}
        {rows.map((m) => (
          <div
            key={m.id}
            className={(m.from_id === profile.id && (!m.from_role || m.from_role === profile.role) ? "bubble mine" : "bubble") + (m.kind === "key" ? " bubble-key" : "")}
          >
            {m.kind === "key" ? "🔑 Key given" : m.body}
            <span className="bubble-time">
              {timeShort(m.created_at)}
              {m.edited_at ? " · edited" : ""}
            </span>
            {m.from_id === profile.id && m.kind !== "key" && (
              <button
                className="link tiny"
                style={{ width: "auto", margin: 0, padding: "0 2px 0 6px", alignSelf: "flex-start" }}
                aria-label="Message actions"
                onClick={() => setMsgMenu(m)}
              >
                ⋯
              </button>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {err && <p className="err">{err}</p>}
      {readOnly && <></>}
      {!readOnly && <div className="thread-send">
        {profile.role === "customer" && otherRoles.includes("owner") && (!!post || myPosts.length > 0) && (
          <button
            className={"key-btn" + (keyGiven ? " given" : "")}
            disabled={busy || preview || keyGiven}
            title={keyGiven ? "Key given" : "Give the key"}
            onClick={() => {
              // One post open, no question needed. More than one, he picks it.
              if (post) setAskKey(true);
              else if (myPosts.length === 1) {
                setPost(myPosts[0].id);
                setAskKey(true);
              } else setAskPost(true);
            }}
          >
            🔑
          </button>
        )}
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

      {profile.role === "customer" &&
        otherRoles.includes("owner") &&
        !post &&
        postsLoaded &&
        myPosts.length === 0 && (
          <p className="sub" style={{ margin: "6px 2px 0" }}>
            No open work, so there is no key to give yet.
          </p>
        )}

      {msgMenu && (
        <div className="sheet" onClick={() => setMsgMenu(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{msgMenu.body}</h3>
            <button
              onClick={() => {
                setMsgEdit(msgMenu);
                setEditText(msgMenu.body);
                setMsgMenu(null);
              }}
            >
              Edit message
            </button>
            <button
              className="ghost"
              onClick={() => {
                setMsgDelete(msgMenu);
                setMsgMenu(null);
              }}
            >
              Delete
            </button>
            <button className="ghost" onClick={() => setMsgMenu(null)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {msgEdit && (
        <div className="sheet" onClick={() => setMsgEdit(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Edit message</h3>
            <textarea value={editText} onChange={(e) => setEditText(e.target.value)} />
            <button disabled={busy || !editText.trim()} onClick={() => void saveEdit()}>
              Save
            </button>
            <button className="ghost" onClick={() => setMsgEdit(null)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {msgDelete && (
        <div className="sheet" onClick={() => setMsgDelete(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete this message?</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              It goes from both sides of this chat. This cannot be undone.
            </p>
            <button disabled={busy} onClick={() => void removeMessage(msgDelete)}>
              Delete
            </button>
            <button className="ghost" onClick={() => setMsgDelete(null)}>
              Keep it
            </button>
          </div>
        </div>
      )}

      {askPost && (
        <div className="sheet" onClick={() => setAskPost(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Which work is this key for?</h3>
            {myPosts.map((mp) => (
              <button
                key={mp.id}
                onClick={() => {
                  setPost(mp.id);
                  setAskPost(false);
                  setAskKey(true);
                }}
              >
                {mp.event || "Work"}
              </button>
            ))}
            <button className="ghost" onClick={() => setAskPost(false)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {askKey && (
        <div className="sheet" onClick={() => setAskKey(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Give the key to this agent?</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              {`${otherName} can take this work. With the key he can lock the post, and other agents will stop coming for it.`}
            </p>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="ghost" onClick={() => setAskKey(false)}>
                Not now
              </button>
              <button disabled={busy} onClick={() => void giveKey()}>
                Yes, give the key
              </button>
            </div>
          </div>
        </div>
      )}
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
