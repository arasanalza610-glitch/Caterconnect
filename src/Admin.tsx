import { useEffect, useState } from "react";
import { useBackHandler } from "./back";
import { supabase } from "./supabase";
import { AdminBilling } from "./Billing";
import { ROLE_LABEL, initials, starText } from "./types";
import type { Business, District, Profile, Promotion } from "./types";

type Person = Pick<
  Profile,
  "id" | "full_name" | "phone" | "role" | "area" | "district_id" | "removed_at" | "age" | "avatar_url" | "photo_ok"
> & {
  stars?: number;
  is_admin?: boolean;
  // Every role the account holds, not only the one it is using now.
  roles?: string[];
  created_at?: string;
};

// The admin page is one list of people, with the actions on each person's own card.
// Contractor requests and promotions only show up when one is waiting.
export function AdminScreen({ districts }: { districts: District[] }) {
  const [pending, setPending] = useState<Business[]>([]);
  const [reviewed, setReviewed] = useState<Business[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [people, setPeople] = useState<Person[]>([]);
  // One list, cut by the role on top: every role gets its own count.
  const [roleTab, setRoleTab] = useState<"all" | "owner" | "incharge" | "worker" | "customer">("all");
  const [stars, setStars] = useState<Record<string, number>>({});
  // How many stars the owner has given each person right now, so the star control
  // shows his own pick and he can take them back again.
  const [myStars, setMyStars] = useState<Record<string, number>>({});
  const [myWorkerStars, setMyWorkerStars] = useState<Record<string, number>>({});
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [q, setQ] = useState("");
  const [district, setDistrict] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<Person | null>(null);
  const [showRequests, setShowRequests] = useState(false);
  // The panel is read one page at a time, so nothing has to be scrolled past.
  const [adminTab, setAdminTab] = useState<"people" | "subs" | "payments" | "requests">("people");
  const [payWaiting, setPayWaiting] = useState(0);
  const [subsCount, setSubsCount] = useState(0);
  // The badges have to be right on the first look, before any tab is opened.
  useEffect(() => {
    void supabase
      .rpc("payments_list")
      .then(({ data }) => setPayWaiting(((data as { status: string }[]) ?? []).filter((p) => p.status === "pending").length));
    void supabase.rpc("billing_overview").then(({ data }) => setSubsCount(((data as unknown[]) ?? []).length));
  }, []);
  // A paying person who forgets their password has no way back in by email, so the
  // owner can set one here and tell them.
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pwNote, setPwNote] = useState("");
  // A proper reset link for someone who forgot their password: the owner shares it.
  const [resetLink, setResetLink] = useState("");
  const [showPromotions, setShowPromotions] = useState(false);

  const backTo = showRequests || showPromotions ? "Back to people" : "Back";
  useBackHandler(
    open ? "Back to people" : backTo,
    open
      ? () => setOpen(null)
      : showRequests
      ? () => setShowRequests(false)
      : showPromotions
      ? () => setShowPromotions(false)
      : null
  );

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

    // The site's own listing sits on a system account; keep it out of the people list.
    const { data: plat } = await supabase.from("businesses").select("owner_id").eq("is_platform", true).limit(5);
    const systemIds = ((plat as { owner_id: string }[]) ?? []).map((r) => r.owner_id);

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id,full_name,phone,role,area,district_id,removed_at,age,is_admin,avatar_url,photo_ok,created_at")
      .order("created_at", { ascending: false })
      .limit(300);
    // Which roles each account holds, so a person shows up under every role they have.
    const { data: roleRows } = await supabase.from("profile_roles").select("user_id,role");
    const roleMap: Record<string, string[]> = {};
    ((roleRows as { user_id: string; role: string }[]) ?? []).forEach((r) => {
      roleMap[r.user_id] = [...(roleMap[r.user_id] ?? []), r.role];
    });

    // Everyone who signed up is here, customers included: a customer is a person
    // too, and the owner wants to see how many there are.
    const all = ((profiles as Person[]) ?? [])
      .filter((p) => !systemIds.includes(p.id))
      .map((p) => ({ ...p, roles: roleMap[p.id]?.length ? roleMap[p.id] : [p.role] }));
    setPeople(all);
    const map: Record<string, string> = {};
    all.forEach((p) => {
      map[p.id] = p.full_name ?? "";
    });
    setOwners(map);

    // Stars come straight from the star rows. A giver can give one, two or three,
    // so a person's count is the sum.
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
    // A promotion only means something while the person is not an incharge yet,
    // and nobody can recommend themselves.
    const inchargeIds = new Set(all.filter((p) => (p.roles ?? [p.role]).includes("incharge")).map((p) => p.id));
    const plist = ((promo as Promotion[]) ?? []).filter(
      (p) => p.requested_by !== p.worker_id && !inchargeIds.has(p.worker_id)
    );
    setPromotions(
      plist.map((p) => ({
        ...p,
        worker_name: map[p.worker_id] ?? "Worker",
        by_name: map[p.requested_by] ?? "Incharge",
      }))
    );
    if (plist.length === 0) setShowPromotions(false);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const review = async (b: Business, status: "approved" | "rejected") => {
    setBusy(b.id);
    setErr("");
    const { error } = await supabase
      .from("businesses")
      .update({
        status,
        reviewed_at: new Date().toISOString(),
        reviewed_by: (await supabase.auth.getUser()).data.user?.id ?? null,
      })
      .eq("id", b.id);
    setBusy("");
    if (error) return setErr(error.message);
    void load();
  };

  const reviewPromotion = async (p: Promotion, approve: boolean) => {
    setBusy(p.id);
    setErr("");
    const { error } = await supabase.rpc("admin_review_promotion", { p_id: p.id, p_approve: approve });
    setBusy("");
    if (error) return setErr(error.message);
    void load();
  };

  const removePerson = async (p: Person, remove: boolean) => {
    setBusy(p.id);
    setErr("");
    const { error } = await supabase.rpc(remove ? "admin_remove_user" : "admin_restore_user", { p_user: p.id });
    setBusy("");
    if (error) return setErr(error.message);
    setOpen(null);
    void load();
  };

  const verifyPhoto = async (w: Person, ok: boolean) => {
    setBusy(w.id);
    setErr("");
    const { error } = await supabase.rpc("admin_set_photo_ok", { p_user: w.id, p_ok: ok });
    setBusy("");
    if (error) return setErr(error.message);
    void load();
  };

  const holdsRole = (p: Person, role: string) => (p.roles ?? [p.role]).includes(role);

  // The owner gives one, two or three stars to a person, and takes them back again.
  // An incharge's stars live on incharge_stars, a worker's on worker_stars.
  const setStarsFor = async (p: Person, n: number) => {
    setBusy(p.id);
    setErr("");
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
    void load();
  };

  // One tap on a worker's own card turns them into an incharge, and the role row
  // goes in with it so they turn up in the Incharges list straight away.
  const makeInchargeFor = async (p: Person) => {
    setBusy(p.id);
    setErr("");
    const { error } = await supabase.rpc("admin_set_role", { p_user: p.id, p_role: "incharge", p_district: null });
    setBusy("");
    if (error) return setErr(error.message);
    setOpen(null);
    void load();
  };

  const needle = q.trim().toLowerCase();
  const hit = (...parts: (string | number | null | undefined)[]) =>
    !needle || parts.filter(Boolean).join(" ").toLowerCase().includes(needle);

  const bizOf = (ownerId: string) => reviewed.find((b) => b.owner_id === ownerId) ?? pending.find((b) => b.owner_id === ownerId);

  // The district and the search cut the whole list first, so the counts on the
  // role tabs are the counts of what is left.
  const base = people
    .filter((p) => !district || String(p.district_id) === district)
    .filter((p) =>
      hit(
        p.full_name,
        p.area,
        districtName(p.district_id),
        p.phone,
        (p.roles ?? [p.role]).map((r) => ROLE_LABEL[r as Person["role"]]).join(" ")
      )
    );
  const countOf = (r: "owner" | "incharge" | "worker" | "customer") =>
    base.filter((p) => (p.roles ?? [p.role]).includes(r)).length;
  const shown = base
    .filter((p) => roleTab === "all" || (p.roles ?? [p.role]).includes(roleTab))
    .slice()
    .sort((a, b) => (a.full_name || "").localeCompare(b.full_name || ""));

  const shownPending = pending.filter((b) => hit(b.name, b.area, districtName(b.district_id), owners[b.owner_id], b.phone));
  const shownPromotions = promotions.filter((p) => hit(p.worker_name, p.by_name, p.note));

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
          <div className="meta">{(p.roles ?? [p.role]).map((r) => ROLE_LABEL[r as Person["role"]]).join(" · ")}</div>
          <div className="meta">{where || "No area yet"}</div>
          {p.phone && <div className="meta">{p.phone}</div>}
          {p.created_at && (
            <div className="meta">
              Joined{" "}
              {new Date(p.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
            </div>
          )}
          <div>
            {biz && (
              <span className="tag" style={biz.status === "approved" ? { color: "var(--ok)" } : { color: "#fca5a5" }}>
                {biz.status}
              </span>
            )}
            {(holdsRole(p, "worker") || holdsRole(p, "incharge")) && <span className="stars">{starText(stars[p.id] ?? 0)}</span>}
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

      {!open && (
        <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {([
            ["people", "People", base.length],
            ["subs", "Subscriptions", subsCount],
            ["payments", "Payments", payWaiting],
            ["requests", "Requests", pending.length + promotions.length],
          ] as const).map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              className={adminTab === id ? "chip on" : "chip"}
              style={{ margin: 0, padding: "6px 9px", fontSize: 12, whiteSpace: "nowrap" }}
              aria-pressed={adminTab === id}
              onClick={() => {
                setAdminTab(id);
                setShowRequests(false);
                setShowPromotions(false);
              }}
            >
              {label}
              {n > 0 ? " · " + n : ""}
            </button>
          ))}
        </div>
      )}

      {!open && adminTab === "subs" && (
        <AdminBilling part="subs" onCount={(c) => { setPayWaiting(c.pending); setSubsCount(c.subs); }} />
      )}
      {!open && adminTab === "payments" && (
        <AdminBilling part="payments" onCount={(c) => { setPayWaiting(c.pending); setSubsCount(c.subs); }} />
      )}

      {!open && adminTab === "requests" && (<>

      {pending.length > 0 && !showRequests && (
        <div className="card" style={{ borderColor: "var(--brand)" }}>
          <h2 style={{ marginBottom: 8 }}>
            {pending.length} contractor request{pending.length > 1 ? "s" : ""} waiting
          </h2>
          <button className="small" onClick={() => setShowRequests(true)}>Review requests</button>
        </div>
      )}

      {showRequests && (
        <div className="card">
          <h2>Agent requests</h2>
          {!loading && shownPending.length === 0 && <p className="sub" style={{ margin: 0 }}>Nothing is waiting right now.</p>}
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

      {promotions.length > 0 && !showPromotions && (
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>
            {promotions.length} promotion{promotions.length > 1 ? "s" : ""} waiting
          </h2>
          <button className="small ghost" onClick={() => setShowPromotions(true)}>Review promotions</button>
        </div>
      )}

      {showPromotions && promotions.length > 0 && (
        <div className="card">
          <h2>Worker promotions</h2>
          {!loading && shownPromotions.length === 0 && <p className="sub" style={{ margin: 0 }}>No promotion is waiting.</p>}
          {shownPromotions.map((p) => (
            <div key={p.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
              <b>{p.worker_name}</b>
              <div className="meta">Recommended by {p.by_name}</div>
              {p.note && !/^recommended by/i.test(p.note.trim()) && (
                <p className="sub" style={{ margin: "4px 0 0" }}>{p.note}</p>
              )}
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

      </>)}

      {!open && adminTab === "people" && (<>
      <div className="row">
        <div>
          <label>District</label>
          <select value={district} onChange={(e) => setDistrict(e.target.value)} aria-label="Filter by district">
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

      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        {([
          ["all", "All", base.length],
          ["owner", "Agents", countOf("owner")],
          ["incharge", "Incharge", countOf("incharge")],
          ["worker", "Workers", countOf("worker")],
          ["customer", "Customers", countOf("customer")],
        ] as const).map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            className={roleTab === id ? "chip on" : "chip"}
            style={{ margin: 0, padding: "6px 9px", fontSize: 12, whiteSpace: "nowrap" }}
            aria-pressed={roleTab === id}
            onClick={() => setRoleTab(id)}
          >
            {label} · {n}
          </button>
        ))}
      </div>

      <div className="card">
        {!loading && shown.length === 0 && (
          <p className="sub" style={{ margin: 0 }}>{needle ? "No match for “" + q.trim() + "”." : "No one here yet."}</p>
        )}
        {shown.map(personRow)}
      </div>
      </>)}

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
                <div className="meta">{(open.roles ?? [open.role]).map((r) => ROLE_LABEL[r as Person["role"]]).join(" · ")}</div>
              </div>
              <button className="ghost small sheet-x" onClick={() => setOpen(null)} aria-label="Close">Close</button>
            </div>

            <div style={{ marginTop: 12 }}>
              <div className="meta">{[open.area, districtName(open.district_id)].filter(Boolean).join(" · ") || "No area yet"}</div>
              {open.phone && <div className="meta">Phone {open.phone}</div>}
              {holdsRole(open, "worker") && open.age && <div className="meta">{open.age} yrs</div>}
              {(holdsRole(open, "worker") || holdsRole(open, "incharge")) && (
                <div className="stars">{starText(stars[open.id] ?? 0)}</div>
              )}
              {open.role === "owner" && (
                <div className="meta">
                  {bizOf(open.id) ? bizOf(open.id)?.name + " · " + (bizOf(open.id)?.status ?? "") : "No listing yet"}
                </div>
              )}
              {open.avatar_url && !open.photo_ok && (
                <span className="tag" style={{ color: "#fbbf24" }}>Photo is not a clear face</span>
              )}
              {!open.avatar_url && <span className="tag" style={{ color: "#fca5a5" }}>No photo</span>}
              {open.removed_at && <span className="tag" style={{ color: "#fca5a5" }}>Removed</span>}
            </div>

            <div style={{ marginTop: 12 }}>
              {pwOpen ? (
                <div>
                  <label>New password for this person</label>
                  <input
                    value={pw}
                    onChange={(e) => setPw(e.target.value)}
                    placeholder="At least 8 letters"
                    aria-label="New password"
                  />
                  <div className="row">
                    <button className="ghost" onClick={() => setPwOpen(false)}>Cancel</button>
                    <button
                      disabled={busy === open.id || pw.trim().length < 8}
                      onClick={() => {
                        const who = open;
                        setBusy(who.id);
                        setPwNote("");
                        void supabase
                          .rpc("admin_set_password", { p_user: who.id, p_password: pw.trim() })
                          .then(({ data, error }) => {
                            setBusy("");
                            if (error) return setPwNote(error.message);
                            if (data === "ok") {
                              setPw("");
                              setPwOpen(false);
                              setPwNote("Password changed. Tell " + (who.full_name || "them") + " the new one.");
                            } else if (data === "too_short") setPwNote("Use at least 8 letters.");
                            else if (data === "not_admin") setPwNote("Only the owner can do this.");
                            else setPwNote("Could not change it.");
                          });
                      }}
                    >
                      {busy === open.id ? "Saving…" : "Set password"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="ghost small"
                  onClick={() => {
                    setPwOpen(true);
                    setPw("");
                    setPwNote("");
                  }}
                >
                  Set a temporary password
                </button>
              )}
              {pwNote && <p className="ok">{pwNote}</p>}
              <button
                className="ghost small"
                style={{ marginTop: 8 }}
                disabled={busy === "link-" + open.id}
                onClick={() => {
                  const who = open;
                  setBusy("link-" + who.id);
                  setPwNote("");
                  setResetLink("");
                  void supabase.rpc("owner_reset_start", { p_user: who.id }).then(async ({ data, error }) => {
                    if (error) {
                      setBusy("");
                      return setPwNote(error.message);
                    }
                    const rid = String(data ?? "");
                    if (!/^[0-9]+$/.test(rid)) {
                      setBusy("");
                      return setPwNote(rid === "no_email" ? "This person has no email on the account." : "Could not make a link.");
                    }
                    // The link comes back from the mail server a moment later.
                    for (let i = 0; i < 25; i++) {
                      await new Promise((r) => window.setTimeout(r, 1000));
                      const { data: got, error: e2 } = await supabase.rpc("owner_reset_result", { p_rid: Number(rid) });
                      if (e2) {
                        setBusy("");
                        return setPwNote(e2.message);
                      }
                      const link = String(got ?? "");
                      if (link === "pending") continue;
                      setBusy("");
                      if (link.startsWith("http")) {
                        setResetLink(link);
                        setPwNote("Send this link to " + (who.full_name || "them") + ". It opens the app and asks for a new password.");
                      } else {
                        setPwNote("Could not make a link: " + link);
                      }
                      return;
                    }
                    setBusy("");
                    setPwNote("The link did not come back. Try again.");
                  });
                }}
              >
                {busy === "link-" + open.id ? "Making the link…" : "Password reset link"}
              </button>
              {resetLink && (
                <div className="card" style={{ marginTop: 8, padding: 10, background: "#0f1728" }}>
                  <div className="meta">Reset link</div>
                  <div style={{ fontSize: 11, wordBreak: "break-all", marginTop: 4 }}>{resetLink}</div>
                  <button
                    className="ghost small"
                    style={{ marginTop: 8 }}
                    onClick={() => {
                      void navigator.clipboard.writeText(resetLink);
                      setPwNote("Link copied.");
                    }}
                  >
                    Copy the link
                  </button>
                </div>
              )}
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
              {holdsRole(open, "worker") && open.avatar_url && !open.photo_ok && (
                <button className="ghost small" disabled={busy === open.id} onClick={() => void verifyPhoto(open, true)}>
                  Photo is a clear face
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
