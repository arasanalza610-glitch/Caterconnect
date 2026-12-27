import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { useBackHandler } from "./back";
import { ROLE_LABEL, istToday, prettyDate } from "./types";
import { clearText as clearDraft, draftKey, getText as getDraft, setText as saveDraft } from "./drafts";
import { GroupChat, type GroupRow } from "./GroupChat";
import type { ChatMessage, Profile, Role } from "./types";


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
  otherRole,
  myRole,
  onClose,
  postId,
  readOnly,
}: {
  profile: Profile;
  other: string;
  otherName: string;
  // A conversation belongs to a pair of roles: the role you speak as here, and the
  // role you are speaking to. The same two people can hold several threads.
  otherRole: Role;
  myRole?: Role;
  onClose?: () => void;
  // The post this chat is about. A key is given for one post, so the key button
  // only exists on a chat opened from a post.
  postId?: string;
  readOnly?: boolean;
}) {
  // The role this thread is read and written in: the one it was opened from, which
  // is the role you are in unless the Messages tab opened it for another role.
  const role: Role = myRole ?? profile.role;
  const preview = false;
  useEffect(() => {
    let live = true;
    void (async () => {
      const { data } = await supabase.rpc("chat_photo", { p_id: other });
      if (live && typeof data === "string") setHeadPhoto(data);
      const { data: nm } = await supabase.rpc("chat_name", { p_id: other });
      if (live && typeof nm === "string" && nm) setHeadName(nm);
      const { data: ag } = await supabase.rpc("is_agent", { p_id: other });
      if (live && ag === true) setOtherIsAgent(true);
    })();
    return () => {
      live = false;
    };
  }, [other]);
  // A chat is its own page: the arrow, the phone's back and a tap on the empty
  // space all close it and land back on the list.
  useBackHandler("Back", onClose ?? null);
  const [rows, setRows] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [askKey, setAskKey] = useState(false);
  const [askClear, setAskClear] = useState(false);
  const [keyGiven, setKeyGiven] = useState(false);
  // Which of the customer's posts this key is for. Opened from a post it is known;
  // opened from the message list the customer picks the post first, because a key
  // belongs to one post.
  const [headPhoto, setHeadPhoto] = useState<string | null>(null);
  // The first message that was still unread when the chat opened: a blue line sits
  // above it so the new part of the conversation is obvious.
  const [firstUnread, setFirstUnread] = useState<string | null>(null);
  const bubblePress = useRef<number | null>(null);
  const [headName, setHeadName] = useState(otherName);
  // Whether the person on the other side takes contracts: only then is there a key
  // to give, whatever role the chat was opened in.
  const [otherIsAgent, setOtherIsAgent] = useState(false);
  const [post, setPost] = useState(postId ?? "");
  const [askPost, setAskPost] = useState(false);
  const [myPosts, setMyPosts] = useState<
    {
      id: string;
      event: string | null;
      post_no: number | null;
      event_date: string | null;
      locked_by: string | null;
      status: string | null;
      expires_at: string | null;
    }[]
  >([]);
  const [postsLoaded, setPostsLoaded] = useState(false);
  // The posts this agent already holds a key for: the picker never offers them twice.
  const [keyedPosts, setKeyedPosts] = useState<string[]>([]);
  // The three-dot menu on one of my own messages: change the words, or take it away.
  const [msgMenu, setMsgMenu] = useState<ChatMessage | null>(null);
  // A key given in this chat can be asked back from the same line it was handed over.
  const [askBack, setAskBack] = useState<ChatMessage | null>(null);
  // An agent hands a work key to an incharge in this chat, the same way a customer
  // hands a post key to an agent: the key lives in the talk, never on a card.
  const [myJobs, setMyJobs] = useState<{ id: string; work: string | null; work_date: string }[]>([]);
  const [askJobKey, setAskJobKey] = useState(false);
  // The key never goes on one tap: the tap asks first, and it goes only on a yes.
  const [askGiveKey, setAskGiveKey] = useState<{ id: string; work: string | null; work_date: string } | null>(null);
  // The incharge takes the key in the chat it arrived in; the card only says so.
  const [jobKeyState, setJobKeyState] = useState<Record<string, boolean>>({});
  // The same for a customer's post key, which the agent takes in this chat.
  const [postKeyState, setPostKeyState] = useState<Record<string, boolean>>({});
  const [askBackBusy, setAskBackBusy] = useState(false);
  const [msgEdit, setMsgEdit] = useState<ChatMessage | null>(null);
  const [editText, setEditText] = useState("");
  const [msgDelete, setMsgDelete] = useState<ChatMessage | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  // The holder answers a key-back question in the chat itself.
  const answerReturn = async (m: ChatMessage, ok = true) => {
    const id = m.payload?.request_id;
    if (!id) return setErr("This request cannot be answered here.");
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc("answer_key_return", { p_request: id, p_ok: ok });
    setBusy(false);
    if (error) return setErr(error.message);
    const out = String(data ?? "");
    if (out === "not-holder") return setErr("Only the person holding the key can answer this.");
    if (out === "answered") return setErr("This request is already answered.");
    if (out === "gone") return setErr("That key is not held any more.");
    await load();
  };

  // Asking for a key back: the request goes to whoever holds it now.
  const askKeyBack = async () => {
    if (!askBack) return;
    const postId = askBack.payload?.post_id;
    const jobId = askBack.payload?.job_id;
    if (!postId && !jobId) return setErr("This key line does not name its work.");
    setAskBackBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc("ask_key_back", {
      p_level: jobId ? "job" : "post",
      p_target: (jobId ?? postId) as string,
      p_holder: askBack.to_id,
    });
    setAskBackBusy(false);
    setAskBack(null);
    if (error) return setErr(error.message);
    const out = String(data ?? "");
    if (out === "not-giver") return setErr("Only the person who gave the key can ask for it back.");
    if (out === "pending") return setErr("A request for this key is already waiting.");
    await load();
  };

  useEffect(() => {
    if (!(role === "owner" && otherRole === "incharge")) return;
    let alive = true;
    void supabase
      .from("jobs")
      .select("id,work,work_date,status")
      .eq("owner_id", profile.id)
      .eq("status", "open")
      .then(async ({ data }) => {
        if (!alive) return;
        const rows = (data as { id: string; work: string | null; work_date: string }[]) ?? [];
        const { data: held } = await supabase.from("job_keys").select("job_id");
        if (!alive) return;
        const keyed = new Set(((held as { job_id: string }[]) ?? []).map((r) => r.job_id));
        setMyJobs(rows.filter((j) => !keyed.has(j.id)));
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, otherRole, profile.id]);

  useEffect(() => {
    if (role !== "incharge") return;
    let alive = true;
    void supabase
      .from("job_keys")
      .select("job_id,accepted_at")
      .eq("incharge_id", profile.id)
      .then(({ data }) => {
        if (!alive) return;
        const m: Record<string, boolean> = {};
        ((data as { job_id: string; accepted_at: string | null }[]) ?? []).forEach((r) => {
          m[r.job_id] = !!r.accepted_at;
        });
        setJobKeyState(m);
      });
    return () => {
      alive = false;
    };
  }, [role, profile.id]);

  useEffect(() => {
    if (role !== "owner") return;
    let alive = true;
    void supabase
      .from("agent_keys")
      .select("post_id,accepted_at")
      .eq("agent_id", profile.id)
      .then(({ data }) => {
        if (!alive) return;
        const m: Record<string, boolean> = {};
        ((data as { post_id: string | null; accepted_at: string | null }[]) ?? []).forEach((r) => {
          if (r.post_id) m[r.post_id] = !!r.accepted_at;
        });
        setPostKeyState(m);
      });
    return () => {
      alive = false;
    };
  }, [role, profile.id]);

  const acceptPostKey = async (postId: string) => {
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc("accept_key", { p_post: postId });
    setBusy(false);
    if (error) return setErr(error.message);
    if (String(data ?? "") === "no-key") return setErr("This post carries no key for you.");
    setPostKeyState((was) => ({ ...was, [postId]: true }));
    await load();
  };

  const acceptJobKey = async (jobId: string) => {
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc("accept_job_key", { p_job: jobId });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "no-key") return setErr("This work carries no key for you.");
    setJobKeyState((was) => ({ ...was, [jobId]: true }));
    await load();
  };

  // The key for a work goes to the incharge in this chat, and the line that hands it
  // over is the line that takes it back.
  const giveJobKey = async (job: { id: string; work: string | null; work_date: string }) => {
    setAskJobKey(false);
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc("give_job_key", { p_job: job.id, p_incharge: other });
    if (error) {
      setBusy(false);
      return setErr(error.message);
    }
    if (data === "not-owner") {
      setBusy(false);
      return setErr("Only the one who put this work up can give its key.");
    }
    if (data === "taken") {
      setBusy(false);
      return setErr("Someone already holds this work.");
    }
    if (data === "closed") {
      setBusy(false);
      return setErr("This work is closed.");
    }
    if (data === "not_incharge") {
      setBusy(false);
      return setErr("That person is not an incharge.");
    }
    if (data === "exists") {
      setBusy(false);
      return setErr("This work already carries a key.");
    }
    await supabase.from("messages").insert({
      from_id: profile.id,
      to_id: other,
      from_role: role,
      to_role: otherRole,
      body: `Key given · Work · ${prettyDate(job.work_date)}`,
      kind: "key",
      payload: { job_id: job.id },
    });
    setBusy(false);
    setMyJobs((was) => was.filter((j) => j.id !== job.id));
    await load();
  };

  const load = async () => {
    const { data, error } = await supabase
      .from("messages")
      .select("id,from_id,to_id,from_role,to_role,body,kind,payload,created_at,edited_at,read_at,deleted_for_all,hidden_for")
      // Only this pair of roles talks in this thread.
      .or(
        `and(from_id.eq.${profile.id},to_id.eq.${other},from_role.eq.${role},to_role.eq.${otherRole}),` +
          `and(from_id.eq.${other},to_id.eq.${profile.id},from_role.eq.${otherRole},to_role.eq.${role})`
      )
      .order("created_at");
    if (error) return setErr(error.message);
    // Clearing a chat is mine alone, and it is per role: the same account in
    // another role keeps its own copy of the conversation.
    const { data: cleared } = await supabase
      .from("chat_clears")
      .select("cleared_at")
      .eq("user_id", profile.id)
      .eq("role", role)
      .eq("other_id", other)
      .eq("other_role", otherRole)
      .maybeSingle();
    const watermark = (cleared as { cleared_at: string } | null)?.cleared_at ?? null;
    // A message cleared on my side is gone from my chat, not from his.
    const visible = ((data as ChatMessage[]) ?? []).filter(
      (m) => !(m.hidden_for ?? []).includes(profile.id) && (!watermark || m.created_at > watermark)
    );
    setRows(visible);
    // Unread belongs to the role that was written to: a message from your own
    // agent role is new for your customer role, and the other way round.
    const firstNew = visible.find((m) => m.to_role === role && !m.read_at);
    setFirstUnread(firstNew ? firstNew.id : null);
    const unread = visible.filter((m) => m.to_role === role && !m.read_at);
    for (const m of unread) {
      await supabase.from("messages").update({ read_at: new Date().toISOString() }).eq("id", m.id);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [other, profile.id, post]);

  // The other role can read while this chat is open: a quiet poll keeps the Seen
  // mark true without the person having to leave and come back.
  useEffect(() => {
    const t = window.setInterval(() => void load(), 12000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [other, profile.id, post]);

  // Whether this customer already handed this agent the key for this work.
  useEffect(() => {
    let alive = true;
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
  }, [other, profile.id, post]);

  // The customer's own posts, so a key given from the message list can name one.
  useEffect(() => {
    if (postId) return;
    let alive = true;
    void supabase
      .from("customer_posts_visible")
      .select("id,event,post_no,event_date,locked_by,status,expires_at")
      .eq("customer_id", profile.id)
      .order("created_at", { ascending: false })
      .then(async ({ data }) => {
        if (!alive) return;
        const { data: held } = await supabase
          .from("agent_keys")
          .select("post_id")
          .eq("customer_id", profile.id)
          .eq("agent_id", other);
        if (!alive) return;
        setKeyedPosts(((held as { post_id: string | null }[]) ?? []).map((r) => r.post_id).filter((x): x is string => !!x));
        setMyPosts(
          (data as {
            id: string;
            event: string | null;
            post_no: number | null;
            event_date: string | null;
            locked_by: string | null;
            status: string | null;
            expires_at: string | null;
          }[]) ?? []
        );
        setPostsLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [profile.id, role, postId]);

  // The half-written message stays on the phone, one draft per role and per chat: he
  // leaves to check something and comes back to the same words.
  const msgDraft = draftKey(["msg", role, profile.id, other]);
  const draftReady = useRef(false);
  useEffect(() => {
    setText(getDraft(msgDraft));
    draftReady.current = true;
  }, [msgDraft]);
  useEffect(() => {
    if (!draftReady.current) return;
    saveDraft(msgDraft, text);
  }, [msgDraft, text]);

  // A key is only for work that is still free, or already this agent's: a post another
  // agent has locked is not his to take.
  // Only work that is still live is worth a key: not claimed by another agent, not
  // closed, not past its date and not expired. An old post never shows in this list.
  const giveable = myPosts.filter(
    (mp) =>
      !keyedPosts.includes(mp.id) &&
      (!mp.locked_by || mp.locked_by === other) &&
      (mp.status ?? "open") === "open" &&
      (!mp.event_date || mp.event_date >= istToday()) &&
      (!mp.expires_at || new Date(mp.expires_at).getTime() > Date.now())
  );
  const pickedPost = myPosts.find((mp) => mp.id === post) ?? null;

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
    const picked = myPosts.find((mp) => mp.id === post);
    const keyBody = picked
      ? `Key given · Post #${picked.post_no ?? "?"} · ${picked.event || "Work"}`
      : "Key given";
    const { error: msgErr } = await supabase
      .from("messages")
      .insert({
        from_id: profile.id,
        to_id: other,
        from_role: role,
        to_role: otherRole,
        body: keyBody,
        kind: "key",
        payload: { post_id: post },
      });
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
    const { error } = await supabase
      .from("messages")
      .insert({ from_id: profile.id, to_id: other, from_role: role, to_role: otherRole, body: text.trim() });
    setBusy(false);
    if (error) {
      if (error.code === "23503") return setErr("This person is no longer on heartyhands.");
      return setErr(error.message);
    }
    // The words are sent, so the draft goes with them.
    clearDraft(msgDraft);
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

  // Delete for everyone leaves a line where the words were; delete for me takes
  // the whole bubble out of my side only.
  const removeMessage = async (m: ChatMessage, forEveryone: boolean) => {
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc(forEveryone ? "delete_for_everyone" : "delete_for_me", {
      p_id: m.id,
    });
    setBusy(false);
    if (error) return setErr(error.message);
    setMsgDelete(null);
    if (data !== "ok") return setErr("This message cannot be removed.");
    await load();
  };

  const clearChat = async () => {
    setBusy(true);
    // Only this role's side is cleared. The other person, and the same account in
    // its other roles, keep every message.
    const { error } = await supabase
      .from("chat_clears")
      .upsert(
        { user_id: profile.id, role, other_id: other, other_role: otherRole, cleared_at: new Date().toISOString() },
        { onConflict: "user_id,role,other_id,other_role" }
      );
    setBusy(false);
    if (error) return setErr(error.message);
    setAskClear(false);
    await load();
  };

  return (
    <div className="thread">
      <div className="thread-head">
        <div className="wrow" style={{ gap: 10, minWidth: 0 }}>
          <img className="avatar" style={{ width: 34, height: 34 }} src={headPhoto || "./default-avatar.svg"} alt="" />
          <div style={{ minWidth: 0 }}>
            <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{headName || otherName}</b>
            <span className="meta">{ROLE_LABEL[otherRole]}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10 }} />
      </div>
      <div className="thread-body">
        {rows.length === 0 && <></>}
        {rows.map((m) => (
          <div key={`wrap-${m.id}`} style={{ display: "contents" }}>
          {firstUnread === m.id && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "6px 0 2px" }}>
              <span style={{ flex: 1, height: 1, background: "rgba(37,99,235,.55)" }} />
              <span style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.3 }}>NEW</span>
              <span style={{ flex: 1, height: 1, background: "rgba(37,99,235,.55)" }} />
            </div>
          )}
          <div
            key={m.id}
            className={
              (m.from_role === role || (m.from_id === profile.id && !m.from_role) ? "bubble mine" : "bubble") +
              (m.kind === "key" ? " bubble-key" : "")
            }
            onClick={(e) => {
              // The line that handed the key over is the line that takes it back, and
              // only the side that gave it. The sheet opens on the next tick, so the
              // very click that opened it cannot land on the sheet and close it.
              if (m.kind !== "key") return;
              if (!(m.from_id === profile.id && m.from_role === role && (m.payload?.post_id || m.payload?.job_id))) return;
              e.stopPropagation();
              const picked = m;
              window.setTimeout(() => setAskBack(picked), 0);
            }}
            onPointerDown={() => {
              if (m.kind === "key") return;
              if (bubblePress.current !== null) window.clearTimeout(bubblePress.current);
              bubblePress.current = window.setTimeout(() => setMsgMenu(m), 500);
            }}
            onPointerUp={() => {
              if (bubblePress.current !== null) window.clearTimeout(bubblePress.current);
              bubblePress.current = null;
            }}
            onPointerLeave={() => {
              if (bubblePress.current !== null) window.clearTimeout(bubblePress.current);
              bubblePress.current = null;
            }}
            onContextMenu={(e) => {
              if (m.kind === "key") return;
              e.preventDefault();
              setMsgMenu(m);
            }}
          >
            {m.deleted_for_all
              ? "This message was deleted"
              : m.kind === "key"
              ? `🔑 ${m.body && m.body.trim() ? m.body : "Key given"}`
              : m.body}
            {m.kind === "key" && m.from_id === profile.id && m.from_role === role && (m.payload?.post_id || m.payload?.job_id) && (
              <span style={{ display: "block", fontSize: 11, color: "#93c5fd", fontWeight: 700, marginTop: 3 }}>
                Tap to return this key
              </span>
            )}
            {m.kind === "key" && m.payload?.post_id && m.to_id === profile.id && role === "owner" && (
              postKeyState[m.payload.post_id] ? (
                <span style={{ display: "block", fontSize: 11, color: "#93c5fd", fontWeight: 700, marginTop: 3 }}>
                  Key accepted · you can lock this post now
                </span>
              ) : (
                <button
                  className="small"
                  style={{ marginTop: 6 }}
                  disabled={busy}
                  onClick={() => void acceptPostKey(m.payload!.post_id as string)}
                >
                  Accept this key
                </button>
              )
            )}
            {m.kind === "key" && m.payload?.job_id && m.to_id === profile.id && role === "incharge" && (
              jobKeyState[m.payload.job_id] ? (
                <span style={{ display: "block", fontSize: 11, color: "#93c5fd", fontWeight: 700, marginTop: 3 }}>
                  Key accepted · you can lock this work now
                </span>
              ) : (
                <button
                  className="small"
                  style={{ marginTop: 6 }}
                  disabled={busy}
                  onClick={() => void acceptJobKey(m.payload!.job_id as string)}
                >
                  Accept this key
                </button>
              )
            )}
            {m.kind === "key_return_ask" && m.to_id === profile.id && !m.payload?.request_id?.startsWith("done:") && (
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button
                  className="small"
                  style={{ flex: 1 }}
                  disabled={busy}
                  onClick={() => void answerReturn(m)}
                >
                  OK
                </button>
                <button
                  className="small ghost"
                  style={{ flex: 1 }}
                  disabled={busy}
                  onClick={() => void answerReturn(m, false)}
                >
                  No
                </button>
              </div>
            )}
            <span className="bubble-time">
              {timeShort(m.created_at)}
              {m.edited_at ? " · edited" : ""}
              {/* On my own messages only: Sent until the other role opens this chat,
                  then Seen. The read time is the receiving role's own. */}
              {m.from_role === role && (
                <span style={{ marginLeft: 5, color: m.read_at ? "#93c5fd" : "inherit", fontWeight: m.read_at ? 700 : 400 }}>
                  {m.read_at ? "Seen" : "Sent"}
                </span>
              )}
            </span>
          </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {err && <p className="err">{err}</p>}
      {readOnly && <></>}
      {!readOnly && <div className="thread-send">
        {/* The key comes after the talk: it shows in the box only once the agent
            has actually written to the customer. */}
        {/* The key is always there once the customer is talking to an agent: if nothing
            is free to give it for, the tap says so instead of the button vanishing. */}
        {/* A key only ever goes from a customer to an agent: an agent's side of the
            chat has no key button, so no "Key given" line can come from there. */}
        {role === "owner" && otherRole === "incharge" && (
          <button
            className="key-btn"
            disabled={busy || preview}
            title="Give the key"
            onClick={() => {
              if (myJobs.length === 0) {
                setErr("No work of yours is free for a key right now.");
                return;
              }
              if (myJobs.length === 1) setAskGiveKey(myJobs[0]);
              else setAskJobKey(true);
            }}
          >
            🔑
          </button>
        )}
        {otherIsAgent && role === "customer" && (rows.length > 0 || keyGiven || postsLoaded) && (
          <button
            className={"key-btn" + (keyGiven ? " given" : "")}
            disabled={busy || preview || keyGiven}
            title={keyGiven ? "Key given" : "Give the key"}
            onClick={() => {
              // One post open, no question needed. More than one, he picks it.
              // More than one post and the key names one of them: two functions in a
              // season are both "Wedding", so the number is what he picks by.
              if (giveable.length === 0) {
                setErr("No post is free for a key right now: a post that is already taken, past its date or already keyed cannot take another key.");
              } else {
                // He hands the key over for one post, so the app always asks which post
                // it is, even when only one is free.
                setAskPost(true);
              }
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

      {role === "customer" &&
        otherRole === "owner" &&
        !post &&
        postsLoaded &&
        giveable.length === 0 && (
          <p className="sub" style={{ margin: "6px 2px 0" }}>
            No open work, so there is no key to give yet.
          </p>
        )}

      {askJobKey && (
        <div className="sheet" onClick={() => setAskJobKey(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Which work gets the key?</h3>
            {myJobs.map((j) => (
              <button
                key={j.id}
                disabled={busy}
                onClick={() => {
                  setAskJobKey(false);
                  setAskGiveKey(j);
                }}
              >
                {j.work || "Work"} · {prettyDate(j.work_date)}
              </button>
            ))}
            <button className="link" onClick={() => setAskJobKey(false)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {askGiveKey && (
        <div className="sheet" onClick={() => setAskGiveKey(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{`Give the key to ${otherName || "this incharge"}?`}</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              {`${askGiveKey.work || "Work"} · ${prettyDate(askGiveKey.work_date)}`}
            </p>
            <p className="sub" style={{ marginTop: 4 }}>
              He accepts it in this chat, then the work is his to lock.
            </p>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="ghost" onClick={() => setAskGiveKey(null)}>
                Cancel
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  const j = askGiveKey;
                  setAskGiveKey(null);
                  void giveJobKey(j);
                }}
              >
                {busy ? "Sending…" : "Give the key"}
              </button>
            </div>
          </div>
        </div>
      )}

      {askBack && (
        <div className="sheet" onClick={() => setAskBack(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Ask for the key back?</h3>
            <p className="sub">{askBack.body}</p>
            <button disabled={askBackBusy} onClick={() => void askKeyBack()}>
              {askBackBusy ? "Sending…" : "Ask for the key"}
            </button>
            <button className="ghost" onClick={() => setAskBack(null)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {msgMenu && (
        <div className="sheet" onClick={() => setMsgMenu(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{msgMenu.body}</h3>
            {msgMenu.from_role === role && !msgMenu.deleted_for_all && (
              <button
                onClick={() => {
                  setMsgEdit(msgMenu);
                  setEditText(msgMenu.body);
                  setMsgMenu(null);
                }}
              >
                Edit
              </button>
            )}
            {msgMenu.from_role === role && !msgMenu.deleted_for_all && (
              <button
                className="ghost"
                onClick={() => {
                  setMsgDelete(msgMenu);
                  setMsgMenu(null);
                }}
              >
                Delete for everyone
              </button>
            )}
            <button
              className="ghost"
              onClick={() => {
                void removeMessage(msgMenu, false);
                setMsgMenu(null);
              }}
            >
              Delete for me
            </button>
            <button className="ghost" onClick={() => setMsgMenu(null)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {askClear && (
        <div className="sheet" onClick={() => setAskClear(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Clear this chat?</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              The messages leave your side. The other person keeps his.
            </p>
            <button disabled={busy} onClick={() => void clearChat()}>
              Clear chat
            </button>
            <button className="ghost" onClick={() => setAskClear(false)}>
              Keep it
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
            <h3 style={{ marginTop: 0 }}>Delete for everyone?</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              It goes from both sides of this chat. This cannot be undone.
            </p>
            <button disabled={busy} onClick={() => void removeMessage(msgDelete, true)}>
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
            <h3 style={{ marginTop: 0 }}>Which post is this key for?</h3>
            {giveable.map((mp) => (
              <button
                key={mp.id}
                onClick={() => {
                  setPost(mp.id);
                  setAskPost(false);
                  setAskKey(true);
                }}
              >
                {`Post #${mp.post_no ?? "?"} · ${mp.event || "Work"}`}
                {mp.event_date ? ` · ${prettyDate(mp.event_date)}` : ""}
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
              {pickedPost
                ? `Post #${pickedPost.post_no ?? "?"} · ${pickedPost.event || "Work"}`
                : ""}
            </p>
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

// One row per role pair: the same person can hold a customer thread and an incharge
// thread with you, and they are not the same conversation.
type ThreadRow = {
  other: string;
  myRole: Role;
  otherRole: Role;
  name: string;
  photo: string | null;
  last: string;
  at: string;
  unread: number;
};


export function MessagesScreen({
  profile,
  openWith,
  onOpened,
}: {
  profile: Profile;
  openWith?: { id: string; name?: string; role?: Role } | null;
  onOpened?: () => void;
}) {
  const [rows, setRows] = useState<ThreadRow[]>([]);
  // A group is a talk too, so it sits in this same list, above the one-to-one
  // talks, with the same face, name and unread badge.
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [openGroup, setOpenGroup] = useState<GroupRow | null>(null);
  const [open, setOpen] = useState<ThreadRow | null>(null);
  const [loading, setLoading] = useState(true);
  // The second things on a row wait behind the three dots or a long press.
  const [menuRow, setMenuRow] = useState<ThreadRow | null>(null);
  const [busy, setBusy] = useState(false);
  // A person is found by name: he talks to more people than fit on one screen.
  const [find, setFind] = useState("");
  const pressTimer = useRef<number | null>(null);
  const clearPress = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };
  // A long press has to survive a phone: Android Chrome starts its own text
  // selection and context menu on a held finger, so the press is tracked on touch
  // events, a small drift cancels it, and the row's own menu opens before the
  // browser can take the gesture.
  const pressFrom = useRef<{ x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  const startPress = (r: ThreadRow, x = 0, y = 0) => {
    clearPress();
    longPressed.current = false;
    pressFrom.current = { x, y };
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      setMenuRow(r);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 450);
  };
  const movePress = (x: number, y: number) => {
    const from = pressFrom.current;
    if (!from) return;
    if (Math.abs(x - from.x) > 12 || Math.abs(y - from.y) > 12) clearPress();
  };
  const clearThread = async (r: ThreadRow) => {
    setBusy(true);
    const { error } = await supabase
      .from("chat_clears")
      .upsert(
        { user_id: profile.id, role: r.myRole, other_id: r.other, other_role: r.otherRole, cleared_at: new Date().toISOString() },
        { onConflict: "user_id,role,other_id,other_role" }
      );
    setBusy(false);
    if (error) {
      setMenuRow(null);
      return;
    }
    setMenuRow(null);
    await load();
  };

  const loadGroups = async () => {
    // Every incharge has a group of their own, open to anyone who taps their
    // profile. It is made the first time it is needed, so no one has to create it.
    if (profile.role === "incharge") await supabase.rpc("ensure_crew_group", { p_user: profile.id });
    const { data } = await supabase.rpc("my_groups");
    setGroups((data as GroupRow[]) ?? []);
  };

  const load = async () => {
    setLoading(true);
    void loadGroups();
    // Only this person's own conversations, whatever the account's permissions are.
    const { data } = await supabase
      .from("messages")
      .select("id,from_id,to_id,from_role,to_role,body,created_at,read_at")
      .or(`from_id.eq.${profile.id},to_id.eq.${profile.id}`)
      .order("created_at", { ascending: false })
      .limit(300);
    // A chat cleared on my side does not come back in the list either, and the
    // clearing is per role: another role of the same account keeps its own thread.
    const { data: clears } = await supabase
      .from("chat_clears")
      .select("role,other_id,other_role,cleared_at")
      .eq("user_id", profile.id);
    const cut: Record<string, string> = {};
    ((clears as { role: string; other_id: string; other_role: string; cleared_at: string }[]) ?? []).forEach((c) => {
      cut[`${c.role}|${c.other_id}|${c.other_role}`] = c.cleared_at;
    });
    const { data: roleRows } = await supabase.from("profile_roles").select("role").eq("user_id", profile.id);
    const mineRoles = ((roleRows as { role: string }[]) ?? []).map((r) => r.role);
    const holds = mineRoles.length > 0 ? mineRoles : [profile.role];
    const list = (data as ChatMessage[]) ?? [];
    // A thread belongs to a pair of roles: the role you speak as, and the role you
    // speak to. A message you send to yourself is the one case where the same row
    // is two threads at once: the role that wrote it, and the role that got it.
    // Both roles must see it, each in its own chat, or the receiving role loses it.
    const sides = (m: ChatMessage): { myRole: Role; otherRole: Role; unread: number }[] => {
      const mine = m.from_id === profile.id;
      const self = mine && m.to_id === profile.id;
      if (self) {
        const a = (m.from_role ?? profile.role) as Role;
        const b = (m.to_role ?? profile.role) as Role;
        return [
          { myRole: a, otherRole: b, unread: 0 },
          { myRole: b, otherRole: a, unread: m.read_at ? 0 : 1 },
        ];
      }
      if (mine) return [{ myRole: m.from_role as Role, otherRole: (m.to_role ?? "customer") as Role, unread: 0 }];
      const myRole = (holds.includes(m.to_role ?? "") ? m.to_role : profile.role) as Role;
      return [{ myRole, otherRole: (m.from_role ?? "customer") as Role, unread: m.read_at ? 0 : 1 }];
    };
    const map = new Map<string, ThreadRow>();
    for (const m of list) {
      const mine = m.from_id === profile.id;
      const other = mine ? m.to_id : m.from_id;
      for (const side of sides(m)) {
        // Clearing is per role: one role's cleared chat stays cleared for that role
        // only, and the same account's other role keeps its own copy.
        const at = cut[`${side.myRole}|${other}|${side.otherRole}`];
        if (at && m.created_at <= at) continue;
        const key = `${other}|${side.myRole}|${side.otherRole}`;
        const cur = map.get(key);
        if (!cur) {
          map.set(key, {
            other,
            myRole: side.myRole,
            otherRole: side.otherRole,
            name: "",
            photo: null,
            last: m.body,
            at: m.created_at,
            unread: side.unread,
          });
        } else cur.unread += side.unread;
      }
    }
    // The list goes up first and the names fill in after, so one slow name lookup
    // can never leave the whole list blank.
    setRows(Array.from(map.values()));
    setLoading(false);
    for (const row of Array.from(map.values())) {
      if (row.other === profile.id) {
        // A chat with yourself shows the real profile name and face of the role on
        // the other side, never a placeholder.
        row.name = profile.full_name || "";
        row.photo = profile.avatar_url ?? profile.owner_photo_url ?? null;
        continue;
      }
      const { data: nm } = await supabase.rpc("chat_name", { p_id: row.other });
      if (typeof nm === "string") row.name = nm;
      const { data: ph } = await supabase.rpc("chat_photo", { p_id: row.other });
      if (typeof ph === "string") row.photo = ph;
    }
    setRows(Array.from(map.values()));
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // Coming from a notification: open the newest conversation with that person,
  // whichever pair of roles it belongs to.
  useEffect(() => {
    if (!openWith) return;
    const row = rows.find((r) => r.other === openWith.id);
    if (row) {
      setOpen(row);
      onOpened?.();
      return;
    }
    // A person with no messages yet: the chat still opens, empty and ready.
    if (loading) return;
    setOpen({
      other: openWith.id,
      myRole: profile.role,
      otherRole: openWith.role ?? "worker",
      name: openWith.name ?? "",
      photo: null,
      last: "",
      at: "",
      unread: 0,
    });
    onOpened?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openWith, rows.length, loading]);

  if (openGroup) {
    const fresh = groups.find((g) => g.id === openGroup.id) ?? openGroup;
    return (
      <GroupChat
        group={fresh}
        me={profile.id}
        onBack={() => {
          setOpenGroup(null);
          void load();
        }}
        onChanged={() => void loadGroups()}
      />
    );
  }

  if (open) {
    return (
      <Thread
        profile={profile}
        other={open.other}
        otherName={open.name || "Conversation"}
        otherRole={open.otherRole}
        myRole={open.myRole}
        onClose={() => {
          setOpen(null);
          void load();
        }}
      />
    );
  }

  // One role per tab: the Agent tab carries the agent conversations, the Worker tab
  // the worker ones. A thread is never lost, because a message written to a role
  // this account holds is counted in that role.
  const shown = [...rows]
    .filter((r) => r.myRole === profile.role)
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  // The search sits on this role's own list, so it only ever finds that role's people.
  const needle = find.trim().toLowerCase();
  const listed = needle ? shown.filter((r) => (r.name || "").toLowerCase().includes(needle)) : shown;

  return (
    <div>
      {loading && <></>}
      <div className="card" style={{ paddingTop: 10, paddingBottom: 10 }}>
        <input
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Search a person"
          aria-label="Search a person"
        />
      </div>
      {!loading && shown.length > 0 && listed.length === 0 && <p className="empty">No one by that name.</p>}
      <div className="list">
        {groups
          .filter((g) => g.joined)
          .map((g) => (
            <div className="item thread-row" key={"g-" + g.id} style={{ gap: 10 }}>
              <button
                className="thread-open"
                style={{ flex: "1 1 0", minWidth: 0, display: "flex", alignItems: "center", gap: 10, background: "transparent", border: 0, padding: 0, margin: 0, color: "inherit", textAlign: "left" }}
                onClick={() => setOpenGroup(g)}
                aria-label={"Open " + g.name}
              >
                {g.photo_url ? (
                  <img className="avatar" style={{ width: 44, height: 44 }} src={g.photo_url} alt="" />
                ) : (
                  <span className="avatar empty-avatar" style={{ width: 44, height: 44, fontSize: 15 }} aria-hidden="true" />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</b>
                  <span className="meta">{g.member_count} member{g.member_count === 1 ? "" : "s"}</span>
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
                    background: "#22c55e",
                    color: "#052e16",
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
          ))}
        {listed.map((r) => (
          <div
            key={`${r.other}|${r.myRole}|${r.otherRole}`}
            className="item thread-row"
            style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", maxWidth: "100%", minWidth: 0, overflow: "hidden" }}
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (t) startPress(r, t.clientX, t.clientY);
            }}
            onTouchMove={(e) => {
              const t = e.touches[0];
              if (t) movePress(t.clientX, t.clientY);
            }}
            onTouchEnd={clearPress}
            onTouchCancel={clearPress}
            onPointerDown={(e) => {
              if (e.pointerType === "mouse") startPress(r, e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") movePress(e.clientX, e.clientY);
            }}
            onPointerUp={clearPress}
            onPointerLeave={clearPress}
            onPointerCancel={clearPress}
            onContextMenu={(e) => {
              e.preventDefault();
              longPressed.current = true;
              setMenuRow(r);
            }}
          >
            <button
              className="thread-open"
              style={{
                flex: "1 1 0",
                minWidth: 0,
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                gap: 10,
                background: "transparent",
                border: 0,
                padding: 0,
                textAlign: "left",
                color: "inherit",
                margin: 0,
              }}
              onClick={() => {
                if (longPressed.current) {
                  longPressed.current = false;
                  return;
                }
                setOpen(r);
              }}
            >
              <img className="avatar" style={{ width: 44, height: 44 }} src={r.photo || "./default-avatar.svg"} alt="" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.name || "Conversation"}
                  </b>
                  {r.at && <span className="meta" style={{ flexShrink: 0 }}>{timeShort(r.at)}</span>}
                </div>
                {/* No message text in the list: it is read inside the chat. A small
                    blue bubble says a message has arrived, and nothing here can widen
                    the row. */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden" }}>
                  <svg viewBox="0 0 24 24" width="13" height="13" style={{ flexShrink: 0 }} aria-hidden="true">
                    <path
                      d="M21 12a8 8 0 0 1-8 8H8l-4 3v-5.2A8 8 0 0 1 13 4a8 8 0 0 1 8 8z"
                      fill="none"
                      stroke={r.unread > 0 ? "#60a5fa" : "#93b4ff"}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="meta" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {ROLE_LABEL[r.otherRole]}
                  </span>
                </div>
              </div>
            </button>
            {r.unread > 0 && (
              <span
                style={{
                  flexShrink: 0,
                  minWidth: 20,
                  height: 20,
                  padding: "0 6px",
                  borderRadius: 999,
                  background: "#22c55e",
                  color: "#052e16",
                  fontSize: 12,
                  fontWeight: 800,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {r.unread}
              </span>
            )}
            {/* Clear chat has its own button: he taps it, the chat is gone from his
                side only. The long-press menu keeps what it already shows. */}
            <button
              className="ghost rowclear"
              style={{ flexShrink: 0 }}
              disabled={busy}
              onClick={(e) => {
                e.stopPropagation();
                setMenuRow(r);
              }}
            >
              Clear chat
            </button>
          </div>
        ))}
      </div>

      {groups.filter((g) => !g.joined).length > 0 && (
        <div className="card">
          <div className="meta">Groups to join</div>
          <div className="list" style={{ marginTop: 8 }}>
            {groups
              .filter((g) => !g.joined)
              .map((g) => (
                <div className="item thread-row" key={"j-" + g.id} style={{ gap: 10 }}>
                  <div style={{ flex: "1 1 0", minWidth: 0, display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="avatar empty-avatar" style={{ width: 44, height: 44, fontSize: 15 }} aria-hidden="true" />
                    <div style={{ minWidth: 0 }}>
                      <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</b>
                      <span className="meta">{g.member_count} members</span>
                    </div>
                  </div>
                  <button
                    className="small"
                    style={{ width: "auto", flexShrink: 0 }}
                    onClick={() => setOpenGroup(g)}
                  >
                    Open
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {menuRow && (
        <div className="sheet" onClick={() => setMenuRow(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{menuRow.name || "Conversation"}</h3>
            <button className="ghost" disabled={busy} onClick={() => void clearThread(menuRow)}>
              {busy ? "Clearing…" : "Clear chat"}
            </button>
            <button className="ghost" onClick={() => setMenuRow(null)}>
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
