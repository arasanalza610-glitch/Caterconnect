import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { clearForm, draftKey, getForm, setForm } from "./drafts";
import { inDistricts, viewDistricts } from "./Districts";
import { addDays, initials, isPast, istToday, prettyDate, starText } from "./types";
import type { Application, District, InchargeCard, Job, Profile, WorkerCard } from "./types";
import { Thread } from "./Messages";


export function InchargeWorkers({
  profile,
  districts,
  onMessage,
}: {
  profile: Profile;
  districts: District[];
  // The chat is its own screen: this opens Messages on that person.
  onMessage: (id: string, name: string) => void;
}) {
  const preview = false;
  const [rows, setRows] = useState<WorkerCard[]>([]);
  const [pending, setPending] = useState<Record<string, string>>({});
  const [myStars, setMyStars] = useState<Record<string, boolean>>({});
  // Which workers worked a point of mine that is already over: only they can be starred.
  const [rateable, setRateable] = useState<Record<string, boolean>>({});
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  // The second things on a card wait behind a long press, so the list stays clean.
  const [menuFor, setMenuFor] = useState<WorkerCard | null>(null);
  const pressTimer = useRef<number | null>(null);
  const clearPress = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };
  const startPress = (w: WorkerCard) => {
    clearPress();
    pressTimer.current = window.setTimeout(() => setMenuFor(w), 500);
  };

  const load = async () => {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase.rpc("worker_list", { p_district: null });
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    // One card per person, even when the account holds the worker role twice.
    const seen = new Set<string>();
    const list = inDistricts((data as WorkerCard[]) ?? [], viewDistricts(profile), (w) => w.district_id).filter((w) => {
      if (seen.has(w.id)) return false;
      seen.add(w.id);
      return true;
    });
    setRows(list);
    const { data: mine } = await supabase
      .from("promotions")
      .select("id,worker_id,status")
      .eq("requested_by", profile.id)
      .eq("status", "pending");
    const map: Record<string, string> = {};
    ((mine as { worker_id: string }[]) ?? []).forEach((r) => {
      map[r.worker_id] = "pending";
    });
    setPending(map);
    const { data: given } = await supabase.from("worker_stars").select("worker_id").eq("given_by", profile.id);
    const gmap: Record<string, boolean> = {};
    ((given as { worker_id: string }[]) ?? []).forEach((r) => {
      gmap[r.worker_id] = true;
    });
    setMyStars(gmap);
    const { data: myJobs } = await supabase
      .from("jobs")
      .select("id")
      .or(`owner_id.eq.${profile.id},claimed_by.eq.${profile.id}`)
      .lt("work_date", istToday());
    const jids = ((myJobs as { id: string }[]) ?? []).map((j) => j.id);
    const rmap: Record<string, boolean> = {};
    if (jids.length > 0) {
      const { data: ap } = await supabase
        .from("job_applications")
        .select("worker_id")
        .in("job_id", jids)
        .eq("status", "accepted");
      ((ap as { worker_id: string }[]) ?? []).forEach((a) => {
        rmap[a.worker_id] = true;
      });
    }
    setRateable(rmap);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  const giveStar = async (w: WorkerCard) => {
    setBusy(w.id);
    setErr("");
    setNote("");
    const { error } = await supabase.from("worker_stars").insert({ worker_id: w.id, given_by: profile.id });
    setBusy("");
    if (error) return setErr(error.message);
    setNote("Star given to " + (w.full_name || "this worker") + ".");
    void load();
  };

  const promote = async (w: WorkerCard) => {
    // Nobody recommends themselves.
    if (w.id === profile.id) return;
    setBusy(w.id);
    setErr("");
    setNote("");
    const { error } = await supabase.from("promotions").insert({
      worker_id: w.id,
      requested_by: profile.id,
      note: "Recommended by " + (profile.full_name || "the incharge"),
    });
    setBusy("");
    if (error) return setErr(error.message);
    setPending((p) => ({ ...p, [w.id]: "pending" }));
    setNote("Promotion sent to the platform owner for " + (w.full_name || "this worker") + ".");
  };

  const messageAll = async () => {
    if (!bulkText.trim()) return;
    setBulkBusy(true);
    setErr("");
    setBulkNote("");
    const targets = rows.filter((w) => w.id !== profile.id);
    let sent = 0;
    for (const w of targets) {
      const { error } = await supabase
        .from("messages")
        .insert({ from_id: profile.id, to_id: w.id, from_role: "incharge", to_role: "worker", body: bulkText.trim() });
      if (!error) sent += 1;
    }
    setBulkBusy(false);
    setBulkText("");
    setBulkNote("Message sent to " + sent + (sent === 1 ? " worker." : " workers."));
  };

  return (
    <div>
      <div className="card">
        <h2>Workers in your district</h2>
        <></>
        {err && <p className="err">{err}</p>}
        {note && <p className="ok">{note}</p>}
        <div className="row">
          <button className="ghost" disabled={loading} onClick={() => void load()}>{loading ? "Loading…" : "Refresh"}</button>
          <button onClick={() => setBulkOpen(!bulkOpen)}>{bulkOpen ? "Close" : "Message all workers"}</button>
        </div>
        {bulkOpen && (
          <div style={{ marginTop: 10 }}>
            <textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder="Same message to every worker in this list"
              disabled={preview}
            />
            {bulkNote && <p className="ok">{bulkNote}</p>}
            <button disabled={bulkBusy || preview} onClick={() => void messageAll()}>
              {bulkBusy ? "Sending…" : "Send to all " + rows.filter((w) => w.id !== profile.id).length + " workers"}
            </button>
            
          </div>
        )}
      </div>

      {!loading && rows.length === 0 && <p className="empty">No workers in this district yet.</p>}

      <div className="list" style={{ paddingBottom: 96 }}>
        {rows.map((w) => (
          <div
            className="item worker"
            key={w.id}
            onPointerDown={() => startPress(w)}
            onPointerUp={clearPress}
            onPointerLeave={clearPress}
            onPointerCancel={clearPress}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenuFor(w);
            }}
          >
            <div className="wrow">
              {w.avatar_url ? (
                <img className="avatar" src={w.avatar_url} alt="" />
              ) : (
                <div className="avatar empty-avatar">{initials(w.full_name)}</div>
              )}
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0 }}>{w.full_name || "Worker"}</h3>
                <div className="meta">
                  {[w.age ? w.age + " yrs" : "", w.area, districts.find((d) => d.id === w.district_id)?.name]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                <div className="stars">{starText(w.stars ?? 0)}</div>
                {!w.photo_ok && <span className="tag" style={{ color: "#fca5a5" }}>{w.avatar_url ? "Photo not checked" : "No photo yet"}</span>}
              </div>
            </div>
            {w.skills && <p style={{ margin: "8px 0 0", fontSize: 14 }}>{w.skills}</p>}
            {/* Your own card carries no Message and no star: you cannot message or
                star yourself. */}
            {w.id !== profile.id && (
              <div className="row" style={{ marginTop: 8 }}>
                <button className="ghost" onClick={() => onMessage(w.id, w.full_name || "Worker")}>
                  Message
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {menuFor && (
        <div className="sheet" onClick={() => setMenuFor(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{menuFor.full_name || "Worker"}</h3>
            {myStars[menuFor.id] ? (
              <button className="ghost" disabled>Star given</button>
            ) : rateable[menuFor.id] ? (
              <button
                className="ghost"
                disabled={busy === menuFor.id || preview}
                onClick={() => {
                  void giveStar(menuFor);
                  setMenuFor(null);
                }}
              >
                {busy === menuFor.id ? "Saving…" : "Give star"}
              </button>
            ) : null}
            {pending[menuFor.id] ? (
              <button className="ghost" disabled>Promotion with owner</button>
            ) : (
              <button
                disabled={busy === menuFor.id || preview}
                onClick={() => {
                  void promote(menuFor);
                  setMenuFor(null);
                }}
              >
                {busy === menuFor.id ? "Sending…" : "Promote as Incharge"}
              </button>
            )}
            <button className="ghost" onClick={() => setMenuFor(null)}>
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ServicePoints({ profile, districts }: { profile: Profile; districts: District[] }) {
  const preview = false;
  const [mine, setMine] = useState<Job[]>([]);
  const [fill, setFill] = useState<Record<string, { confirmed: number; voted: number; needed: number }>>({});
  const [workers, setWorkers] = useState<WorkerCard[]>([]);
  const [addOpen, setAddOpen] = useState<string | null>(null);
  const [apps, setApps] = useState<Record<string, Application[]>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [openApps, setOpenApps] = useState<string | null>(null);
  // Handing a point to one named incharge instead of leaving it open to all.
  const [assignFor, setAssignFor] = useState<Job | null>(null);
  const [incharges, setIncharges] = useState<InchargeCard[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [threadWith, setThreadWith] = useState<{ id: string; name: string } | null>(null);
  // The three-dot menu on one of my own points, and the two things it offers.
  const [menu, setMenu] = useState<Job | null>(null);
  const [editing, setEditing] = useState<Job | null>(null);
  const [askDelete, setAskDelete] = useState<Job | null>(null);

  const [workDate, setWorkDate] = useState(addDays(istToday(), 1));
  const [people, setPeople] = useState("");
  const [area, setArea] = useState(profile.area ?? "");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [work, setWork] = useState("");
  // Where the event happens: the people doing the work have to find the door.
  const [eventAddress, setEventAddress] = useState("");
  const [addresses, setAddresses] = useState<Record<string, string>>({});
  const [phones, setPhones] = useState<Record<string, string>>({});
  const [payNote, setPayNote] = useState("");
  const [rate, setRate] = useState("");
  const [phone, setPhone] = useState(profile.phone ?? "");
  // Travel fare is a switch: off by default, and off means nothing is asked and
  // nothing is stored. Only an agent or an incharge makes a point, and only they
  // see the switch.
  const [travelOn, setTravelOn] = useState(false);
  const [travel, setTravel] = useState("");
  const canTravel = profile.role === "owner" || profile.role === "incharge";

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  // The half-written point stays on the phone: he goes back to Home to check
  // something, comes back, and what he typed is still there.
  const draft = draftKey(["point", profile.role, profile.id]);
  const hydrated = useRef(false);
  useEffect(() => {
    const saved = getForm<{
      work: string;
      phone: string;
      people: string;
      rate: string;
      area: string;
      districtId: string;
      workDate: string;
      eventAddress: string;
      travel: string;
      travelOn: string;
    }>(draft);
    if (saved.work) setWork(saved.work);
    if (saved.phone) setPhone(saved.phone);
    if (saved.people) setPeople(saved.people);
    if (saved.rate) setRate(saved.rate);
    if (saved.area) setArea(saved.area);
    if (saved.districtId) setDistrictId(saved.districtId);
    if (saved.workDate) setWorkDate(saved.workDate);
    if (saved.eventAddress) setEventAddress(saved.eventAddress);
    if (saved.travel) setTravel(saved.travel);
    if (saved.travelOn === "on") setTravelOn(true);
    hydrated.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  useEffect(() => {
    if (!hydrated.current) return;
    setForm(draft, {
      work,
      phone,
      people,
      rate,
      area,
      districtId,
      workDate,
      eventAddress,
      travel,
      travelOn: travelOn ? "on" : "",
    });
  }, [draft, work, phone, people, rate, area, districtId, workDate, eventAddress, travel, travelOn]);

  // The total is never typed: it follows the head count and the rate.
  const peopleNum = Number(people);
  const rateNum = Number(rate);
  const totalNum =
    people.trim() && rate.trim() && peopleNum > 0 && rateNum > 0 ? peopleNum * rateNum : null;

  const load = async () => {
    setLoading(true);
    await supabase.rpc("close_past_jobs");
    const { data } = await supabase
      .from("jobs")
      .select("*")
      // His own points, and the points he took from an agent: both need his
      // one-tap confirm on the card.
      .or(`owner_id.eq.${profile.id},claimed_by.eq.${profile.id}`)
      .order("work_date", { ascending: false })
      .limit(100);
    setMine((data as Job[]) ?? []);
    // The event address of each point, for the points this person runs.
    const ids = ((data as Job[]) ?? []).map((j) => j.id);
    if (ids.length > 0) {
      const { data: ad } = await supabase
        .from("job_address")
        .select("job_id,address_text,address_door,address_landmark")
        .in("job_id", ids);
      const amap: Record<string, string> = {};
      ((ad as { job_id: string; address_text: string | null; address_door: string | null; address_landmark: string | null }[]) ?? []).forEach((r) => {
        const line = [r.address_door, r.address_text, r.address_landmark].filter(Boolean).join(", ");
        if (line) amap[r.job_id] = line;
      });
      setAddresses(amap);
      const { data: jc } = await supabase
        .from("job_contact")
        .select("job_id,phone")
        .in("job_id", ids);
      const pmap: Record<string, string> = {};
      ((jc as { job_id: string; phone: string | null }[]) ?? []).forEach((r) => {
        if (r.phone) pmap[r.job_id] = r.phone;
      });
      setPhones(pmap);
    }
    const { data: f } = await supabase.rpc("job_fill");
    const fmap: Record<string, { confirmed: number; voted: number; needed: number }> = {};
    ((f as { job_id: string; confirmed: number; voted: number; needed: number }[]) ?? []).forEach((r) => {
      fmap[r.job_id] = { confirmed: r.confirmed, voted: r.voted, needed: r.needed };
    });
    setFill(fmap);
    // Whoever said they will come is loaded with the list, so the incharge can
    // confirm him with one tap instead of opening the group first.
    const jobsNow = (data as Job[]) ?? [];
    const voting = jobsNow.filter((j) => (fmap[j.id]?.voted ?? 0) > 0).map((j) => j.id);
    if (voting.length > 0) {
      const { data: ap } = await supabase
        .from("job_applications")
        .select("id,job_id,worker_id,message,status,created_at,profiles(full_name,area,phone,skills,experience,age)")
        .in("job_id", voting)
        .in("status", ["applied", "accepted"]);
      const filled = await withProfiles((ap as unknown as Application[]) ?? []);
      const byJob: Record<string, Application[]> = {};
      filled.forEach((a) => {
        byJob[a.job_id] = [...(byJob[a.job_id] ?? []), a];
      });
      setApps((prev) => ({ ...prev, ...byJob }));
    }
    const { data: il } = await supabase.rpc("incharge_list", { p_district: null });
    const ilist = (il as InchargeCard[]) ?? [];
    setIncharges(ilist);
    const nm: Record<string, string> = {};
    ilist.forEach((r) => {
      nm[r.id] = r.full_name || "Incharge";
    });
    setNames(nm);
    const { data: wl } = await supabase.rpc("worker_list", { p_district: null });
    setWorkers((wl as WorkerCard[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // One form does both: a new point, or the one being edited.
  const save = async () => {
    setErr("");
    setSaved("");
    if (!workDate) return setErr("Pick the date of the work");
    if (workDate < istToday() && workDate !== editing?.work_date)
      return setErr("That date has passed. Pick today or a later date.");
    if (!people || Number(people) < 1) return setErr("How many people do you need?");
    if (!work.trim()) return setErr("Say what the work is");
    // A switch that is on with no amount behind it would save a point with no fare
    // and leave the people taking it guessing.
    if (canTravel && travelOn && !(Number(travel) > 0))
      return setErr("Say the travel fare, or switch it off.");
    setBusy(true);
    const fields = {
      work_date: workDate,
      people_needed: Number(people),
      district_id: districtId ? Number(districtId) : null,
      area: area.trim() || null,
      work: work.trim(),
      pay_note: payNote.trim() || null,
      rate_per_person: rate.trim() ? Number(rate) : null,
      total_amount: totalNum,
      travel_fare: canTravel && travelOn && Number(travel) > 0 ? Number(travel) : null,
    };
    let jobId = editing?.id ?? "";
    const { data: made, error } = editing
      ? await supabase.from("jobs").update(fields).eq("id", editing.id).select("id").single()
      : await supabase
          .from("jobs")
          .insert({
            ...fields,
            owner_id: profile.id,
            status: "open",
            // Which role made the point: an incharge's work list carries the points
            // agents make, not the ones he makes himself.
            created_by_role: profile.role,
          })
          .select("id")
          .single();
    if (!error && made) jobId = (made as { id: string }).id;
    // The address rides with the work, so the people on it can find the place.
    if (!error && jobId) {
      const line = eventAddress.trim();
      await supabase
        .from("job_address")
        .upsert({ job_id: jobId, address_text: line || null, updated_at: new Date().toISOString() }, { onConflict: "job_id" });
      // The work's phone is its own row: only the people on the work can read it.
      await supabase
        .from("job_contact")
        .upsert({ job_id: jobId, phone: phone.trim() || null, updated_at: new Date().toISOString() }, { onConflict: "job_id" });
    }
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved(editing ? "Saved." : "Service point created. Workers in your district can see it and apply.");
    setEditing(null);
    setWork("");
    setPeople("");
    setRate("");
    setPayNote("");
    setTravelOn(false);
    setTravel("");
    // The point is made, so there is nothing left to keep as a draft.
    if (!editing) clearForm(draft);
    void load();
  };

  // The words of the form, filled from the point being edited.
  const openEdit = (j: Job) => {
    setMenu(null);
    setErr("");
    setSaved("");
    setEditing(j);
    setWorkDate(j.work_date);
    setPeople(String(j.people_needed));
    setArea(j.area);
    setEventAddress(addresses[j.id] ?? "");
    setDistrictId(j.district_id ? String(j.district_id) : "");
    setWork(j.work);
    setPayNote(j.pay_note ?? "");
    setRate(j.rate_per_person ? String(j.rate_per_person) : "");
    setTravelOn(Boolean(j.travel_fare));
    setTravel(j.travel_fare ? String(j.travel_fare) : "");
    setPhone(phones[j.id] ?? "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const removeJob = async (j: Job) => {
    setBusy(true);
    setErr("");
    setSaved("");
    const { data, error } = await supabase.rpc("delete_my_job", { p_job: j.id });
    setBusy(false);
    if (error) return setErr(error.message);
    setAskDelete(null);
    if (data !== "deleted") return setErr("Only the incharge of this point can delete it.");
    setSaved("Deleted.");
    void load();
  };

  const closeJob = async (job: Job) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { error } = await supabase
      .from("jobs")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", job.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved("Closed. It is off the workers' list, and you still have the record.");
    void load();
  };

  // The applicant's card: name, age, area, skills and number. Read through the
  // narrow view that only returns people who applied to a point this person holds,
  // so the incharge sees a real name instead of "Worker".
  const withProfiles = async (rows: Application[]) => {
    const missing = rows.filter((a) => !a.profiles).map((a) => a.worker_id);
    if (missing.length === 0) return rows;
    const { data: cards } = await supabase
      .from("applicant_cards")
      .select("id,full_name,area,phone,skills,experience,age")
      .in("id", missing);
    const map: Record<string, Application["profiles"]> = {};
    ((cards as
      | { id: string; full_name: string | null; area: string | null; phone: string | null; skills: string | null; experience: string | null; age: number | null }[]
      | null) ?? []).forEach((c) => {
      map[c.id] = {
        full_name: c.full_name,
        area: c.area,
        phone: c.phone,
        skills: c.skills,
        experience: c.experience,
        age: c.age,
      };
    });
    return rows.map((a) => (a.profiles ? a : { ...a, profiles: map[a.worker_id] ?? null }));
  };

  // The agent picks the incharge: from then on the point is that incharge's work.
  const giveTo = async (job: Job, inch: InchargeCard) => {
    setBusy(true);
    setErr("");
    setSaved("");
    const { data, error } = await supabase.rpc("assign_job_to_incharge", {
      p_job: job.id,
      p_incharge: inch.id,
    });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "denied") return setErr("Only the one who put this work up can give it.");
    if (data === "taken") return setErr("Someone already holds this work.");
    if (data === "closed") return setErr("This work is closed.");
    if (data === "not_incharge") return setErr("That person is not an incharge.");
    setAssignFor(null);
    setSaved("Given to " + (inch.full_name || "the incharge") + ". He sees it as his work now.");
    void load();
  };

  const addWorker = async (job: Job, workerId: string) => {
    setBusy(true);
    setErr("");
    setSaved("");
    const { data, error } = await supabase.rpc("add_worker_to_event", { p_job: job.id, p_worker: workerId });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "full") return setErr("This event already has its full head count.");
    if (data === "denied") return setErr("Only the incharge of this event can change it.");
    setSaved("Added to the event group.");
    setAddOpen(null);
    setApps((p) => {
      const next = { ...p };
      delete next[job.id];
      return next;
    });
    void load();
  };

  const removeWorker = async (job: Job, workerId: string) => {
    setBusy(true);
    setErr("");
    setSaved("");
    const { data, error } = await supabase.rpc("remove_worker_from_event", { p_job: job.id, p_worker: workerId });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "denied") return setErr("Only the incharge of this event can change it.");
    setSaved("Removed. He stays on this card as Not coming, so you can add him back.");
    setApps((p) => {
      const list = p[job.id];
      if (!list) return p;
      return {
        ...p,
        [job.id]: list.map((a) => (a.worker_id === workerId ? { ...a, status: "declined" } : a)),
      };
    });
    void load();
  };

  const loadApps = async (jobId: string) => {
    if (openApps === jobId) {
      setOpenApps(null);
      return;
    }
    setOpenApps(jobId);
    if (apps[jobId]) return;
    const { data, error } = await supabase
      .from("job_applications")
      .select("id,job_id,worker_id,message,status,created_at,profiles(full_name,area,phone,skills,experience,age)")
      .eq("job_id", jobId)
      .order("created_at");
    if (error) return setErr(error.message);
    const filled = await withProfiles((data as unknown as Application[]) ?? []);
    setApps((p) => ({ ...p, [jobId]: filled }));
  };

  return (
    <div>
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}

      <div className="card">
        <h2>{editing ? "Edit service point" : "New catering event"}</h2>
        <></>
        <label>Work date</label>
        <input type="date" value={workDate} min={istToday()} onChange={(e) => setWorkDate(e.target.value)} />
        <div className="row">
          <div>
            <label>Head count, workers needed</label>
            <input value={people} onChange={(e) => setPeople(e.target.value)} placeholder="4" inputMode="numeric" />
          </div>
        </div>
        <label>Event address</label>
        <textarea
          value={eventAddress}
          onChange={(e) => setEventAddress(e.target.value)}
          placeholder="Door number, street, landmark - where the work happens"
        />
        <div className="row">
          <div>
            <label>Rate per person</label>
            <input value={rate} onChange={(e) => setRate(e.target.value)} placeholder="400" inputMode="numeric" />
          </div>
          {/* An incharge sets the rate; the total is worked out and saved behind the
              scenes. An agent still sees the total as he types. */}
          {profile.role !== "incharge" && (
            <div>
              <label>Total amount</label>
              <input
                value={totalNum === null ? "" : "₹" + totalNum.toLocaleString("en-IN")}
                readOnly
                placeholder="Fills itself"
                style={{ opacity: 0.9 }}
              />
            </div>
          )}
        </div>
        {/* Travel fare rides with the point as a switch: off asks nothing and
            stores nothing, on asks the fare the person gets for travelling. */}
        {canTravel && (
          <div className="setrow" style={{ marginTop: 6 }}>
            <span>Travel fare</span>
            <button
              type="button"
              className={travelOn ? "switch on" : "switch"}
              role="switch"
              aria-checked={travelOn}
              aria-label="Travel fare"
              onClick={() => setTravelOn((v) => !v)}
            >
              <span />
            </button>
          </div>
        )}
        {canTravel && travelOn && (
          <div>
            <label>Fare per person</label>
            <input value={travel} onChange={(e) => setTravel(e.target.value)} placeholder="50" inputMode="numeric" />
          </div>
        )}
        <label>District</label>
        <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
          <option value="">Choose</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <label>What is the work</label>
        <textarea value={work} onChange={(e) => setWork(e.target.value)} placeholder="Serving for a wedding lunch, 300 guests" />
        {/* The pay note is not asked for any more: a new point carries the work, the
            place and the number. An older point that has one keeps it. */}
        <label>Contact number</label>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
        <button disabled={busy || preview} onClick={() => void save()}>
          {busy ? "Saving…" : editing ? "Save changes" : "Create service point"}
        </button>
        {editing && (
          <button
            className="ghost"
            disabled={busy}
            onClick={() => {
              setEditing(null);
              setWork("");
              setPeople("");
              setRate("");
              setPayNote("");
              setTravelOn(false);
              setTravel("");
            }}
          >
            Cancel edit
          </button>
        )}
        
      </div>

      <h2 style={{ margin: "18px 0 8px", fontSize: 18 }}>My service points</h2>
      {loading && <></>}
      {!loading && mine.length === 0 && <p className="empty">No service points yet.</p>}
      <div className="list">
        {mine.map((j) => {
          const closed = j.status === "closed" || isPast(j.work_date);
          const who = [j.area, districtName(j.district_id)].filter(Boolean).join(", ");
          const f = fill[j.id];
          const full = f ? f.confirmed >= f.needed : false;
          return (
            <div className="item" key={j.id}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15, flex: 1 }}>{prettyDate(j.work_date)}</div>
                {j.owner_id === profile.id && (
                  <button
                    className="link tiny"
                    style={{ width: "auto", margin: 0 }}
                    aria-label="More"
                    onClick={() => setMenu(j)}
                  >
                    ⋯
                  </button>
                )}
              </div>
              <h3 style={{ marginTop: 4 }}>{j.work}</h3>
              <div className="meta">{who} · {j.people_needed} people needed</div>
              {addresses[j.id] && (
                <div className="meta" style={{ marginTop: 2 }}>
                  <span style={{ color: "var(--text)" }}>Event address: </span>
                  {addresses[j.id]}
                </div>
              )}
              {j.total_amount ? (
                <div className="meta" style={{ marginTop: 4 }}>
                  {`₹${Number(j.rate_per_person).toLocaleString("en-IN")} per person · Total ₹${Number(j.total_amount).toLocaleString("en-IN")}`}
                </div>
              ) : null}
              {j.pay_note && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{j.pay_note}</p>}
              {j.travel_fare ? (
                <div className="meta" style={{ marginTop: 2 }}>
                  {`Travel fare ₹${Number(j.travel_fare).toLocaleString("en-IN")} per person`}
                </div>
              ) : null}
              <div>
                <span className="tag" style={closed ? { color: "#fca5a5" } : { color: "var(--ok)" }}>
                  {j.status === "closed" ? "Closed" : isPast(j.work_date) ? "Date passed" : "Open"}
                </span>
                {f && (
                  <span className="tag">
                    {f.confirmed + " of " + f.needed + " confirmed"}
                    {f.voted > f.confirmed ? " · " + f.voted + " said they will come" : ""}
                  </span>
                )}
                {full && !closed && (
                  <span className="tag" style={{ color: "var(--brand)", borderColor: "#9a3412" }}>
                    Catering full
                  </span>
                )}
              </div>
              {j.claimed_by && (
                <p className="meta" style={{ margin: "6px 0 0" }}>
                  {(j.assigned_by ? "Given to " : "Taken by ") + (names[j.claimed_by] || "an incharge")}
                </p>
              )}
              {/* One tap to confirm, right on the card: the men who said they will come. */}
              {openApps !== j.id &&
                (apps[j.id] ?? []).filter((a) => a.status === "applied").length > 0 && (
                  <div style={{ marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                    {(apps[j.id] ?? [])
                      .filter((a) => a.status === "applied")
                      .map((a) => (
                        <div key={a.id} className="row" style={{ marginTop: 6, alignItems: "center" }}>
                          <span style={{ flex: 1, fontSize: 14 }}>{a.profiles?.full_name || "Worker"}</span>
                          <button
                            className="small"
                            disabled={busy || full || preview}
                            onClick={() => void addWorker(j, a.worker_id)}
                          >
                            Confirm
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              <div className="row" style={{ marginTop: 8 }}>
                {j.owner_id === profile.id && !j.claimed_by && !closed && (
                  <button className="ghost" disabled={busy || preview} onClick={() => setAssignFor(j)}>
                    Give to an incharge
                  </button>
                )}
                <button className="ghost" onClick={() => void loadApps(j.id)}>
                  {openApps === j.id ? "Close the group" : "Worker group"}
                </button>
                {!closed && (
                  <button className="ghost" disabled={busy || preview} onClick={() => void closeJob(j)}>
                    Close this point
                  </button>
                )}
              </div>
              {openApps === j.id && (
                <div style={{ marginTop: 10, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                  {(apps[j.id] ?? []).length === 0 && (
                    <></>
                  )}
                  {(apps[j.id] ?? []).map((a) => {
                    const inGroup = a.status === "accepted";
                    return (
                      <div key={a.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                        <b>{a.profiles?.full_name || "Worker"}</b>
                        {a.profiles?.age ? <span className="meta"> · {a.profiles.age} yrs</span> : null}
                        {inGroup && <span className="tag" style={{ color: "var(--ok)" }}>In group</span>}
                        {a.status === "declined" && <span className="tag" style={{ color: "#fca5a5" }}>Not coming</span>}
                        {!inGroup && a.status !== "declined" && <span className="tag">Said they will come</span>}
                        <div className="meta">{[a.profiles?.area, a.profiles?.skills].filter(Boolean).join(" · ")}</div>
                        <div className="row" style={{ marginTop: 6 }}>
                          <button
                            className="ghost small"
                            onClick={() =>
                              setThreadWith({ id: a.worker_id, name: a.profiles?.full_name || "Worker" })
                            }
                          >
                            Message
                          </button>
                          {a.profiles?.phone && (
                            <a className="call" href={"tel:" + a.profiles.phone} style={{ flex: 1 }}>
                              Call {a.profiles.phone}
                            </a>
                          )}
                        </div>
                        {!preview && (
                          <div className="row" style={{ marginTop: 6 }}>
                            {!inGroup && (
                              <button className="small" disabled={busy || full} onClick={() => void addWorker(j, a.worker_id)}>
                                Add to group
                              </button>
                            )}
                            {a.status !== "removed" && (
                              <button
                                className="ghost small"
                                style={{ color: "#fca5a5" }}
                                disabled={busy}
                                onClick={() => void removeWorker(j, a.worker_id)}
                              >
                                {inGroup ? "Remove from group" : "Remove vote"}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {!preview && (
                    <div style={{ marginTop: 8 }}>
                      <button className="ghost small" onClick={() => setAddOpen(addOpen === j.id ? null : j.id)}>
                        {addOpen === j.id ? "Close" : "Add a worker"}
                      </button>
                      {addOpen === j.id && (
                        <div style={{ marginTop: 6 }}>
                          {workers
                            .filter((w) => !(apps[j.id] ?? []).some((a) => a.worker_id === w.id))
                            .map((w) => (
                              <button
                                key={w.id}
                                type="button"
                                className="chip"
                                disabled={busy}
                                onClick={() => void addWorker(j, w.id)}
                              >
                                {(w.full_name || "Worker") + (w.stars > 0 ? " ★" + w.stars : "")}
                              </button>
                            ))}
                          {workers.length === 0 && <></>}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {assignFor && (
        <div className="sheet" onClick={() => setAssignFor(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Give this work to an incharge</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              He sees it as his own work, and nobody else can take it.
            </p>
            {incharges
              .filter((i) => !assignFor.district_id || i.district_id === assignFor.district_id)
              .map((i) => (
                <button key={i.id} disabled={busy} onClick={() => void giveTo(assignFor, i)}>
                  {(i.full_name || "Incharge") +
                    (i.area ? " · " + i.area : "") +
                    (i.stars > 0 ? " ★" + i.stars : "")}
                </button>
              ))}
            {incharges.filter((i) => !assignFor.district_id || i.district_id === assignFor.district_id)
              .length === 0 && <p className="sub">No incharge in this district yet.</p>}
            <button className="ghost" onClick={() => setAssignFor(null)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {menu && (
        <div className="sheet" onClick={() => setMenu(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{menu.work}</h3>
            <button onClick={() => openEdit(menu)}>Edit</button>
            <button className="ghost" onClick={() => { setAskDelete(menu); setMenu(null); }}>
              Delete
            </button>
            <button className="ghost" onClick={() => setMenu(null)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {askDelete && (
        <div className="sheet" onClick={() => setAskDelete(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete this service point?</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              The workers in it lose it too. This cannot be undone.
            </p>
            <button disabled={busy} onClick={() => void removeJob(askDelete)}>
              Delete
            </button>
            <button className="ghost" onClick={() => setAskDelete(null)}>
              Keep it
            </button>
          </div>
        </div>
      )}

      {threadWith && (
        <div className="sheet" onClick={() => setThreadWith(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <Thread
              profile={profile}
              other={threadWith.id}
              otherName={threadWith.name}
              otherRole="worker"
              onClose={() => setThreadWith(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
