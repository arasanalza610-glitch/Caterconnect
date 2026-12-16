import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { prettyDate } from "./types";

import type { InchargeCard, Profile, WorkerCard } from "./types";

type Group = {
  id: string;
  name: string;
  event_date: string | null;
  auto_delete: boolean;
  created_by: string;
  created_at: string;
};

type Candidate = { id: string; full_name: string | null; area: string | null; district_id: number | null; stars: number };

type GroupMsg = { id: string; sender_id: string; body: string | null; audio_url: string | null; created_at: string };

// A voice message stops on its own at three minutes.
const VOICE_MAX = 180;
const mmss = (n: number) => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");

// A group chat: the messages of one group, a box to write in, and the group's own
// details when the name at the top is tapped.
function GroupThread({
  group,
  me,
  myName,
  memberIds,
  nameOf,
  onBack,
  onDeleted,
}: {
  group: Group;
  me: string;
  myName: string;
  memberIds: string[];
  nameOf: (id: string) => string;
  onBack: () => void;
  onDeleted?: () => void;
}) {
  const [rows, setRows] = useState<GroupMsg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState(false);
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [askDelete, setAskDelete] = useState(false);
  // The phone's own microphone can refuse the page. When it does, the same button
  // opens the phone's audio picker instead, which always records.
  const [micBlocked, setMicBlocked] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<number | null>(null);
  const voicePickRef = useRef<HTMLInputElement | null>(null);

  // He is shown once at the top, so his own id is not repeated in the member tags.
  const others = Array.from(new Set(memberIds)).filter((id) => id !== me);

  const removeGroup = async () => {
    setBusy(true);
    setErr("");
    const { error } = await supabase.from("groups").delete().eq("id", group.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setAskDelete(false);
    onDeleted?.();
  };

  const load = async () => {
    const { data, error } = await supabase
      .from("group_messages")
      .select("id,sender_id,body,audio_url,created_at")
      .eq("group_id", group.id)
      .order("created_at")
      .limit(300);
    if (error) return setErr(error.message);
    setRows((data as GroupMsg[]) ?? []);
  };

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.id]);

  // Three minutes is the cap: the recording stops itself and still sends.
  useEffect(() => {
    if (recording && secs >= VOICE_MAX) recRef.current?.stop();
  }, [recording, secs]);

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
      // No mic for this page. Switch the button to the phone's own audio picker and
      // say so plainly, instead of failing every time it is tapped.
      setMicBlocked(true);
      voicePickRef.current?.click();
    }
  };

  const sendVoice = async (blob: Blob, ext: string) => {
    setBusy(true);
    setErr("");
    const path = me + "/voice-" + Date.now() + "." + ext;
    const up = await supabase.storage.from("site").upload(path, blob, { contentType: blob.type || "audio/webm" });
    if (up.error) {
      setBusy(false);
      return setErr(up.error.message);
    }
    const { data: pub } = supabase.storage.from("site").getPublicUrl(path);
    const { error } = await supabase
      .from("group_messages")
      .insert({ group_id: group.id, sender_id: me, audio_url: pub.publicUrl, kind: "voice" });
    setBusy(false);
    if (error) return setErr(error.message);
    void load();
  };

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setErr("");
    const { error } = await supabase.from("group_messages").insert({ group_id: group.id, sender_id: me, body });
    setBusy(false);
    if (error) return setErr(error.message);
    setText("");
    void load();
  };

  return (
    <div>
      {err && <p className="err">{err}</p>}

      <div className="card">
        <div className="ghead">
          <button className="link tiny" onClick={onBack} aria-label="Back to groups">‹</button>
          <button className="link" style={{ textAlign: "left", flex: 1 }} onClick={() => setInfo(!info)}>
            <b style={{ fontSize: 17 }}>{group.name}</b>
            <div className="meta">
              {others.length + 1} members
              {group.event_date ? " · " + prettyDate(group.event_date) : ""}
            </div>
          </button>
        </div>

        {info && (
          <div style={{ borderTop: "1px solid var(--line)", marginTop: 8, paddingTop: 10 }}>
            <div className="meta">Members</div>
            <div style={{ marginTop: 4 }}>
              <span className="tag">{myName}</span>
              {others.map((id) => (
                <span className="tag" key={id}>{nameOf(id)}</span>
              ))}
              {others.length === 0 && <span className="sub">No one added yet.</span>}
            </div>
            {group.auto_delete && group.event_date && (
              <div className="meta" style={{ marginTop: 8 }}>Deletes itself after the event</div>
            )}
            {group.created_by === me && (
              <button
                className="ghost small"
                style={{ color: "#fca5a5", marginTop: 10 }}
                onClick={() => setAskDelete(true)}
              >
                Delete this group
              </button>
            )}
          </div>
        )}

        <div className="thread-body" style={{ marginTop: 10, maxHeight: 380, overflowY: "auto" }}>
          {rows.length === 0 && <p className="sub" style={{ margin: 0 }}>No messages yet.</p>}
          {rows.map((m) => (
            <div
              key={m.id}
              className="bubble"
              style={m.sender_id === me ? { alignSelf: "flex-end", background: "#1d3a63" } : undefined}
            >
              {m.sender_id !== me && (
                <b style={{ fontSize: 11, color: "var(--brand)" }}>{nameOf(m.sender_id)}</b>
              )}
              {m.audio_url ? (
                <audio controls preload="metadata" src={m.audio_url} style={{ maxWidth: "100%", height: 36 }} />
              ) : (
                <div>{m.body}</div>
              )}
            </div>
          ))}
        </div>

        <div className="row" style={{ marginTop: 10 }}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void send();
            }}
            placeholder="Write a message"
            aria-label="Write a message"
          />
          <button
            className={recording ? "small" : "ghost small"}
            disabled={busy}
            onClick={() =>
              recording
                ? recRef.current?.stop()
                : micBlocked
                ? voicePickRef.current?.click()
                : void startRecording()
            }
            aria-label={recording ? "Stop recording" : "Record a voice message"}
            style={{ flex: "0 0 auto" }}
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
          <button disabled={busy || !text.trim()} onClick={() => void send()} aria-label="Send">
            Send
          </button>
        </div>
      </div>

      {askDelete && (
        <div className="sheet" onClick={() => setAskDelete(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>Delete this group?</h2>
            <p className="sub">
              The group and every message in it go away for everyone in it. This cannot be undone.
            </p>
            <div className="row">
              <button className="ghost" onClick={() => setAskDelete(false)}>Keep it</button>
              <button disabled={busy} onClick={() => void removeGroup()}>
                {busy ? "Deleting…" : "Delete group"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// Groups belong to a contractor (holds incharges) or an incharge (holds workers).
export function GroupsScreen({
  profile,
  role,
  startAdding,
  onStartDone,
}: {
  profile: Profile;
  role: "owner" | "incharge";
  startAdding?: boolean;
  onStartDone?: () => void;
}) {
  const preview = false;
  const [groups, setGroups] = useState<Group[]>([]);
  const [members, setMembers] = useState<Record<string, string[]>>({});
  const [people, setPeople] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");

  const [adding, setAdding] = useState(!!startAdding);
  const [name, setName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [autoDelete, setAutoDelete] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [addPicked, setAddPicked] = useState<string[]>([]);
  const [openGroup, setOpenGroup] = useState<Group | null>(null);

  // The plus in the top bar opens the new-group form straight away.
  useEffect(() => {
    if (startAdding) {
      setAdding(true);
      onStartDone?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAdding]);

  const who = role === "owner" ? "incharge" : "worker";
  const nameOf = (id: string) => people.find((p) => p.id === id)?.full_name || "Member";

  const load = async () => {
    setLoading(true);
    setErr("");
    await supabase.rpc("delete_due_groups");
    const list =
      role === "owner"
        ? await supabase.rpc("incharge_list", { p_district: null })
        : await supabase.rpc("worker_list", { p_district: null });
    if (list.error) setErr(list.error.message);
    const rows = ((list.data as (InchargeCard | WorkerCard)[]) ?? []).map((p) => ({
      id: p.id,
      full_name: p.full_name,
      area: p.area,
      district_id: p.district_id,
      stars: p.stars ?? 0,
    }));
    setPeople(rows);

    let gq = supabase
      .from("groups")
      .select("id,name,event_date,auto_delete,created_by,created_at")
      .order("created_at", { ascending: false });
    // The admin account sees every group at the database level. Keep this screen to
    // the groups this person made, which is what every other account sees.
    if (profile.is_admin) gq = gq.eq("created_by", profile.id);
    const { data: gs, error } = await gq;
    if (error) setErr(error.message);
    const glist = (gs as Group[]) ?? [];
    setGroups(glist);

    if (glist.length > 0) {
      const { data: mem } = await supabase
        .from("group_members")
        .select("group_id,member_id")
        .in("group_id", glist.map((g) => g.id));
      const map: Record<string, string[]> = {};
      ((mem as { group_id: string; member_id: string }[]) ?? []).forEach((m) => {
        map[m.group_id] = [...(map[m.group_id] ?? []), m.member_id];
      });
      setMembers(map);
    } else {
      setMembers({});
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, profile.id]);

  const toggle = (list: string[], setList: (v: string[]) => void, id: string) =>
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const create = async () => {
    setErr("");
    setNote("");
    if (!name.trim()) return setErr("Give the group a name");
    if (autoDelete && !eventDate) return setErr("Pick the event date for auto delete");
    setBusy("new");
    const { data, error } = await supabase
      .from("groups")
      .insert({
        name: name.trim(),
        created_by: profile.id,
        district_id: profile.district_id,
        event_date: eventDate || null,
        auto_delete: autoDelete && !!eventDate,
      })
      .select()
      .maybeSingle();
    if (error) {
      setBusy("");
      return setErr(error.message);
    }
    const row = data as Group | null;
    if (row && picked.length > 0) {
      const { error: mErr } = await supabase
        .from("group_members")
        .insert(picked.map((id) => ({ group_id: row.id, member_id: id, added_by: profile.id })));
      if (mErr) setErr(mErr.message);
    }
    setBusy("");
    setAdding(false);
    setName("");
    setEventDate("");
    setAutoDelete(false);
    setPicked([]);
    setNote(
      "Group created" +
        (row && row.auto_delete && row.event_date ? ". It deletes itself after " + prettyDate(row.event_date) + "." : ".")
    );
    void load();
  };

  const addPeople = async (groupId: string) => {
    if (addPicked.length === 0) {
      setAddingTo(null);
      return;
    }
    setBusy(groupId);
    setErr("");
    const { error } = await supabase
      .from("group_members")
      .insert(addPicked.map((id) => ({ group_id: groupId, member_id: id, added_by: profile.id })));
    setBusy("");
    setAddPicked([]);
    setAddingTo(null);
    if (error) return setErr(error.message);
    setNote("Added to the group.");
    void load();
  };

  const removeMember = async (groupId: string, memberId: string) => {
    setBusy(groupId);
    setErr("");
    const { error } = await supabase.from("group_members").delete().eq("group_id", groupId).eq("member_id", memberId);
    setBusy("");
    if (error) return setErr(error.message);
    void load();
  };

  const dropGroup = async (g: Group) => {
    setBusy(g.id);
    setErr("");
    const { error } = await supabase.from("groups").delete().eq("id", g.id);
    setBusy("");
    if (error) return setErr(error.message);
    setNote("Group deleted.");
    void load();
  };

  const pickList = (list: string[], setList: (v: string[]) => void) => (
    <div>
      {people.length === 0 && (
        <p className="sub" style={{ margin: 0 }}>
          No {who} to add yet.
        </p>
      )}
      {people.map((p) => (
        <button
          key={p.id}
          type="button"
          className={list.includes(p.id) ? "chip on" : "chip"}
          aria-pressed={list.includes(p.id)}
          onClick={() => toggle(list, setList, p.id)}
        >
          {(p.full_name || "No name") + (p.stars > 0 ? " ★" + p.stars : "")}
        </button>
      ))}
    </div>
  );

  if (openGroup) {
    return (
      <GroupThread
        group={openGroup}
        me={profile.id}
        myName={profile.full_name || "You"}
        memberIds={members[openGroup.id] ?? []}
        nameOf={nameOf}
        onBack={() => setOpenGroup(null)}
        onDeleted={() => {
          setOpenGroup(null);
          setNote("Group deleted.");
          void load();
        }}
      />
    );
  }

  return (
    <div>
      {err && <p className="err">{err}</p>}
      {note && <p className="ok">{note}</p>}

      <div className="card">
        <div className="ghead">
          <h2>Groups</h2>
          <button
            className="plus"
            aria-label="Create a group"
            disabled={busy === "new"}
            onClick={() => {
              setAdding(!adding);
              setErr("");
              setNote("");
            }}
          >
            +
          </button>
        </div>

        {adding && (
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}>
            <label>Group name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Sunday wedding at Madurai" />
            <label>Event date</label>
            <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
            <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
              <input
                type="checkbox"
                style={{ width: "auto" }}
                checked={autoDelete}
                disabled={!eventDate}
                onChange={(e) => setAutoDelete(e.target.checked)}
              />
              <span>Delete this group by itself after the event date</span>
            </label>
            {!eventDate && (
              <></>
            )}
            <label>Add {who}s</label>
            {pickList(picked, setPicked)}
            <button disabled={busy === "new" || preview} onClick={() => void create()}>
              {busy === "new" ? "Creating…" : "Create group"}
            </button>
          </div>
        )}
      </div>

      {loading && <></>}
      {!loading && groups.length === 0 && <p className="empty">No group yet. Tap + to make one.</p>}

      <div className="list">
        {groups.map((g) => {
          const ids = members[g.id] ?? [];
          return (
            <div className="item" key={g.id}>
              <button className="gopen" onClick={() => setOpenGroup(g)} aria-label={"Open " + g.name}>
                <h3>{g.name}</h3>
                <div className="meta">
                  {[g.event_date ? prettyDate(g.event_date) : "", ids.length + (ids.length === 1 ? " member" : " members")]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </button>
              {g.auto_delete && g.event_date && <span className="tag">Deletes itself after the event</span>}
              <div style={{ marginTop: 6 }}>
                {ids.map((id) => (
                  <span className="tag" key={id}>
                    {nameOf(id)}
                    {!preview && (
                      <button className="link tiny" disabled={busy === g.id} onClick={() => void removeMember(g.id, id)}>
                        ×
                      </button>
                    )}
                  </span>
                ))}
                {ids.length === 0 && <span className="sub">No one added yet.</span>}
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button
                  className="ghost small"
                  onClick={() => {
                    setAddingTo(addingTo === g.id ? null : g.id);
                    setAddPicked([]);
                  }}
                >
                  {addingTo === g.id ? "Close" : "Add " + who + "s"}
                </button>
                <button
                  className="ghost small"
                  style={{ color: "#fca5a5" }}
                  disabled={busy === g.id || preview}
                  onClick={() => void dropGroup(g)}
                >
                  Delete group
                </button>
              </div>
              {addingTo === g.id && (
                <div style={{ marginTop: 8 }}>
                  {pickList(addPicked, setAddPicked)}
                  <button className="small" disabled={busy === g.id || preview} onClick={() => void addPeople(g.id)}>
                    {busy === g.id ? "Adding…" : "Add selected"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
