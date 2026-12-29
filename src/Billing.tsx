// Paying for a role.
//
// Only the roles the platform charges for are billed; the list and the prices live
// in app settings, so they can change without a code change. A role starts on a
// free trial from the day it was added. When the trial ends and nothing has been
// paid, that role is locked: its pages close, and the person is shown what to pay,
// the UPI ID, and a way to say "I've paid" — the owner marks it paid by hand, and a
// gateway can be dropped in later without changing any of this state.
import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { ROLE_LABEL } from "./types";
import type { Profile, Role } from "./types";

export type RoleAccess = {
  role: string;
  billed: boolean;
  locked: boolean;
  status: "free" | "trial" | "active" | "expired" | "admin" | "anonymous" | "checking" | "waiting";
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
  paid_until?: string | null;
  days_left?: number;
  price?: number;
  price2?: number;
  plans_on?: boolean;
  trial_months?: number;
  upi_id?: string;
  // Posting new work is the one thing an ended plan still stops; reading, taking and
  // managing work are not.
  can_create?: boolean;
  // Whether Call, Message and the customer's number are open right now.
  contact_ok?: boolean;
  orders_taken?: number;
};

const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";


// A payment proof is a screen: a handful of flat colours, whatever the app looks
// like. A photo of the world is a wash of colour, with hundreds of shades in it.
// This turns away the obvious wrong picture and leaves the judgement of a real
// payment screen to the owner.
async function looksLikeScreenshot(file: File): Promise<boolean> {
  try {
    if (!file.type.startsWith("image/")) return false;
    const bmp = await createImageBitmap(file);
    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext("2d");
    if (!ctx) return true;
    ctx.drawImage(bmp, 0, 0, 64, 64);
    const px = ctx.getImageData(0, 0, 64, 64).data;
    const shades = new Set<string>();
    let sat = 0;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      shades.add((r >> 4) + "," + (g >> 4) + "," + (b >> 4));
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      sat += mx === 0 ? 0 : (mx - mn) / mx;
      n++;
    }
    sat /= n;
    return !(shades.size > 120 && sat > 0.35);
  } catch {
    return true;
  }
}

// The state of a role in plain words: what a person wants to know before paying.
export function stateLine(access: RoleAccess) {
  const label = ROLE_LABEL[access.role as Role] ?? access.role;
  if (access.status === "admin") return "Team account · never locked";
  if (access.status === "active") return "Paid until " + day(access.paid_until);
  if (access.status === "trial") return "Free until " + day(access.trial_ends_at);
  if (access.status === "expired")
    return access.paid_until
      ? "Plan ended on " + day(access.paid_until) + " — Recharge"
      : "Free months ended on " + day(access.trial_ends_at) + " — Recharge";
  if (access.status === "waiting") return "Waiting for Help Center to confirm";
  if (access.status === "checking") return "Payment expired — pay again";
  if (!access.billed) return label + " is free";
  return label;
}

