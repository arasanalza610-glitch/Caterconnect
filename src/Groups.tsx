import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { prettyDate } from "./types";
import { GroupChat, type GroupRow } from "./GroupChat";

import type { InchargeCard, Profile, WorkerCard } from "./types";

type Candidate = { id: string; full_name: string | null; area: string | null; district_id: number | null; stars: number };

// Groups belong to a contractor (holds incharges) or an incharge (holds workers).
// A group is a talk, so every group opens the same talk screen the messages tab
// opens, and its settings sit behind its name.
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
  const [groups, setGroups] = useState<GroupRow[]>([]);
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

  const [openGroup, setOpenGroup] = useState<GroupRow | null>(null);

  // The plus in the top bar opens the new-group form straight away.
  useEffect(() => {
    if (startAdding) {
      setAdding(true);
      onStartDone?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAdding]);

  const who = role === "owner" ? "incharge" : "worker";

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

    await supabase.rpc("ensure_crew_group", { p_user: profile.id });
    const { data, error } = await supabase.rpc("my_groups");
    if (error) setErr(error.message);
    setGroups((data as GroupRow[]) ?? []);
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
        open_join: true,
      })
      .select("id")
      .maybeSingle();
    if (error) {
      setBusy("");
      return setErr(error.message);
    }
    const row = data as { id: string } | null;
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
    setNote("Group created" + (row && autoDelete && eventDate ? ". It deletes itself after " + prettyDate(eventDate) + "." : "."));
    await load();
    if (row) {
      const made = (await supabase.rpc("my_groups")).data as GroupRow[] | null;
      const found = (made ?? []).find((g) => g.id === row.id);
      if (found) setOpenGroup(found);
    }
  };

  const join = async (g: GroupRow) => {
    setBusy(g.id);
    setErr("");
    const { data, error } = await supabase.rpc("group_join", { p_group: g.id });
    setBusy("");
    if (error) return setErr(error.message);
    if (data === "joined" || data === "already") {
      await load();
      return;
    }
    if (data === "other_district") return setErr("This group is for another area.");
    if (data === "closed") return setErr("This group is closed to new members.");
    setErr("Could not join this group.");
  };

  const mine = groups.filter((g) => g.joined);
  const openToJoin = groups.filter((g) => !g.joined);

  if (openGroup) {
    const fresh = groups.find((g) => g.id === openGroup.id) ?? openGroup;
    return (
      <GroupChat
        group={fresh}
        me={profile.id}
        candidates={people.map((p) => ({ id: p.id, full_name: p.full_name }))}
        onBack={() => {
          setOpenGroup(null);
          void load();
        }}
        onChanged={() => void load()}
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
            <label>Add {who}s</label>
            <div>
              {people.length === 0 && <span className="sub">No {who} to add yet.</span>}
              {people.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={picked.includes(p.id) ? "chip on" : "chip"}
                  aria-pressed={picked.includes(p.id)}
                  onClick={() => toggle(picked, setPicked, p.id)}
                >
                  {(p.full_name || "No name") + (p.stars > 0 ? " ★" + p.stars : "")}
                </button>
              ))}
            </div>
            <button disabled={busy === "new"} onClick={() => void create()}>
              {busy === "new" ? "Creating…" : "Create group"}
            </button>
          </div>
        )}
      </div>

      {!loading && mine.length === 0 && openToJoin.length === 0 && (
        <p className="empty">No group yet. Tap + to make one.</p>
      )}

      <div className="list">
        {mine.map((g) => (
          <div className="item thread-row" key={g.id} style={{ gap: 10 }}>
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
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</b>
                  {g.last_at && <span className="meta" style={{ flexShrink: 0 }}>{prettyDate(g.last_at.slice(0, 10))}</span>}
                </div>
                <span className="meta">
                  {g.member_count} member{g.member_count === 1 ? "" : "s"}
                  {g.auto_delete && g.event_date ? " · deletes itself after the event" : ""}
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
      </div>

      {openToJoin.length > 0 && (
        <div className="card">
          <div className="meta">Groups to join</div>
          <div className="list" style={{ marginTop: 8 }}>
            {openToJoin.map((g) => (
              <div className="item thread-row" key={g.id} style={{ gap: 10 }}>
                <div style={{ flex: "1 1 0", minWidth: 0, display: "flex", alignItems: "center", gap: 10 }}>
                  <span className="avatar empty-avatar" style={{ width: 44, height: 44, fontSize: 15 }} aria-hidden="true" />
                  <div style={{ minWidth: 0 }}>
                    <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</b>
                    <span className="meta">{g.member_count} members</span>
                  </div>
                </div>
                <button className="small" style={{ width: "auto", flexShrink: 0 }} disabled={busy === g.id} onClick={() => void join(g)}>
                  {busy === g.id ? "Joining…" : "Join"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
