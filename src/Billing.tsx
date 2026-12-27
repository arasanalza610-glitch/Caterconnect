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
  status: "free" | "trial" | "active" | "expired" | "admin" | "anonymous";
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
  if (access.status === "expired") return "Locked since " + day(access.trial_ends_at);
  if (!access.billed) return label + " is free";
  return label;
}

export function LockedRole({
  profile,
  access,
  onTalk,
  manage,
}: {
  profile: Profile;
  access: RoleAccess;
  onTalk: () => void;
  // Opened from Settings during the trial, the same card asks for money early
  // instead of saying the free months are over.
  manage?: boolean;
}) {
  const [ask, setAsk] = useState(false);
  const [months, setMonths] = useState(1);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  const label = ROLE_LABEL[access.role as Role] ?? access.role;

  const sayPaid = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("request_role_payment", {
      p_role: access.role,
      p_months: months,
      p_note: null,
    });
    setBusy(false);
    setAsk(false);
    setNote(error ? error.message : "Sent. The owner will mark it paid, and this role opens again.");
  };

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>{label} subscription</h2>
      <p className="sub" style={{ marginTop: 2 }}>
        {manage
          ? stateLine(access)
          : "Your free " +
            (access.trial_months ?? 2) +
            " months ended on " +
            day(access.trial_ends_at) +
            ". Pay to keep using the " +
            label +
            " side of heartyhands."}
      </p>
      {/* Two plans, and only this role's own prices. A plan is a number of months
          and the amount that goes to the UPI app. A free role never reaches this
          card at all, so there is never a ₹0 plan or a "Pay ₹0". */}
      {(access.price ?? 0) > 0 && (
      <div className="row" style={{ marginTop: 10, flexWrap: "wrap" }}>
        {[1, 2].map((m) => {
          const amount = (access.price ?? 0) * m;
          const on = months === m;
          return (
            <button
              key={m}
              type="button"
              className={"chip" + (on ? " on" : "")}
              style={{ width: "auto" }}
              aria-pressed={on}
              onClick={() => setMonths(m)}
            >
              {m} month{m === 1 ? "" : "s"} · ₹{amount.toLocaleString("en-IN")}
            </button>
          );
        })}
      </div>
      )}
      {(access.price ?? 0) > 0 && (
      <div style={{ marginTop: 10, fontSize: 20, fontWeight: 700 }}>
        ₹{((access.price ?? 0) * months).toLocaleString("en-IN")}
        <span className="sub" style={{ fontSize: 14, fontWeight: 400 }}>
          {" for " + months + (months === 1 ? " month" : " months")}
        </span>
      </div>

      {/* Pay opens the phone's own UPI app chooser: GPay, PhonePe, Paytm, whichever
          is installed takes it. No gateway sits in the middle. */}
      <button
        style={{ marginTop: 10 }}
        onClick={() => {
          const pa = access.upi_id ?? "";
          if (!pa) return;
          const amount = (access.price ?? 0) * months;
          const label = (ROLE_LABEL[access.role as Role] ?? access.role) + " " + months + " month" + (months === 1 ? "" : "s");
          const link =
            "upi://pay?pa=" +
            encodeURIComponent(pa) +
            "&pn=" +
            encodeURIComponent("heartyhands") +
            "&am=" +
            amount +
            "&cu=INR&tn=" +
            encodeURIComponent(label);
          window.location.href = link;
        }}
      >
        Pay ₹{((access.price ?? 0) * months).toLocaleString("en-IN")}
      </button>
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
                  // A browser that refuses the clipboard still lets the text be taken:
                  // a hidden box, selected, and the old copy command on it.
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
                if (copied || true) setTimeout(() => setCopied(false), 2000);
              }}
            >
              <b>{access.upi_id}</b>
              <span className="sub">{copied ? "Copied" : "Tap to copy"}</span>
            </button>
          ) : (
            <span className="sub">Ask the owner for the UPI ID.</span>
          )}
        </div>
        <div className="sub" style={{ marginTop: 6 }}>
          Pay ₹{((access.price ?? 0) * months).toLocaleString("en-IN")} for {months} month{months === 1 ? "" : "s"}, then tap "I've paid".
        </div>
      </div>

      {ask ? (
        <div className="card" style={{ background: "var(--card)", marginTop: 10, padding: 12 }}>
          <div style={{ fontWeight: 700 }}>
            You paid for {months} month{months === 1 ? "" : "s"}?
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" className="ghost" disabled={busy} onClick={() => setAsk(false)}>
              Cancel
            </button>
            <button type="button" disabled={busy} onClick={() => void sayPaid()}>
              I've paid
            </button>
          </div>
        </div>
      ) : (
        <button style={{ marginTop: 12 }} onClick={() => setAsk(true)}>
          I've paid
        </button>
      )}

      <button className="ghost" style={{ marginTop: 8 }} onClick={onTalk}>
        Talk to the owner
      </button>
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
          onClick={() => setShowSettings((v) => !v)}
        >
          {showSettings ? "Close" : "Prices & UPI"}
        </button>
      </div>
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
              <b>{r.full_name || "Someone"}</b>
              <span className="sub">{ROLE_LABEL[r.role as Role] ?? r.role}</span>
            </div>
            <div className="sub" style={{ marginTop: 2 }}>
              {statusLine(r)}
              {r.price && r.status !== "admin" ? " · ₹" + r.price + "/month" : ""}
              {r.pending_requests > 0 ? " · " + r.pending_requests + " payment to check" : ""}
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
              <button type="button" disabled={busy === key} onClick={() => void markPaid(r)}>
                {busy === key ? "Saving…" : "Mark paid"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