export function LockedRole({
  profile,
  access,
  onTalk,
  onPaid,
  manage,
  onBack,
}: {
  profile: Profile;
  access: RoleAccess;
  onTalk: () => void;
  // Sent to the owner: the role opens when the owner confirms it.
  onPaid?: () => void;
  // Opened by a tap on Create: the way back to the work list he was reading.
  onBack?: () => void;
  // Opened from Settings during the trial, the same card asks for money early
  // instead of saying the free months are over.
  manage?: boolean;
}) {
  const [months, setMonths] = useState(1);
  const [copied, setCopied] = useState(false);
  const label = ROLE_LABEL[access.role as Role] ?? access.role;
  // The price belongs to the role on screen, whatever else the account is.
  const price = access.price ?? 0;
  // The two-month rate is its own number: the owner types it in the admin panel.
  const price2 = access.price2 ?? price * 2;
  const amountFor = (m: number) => (m === 2 ? price2 : price * m);

  // What each role actually gets, in the words he uses.
  const benefits =
    access.role === "incharge"
      ? ["Incharge access full-a", "Work post pannalam, workers manage pannalam", "Customers direct-a contact pannalam"]
      : ["Agent access full-a", "Work post pannalam, incharges manage pannalam", "Customer posts ellam paakkalam"];

  const pay = (m: number) => {
    const pa = access.upi_id ?? "";
    if (!pa) return;
    const amount = amountFor(m);
    const tn = label + " " + m + " month" + (m === 1 ? "" : "s");
    window.location.href =
      "upi://pay?pa=" + encodeURIComponent(pa) + "&pn=" + encodeURIComponent("heartyhands") +
      "&am=" + amount + "&cu=INR&tn=" + encodeURIComponent(tn);
  };

  // Paying is the Recharge link, then "I've paid": the person sends the proof of
  // what they paid, and the role opens only when the owner confirms it — within
  // a day, or the request dies.
  const [ask, setAsk] = useState(false);
  const [proof, setProof] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);

  const claim = async () => {
    if (!proof) return;
    // A photo of a tree is not a payment. Anything that is clearly not a screen
    // is turned away here; whether a payment screen is genuine is the owner's call.
    if (!(await looksLikeScreenshot(proof))) {
      setMsg("That does not look like a payment screenshot. Attach the screenshot of your UPI payment.");
      return;
    }
    setSending(true);
    setMsg("");
    const path = profile.id + "/proof-" + Date.now() + ".jpg";
    const up = await supabase.storage.from("site").upload(path, proof, { contentType: proof.type || "image/jpeg" });
    let url = "";
    if (!up.error) {
      const { data: pub } = supabase.storage.from("site").getPublicUrl(path);
      url = pub.publicUrl;
    }
    const { data, error } = await supabase.rpc("claim_paid", {
      p_role: access.role,
      p_months: months,
      p_note: note.trim() || null,
      p_proof: url || null,
    });
    setSending(false);
    if (error) return setMsg(error.message);
    const res = data as { ok?: boolean; reason?: string } | null;
    if (!res?.ok) {
      if (res?.reason === "proof") return setMsg("Attach the screenshot of your payment.");
      if (res?.reason === "waiting") return setMsg("Help Center is already checking your last payment.");
      return setMsg("Could not send it. Try again.");
    }
    setAsk(false);
    setProof(null);
    onPaid?.();
  };

  // Waiting for the owner: the plans and the button step aside, and the screen
  // says the one thing that is true.
  if (access.status === "waiting") {
    return (
      <div className="card">
        {onBack && (
          <button className="ghost" style={{ marginBottom: 10 }} onClick={onBack}>
            Back
          </button>
        )}
        <h2 style={{ marginTop: 0 }}>{label} subscription</h2>
        <p className="sub" style={{ marginTop: 2 }}>Waiting for Help Center to confirm</p>
        <div className="card" style={{ background: "var(--card)", marginTop: 12, padding: 12 }}>
          <div style={{ fontWeight: 700 }}>Your payment is with Help Center</div>
          <div className="sub" style={{ marginTop: 4 }}>
            Help Center checks your screenshot and opens the {label} side. If it is not confirmed in 24 hours it is
            cancelled on its own and you can pay again.
          </div>
        </div>
        <button className="ghost" style={{ marginTop: 12 }} onClick={onTalk}>
          Help Center
        </button>
        {!manage && (
          <p className="sub" style={{ marginTop: 12, fontSize: 12 }}>
            Signed in as {profile.full_name || "you"}.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="card">
      {onBack && (
        <button className="ghost" style={{ marginBottom: 10 }} onClick={onBack}>
          Back
        </button>
      )}
      <h2 style={{ marginTop: 0 }}>{label} subscription</h2>
      <p className="sub" style={{ marginTop: 2 }}>
        {access.status === "checking"
          ? "Your payment was not confirmed in 24 hours, so it was cancelled. Nothing is open — recharge below."
          : manage || access.status === "expired"
          ? stateLine(access)
          : "Your free " +
            (access.trial_months ?? 2) +
            " months ended on " +
            day(access.trial_ends_at) +
            ". Pay to keep using the " +
            label +
            " side of heartyhands."}
      </p>

      {price > 0 && (
        <div style={{ marginTop: 12 }}>
          {[1, 2].map((m) => {
            const on = months === m;
            const amount = amountFor(m);
            return (
              <div
                key={m}
                className={"plancard" + (on ? " on" : "")}
                onClick={() => setMonths(m)}
                role="button"
                tabIndex={0}
                aria-pressed={on}
              >
                <div className="plancard-top">
                  <span className="planvalid">{m} month{m === 1 ? "" : "s"}</span>
                  {m === 2 && <span className="planbadge">Best value</span>}
                </div>
                <div className="planprice">₹{amount.toLocaleString("en-IN")}</div>
                <div className="planlines">
                  {benefits.map((b) => (
                    <div key={b}>· {b}</div>
                  ))}
                </div>
                <button
                  className="recharge"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMonths(m);
                    pay(m);
                  }}
                >
                  Recharge
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="card" style={{ background: "var(--card)", marginTop: 12, padding: 12 }}>
        <div style={{ fontWeight: 700 }}>Pay by UPI</div>
        <div style={{ marginTop: 4 }}>
          {access.upi_id ? (
            <button
              type="button"
              className="upibox"
              onClick={async () => {
                const text = access.upi_id ?? "";
                try {
                  await navigator.clipboard.writeText(text);
                  setCopied(true);
                } catch {
                  const box = document.createElement("textarea");
                  box.value = text;
                  box.setAttribute("readonly", "");
                  box.style.position = "fixed";
                  box.style.opacity = "0";
                  document.body.appendChild(box);
                  box.select();
                  let ok = false;
                  try {
                    ok = document.execCommand("copy");
                  } catch {
                    ok = false;
                  }
                  document.body.removeChild(box);
                  setCopied(ok);
                }
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              <b>{access.upi_id}</b>
              <span className="sub">{copied ? "Copied" : "Tap to copy"}</span>
            </button>
          ) : (
            <span className="sub">No UPI ID set yet.</span>
          )}
        </div>
        {price > 0 && (
          <div className="sub" style={{ marginTop: 6 }}>
            Recharge ₹{amountFor(months).toLocaleString("en-IN")} for {months} month{months === 1 ? "" : "s"}, then tap "I've paid" and attach the screenshot.
          </div>
        )}
      </div>

      {price > 0 && (
        <button
          style={{ marginTop: 12 }}
          disabled={sending}
          onClick={() => {
            setMsg("");
            setAsk(true);
          }}
        >
          I've paid
        </button>
      )}

      <button className="ghost" style={{ marginTop: 8 }} onClick={onTalk}>
        Help Center
      </button>

      {ask && (
        <div className="sheet" onClick={() => setAsk(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>I've paid</h3>
            <div className="sub">
              {label} · {months} month{months === 1 ? "" : "s"} · ₹{amountFor(months).toLocaleString("en-IN")}
            </div>
            <label style={{ marginTop: 12 }}>Payment screenshot</label>
            <label className="upload" style={{ display: "block" }}>
              <span>{proof ? "Change the screenshot" : "Attach payment screenshot"}</span>
              <input type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] ?? null)} />
            </label>
            {proof && <div className="sub" style={{ marginTop: 6 }}>{proof.name}</div>}
            <label style={{ marginTop: 12 }}>Note (optional)</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="UPI reference, or anything else" />
            {msg && <p className="err" style={{ marginTop: 10 }}>{msg}</p>}
            <div className="row" style={{ marginTop: 12 }}>
              <button
                className="ghost"
                onClick={() => {
                  setAsk(false);
                  setMsg("");
                }}
              >
                Cancel
              </button>
              <button disabled={!proof || sending} onClick={() => void claim()}>
                {sending ? "Sending…" : "Send"}
              </button>
            </div>
          </div>
        </div>
      )}
      {msg && !ask && <p className="err" style={{ marginTop: 10 }}>{msg}</p>}
      {!manage && (
        <p className="sub" style={{ marginTop: 12, fontSize: 12 }}>
          Signed in as {profile.full_name || "you"}.
        </p>
      )}
    </div>
  );
}

type Row = {
  user_id: string;
  full_name: string;
  phone: string;
  role: string;
  status: string;
  trial_ends_at: string | null;
  paid_until: string | null;
  days_left: number;
  price: number;
  pending_requests: number;
  district_id: number | null;
  district: string;
};

export function AdminBilling({
  part = "all",
  onCount,
}: {
  // The admin panel shows this one piece at a time: the plans and the subscription
  // list on one page, the payments on another.
  part?: "all" | "subs" | "payments";
  onCount?: (c: { pending: number; subs: number }) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [months, setMonths] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState("");
  const [settings, setSettings] = useState<Record<string, string>>({});
  // The list is long once there are people in every district, so it is cut down by
  // district and by name or phone. The counts on top follow the same cut.
  const [district, setDistrict] = useState<string>("all");
  const [find, setFind] = useState("");
  const [showSettings, setShowSettings] = useState(false);

  // Plans: one master switch, the owner's own rates, and a time to turn on by itself.
  type Plans = { on: boolean; at: string; owner1: number; owner2: number; incharge1: number; incharge2: number };
  const [plans, setPlans] = useState<Plans | null>(null);
  const [rates, setRates] = useState({ owner1: "", owner2: "", incharge1: "", incharge2: "" });
  const [when, setWhen] = useState("");
  const loadPlans = async () => {
    const { data, error } = await supabase.rpc("admin_plans");
    if (error) return setErr(error.message);
    const p = data as Plans;
    setPlans(p);
    setRates({
      owner1: String(p.owner1),
      owner2: String(p.owner2),
      incharge1: String(p.incharge1),
      incharge2: String(p.incharge2),
    });
    setWhen(p.at ? new Date(p.at).toISOString().slice(0, 16) : "");
  };

  const savePlans = async (on: boolean, at?: string | null) => {
    const n = (v: string, fallback: number) => {
      const x = Number(v);
      return Number.isFinite(x) && x > 0 ? Math.round(x) : fallback;
    };
    setBusy("plans");
    setErr("");
    const { data, error } = await supabase.rpc("admin_plans_set", {
      p_on: on,
      p_at: at === undefined ? null : at,
      p_owner1: n(rates.owner1, plans?.owner1 ?? 199),
      p_owner2: n(rates.owner2, plans?.owner2 ?? 398),
      p_incharge1: n(rates.incharge1, plans?.incharge1 ?? 99),
      p_incharge2: n(rates.incharge2, plans?.incharge2 ?? 198),
    });
    setBusy("");
    if (error) return setErr(error.message);
    setPlans(data as Plans);
    setSaved(on ? "Plans are ON." : "Plans are OFF. Every role is free.");
  };

  const load = async () => {
    const { data, error } = await supabase.rpc("billing_overview");
    if (error) return setErr(error.message);
    setRows((data as Row[]) ?? []);
  };

  useEffect(() => {
    void load();
    void loadPlans();
    void supabase.rpc("admin_settings").then(({ data }) => setSettings((data as Record<string, string>) ?? {}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveSetting = async (key: string, value: string) => {
    const { data, error } = await supabase.rpc("admin_set_setting", { p_key: key, p_value: value });
    if (error) return setErr(error.message);
    setErr("");
    setSettings((data as Record<string, string>) ?? settings);
    setSaved("Saved.");
    await load();
  };

  const markPaid = async (row: Row) => {
    const n = Number(months[row.user_id + row.role] ?? "1");
    if (!Number.isFinite(n) || n < 1 || n > 36) return setErr("Pick 1 to 36 months.");
    setErr("");
    setBusy(row.user_id + row.role);
    const { error } = await supabase.rpc("mark_role_paid", { p_user: row.user_id, p_role: row.role, p_months: n });
    setBusy("");
    if (error) return setErr(error.message);
    setSaved((row.full_name || "That person") + " · " + n + " month(s) marked paid.");
    await load();
  };

  // Every payment, newest first, with the total collected on top. Nothing here
  // waits for the owner: it is a record, not a queue.
  const [payments, setPayments] = useState<
    {
      id: string;
      full_name: string;
      phone: string;
      role: string;
      district: string;
      months: number;
      amount: number;
      status: string;
      proof_url: string;
      at: string;
      expires_at: string;
      note: string;
    }[]
  >([]);
  const [showPayments, setShowPayments] = useState(part === "payments");
  // A countdown needs a clock. It ticks while the payments are open.
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    if (!showPayments) return;
    const t = window.setInterval(() => setClock(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, [showPayments]);
  const loadPayments = async () => {
    await supabase.rpc("expire_stale_payments");
    const { data } = await supabase.rpc("payments_list");
    setPayments((data as typeof payments) ?? []);

  };

  const needle = find.trim().toLowerCase();
  const inCut = (name: string, phone: string, dist: string) => {
    if (district !== "all" && dist !== district) return false;
    if (!needle) return true;
    return (name || "").toLowerCase().includes(needle) || (phone || "").includes(needle);
  };
  const shownRows = rows.filter((r) => inCut(r.full_name, r.phone, r.district));
  const shownPayments = payments.filter((p) => inCut(p.full_name, p.phone, p.district));
  // Every district that has someone holding a paid role, in name order.
  const districts = Array.from(new Set(rows.map((r) => r.district).filter((d) => !!d))).sort((a, b) => a.localeCompare(b));
  // What the people in the cut are on, so a district can be read at a glance.
  const tally = { free: 0, trial: 0, paid: 0, waiting: 0, locked: 0 };
  shownRows.forEach((r) => {
    if (r.status === "free") tally.free++;
    else if (r.status === "trial") tally.trial++;
    else if (r.status === "active") tally.paid++;
    else if (r.status === "waiting") tally.waiting++;
    else if (r.status === "expired") tally.locked++;
  });
  const shownTotal = shownPayments
    .filter((p) => p.status === "confirmed")
    .reduce((sum, p) => sum + (p.amount ?? 0), 0);

  const countRef = useRef(onCount);
  countRef.current = onCount;
  useEffect(() => {
    countRef.current?.({ pending: payments.filter((p) => p.status === "pending").length, subs: rows.length });
  }, [payments, rows]);

  const statusLine = (r: Row) => {
    if (r.status === "active") return "Paid until " + day(r.paid_until);
    if (r.status === "trial") return "Trial · " + r.days_left + " day" + (r.days_left === 1 ? "" : "s") + " left";
    if (r.status === "admin") return "Team account · never locked";
    if (r.status === "expired") return "Locked since " + day(r.trial_ends_at);
    return r.status;
  };

  return (
    <div className="card">
      {part !== "payments" && (
        <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h2 style={{ marginTop: 0, fontSize: 15 }}>Plans</h2>
        <button
          type="button"
          className={plans?.on ? "small" : "ghost small"}
          style={{ width: "auto", margin: 0, fontSize: 13 }}
          disabled={busy === "plans"}
          onClick={() => void savePlans(!plans?.on)}
        >
          {plans?.on ? "Plans are ON — switch off" : "Plans are OFF — switch on"}
        </button>
      </div>
      <div className="sub" style={{ marginTop: 2 }}>
        {plans?.on
          ? "Every role asks for a plan. Nothing changes until you switch it off."
          : "Off: every role is free, and nothing about paying shows anywhere."}
      </div>
      {plans?.at && (
        <div className="sub" style={{ marginTop: 6 }}>
          Turns on by itself on{" "}
          {new Date(plans.at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
        </div>
      )}

      <div className="row" style={{ marginTop: 10 }}>
        <div>
          <label>Agent · 1 month</label>
          <input value={rates.owner1} onChange={(e) => setRates({ ...rates, owner1: e.target.value })} inputMode="numeric" />
        </div>
        <div>
          <label>Agent · 2 months</label>
          <input value={rates.owner2} onChange={(e) => setRates({ ...rates, owner2: e.target.value })} inputMode="numeric" />
        </div>
      </div>
      <div className="row">
        <div>
          <label>Incharge · 1 month</label>
          <input value={rates.incharge1} onChange={(e) => setRates({ ...rates, incharge1: e.target.value })} inputMode="numeric" />
        </div>
        <div>
          <label>Incharge · 2 months</label>
          <input value={rates.incharge2} onChange={(e) => setRates({ ...rates, incharge2: e.target.value })} inputMode="numeric" />
        </div>
      </div>
      <button className="ghost small" style={{ marginTop: 8 }} disabled={busy === "plans"} onClick={() => void savePlans(!!plans?.on)}>
        Save the rates
      </button>

      <label style={{ marginTop: 12 }}>Turn plans on by itself</label>
      <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
      <div className="row" style={{ marginTop: 8 }}>
        <button
          className="small"
          disabled={busy === "plans" || !when}
          onClick={() => void savePlans(!!plans?.on, when ? new Date(when).toISOString() : null)}
        >
          Schedule
        </button>
        <button className="ghost small" disabled={busy === "plans"} onClick={() => { setWhen(""); void savePlans(!!plans?.on, null); }}>
          Clear the time
        </button>
      </div>
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}

        </>
      )}
      <div style={{ borderTop: part === "payments" ? "0" : "1px solid var(--line)", marginTop: part === "payments" ? 0 : 12, paddingTop: part === "payments" ? 0 : 10 }}>
      {part !== "payments" && (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h2 style={{ marginTop: 0, fontSize: 15 }}>Agent & Incharge subscriptions</h2>
        <button
          type="button"
          className="link"
          style={{ width: "auto", margin: 0, fontSize: 13 }}
          onClick={() => {
            const next = !showPayments;
            setShowPayments(next);
            if (next) void loadPayments();
          }}
        >
          {showPayments ? "Close" : "Payments"}
        </button>
        <button
          type="button"
          className="link"
          style={{ width: "auto", margin: 0, fontSize: 13 }}
          onClick={() => setShowSettings((v) => !v)}
        >
          {showSettings ? "Close" : "Prices & UPI"}
        </button>
      </div>
      )}
      <div className="row" style={{ marginTop: part === "payments" ? 0 : 8, gap: 6 }}>
        <select
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          aria-label="District"
          style={{ flex: "0 0 auto", maxWidth: 150 }}
        >
          <option value="all">All districts</option>
          {districts.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <input
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Name or phone"
          aria-label="Find a person"
          style={{ flex: 1, minWidth: 0 }}
        />
      </div>
      {part !== "payments" && (
      <div className="sub" style={{ marginTop: 6 }}>
        {shownRows.length} {shownRows.length === 1 ? "person" : "people"}
        {district !== "all" ? " in " + district : ""} · {tally.free} free · {tally.trial} trial · {tally.paid} paid
        {tally.waiting > 0 ? " · " + tally.waiting + " waiting" : ""}
        {tally.locked > 0 ? " · " + tally.locked + " locked" : ""}
      </div>
      )}

      {showPayments && (
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 10, marginTop: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <b>Collected</b>
            <b style={{ fontSize: 18 }}>₹{shownTotal.toLocaleString("en-IN")}</b>
          </div>
          <div className="sub" style={{ marginTop: 2 }}>
            {shownPayments.filter((p) => p.status === "confirmed").length} confirmed ·{" "}
            {shownPayments.filter((p) => p.status === "pending").length} waiting for you
            {district !== "all" ? " · " + district : ""}
          </div>

          {shownPayments.filter((p) => p.status === "pending").length === 0 && (
            <p className="sub" style={{ marginTop: 8 }}>Nothing waiting for you.</p>
          )}
          {shownPayments
            .filter((p) => p.status === "pending")
            .map((p) => {
              const left = Math.max(0, new Date(p.expires_at).getTime() - clock);
              const h = Math.floor(left / 3600000);
              const m = Math.floor((left % 3600000) / 60000);
              return (
                <div
                  key={p.id}
                  style={{ borderTop: "1px solid var(--line)", paddingTop: 10, marginTop: 10, background: "#132033", borderRadius: 10, padding: 10 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <b style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {p.full_name || p.phone}
                    </b>
                    <b style={{ flexShrink: 0 }}>₹{(p.amount ?? 0).toLocaleString("en-IN")}</b>
                  </div>
                  <div className="sub">
                    {ROLE_LABEL[p.role as Role] ?? p.role}
                    {p.district ? " · " + p.district : ""} · {p.months} month{p.months === 1 ? "" : "s"} ·{" "}
                    {new Date(p.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                  </div>
                  {p.proof_url ? (
                    <a href={p.proof_url} target="_blank" rel="noreferrer">
                      <img
                        src={p.proof_url}
                        alt="Payment screenshot"
                        style={{ marginTop: 8, width: "100%", maxWidth: 200, borderRadius: 8, display: "block" }}
                      />
                    </a>
                  ) : (
                    <div className="sub" style={{ marginTop: 6 }}>No screenshot.</div>
                  )}
                  {p.note && <div className="sub" style={{ marginTop: 4 }}>{p.note}</div>}
                  <div className="sub" style={{ marginTop: 6, color: left < 3600000 ? "#fca5a5" : undefined }}>
                    {left > 0 ? "Cancels on its own in " + h + "h " + m + "m" : "Time is up — it cancels on the next check."}
                  </div>
                  <div className="row" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      disabled={busy === p.id}
                      onClick={() => {
                        setBusy(p.id);
                        setErr("");
                        void supabase.rpc("confirm_payment", { p_request: p.id }).then(({ data, error }) => {
                          setBusy("");
                          if (error) return setErr(error.message);
                          if (data !== "ok") return setErr("Could not confirm it. Try again.");
                          setSaved((p.full_name || "Payment") + " confirmed.");
                          void loadPayments();
                          void load();
                        });
                      }}
                    >
                      {busy === p.id ? "Saving…" : "Confirm"}
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      disabled={busy === p.id}
                      onClick={() => {
                        setBusy(p.id);
                        setErr("");
                        void supabase.rpc("cancel_payment", { p_request: p.id }).then(({ data, error }) => {
                          setBusy("");
                          if (error) return setErr(error.message);
                          if (data !== "ok") return setErr("Could not cancel it. Try again.");
                          setSaved((p.full_name || "Payment") + " cancelled.");
                          void loadPayments();
                          void load();
                        });
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })}

          <div className="meta" style={{ marginTop: 14 }}>History</div>
          {shownPayments.filter((p) => p.status !== "pending").length === 0 && (
            <p className="sub" style={{ marginTop: 6 }}>No payment yet.</p>
          )}
          {shownPayments
            .filter((p) => p.status !== "pending")
            .map((p) => (
              <div key={p.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <b style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.full_name || p.phone}
                  </b>
                  <b style={{ flexShrink: 0 }}>₹{(p.amount ?? 0).toLocaleString("en-IN")}</b>
                </div>
                <div className="sub">
                  {ROLE_LABEL[p.role as Role] ?? p.role}
                  {p.district ? " · " + p.district : ""} · {p.months} month{p.months === 1 ? "" : "s"} ·{" "}
                  {new Date(p.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                  {p.status === "revoked" ? " · taken back" : ""}
                  {p.status === "cancelled" ? " · you cancelled it" : ""}
                  {p.status === "expired" ? " · expired" : ""}
                </div>
                {p.proof_url && (
                  <a href={p.proof_url} target="_blank" rel="noreferrer">
                    <img src={p.proof_url} alt="Payment screenshot" style={{ marginTop: 6, maxWidth: 100, borderRadius: 8 }} />
                  </a>
                )}
              </div>
            ))}
        </div>
      )}

      {part !== "payments" && showSettings && (
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 10, marginTop: 6 }}>
          <label>UPI ID</label>
          <input
            value={settings.upi_id ?? ""}
            onChange={(e) => setSettings({ ...settings, upi_id: e.target.value })}
            placeholder="name@bank"
          />
          <div className="row">
            <div>
              <label>Agent, per month</label>
              <input
                value={settings.price_owner ?? ""}
                onChange={(e) => setSettings({ ...settings, price_owner: e.target.value })}
                inputMode="numeric"
              />
            </div>
            <div>
              <label>Incharge, per month</label>
              <input
                value={settings.price_incharge ?? ""}
                onChange={(e) => setSettings({ ...settings, price_incharge: e.target.value })}
                inputMode="numeric"
              />
            </div>
          </div>
          <div className="row">
            <div>
              <label>Free months</label>
              <input
                value={settings.trial_months ?? ""}
                onChange={(e) => setSettings({ ...settings, trial_months: e.target.value })}
                inputMode="numeric"
              />
            </div>
            <div>
              <label>Paid roles</label>
              <input
                value={settings.billed_roles ?? ""}
                onChange={(e) => setSettings({ ...settings, billed_roles: e.target.value })}
                placeholder="owner,incharge"
              />
            </div>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            {["upi_id", "price_owner", "price_incharge", "trial_months", "billed_roles"].map((k) => (
              <button key={k} type="button" className="ghost" onClick={() => void saveSetting(k, settings[k] ?? "")}>
                Save {k === "upi_id" ? "UPI" : k.replace("_", " ")}
              </button>
            ))}
          </div>
        </div>
      )}
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}
      {part !== "payments" && shownRows.length === 0 && <p className="sub">Nobody here.</p>}
      {part !== "payments" && shownRows.map((r) => {
        const key = r.user_id + r.role;
        return (
          <div key={key} style={{ borderTop: "1px solid var(--line)", paddingTop: 10, marginTop: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <b>{r.full_name}</b>
              <span className="sub">{ROLE_LABEL[r.role as Role] ?? r.role}</span>
            </div>
            <div className="sub" style={{ marginTop: 2 }}>
              {r.district ? r.district + " · " : ""}
              {statusLine(r)}
              {r.price && r.status !== "admin" ? " · ₹" + r.price + "/month" : ""}
              {r.pending_requests > 0 ? " · " + r.pending_requests + " payment recorded" : ""}
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <input
                value={months[key] ?? "1"}
                onChange={(e) => setMonths({ ...months, [key]: e.target.value })}
                inputMode="numeric"
                placeholder="1"
                style={{ maxWidth: 90 }}
                aria-label="Months"
              />
              {/* Paying opens a role on its own. These two are the owner's
                  correction, for a payment that never reached the app, or one
                  that should not have counted. */}
              <button type="button" disabled={busy === key} onClick={() => void markPaid(r)}>
                {busy === key ? "Saving…" : "Add months"}
              </button>
              <button
                type="button"
                className="ghost"
                disabled={busy === key}
                onClick={() => {
                  setBusy(key);
                  setErr("");
                  void supabase
                    .rpc("revoke_last_payment", { p_user: r.user_id, p_role: r.role })
                    .then(({ data, error }) => {
                      setBusy("");
                      if (error) return setErr(error.message);
                      if (data === "none") return setErr("No payment to take back.");
                      setSaved((r.full_name || "Saved") + " · last payment taken back.");
                      void load();
                    });
                }}
              >
                Undo last payment
              </button>
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
