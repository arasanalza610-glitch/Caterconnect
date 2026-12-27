// Paying for a role.
//
// Only the roles the platform charges for are billed; the list and the prices live
// in app settings, so they can change without a code change. A role starts on a
// free trial from the day it was added. When the trial ends and nothing has been
// paid, that role is locked: its pages close, and the person is shown what to pay,
// the UPI ID, and a way to say "I've paid" — the owner marks it paid by hand, and a
// gateway can be dropped in later without changing any of this state.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ROLE_LABEL } from "./types";
import type { Profile, Role } from "./types";

export type RoleAccess = {
  role: string;
  billed: boolean;
  locked: boolean;
  status: "free" | "trial" | "active" | "expired" | "admin" | "anonymous" | "checking";
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
  paid_until?: string | null;
  days_left?: number;
  price?: number;
  trial_months?: number;
  upi_id?: string;
};

const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

// The state of a role in plain words: what a person wants to know before paying.
export function stateLine(access: RoleAccess) {
  const label = ROLE_LABEL[access.role as Role] ?? access.role;
  if (access.status === "admin") return "Owner account · never locked";
  if (access.status === "active") return "Paid until " + day(access.paid_until);
  if (access.status === "trial") return "Free until " + day(access.trial_ends_at);
  if (access.status === "expired")
    return access.paid_until
      ? "Plan ended on " + day(access.paid_until) + " — Recharge"
      : "Free months ended on " + day(access.trial_ends_at) + " — Recharge";
  if (access.status === "checking") return "Payment being checked";
  if (!access.billed) return label + " is free";
  return label;
}

export function LockedRole({
  profile,
  access,
  onTalk,
  onPaid,
  manage,
}: {
  profile: Profile;
  access: RoleAccess;
  onTalk: () => void;
  // Paying opens the role on the spot: nothing waits for the owner.
  onPaid?: () => void;
  // Opened from Settings during the trial, the same card asks for money early
  // instead of saying the free months are over.
  manage?: boolean;
}) {
  const [months, setMonths] = useState(1);
  const [copied, setCopied] = useState(false);
  const label = ROLE_LABEL[access.role as Role] ?? access.role;
  // The price belongs to the role on screen, whatever else the account is.
  const price = access.price ?? 0;

  // What each role actually gets, in the words he uses.
  const benefits =
    access.role === "incharge"
      ? ["Incharge access full-a", "Work post pannalam, workers manage pannalam", "Customers direct-a contact pannalam"]
      : ["Agent access full-a", "Work post pannalam, incharges manage pannalam", "Customer posts ellam paakkalam"];

  const pay = (m: number) => {
    const pa = access.upi_id ?? "";
    if (!pa) return;
    const amount = price * m;
    const tn = label + " " + m + " month" + (m === 1 ? "" : "s");
    window.location.href =
      "upi://pay?pa=" + encodeURIComponent(pa) + "&pn=" + encodeURIComponent("heartyhands") +
      "&am=" + amount + "&cu=INR&tn=" + encodeURIComponent(tn);
  };

  // Paying is the Recharge link, then "I've paid": the person sends the proof of
  // what they paid, the role opens at once, and the owner confirms it later.
  const [ask, setAsk] = useState(false);
  const [proof, setProof] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const claim = async () => {
    if (!proof) return;
    setSending(true);
    setNote("");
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
    if (error) return setNote(error.message);
    const ok = (data as { ok?: boolean } | null)?.ok;
    if (!ok) return setNote("Could not send it. Try again.");
    setAsk(false);
    setProof(null);
    onPaid?.();
  };

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>{label} subscription</h2>
      <p className="sub" style={{ marginTop: 2 }}>
        {access.status === "checking"
          ? "Your payment is being checked by the owner. Nothing else is needed from you."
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
            const amount = price * m;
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
            Recharge ₹{(price * months).toLocaleString("en-IN")} for {months} month{months === 1 ? "" : "s"}, then tap "I've paid" and attach the screenshot.
          </div>
        )}
      </div>

      {price > 0 && (
        <button style={{ marginTop: 12 }} disabled={sending} onClick={() => setAsk(true)}>
          I've paid
        </button>
      )}

      <button className="ghost" style={{ marginTop: 8 }} onClick={onTalk}>
        Talk to the owner
      </button>

      {ask && (
        <div className="sheet" onClick={() => setAsk(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>I've paid</h3>
            <div className="sub">
              {label} · {months} month{months === 1 ? "" : "s"} · ₹{(price * months).toLocaleString("en-IN")}
            </div>
            <label style={{ marginTop: 12 }}>Payment screenshot</label>
            <label className="upload" style={{ display: "block" }}>
              <span>{proof ? "Change the screenshot" : "Attach payment screenshot"}</span>
              <input type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] ?? null)} />
            </label>
            {proof && <div className="sub" style={{ marginTop: 6 }}>{proof.name}</div>}
            <label style={{ marginTop: 12 }}>Note (optional)</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="UPI reference, or anything else" />
            <div className="row" style={{ marginTop: 12 }}>
              <button className="ghost" onClick={() => setAsk(false)}>Cancel</button>
              <button disabled={!proof || sending} onClick={() => void claim()}>
                {sending ? "Sending…" : "Send"}
              </button>
            </div>
          </div>
        </div>
      )}
      {note && (
        <p className="ok" style={{ marginTop: 10 }}>
          {note}
        </p>
      )}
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
  role: string;
  status: string;
  trial_ends_at: string | null;
  paid_until: string | null;
  days_left: number;
  price: number;
  pending_requests: number;
};

