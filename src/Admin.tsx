import { useEffect, useState } from "react";
import { useBackHandler } from "./back";
import { supabase } from "./supabase";
type DealMessage = { id: string; from_id: string; body: string; created_at: string };

// Read-only view of one customer <-> contractor conversation.
function DealThread({ a, b, aName, bName }: { a: string; b: string; aName: string; bName: string }) {
  const [rows, setRows] = useState<DealMessage[]>([]);
  useEffect(() => {
    void supabase
      .from("messages")
      .select("id,from_id,body,created_at")
      .or(`and(from_id.eq.${a},to_id.eq.${b}),and(from_id.eq.${b},to_id.eq.${a})`)
      .order("created_at")
      .then(({ data }) => setRows((data as DealMessage[]) ?? []));
  }, [a, b]);
  return (
    <div className="thread">
      <div className="thread-head">
        <b>{aName} · {bName}</b>
      </div>
      <div className="thread-body">
        {rows.length === 0 && <></>}
        {rows.map((m) => (
          <div key={m.id} className="bubble">
            <b style={{ fontSize: 11, color: "var(--brand)" }}>{m.from_id === a ? aName : bName}</b>
            <div>{m.body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
import { Thread } from "./Messages";
import { ROLE_LABEL, initials, starText } from "./types";
import type { Business, District, Profile, Promotion } from "./types";

type Person = Pick<Profile, "id" | "full_name" | "phone" | "role" | "area" | "district_id" | "removed_at" | "age" | "avatar_url" | "photo_ok"> & {
  stars?: number;
  is_admin?: boolean;
  // Every role the account holds, not only the one it is using now, so a person
  // who adds a role turns up in that role's list as well.
  roles?: string[];
};

type Section = "contractors" | "incharge" | "workers" | "requests" | "promotions" | "deals";

export function AdminScreen({
  profile,
  districts,
  onOpenPlatform,
  onOpenPoints,
  onOpenWorkers,
}: {
  profile: Profile;
  districts: District[];
  onOpenPlatform?: () => void;
  onOpenPoints?: () => void;
  onOpenWorkers?: () => void;
}) {
  const [pending, setPending] = useState<Business[]>([]);
  const [reviewed, setReviewed] = useState<Business[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [people, setPeople] = useState<Person[]>([]);
  const [stars, setStars] = useState<Record<string, number>>({});
  // How many stars the owner has given each person right now, so the star control
  // shows his own pick and he can take them back again.
  const [myStars, setMyStars] = useState<Record<string, number>>({});
  const [myWorkerStars, setMyWorkerStars] = useState<Record<string, number>>({});
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [platform, setPlatform] = useState<Business | null>(null);
  const [openPoints, setOpenPoints] = useState(0);
  const [deals, setDeals] = useState<{ key: string; a: string; b: string; aName: string; bName: string; last: string; at: string }[]>([]);
  const [dealOpen, setDealOpen] = useState<{ a: string; b: string; aName: string; bName: string } | null>(null);
  const [pick, setPick] = useState("");
  const [pickDistrict, setPickDistrict] = useState("");
  const [msgQ, setMsgQ] = useState("");
  const [msgPick, setMsgPick] = useState("");
  const [msgOpen, setMsgOpen] = useState<{ id: string; name: string } | null>(null);
  // His sketch puts the four role lists first: Contractors, Customers, Incharge, Workers.
  const [section, setSection] = useState<Section>("contractors");
  const [open, setOpen] = useState<Person | null>(null);
  // The back arrow in the top bar follows whichever sub-view is open.
  const backLabel = msgOpen ? "Back to messages" : dealOpen ? "Back to dealings" : section === "requests" || section === "promotions" ? "Back to people" : "";
  useBackHandler(
    backLabel || "Back",
    msgOpen
      ? () => setMsgOpen(null)
      : dealOpen
      ? () => setDealOpen(null)
      : section === "requests" || section === "promotions"
      ? () => {
          setSection("contractors");
          setDealOpen(null);
        }
      : null
  );
  // Each role tab keeps its own district filter, so one role's pick never moves another's.
  const [roleDistrict, setRoleDistrict] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase
      .from("businesses")
      .select("*")
      .eq("is_platform", false)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    const rows = (data as Business[]) ?? [];
    setPending(rows.filter((r) => r.status === "pending"));
    setReviewed(rows.filter((r) => r.status !== "pending"));

    // The site's own listing sits on a system account; keep it out of the people lists.
    const { data: plat } = await supabase
      .from("businesses")
      .select("*")
      .eq("is_platform", true)
      .limit(5);
    const platRows = (plat as Business[]) ?? [];
    setPlatform(platRows[0] ?? null);
    const systemIds = platRows.map((r) => r.owner_id);

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id,full_name,phone,role,area,district_id,removed_at,age,is_admin,avatar_url,photo_ok")
      .order("created_at", { ascending: false })
      .limit(300);
    // Which roles each account holds, so adding a role moves a person into that list.
    const { data: roleRows } = await supabase.from("profile_roles").select("user_id,role");
    const roleMap: Record<string, string[]> = {};
    ((roleRows as { user_id: string; role: string }[]) ?? []).forEach((r) => {
      roleMap[r.user_id] = [...(roleMap[r.user_id] ?? []), r.role];
    });

    // Customers never make a profile, so a pure customer is not listed here. Anyone
    // who also holds another role is, whatever role they happen to be using.
    const all = ((profiles as Person[]) ?? [])
      .filter((p) => !systemIds.includes(p.id))
      .map((p) => ({ ...p, roles: roleMap[p.id]?.length ? roleMap[p.id] : [p.role] }))
      .filter((p) => (p.roles ?? []).some((r) => r !== "customer"));
    setPeople(all);
    const map: Record<string, string> = {};
    all.forEach((p) => {
      map[p.id] = p.full_name ?? "";
    });
    setOwners(map);

    // Stars come straight from the star rows, so a removed worker still shows theirs.
    // A giver can give one, two or three stars, so a person's count is the sum.
    const { data: starRows } = await supabase.from("worker_stars").select("worker_id,stars");
    const smap: Record<string, number> = {};
    ((starRows as { worker_id: string; stars: number }[]) ?? []).forEach((r) => {
      smap[r.worker_id] = (smap[r.worker_id] ?? 0) + (r.stars ?? 1);
    });
    const { data: inchRows } = await supabase.from("incharge_stars").select("incharge_id,stars");
    ((inchRows as { incharge_id: string; stars: number }[]) ?? []).forEach((r) => {
      smap[r.incharge_id] = (smap[r.incharge_id] ?? 0) + (r.stars ?? 1);
    });
    setStars(smap);

    const me = (await supabase.auth.getUser()).data.user?.id ?? "";
    const { data: given } = await supabase.from("incharge_stars").select("incharge_id,stars").eq("given_by", me);
    const gmap: Record<string, number> = {};
    ((given as { incharge_id: string; stars: number }[]) ?? []).forEach((r) => {
      gmap[r.incharge_id] = r.stars ?? 1;
    });
    setMyStars(gmap);

    const { data: wgiven } = await supabase.from("worker_stars").select("worker_id,stars").eq("given_by", me);
    const wgmap: Record<string, number> = {};
    ((wgiven as { worker_id: string; stars: number }[]) ?? []).forEach((r) => {
      wgmap[r.worker_id] = r.stars ?? 1;
    });
    setMyWorkerStars(wgmap);

    const { data: promo } = await supabase
      .from("promotions")
      .select("id,worker_id,requested_by,note,status,created_at")
      .eq("status", "pending")
      .order("created_at");
    const plist = (promo as Promotion[]) ?? [];
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const { count: pointCount } = await supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("status", "open")
      .gte("work_date", today);
    setOpenPoints(pointCount ?? 0);

    // Conversations between a customer and a contractor, so the owner can read the dealings.
    const { data: msgs } = await supabase
      .from("messages")
      .select("id,from_id,to_id,body,created_at")
      .order("created_at", { ascending: false })
      .limit(400);
    const roles: Record<string, string> = {};
    const names: Record<string, string> = {};
    ((profiles as Person[]) ?? []).forEach((p) => {
      roles[p.id] = p.role;
      names[p.id] = p.full_name ?? "";
    });
    const seen = new Set<string>();
    const found: { key: string; a: string; b: string; aName: string; bName: string; last: string; at: string }[] = [];
    ((msgs as { from_id: string; to_id: string; body: string; created_at: string }[]) ?? []).forEach((m) => {
      const pair = [m.from_id, m.to_id].sort();
      const key = pair.join("|");
      if (seen.has(key)) return;
      const ra = roles[pair[0]];
      const rb = roles[pair[1]];
      const isDeal = (ra === "customer" && rb === "owner") || (ra === "owner" && rb === "customer");
      if (!isDeal) return;
      seen.add(key);
      found.push({
        key,
        a: pair[0],
        b: pair[1],
        aName: names[pair[0]] || "Customer",
        bName: names[pair[1]] || "Agent",
        last: m.body,
        at: m.created_at,
      });
    });
    setDeals(found);

    setPromotions(
      plist.map((p) => ({
        ...p,
        worker_name: map[p.worker_id] ?? "Worker",
        by_name: map[p.requested_by] ?? "Incharge",
      }))
    );
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const review = async (b: Business, status: "approved" | "rejected") => {
    setBusy(b.id);
    setErr("");
    setSaved("");
    const { error } = await supabase
      .from("businesses")
      .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: (await supabase.auth.getUser()).data.user?.id ?? null })
      .eq("id", b.id);
    setBusy("");
    if (error) return setErr(error.message);
    setSaved(status === "approved" ? b.name + " is accepted. They can get inside now and show in customer search." : b.name + " is rejected and stays out of the site.");
    void load();
  };

  const removePerson = async (p: Person, remove: boolean) => {
    setBusy(p.id);
    setErr("");
    setSaved("");
    const { error } = await supabase.rpc(remove ? "admin_remove_user" : "admin_restore_user", { p_user: p.id });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved((p.full_name || "Account") + (remove ? " removed from the site." : " restored."));
    void load();
  };

  const verifyPhoto = async (w: Person, ok: boolean) => {
    setBusy(w.id);
    setErr("");
    setSaved("");
    const { error } = await supabase.rpc("admin_set_photo_ok", { p_user: w.id, p_ok: ok });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved((w.full_name || "Worker") + (ok ? " photo accepted." : " photo marked as not a person."));
    void load();
  };

  const holdsRole = (p: Person, role: string) => (p.roles ?? [p.role]).includes(role);

  // The owner gives one, two or three stars to a person, and takes them back again.
  // An incharge's stars live on incharge_stars, a worker's on worker_stars.
  const setStarsFor = async (p: Person, n: number) => {
    setBusy(p.id);
    setErr("");
    setSaved("");
    const me = (await supabase.auth.getUser()).data.user?.id ?? "";
    const asIncharge = holdsRole(p, "incharge");
    const { error } = asIncharge
      ? n === 0
        ? await supabase.from("incharge_stars").delete().eq("incharge_id", p.id).eq("given_by", me)
        : await supabase
            .from("incharge_stars")
            .upsert({ incharge_id: p.id, given_by: me, stars: n }, { onConflict: "incharge_id,given_by" })
      : n === 0
      ? await supabase.from("worker_stars").delete().eq("worker_id", p.id).eq("given_by", me)
      : await supabase
          .from("worker_stars")
          .upsert({ worker_id: p.id, given_by: me, stars: n }, { onConflict: "worker_id,given_by" });
    setBusy("");
    if (error) return setErr(error.message);
    // Show the new count straight away; the reload catches up in the background.
    const mine = asIncharge ? myStars[p.id] ?? 0 : myWorkerStars[p.id] ?? 0;
    setStars((prev) => ({ ...prev, [p.id]: Math.max(0, (prev[p.id] ?? 0) - mine + n) }));
    if (asIncharge) setMyStars((prev) => ({ ...prev, [p.id]: n }));
    else setMyWorkerStars((prev) => ({ ...prev, [p.id]: n }));
    const who = p.full_name || "this person";
    setSaved(n === 0 ? "Stars removed from " + who + "." : n + (n === 1 ? " star given to " : " stars given to ") + who + ".");
    void load();
  };

  // One tap on a worker's own card turns them into an incharge, and the role row
  // goes in with it so they turn up in the Incharges list straight away.
  const makeInchargeFor = async (p: Person) => {
    setBusy(p.id);
    setErr("");
    setSaved("");
    const { error } = await supabase.rpc("admin_set_role", { p_user: p.id, p_role: "incharge", p_district: null });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved((p.full_name || "That worker") + " is an incharge now.");
    setOpen(null);
    void load();
  };

  const makeIncharge = async () => {
    setErr("");
    setSaved("");
    if (!pick) return setErr("Pick a person first");
    setBusy("pick");
    const { error } = await supabase.rpc("admin_set_role", {
      p_user: pick,
      p_role: "incharge",
      p_district: pickDistrict ? Number(pickDistrict) : null,
    });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved("That account is an incharge now.");
    setPick("");
    void load();
  };

  const reviewPromotion = async (p: Promotion, approve: boolean) => {
    setBusy(p.id);
    setErr("");
    setSaved("");
    const { error } = await supabase.rpc("admin_review_promotion", { p_id: p.id, p_approve: approve });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved(approve ? (p.worker_name || "Worker") + " is an incharge now." : "Promotion rejected. They stay a worker.");
    void load();
  };

  // Promotion only ever picks people already on the platform: existing workers,
  // most stars first, so the best ones sit at the top of the list.
  const candidates = people
    .filter((p) => holdsRole(p, "worker") && !holdsRole(p, "incharge") && !p.removed_at)
    .slice()
    .sort((a, b) => (stars[b.id] ?? 0) - (stars[a.id] ?? 0) || (a.full_name || "").localeCompare(b.full_name || ""));

  const needle = q.trim().toLowerCase();
  const hit = (...parts: (string | number | null | undefined)[]) =>
    !needle || parts.filter(Boolean).join(" ").toLowerCase().includes(needle);

  const bizOf = (ownerId: string) =>
    reviewed.find((b) => b.owner_id === ownerId) ?? pending.find((b) => b.owner_id === ownerId);

  const byRole = (role: Person["role"]) => people.filter((p) => (p.roles ?? [p.role]).includes(role));

  const contractors = byRole("owner");
  const incharges = byRole("incharge");
  const workers = byRole("worker");

  const districtPick = (key: string) => roleDistrict[key] ?? "";

  const list = (role: Person["role"], key: string) => {
    const want = districtPick(key);
    return byRole(role).filter(
      (p) =>
        (!want || String(p.district_id ?? "") === want) &&
        hit(p.full_name, p.area, districtName(p.district_id), p.phone, role === "owner" ? bizOf(p.id)?.name : "")
    );
  };

  // The search box looks across every role, not only the open tab.
  const globalHits = people.filter((p) =>
    hit(p.full_name, p.area, districtName(p.district_id), p.phone, ROLE_LABEL[p.role])
  );

  const shownPending = pending.filter((b) => hit(b.name, b.area, districtName(b.district_id), owners[b.owner_id], b.phone));
  const shownPromotions = promotions.filter((p) => hit(p.worker_name, p.by_name, p.note));

  const menu: { id: Section; label: string; count: number }[] = [
    { id: "contractors", label: "Agents", count: contractors.length },
    { id: "incharge", label: "Incharge", count: incharges.length },
    { id: "workers", label: "Workers", count: workers.length },
  ];

  const nothing = (msg: string) => (
    <p className="sub" style={{ margin: 0 }}>
      {needle ? "No match for “" + q.trim() + "” here." : msg}
    </p>
  );

  const roleOf = (s: Section): Person["role"] | null =>
    s === "contractors" ? "owner" : s === "incharge" ? "incharge" : s === "workers" ? "worker" : null;

  const personRow = (p: Person) => {
    const biz = p.role === "owner" ? bizOf(p.id) : undefined;
    const where = [p.area, districtName(p.district_id)].filter(Boolean).join(" · ");
    return (
      <button key={p.id} className="person-row" onClick={() => setOpen(p)} aria-label={"Open " + (p.full_name || ROLE_LABEL[p.role])}>
        {p.avatar_url ? (
          <img className="avatar" src={p.avatar_url} alt="" />
        ) : (
          <div className="avatar empty-avatar">{initials(p.full_name)}</div>
        )}
        <div className="person-main">
          <b>{p.full_name || ROLE_LABEL[p.role]}</b>
          <div className="meta">{where || "No area yet"}</div>
          <div>
            {p.role === "owner" && (
              <span className="tag" style={biz?.status === "approved" ? { color: "var(--ok)" } : { color: "#fca5a5" }}>
                {biz ? biz.status : "no listing"}
              </span>
            )}
            {(p.role === "worker" || p.role === "incharge") && <span className="stars">{starText(stars[p.id] ?? 0)}</span>}
            {p.removed_at && <span className="tag" style={{ color: "#fca5a5" }}>Removed</span>}
          </div>
        </div>
        <span className="chev" aria-hidden="true">›</span>
      </button>
    );
  };

  return (
    <div>
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}

      {pending.length > 0 && (
        <div className="card" style={{ borderColor: "var(--brand)" }}>
          <h2 style={{ marginBottom: 2 }}>{pending.length} contractor request{pending.length > 1 ? "s" : ""} waiting</h2>
          <></>
          <button className="small" onClick={() => setSection("requests")}>Review requests</button>
        </div>
      )}
      {onOpenPoints && (
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>Service points · {openPoints}</h2>
          <button className="small ghost" onClick={onOpenPoints}>Open service points</button>
        </div>
      )}

      {onOpenWorkers && (
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>Workers</h2>
          <button className="small ghost" onClick={onOpenWorkers}>Open workers</button>
        </div>
      )}

      {platform && (
        <div className="card">
          <h2 style={{ marginBottom: 2 }}>Platform listing</h2>
          <p className="sub" style={{ marginBottom: 8 }}>
            {platform.name} · {platform.status} · {platform.active ? "showing to customers" : "paused"}
          </p>
          {onOpenPlatform && <button className="small ghost" onClick={onOpenPlatform}>Open and edit</button>}
        </div>
      )}

      <div className="card">
        <h2 style={{ marginBottom: 2 }}>Customer and contractor messages</h2>
        <p className="sub" style={{ marginBottom: 8 }}>
          {deals.length === 0 ? "No customer has messaged a contractor yet." : deals.length + (deals.length > 1 ? " conversations to read." : " conversation to read.")}
        </p>
        <button className="small ghost" onClick={() => { setSection("deals"); setDealOpen(null); }}>Read them</button>
      </div>

      {promotions.length > 0 && (
        <div className="card">
          <h2 style={{ marginBottom: 2 }}>{promotions.length} promotion{promotions.length > 1 ? "s" : ""} waiting</h2>
          <></>
          <button className="small ghost" onClick={() => setSection("promotions")}>Review promotions</button>
        </div>
      )}

      <div className="tabs wrap">
        {menu.map((m) => (
          <button key={m.id} className={section === m.id ? "" : "ghost"} onClick={() => setSection(m.id)} aria-pressed={section === m.id}>
            {m.label}
            <span className="count">{m.count}</span>
          </button>
        ))}
      </div>

      {(section === "requests" || section === "promotions") && (
        <div className="tabs wrap">

        </div>
      )}

      {section === "deals" && dealOpen && (
        <div className="card">

          <DealThread a={dealOpen.a} b={dealOpen.b} aName={dealOpen.aName} bName={dealOpen.bName} />
        </div>
      )}

      {section === "deals" && msgOpen && (
        <div className="card">

          <Thread profile={profile} other={msgOpen.id} otherName={msgOpen.name} onClose={() => setMsgOpen(null)} />
        </div>
      )}

      {section === "deals" && !msgOpen && !dealOpen && (
        <div className="card">
          <h2>Message anyone</h2>
          <></>
          <input type="search" value={msgQ} onChange={(e) => setMsgQ(e.target.value)} placeholder="Search a name" aria-label="Search people to message" />
          <select value={msgPick} onChange={(e) => setMsgPick(e.target.value)} aria-label="Choose a person">
            <option value="">Choose a person</option>
            {people
              .filter((p) => p.id !== profile.id)
              .filter((p) => !msgQ.trim() || (p.full_name || "").toLowerCase().includes(msgQ.trim().toLowerCase()))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {(p.full_name || "No name") + " · " + ROLE_LABEL[p.role]}
                </option>
              ))}
          </select>
          <button
            disabled={!msgPick}
            onClick={() => {
              const person = people.find((p) => p.id === msgPick);
              if (!person) return;
              setMsgOpen({ id: person.id, name: person.full_name || "Person" });
              setMsgPick("");
              setMsgQ("");
            }}
          >
            Open conversation
          </button>
        </div>
      )}

      {section === "deals" && !dealOpen && (
        <div className="card">
          <h2>Customer and contractor messages</h2>
          <></>
          {deals.length === 0 && <></>}
          {deals.map((d) => (
            <button key={d.key} className="person-row" onClick={() => setDealOpen(d)}>
              <div className="person-main">
                <b>{d.aName} · {d.bName}</b>
                <div className="meta">{d.last.slice(0, 70)}</div>
              </div>
              <span className="chev" aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      )}

      {section === "deals" && (
        <div className="tabs wrap">

        </div>
      )}

      {roleOf(section) && (
        <div className="row">
          <div>
            <label>District</label>
            <select
              value={districtPick(section)}
              onChange={(e) => setRoleDistrict((prev) => ({ ...prev, [section]: e.target.value }))}
              aria-label="Filter by district"
            >
              <option value="">All districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Name or area</label>
            <input
              type="search"
              placeholder="Search by name or place"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search people"
            />
          </div>
        </div>
      )}

      {roleOf(section) && needle && (
        <div className="card">
          <h2>Search results</h2>
          <></>
          {globalHits.length === 0 && <p className="sub" style={{ margin: 0 }}>No match for “{q.trim()}”.</p>}
          {globalHits.map((p) => (
            <button key={p.id} className="person-row" onClick={() => setOpen(p)} aria-label={"Open " + (p.full_name || ROLE_LABEL[p.role])}>
              {p.avatar_url ? (
                <img className="avatar" src={p.avatar_url} alt="" />
              ) : (
                <div className="avatar empty-avatar">{initials(p.full_name)}</div>
              )}
              <div className="person-main">
                <b>{p.full_name || ROLE_LABEL[p.role]}</b>
                <div className="meta">{[ROLE_LABEL[p.role], p.area, districtName(p.district_id)].filter(Boolean).join(" · ")}</div>
                {(p.role === "worker" || p.role === "incharge") && <div className="stars">{starText(stars[p.id] ?? 0)}</div>}
              </div>
              <span className="chev" aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      )}

      {roleOf(section) && !needle && (
        <div className="card">
          {loading && people.length === 0 && <></>}
          {!loading && list(roleOf(section) as Person["role"], section).length === 0 &&
            nothing(
              section === "contractors"
                ? "No contractor yet."
                : section === "incharge"
                ? "No incharge yet. Make one below."
                : "No workers yet."
            )}
          {section === "incharge" && (
            <div style={{ margin: "0 0 14px", paddingBottom: 12, borderBottom: "1px solid var(--line)" }}>
              <label>Make a worker an incharge</label>
              <></>
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Choose a person">
                <option value="">Choose a person</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {(p.full_name || "No name") +
                      " · " +
                      starText(stars[p.id] ?? 0) +
                      (p.area ? " · " + p.area : "") +
                      (districtName(p.district_id) ? ", " + districtName(p.district_id) : "")}
                  </option>
                ))}
              </select>
              <label>Their district</label>
              <select value={pickDistrict} onChange={(e) => setPickDistrict(e.target.value)} aria-label="Their district">
                <option value="">Keep their own district</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <button disabled={!pick || busy === "pick"} onClick={() => void makeIncharge()}>{busy === "pick" ? "Saving…" : "Make incharge"}</button>
            </div>
          )}
          {list(roleOf(section) as Person["role"], section).map(personRow)}
        </div>
      )}

      {section === "requests" && (
        <div className="card">
          <h2>Agent requests</h2>
          <></>
          {loading && pending.length === 0 && <></>}
          {!loading && shownPending.length === 0 && nothing("Nothing is waiting right now.")}
          {shownPending.map((b) => (
            <div key={b.id} style={{ padding: "12px 0", borderTop: "1px solid var(--line)" }}>
              <b style={{ fontSize: 16 }}>{b.name}</b>
              <div className="meta">{[b.area, districtName(b.district_id)].filter(Boolean).join(", ")}</div>
              {b.phone && <div className="meta">Phone {b.phone}</div>}
              {owners[b.owner_id] && <div className="meta">Owner {owners[b.owner_id]}</div>}
              {b.description && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{b.description}</p>}
              {b.proof_note && <p className="sub" style={{ margin: "4px 0 0" }}>{b.proof_note}</p>}
              {b.photos && b.photos.length > 0 && (
                <div className="gallery">
                  {b.photos.map((p) => (
                    <img key={p} src={p} alt="" />
                  ))}
                </div>
              )}
              <div className="row-actions" style={{ marginTop: 10, justifyContent: "flex-start" }}>
                <button className="small" disabled={busy === b.id} onClick={() => void review(b, "approved")}>Accept</button>
                <button
                  className="ghost small"
                  style={{ color: "#fca5a5" }}
                  disabled={busy === b.id}
                  onClick={() => void review(b, "rejected")}
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {section === "promotions" && (
        <div className="card">
          <h2>Worker promotions</h2>
          <></>
          {!loading && shownPromotions.length === 0 && nothing("No promotion is waiting.")}
          {shownPromotions.map((p) => (
            <div key={p.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
              <b>{p.worker_name}</b>
              <div className="meta">Recommended by {p.by_name}</div>
              {p.note && <p className="sub" style={{ margin: "4px 0 0" }}>{p.note}</p>}
              <div className="row-actions" style={{ marginTop: 8, justifyContent: "flex-start" }}>
                <button className="small" disabled={busy === p.id} onClick={() => void reviewPromotion(p, true)}>Make incharge</button>
                <button className="ghost small" style={{ color: "#fca5a5" }} disabled={busy === p.id} onClick={() => void reviewPromotion(p, false)}>
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="sheet" onClick={() => setOpen(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              {open.avatar_url ? (
                <img className="avatar big" src={open.avatar_url} alt="" />
              ) : (
                <div className="avatar big empty-avatar">{initials(open.full_name)}</div>
              )}
              <div style={{ minWidth: 0 }}>
                <h2 style={{ margin: 0 }}>{open.full_name || ROLE_LABEL[open.role]}</h2>
                <div className="meta">{ROLE_LABEL[open.role]}</div>
              </div>
              <button className="ghost small sheet-x" onClick={() => setOpen(null)} aria-label="Close">Close</button>
            </div>

            <div style={{ marginTop: 12 }}>
              <div className="meta">{[open.area, districtName(open.district_id)].filter(Boolean).join(" · ") || "No area yet"}</div>
              {open.phone && <div className="meta">Phone {open.phone}</div>}
              {open.role === "worker" && open.age && <div className="meta">{open.age} yrs</div>}
              {(open.role === "worker" || open.role === "incharge") && <div className="stars">{starText(stars[open.id] ?? 0)}</div>}
              {open.role === "owner" && (
                <div className="meta">
                  {bizOf(open.id) ? bizOf(open.id)?.name + " · " + (bizOf(open.id)?.status ?? "") : "No listing yet"}
                </div>
              )}
              {open.avatar_url && !open.photo_ok && <span className="tag" style={{ color: "#fbbf24" }}>Photo not checked</span>}
              {!open.avatar_url && <span className="tag" style={{ color: "#fca5a5" }}>No photo</span>}
              {open.removed_at && <span className="tag" style={{ color: "#fca5a5" }}>Removed</span>}
            </div>

            <div className="row-actions" style={{ marginTop: 14, justifyContent: "flex-start" }}>
              {(holdsRole(open, "worker") || holdsRole(open, "incharge")) && (
                <div className="row-actions" style={{ marginTop: 0, justifyContent: "flex-start" }}>
                  {[1, 2, 3].map((n) => {
                    const mine = holdsRole(open, "incharge") ? myStars[open.id] ?? 0 : myWorkerStars[open.id] ?? 0;
                    return (
                      <button
                        key={n}
                        className={mine === n ? "small" : "ghost small"}
                        disabled={busy === open.id}
                        onClick={() => void setStarsFor(open, n)}
                        aria-label={"Give " + n + (n === 1 ? " star" : " stars")}
                      >
                        {"★".repeat(n)}
                      </button>
                    );
                  })}
                  {(stars[open.id] ?? 0) > 0 && (
                    <button
                      className="ghost small"
                      style={{ color: "#fca5a5" }}
                      disabled={busy === open.id}
                      onClick={() => void setStarsFor(open, 0)}
                    >
                      Remove stars
                    </button>
                  )}
                </div>
              )}
              {holdsRole(open, "worker") && !holdsRole(open, "incharge") && (
                <button className="small" disabled={busy === open.id} onClick={() => void makeInchargeFor(open)}>Make incharge</button>
              )}
              {open.role === "worker" && open.avatar_url && !open.photo_ok && (
                <button className="ghost small" disabled={busy === open.id} onClick={() => void verifyPhoto(open, true)}>
                  Photo is a person
                </button>
              )}
              <button className="ghost small" disabled={busy === open.id} onClick={() => void removePerson(open, !open.removed_at)}>
                {open.removed_at ? "Restore" : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
