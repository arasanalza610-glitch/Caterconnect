import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { whatsappShare } from "./share";
import { clearForm, draftKey, getForm, setForm } from "./drafts";
import { inDistricts, viewDistricts } from "./Districts";
import { addDays, initials, isPast, istToday, prettyDate, starText , TIME_SLOTS , shortDate , mineByRole } from "./types";
import { Thread } from "./Messages";
import type { Application, District, InchargeCard, Job, Profile, WorkerCard } from "./types";
import { PayQR } from "./PayQR";
import { StarGive } from "./StarGive";
import { useContactOk } from "./contact";


export function InchargeWorkers({
  profile,
  districts,
  onMessage,
  search = "",
}: {
  profile: Profile;
  districts: District[];
  // The chat is its own screen: this opens Messages on that person.
  onMessage: (id: string, name: string) => void;
  search?: string;
}) {
  const preview = false;
  // A plan or the free first order decides whether he can reach anyone yet.
  const contactOk = useContactOk();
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
    // A person who holds two roles is two people in the lists: the card is keyed by
    // the person and the role he is listed under, so a second role is never hidden
    // behind the first. The same role twice on one account is still one card.
    const seen = new Set<string>();
    const list = inDistricts((data as WorkerCard[]) ?? [], viewDistricts(profile), (w) => w.district_id).filter((w) => {
      const key = w.id + "|" + (w.role ?? "");
      if (seen.has(key)) return false;
      seen.add(key);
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
      .eq("status", "closed");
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
    setNote("Promotion sent to Help Center for " + (w.full_name || "this worker") + ".");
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


      <div className="list" style={{ paddingBottom: 96 }}>
        {rows
          .filter((w) => {
            const q = search.trim().toLowerCase();
            return !q || (w.full_name || "").toLowerCase().includes(q);
          })
          .map((w) => (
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
            {w.id !== profile.id && contactOk && (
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
              <button className="ghost" disabled>Promotion with Help Center</button>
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

export function ServicePoints({
  profile,
  districts,
  startWriting,
  onStartDone,
  canCreate,
  onNeedPlan,
}: {
  profile: Profile;
  districts: District[];
  startWriting?: boolean;
  onStartDone?: () => void;
  // Posting is the one thing an ended plan stops. The list itself stays readable.
  canCreate?: boolean;
  onNeedPlan?: () => void;
}) {
  const preview = false;
  // A plan or the free first order decides whether he can reach anyone yet.
  const contactOkApp = useContactOk();
  const [mine, setMine] = useState<Job[]>([]);
  const [fill, setFill] = useState<Record<string, { confirmed: number; voted: number; needed: number }>>({});
  const [apps, setApps] = useState<Record<string, Application[]>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  // Handing a point to one named incharge instead of leaving it open to all.
  const [assignFor, setAssignFor] = useState<Job | null>(null);
  // The key: the agent offers the work to one incharge, who accepts it and then locks
  // it as his own. Same handover the customer makes with the agent.
  const [keyFor, setKeyFor] = useState<Job | null>(null);
  // The key the agent handed to an incharge can be asked back from the same card.
  const [keyBack, setKeyBack] = useState<Job | null>(null);
  // Whether a point already carries a key, and whether the incharge accepted it,
  // so the card says what happened instead of offering the key again.
  const [keys, setKeys] = useState<Record<string, { incharge_id: string; accepted_at: string | null }>>({});
  // Every card in the list is small until it is tapped.
  const [openCard, setOpenCard] = useState<string | null>(null);
  // The form is not the page: the plus in the top bar opens it, and My posts is a list.
  const [writing, setWriting] = useState(!!startWriting);
  useEffect(() => {
    if (startWriting) {
      setWriting(true);
      onStartDone?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startWriting]);
  const [incharges, setIncharges] = useState<InchargeCard[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  // The three-dot menu on one of my own points, and the two things it offers.
  const [menu, setMenu] = useState<Job | null>(null);
  const [editing, setEditing] = useState<Job | null>(null);
  const [askDelete, setAskDelete] = useState<Job | null>(null);
  const [askReopen, setAskReopen] = useState<Job | null>(null);
  // The key never leaves on one tap: the tap opens the question, and the key goes
  // only when he says yes.
  const [askKeyGive, setAskKeyGive] = useState<{ job: Job; inch: InchargeCard } | null>(null);
  // The people on a work card are people: a tap opens who they are, and Message
  // opens the talk with them.
  const [openWorker, setOpenWorker] = useState<Application | null>(null);
  const [chatWith, setChatWith] = useState<{ id: string; name: string } | null>(null);
  // A few of my own posts taken away together: the per-post Delete stays as it is.
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [askBulk, setAskBulk] = useState(false);

  const [workDate, setWorkDate] = useState(addDays(istToday(), 1));
  // Morning, Afternoon, Evening or Night: one choice, never free text.
  const [timeSlot, setTimeSlot] = useState("");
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
  // Travel fare is just an amount he types, per person. Empty means the point
  // carries no travel fare and nothing is stored. Only an agent or an incharge
  // makes a point, so only they see the field.
  const [travel, setTravel] = useState("");
  const canTravel = profile.role === "owner" || profile.role === "incharge";

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  // A refusal is written at the top of the page. If he is scrolled down at the
  // button, he must not be left thinking the tap did nothing.
  useEffect(() => {
    if (err) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [err]);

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
    });
  }, [draft, work, phone, people, rate, area, districtId, workDate, eventAddress, travel]);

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
    // My posts is the work this role made, plus the work this person took: another
    // role of the same account made its own posts and keeps them in its own My posts.
    setMine(((data as Job[]) ?? []).filter((j) => mineByRole(j, profile) || j.claimed_by === profile.id));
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
      const { data: ks } = await supabase
        .from("job_keys")
        .select("job_id,incharge_id,accepted_at")
        .in("job_id", ids);
      const kmap: Record<string, { incharge_id: string; accepted_at: string | null }> = {};
      ((ks as { job_id: string; incharge_id: string; accepted_at: string | null }[]) ?? []).forEach((r) => {
        kmap[r.job_id] = { incharge_id: r.incharge_id, accepted_at: r.accepted_at };
      });
      setKeys(kmap);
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
    // A closed event drops out of job_fill(), so its crew is asked for by status as
    // well: the incharge hands out his stars from that same list.
    const voting = jobsNow.filter((j) => (fmap[j.id]?.voted ?? 0) > 0 || j.status === "closed").map((j) => j.id);
    if (voting.length > 0) {
      const { data: ap } = await supabase
        .from("job_applications")
        .select("id,job_id,worker_id,message,status,created_at,profiles(full_name,area,phone,skills,experience,age,avatar_url)")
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
    // A point with no district reaches no worker at all: it would sit in his own list
    // and nowhere else. So an empty choice falls back to the district he works in.
    const districtForSave = districtId ? Number(districtId) : viewDistricts(profile)[0] ?? null;
    if (!districtForSave) return setErr("Pick the district the work is in.");
    setBusy(true);
    const fields = {
      work_date: workDate,
      time_slot: timeSlot || null,
      people_needed: Number(people),
      district_id: districtForSave,
      area: area.trim() || null,
      work: work.trim(),
      pay_note: payNote.trim() || null,
      rate_per_person: rate.trim() ? Number(rate) : null,
      total_amount: totalNum,
      // Whatever he types is the fare: a typed 0 is a real 0, only an empty box
      // means the point carries no travel fare at all.
      travel_fare: canTravel && travel.trim() !== "" && Number.isFinite(Number(travel)) && Number(travel) >= 0
        ? Number(travel)
        : null,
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
    // Who sees it follows the chain: an agent's post goes to the incharges, an
    // incharge's own post goes to the workers.
    setSaved(
      editing
        ? "Saved."
        : profile.role === "owner"
        ? "Post created. Incharges in your district can see it and ask for its key."
        : "Post created. Workers in your district can see it and apply."
    );
    setWriting(false);
    setEditing(null);
    setWork("");
    setPeople("");
    setRate("");
    setPayNote("");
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
    setTimeSlot(j.time_slot ?? "");
    setPeople(String(j.people_needed));
    setArea(j.area);
    setEventAddress(addresses[j.id] ?? "");
    setDistrictId(j.district_id ? String(j.district_id) : "");
    setWork(j.work);
    setPayNote(j.pay_note ?? "");
    setRate(j.rate_per_person ? String(j.rate_per_person) : "");
    setTravel(j.travel_fare === null || j.travel_fare === undefined ? "" : String(j.travel_fare));
    setPhone(phones[j.id] ?? "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // One tap for the whole selection: every row goes through the same delete rule as
  // the single one, so a row that is not his is left where it is.
  const removeMany = async () => {
    if (picked.length === 0) return;
    setBusy(true);
    setErr("");
    setSaved("");
    let done = 0;
    for (const id of picked) {
      const { data, error } = await supabase.rpc("delete_my_job", { p_job: id });
      if (error) {
        setBusy(false);
        setAskBulk(false);
        return setErr(error.message);
      }
      if (data === "deleted") done += 1;
    }
    setBusy(false);
    setAskBulk(false);
    setPicking(false);
    setPicked([]);
    if (done === 0) return setErr("That post could not be deleted.");
    setSaved(done === 1 ? "Deleted." : `Deleted ${done} posts.`);
    if (done < picked.length) setErr("Some posts could not be deleted.");
    void load();
  };

  // While picking, a tap on the card ticks it: the same finger that opens a card
  // otherwise takes it into the selection.
  const tap = (id: string) => {
    if (picking) {
      setPicked((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]));
      return;
    }
    setOpenCard((was) => (was === id ? null : id));
  };

  const removeJob = async (j: Job) => {
    setBusy(true);
    setErr("");
    setSaved("");
    const { data, error } = await supabase.rpc("delete_my_job", { p_job: j.id });
    setBusy(false);
    if (error) return setErr(error.message);
    setAskDelete(null);
    if (data !== "deleted") return setErr("Only the incharge of this post can delete it.");
    setSaved("Deleted.");
    void load();
  };

  // Closing is not the end of it: the same card can put the work back up, open and
  // visible again to the people it was visible to.
  const setOpen = async (job: Job, open: boolean) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { data, error } = await supabase.rpc("set_job_open", { p_job: job.id, p_open: open });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "denied") return setErr("Only the incharge of this post can change it.");
    if (data !== "ok") return setErr("That post could not be changed.");
    setSaved(open ? "Open again. It is back on the list it was on." : "Closed. It is off the workers' list, and you still have the record.");
    setAskReopen(null);
    void load();
  };
  // The incharge who took the event closes it once the crew is home: that is the
  // moment the event is counted on every profile that worked it, and the whole crew
  // is put into the event group.
  const closeEvent = async (job: Job) => {
    setBusy(true);
    setErr("");
    const { error } = await supabase.rpc("close_event", { p_job: job.id });
    setBusy(false);
    if (error) return setErr(error.message);
    await load();
  };

  const closeJob = (job: Job) => setOpen(job, false);
  const reopenJob = (job: Job) => setOpen(job, true);

  // The applicant's card: name, age, area, skills and number. Read through the
  // narrow view that only returns people who applied to a point this person holds,
  // so the incharge sees a real name instead of "Worker".
  const withProfiles = async (rows: Application[]) => {
    const missing = rows.filter((a) => !a.profiles).map((a) => a.worker_id);
    if (missing.length === 0) return rows;
    const { data: cards } = await supabase
      .from("applicant_cards")
      .select("id,full_name,area,phone,skills,experience,age,avatar_url")
      .in("id", missing);
    const map: Record<string, Application["profiles"]> = {};
    ((cards as
      | { id: string; full_name: string | null; area: string | null; phone: string | null; skills: string | null; experience: string | null; age: number | null; avatar_url: string | null }[]
      | null) ?? []).forEach((c) => {
      map[c.id] = {
        full_name: c.full_name,
        area: c.area,
        phone: c.phone,
        skills: c.skills,
        experience: c.experience,
        age: c.age,
        avatar_url: c.avatar_url,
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

  // The key goes to one incharge. He sees it, accepts it, and then the work is his to
  // lock; nobody else can take it from him.
  const giveKey = async (job: Job, inch: InchargeCard) => {
    setBusy(true);
    setErr("");
    setSaved("");
    const { data, error } = await supabase.rpc("give_job_key", { p_job: job.id, p_incharge: inch.id });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "not-owner") return setErr("Only the one who put this work up can give its key.");
    if (data === "taken") return setErr("Someone already holds this work.");
    if (data === "closed") return setErr("This work is closed.");
    if (data === "not_incharge") return setErr("That person is not an incharge.");
    if (data === "exists") return setErr("This work already carries a key.");
    setKeyFor(null);
    setAskKeyGive(null);
    setSaved("Key given to " + (inch.full_name || "the incharge") + ". He accepts it, then the work is his.");
    void load();
  };

  const askKeyBack = async (job: Job) => {
    const held = keys[job.id];
    if (!held) return setErr("This work carries no key.");
    setBusy(true);
    setErr("");
    setSaved("");
    const { data, error } = await supabase.rpc("ask_key_back", {
      p_level: "job",
      p_target: job.id,
      p_holder: held.incharge_id,
    });
    setBusy(false);
    setKeyBack(null);
    if (error) return setErr(error.message);
    const out = String(data ?? "");
    if (out === "not-giver") return setErr("Only the one who gave this key can ask for it back.");
    if (out === "pending") return setErr("A request for this key is already waiting.");
    setSaved("Asked the incharge for the key back. He answers in the chat.");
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
    // Everyone confirmed for this event belongs in its group, every time one is added.
    void supabase.rpc("event_group_sync", { p_job: job.id });
    setApps((p) => {
      const next = { ...p };
      delete next[job.id];
      return next;
    });
    void load();
  };

  // Taking a man off the work puts him back out of the count, and out of the group.
  const removeWorker = async (job: Job, workerId: string) => {
    setBusy(true);
    setErr("");
    setSaved("");
    const { data, error } = await supabase.rpc("remove_worker_from_event", { p_job: job.id, p_worker: workerId });
    setBusy(false);
    if (error) return setErr(error.message);
    if (data === "denied") return setErr("Only the incharge of this event can change it.");
    if (data === "missing") return setErr("He is not on this work.");
    setSaved("Removed from the work.");
    void load();
  };

  return (
    <div>
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}

      {(writing || editing) && (
      <div className="card">
        <h2>{editing ? "Edit post" : "New post"}</h2>
        <></>
        <label>Work date</label>
        <input type="date" value={workDate} min={istToday()} onChange={(e) => setWorkDate(e.target.value)} />
        <label>Time</label>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {TIME_SLOTS.map((t) => (
            <button
              key={t}
              type="button"
              className={"chip" + (timeSlot === t ? " on" : "")}
              style={{ width: "auto" }}
              onClick={() => setTimeSlot(timeSlot === t ? "" : t)}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="row">
          <div>
            <label>Head count, workers needed</label>
            <input value={people} onChange={(e) => setPeople(e.target.value)} placeholder="4" inputMode="numeric" />
          </div>
        </div>
        {/* The same place field as the profile: one name for it everywhere. */}
        <label>Area or town</label>
        <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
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
          {/* No total anywhere on the form: the rate per person is the number he
              agrees, and the sum of it is nobody's business on the post. */}
        </div>
        {/* Travel fare is the amount one person gets for travelling. Leave it
            empty and the point carries no travel fare at all. */}
        {canTravel && (
          <div>
            <label>Travel fare</label>
            <input
              value={travel}
              onChange={(e) => setTravel(e.target.value)}
              placeholder="20"
              inputMode="numeric"
            />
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
          {busy ? "Saving…" : editing ? "Save changes" : "Create post"}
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
              setTravel("");
            }}
          >
            Cancel edit
          </button>
        )}
        <button className="ghost" onClick={() => { setWriting(false); setEditing(null); }}>
          Close
        </button>
      </div>
      )}

      {!writing && !editing && (
        <button
          style={{ marginBottom: 10 }}
          onClick={() => {
            if (canCreate === false) return onNeedPlan?.();
            setWriting(true);
          }}
        >
          + Create post
        </button>
      )}
      {/* My posts taken away a few at a time: the three dots still hold one at a time. */}
      {!writing && !editing && mine.length > 0 && (
        <div className={"row" + (picking ? " pickbar" : "")} style={{ marginBottom: 10 }}>
          {!picking ? (
            <button className="ghost" onClick={() => { setPicking(true); setPicked([]); }}>
              Select posts
            </button>
          ) : (
            <>
              <button disabled={picked.length === 0} onClick={() => setAskBulk(true)}>
                {picked.length === 0 ? "Delete" : `Delete ${picked.length}`}
              </button>
              <button className="ghost" onClick={() => { setPicking(false); setPicked([]); }}>
                Cancel
              </button>
            </>
          )}
        </div>
      )}
      {loading && <></>}
      <div className="list">
        {mine.map((j) => {
          const closed = j.status === "closed" || isPast(j.work_date);
          const who = [j.area, districtName(j.district_id)].filter(Boolean).join(", ");
          const f = fill[j.id];
          const full = f ? f.confirmed >= f.needed : false;
          const opened = openCard === j.id;
          return (
            <div className="item" key={j.id}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                <div
                  onClick={() => tap(j.id)}
                  style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15, flex: 1, cursor: "pointer" }}
                >
                  {picking && (
                    <span style={{ color: picked.includes(j.id) ? "var(--brand)" : "var(--muted)" }}>
                      {picked.includes(j.id) ? "\u2611" : "\u2610"}{" "}
                    </span>
                  )}
                  {[shortDate(j.work_date), j.time_slot ?? ""].filter(Boolean).join(" · ")}
                </div>
                <span className="tag" style={{ color: "var(--muted)", cursor: "pointer" }} onClick={() => tap(j.id)}>
                  {opened ? "\u2303" : "\u2304"}
                </span>
                {/* Work this account put up carries its three dots whatever role he is
                    reading it from: the record is his to remove, the same as a post. */}
                {!picking && (mineByRole(j, profile) || j.owner_id === profile.id) && (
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
              <h3 style={{ marginTop: 4, cursor: "pointer" }} onClick={() => tap(j.id)}>{j.work}</h3>
              <div className="meta">{who} · {j.people_needed} people needed</div>
              {opened && addresses[j.id] && (
                <div className="meta" style={{ marginTop: 2 }}>
                  <span style={{ color: "var(--text)" }}>Event address: </span>
                  {addresses[j.id]}
                </div>
              )}
              {j.rate_per_person ? (
                <div className="meta" style={{ marginTop: 4, fontWeight: 600 }}>
                  {`₹${Number(j.rate_per_person).toLocaleString("en-IN")} per person`}
                </div>
              ) : null}
              {opened && j.pay_note && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{j.pay_note}</p>}
              {/* The fare line is always there: with no fare it says so plainly,
                  so nobody wonders whether the point carries a bus fare. */}
              {opened && (
  <div className="meta" style={{ marginTop: 2 }}>
                  {j.travel_fare === null || j.travel_fare === undefined || Number(j.travel_fare) === 0
                    ? "No bus fare"
                    : `Travel fare ₹${Number(j.travel_fare).toLocaleString("en-IN")} per person`}
                </div>
              )}
              {/* The key line sits right under the work details, and the people who said
                  they will come each get their own line below it. */}
              {keys[j.id] && (
                <p className="meta" style={{ margin: "6px 0 0" }}>
                  {keys[j.id].accepted_at
                    ? "🔑 Key accepted by " + (names[keys[j.id].incharge_id] || "the incharge") + " · he can lock it now"
                    : "🔑 Key given to " + (names[keys[j.id].incharge_id] || "the incharge") + " · waiting for him to accept"}
                </p>
              )}
              <div>
                <span className="tag" style={closed ? { color: "#fca5a5" } : { color: "var(--ok)" }}>
                  {j.status === "closed" ? "Closed" : isPast(j.work_date) ? "Date passed" : "Open"}
                </span>
                {/* The head count and the people in it are the incharge's side of the
                    work. The agent's own card carries the work itself, not the crew. */}
                {f && profile.role === "incharge" && (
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
              {j.claimed_by && profile.role === "incharge" && (
                <p className="meta" style={{ margin: "6px 0 0" }}>
                  {(j.assigned_by ? "Given to " : "Taken by ") + (names[j.claimed_by] || "an incharge")}
                </p>
              )}
              {/* The agent gives his incharge a star, and only once the event is closed. */}
              {j.claimed_by && profile.role === "owner" && j.status === "closed" && (
                <div style={{ marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                  <StarGive kind="incharge" personId={j.claimed_by} jobId={j.id} name={names[j.claimed_by] || "the incharge"} />
                </div>
              )}
              {/* One tap to confirm, right on the card: the men who said they will come. */}
              {profile.role === "incharge" && (apps[j.id] ?? []).filter((a) => a.status === "accepted" || (j.status !== "closed" && a.status === "applied")).length > 0 && (
                  <div style={{ marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                    {(apps[j.id] ?? [])
                      .filter((a) => a.status === "accepted" || (j.status !== "closed" && a.status === "applied"))
                      .map((a, idx) => (
                        <div key={a.id} className="row" style={{ marginTop: 6, alignItems: "center" }}>
                          <span style={{ flex: 1, fontSize: 14, display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                            <span className="meta" style={{ width: 16 }}>{`${idx + 1}.`}</span>
                            <button
                              className="ghost"
                              style={{ display: "flex", alignItems: "center", gap: 8, padding: 0, background: "none", border: 0, minWidth: 0, textAlign: "left" }}
                              onClick={() => setOpenWorker(a)}
                            >
                              {a.profiles?.avatar_url ? (
                                <img className="avatar" style={{ width: 30, height: 30 }} src={a.profiles.avatar_url} alt="" />
                              ) : (
                                <span className="avatar empty-avatar" style={{ width: 30, height: 30, fontSize: 12 }}>
                                  {initials(a.profiles?.full_name || "?")}
                                </span>
                              )}
                              <span style={{ minWidth: 0 }}>{a.profiles?.full_name || "Worker"}</span>
                            </button>
                          </span>
                          {contactOkApp && (
                            <button
                              className="ghost small"
                              style={{ marginRight: 8 }}
                              onClick={() => setChatWith({ id: a.worker_id, name: a.profiles?.full_name || "Worker" })}
                            >
                              Message
                            </button>
                          )}
                          {a.status === "accepted" && j.status === "closed" && (
                            <StarGive kind="worker" personId={a.worker_id} jobId={j.id} name={a.profiles?.full_name || "Worker"} />
                          )}
                          {j.status !== "closed" && (a.status === "accepted" ? (
                            <button
                              className="ghost small"
                              disabled={busy || preview}
                              onClick={() => void removeWorker(j, a.worker_id)}
                            >
                              Remove
                            </button>
                          ) : (
                            <button
                              className="small"
                              disabled={busy || full || preview}
                              onClick={() => void addWorker(j, a.worker_id)}
                            >
                              Confirm
                            </button>
                          ))}
                        </div>
                      ))}
                  </div>
                )}
              <a
                className="ghost small"
                style={{ display: "block", textAlign: "center", marginTop: 10, textDecoration: "none" }}
                href={whatsappShare([
                  `heartyhands · ${j.work}`,
                  [prettyDate(j.work_date), j.time_slot ?? ""].filter(Boolean).join(" · "),
                  [j.area, districtName(j.district_id)].filter(Boolean).join(", "),
                  addresses[j.id] ? `Place: ${addresses[j.id]}` : "",
                  `${j.people_needed} people`,
                  j.rate_per_person ? `\u20b9${Number(j.rate_per_person).toLocaleString("en-IN")} per person` : "",
                  "https://arasanalza610-glitch.github.io/Caterconnect/",
                ])}
                target="_blank"
                rel="noreferrer"
              >
                Share on WhatsApp
              </a>
              <div className="row" style={{ marginTop: 8 }}>
                {mineByRole(j, profile) && profile.role === "owner" && !j.claimed_by && !closed && (
                  <button className="ghost" disabled={busy || preview} onClick={() => setAssignFor(j)}>
                    Give to an incharge
                  </button>
                )}
                {!closed && profile.role === "incharge" && j.claimed_by === profile.id && (
                  <button className="small" disabled={busy || preview} onClick={() => void closeEvent(j)}>
                    Close event · work done
                  </button>
                )}
                {!closed && (
                  <button className="ghost" disabled={busy || preview} onClick={() => void closeJob(j)}>
                    Close this post
                  </button>
                )}
                {j.status === "closed" && (
                  <button className="ghost" disabled={busy || preview} onClick={() => setAskReopen(j)}>
                    Reopen this post
                  </button>
                )}
              </div>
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

      {keyBack && (
        <div className="sheet" onClick={() => setKeyBack(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Ask for the key back?</h3>
            <p className="sub">
              {keyBack.work} · {prettyDate(keyBack.work_date)}
            </p>
            <button disabled={busy} onClick={() => void askKeyBack(keyBack)}>
              {busy ? "Sending…" : "Ask for the key"}
            </button>
            <button className="ghost" onClick={() => setKeyBack(null)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {keyFor && (
        <div className="sheet" onClick={() => setKeyFor(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Give the key to an incharge</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              He accepts the key, then the work is his to lock.
            </p>
            {incharges
              .filter((i) => !keyFor.district_id || i.district_id === keyFor.district_id)
              .map((i) => (
                <button
                  key={i.id}
                  disabled={busy}
                  onClick={() => {
                    const job = keyFor;
                    setKeyFor(null);
                    setAskKeyGive({ job, inch: i });
                  }}
                >
                  {(i.full_name || "Incharge") +
                    (i.area ? " · " + i.area : "") +
                    (i.stars > 0 ? " ★" + i.stars : "")}
                </button>
              ))}
            {incharges.filter((i) => !keyFor.district_id || i.district_id === keyFor.district_id).length === 0 && (
              <p className="sub">No incharge in this district yet.</p>
            )}
            <button className="ghost" onClick={() => setKeyFor(null)}>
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

      {askBulk && (
        <div className="sheet" onClick={() => setAskBulk(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete {picked.length} post{picked.length === 1 ? "" : "s"}?</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              The workers in them lose them too. This cannot be undone.
            </p>
            <button disabled={busy} onClick={() => void removeMany()}>
              Delete
            </button>
            <button className="ghost" onClick={() => setAskBulk(false)}>
              Keep them
            </button>
          </div>
        </div>
      )}

      {openWorker && (
        <div className="sheet" onClick={() => setOpenWorker(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {openWorker.profiles?.avatar_url ? (
                <img className="avatar" style={{ width: 56, height: 56 }} src={openWorker.profiles.avatar_url} alt="" />
              ) : (
                <div className="avatar empty-avatar" style={{ width: 56, height: 56 }}>
                  {initials(openWorker.profiles?.full_name || "?")}
                </div>
              )}
              <div>
                <h3 style={{ margin: 0 }}>{openWorker.profiles?.full_name || "Worker"}</h3>
                <p className="sub" style={{ margin: "2px 0 0" }}>
                  {[openWorker.profiles?.age ? openWorker.profiles.age + " yrs" : "", openWorker.profiles?.area ?? ""]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>
            {openWorker.worker_id && <PayQR userId={openWorker.worker_id} name={openWorker.profiles?.full_name} />}
            {openWorker.profiles?.skills && <p style={{ margin: "10px 0 0", fontSize: 14 }}>{openWorker.profiles.skills}</p>}
            {openWorker.profiles?.experience && (
              <p className="meta" style={{ margin: "6px 0 0" }}>{openWorker.profiles.experience}</p>
            )}
            {openWorker.profiles?.phone && (
              <a className="call" style={{ display: "block", marginTop: 10 }} href={"tel:" + openWorker.profiles.phone}>
                {`Call ${openWorker.profiles.phone}`}
              </a>
            )}
            <button className="ghost" style={{ marginTop: 8 }} onClick={() => setOpenWorker(null)}>
              Close
            </button>
          </div>
        </div>
      )}

      {chatWith && (
        <div className="sheet" onClick={() => setChatWith(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <Thread
              profile={profile}
              other={chatWith.id}
              otherName={chatWith.name}
              otherRole="worker"
              onClose={() => setChatWith(null)}
            />
          </div>
        </div>
      )}

      {askKeyGive && (
        <div className="sheet" onClick={() => setAskKeyGive(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{`Give the key to ${askKeyGive.inch.full_name || "this incharge"}?`}</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              {`${askKeyGive.job.work} · ${prettyDate(askKeyGive.job.work_date)}`}
            </p>
            <button disabled={busy} onClick={() => void giveKey(askKeyGive.job, askKeyGive.inch)}>
              {busy ? "Sending…" : "Give the key"}
            </button>
            <button className="ghost" onClick={() => setAskKeyGive(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {askReopen && (
        <div className="sheet" onClick={() => setAskReopen(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Reopen this post?</h3>
            <p className="sub" style={{ marginTop: 4 }}>
              It goes back on the list, open, with the same date and pay.
            </p>
            <button disabled={busy} onClick={() => void reopenJob(askReopen)}>
              Reopen
            </button>
            <button className="ghost" onClick={() => setAskReopen(null)}>
              Keep it closed
            </button>
          </div>
        </div>
      )}

      {askDelete && (
        <div className="sheet" onClick={() => setAskDelete(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete this post?</h3>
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

    </div>
  );
}