export function AdminBilling() {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [months, setMonths] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState("");
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [showSettings, setShowSettings] = useState(false);

  const load = async () => {
    const { data, error } = await supabase.rpc("billing_overview");
    if (error) return setErr(error.message);
    setRows((data as Row[]) ?? []);
  };

  useEffect(() => {
    void load();
    void supabase.rpc("admin_settings").then(({ data }) => setSettings((data as Record<string, string>) ?? {}));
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
  const [summary, setSummary] = useState<{ confirmed: number; pending: number; total: number } | null>(null);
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
    }[]
  >([]);
  const [showPayments, setShowPayments] = useState(false);
  const loadPayments = async () => {
    const { data } = await supabase.rpc("payments_list");
    setPayments((data as typeof payments) ?? []);
    const { data: sum } = await supabase.rpc("payments_summary");
    setSummary((sum as { confirmed: number; pending: number; total: number } | null) ?? null);
  };

  const statusLine = (r: Row) => {
    if (r.status === "active") return "Paid until " + day(r.paid_until);
    if (r.status === "trial") return "Trial · " + r.days_left + " day" + (r.days_left === 1 ? "" : "s") + " left";
    if (r.status === "admin") return "Owner · never locked";
    if (r.status === "expired") return "Locked since " + day(r.trial_ends_at);
    return r.status;
  };

  return (
    <div className="card">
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
      {showPayments && (
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 10, marginTop: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <b>Collected</b>
            <b style={{ fontSize: 18 }}>₹{(summary?.total ?? 0).toLocaleString("en-IN")}</b>
          </div>
          <div className="sub" style={{ marginTop: 2 }}>
            {summary?.confirmed ?? 0} confirmed · {summary?.pending ?? 0} waiting for you
          </div>
          {payments.length === 0 && <p className="sub" style={{ marginTop: 8 }}>No payment yet.</p>}
          {payments.map((p) => (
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
                {p.status === "unconfirmed" ? " · not confirmed" : ""}
              </div>
              {p.proof_url && (
                <a href={p.proof_url} target="_blank" rel="noreferrer">
                  <img src={p.proof_url} alt="Payment screenshot" style={{ marginTop: 6, maxWidth: 120, borderRadius: 8 }} />
                </a>
              )}
              {p.status === "unconfirmed" && (
                <button
                  type="button"
                  className="small"
                  style={{ marginTop: 6, width: "auto" }}
                  onClick={() => {
                    void supabase.rpc("confirm_payment", { p_request: p.id }).then(({ error }) => {
                      if (error) return setErr(error.message);
                      void loadPayments();
                    });
                  }}
                >
                  Confirm
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {showSettings && (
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
      {rows.length === 0 && <p className="sub">Nobody holds a paid role yet.</p>}
      {rows.map((r) => {
        const key = r.user_id + r.role;
        return (
          <div key={key} style={{ borderTop: "1px solid var(--line)", paddingTop: 10, marginTop: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <b>{r.full_name}</b>
              <span className="sub">{ROLE_LABEL[r.role as Role] ?? r.role}</span>
            </div>
            <div className="sub" style={{ marginTop: 2 }}>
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
  );
}
