import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

type Role = "customer" | "owner" | "worker";

type Profile = {
  id: string;
  full_name: string;
  phone: string | null;
  role: Role;
  district_id: number | null;
  area: string | null;
  skills?: string | null;
  experience?: string | null;
  is_admin?: boolean;
};

type District = { id: number; name: string };

type Business = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  district_id: number | null;
  area: string | null;
  phone: string | null;
  service_types: string[];
  min_plates: number | null;
  active: boolean;
  status: "pending" | "approved" | "rejected";
  reviewed_at?: string | null;
};

const SERVICE_TYPES = ["Veg", "Non-veg", "Both", "Weddings", "Functions", "Daily tiffin", "Snacks"];

type Job = {
  id: string;
  owner_id: string;
  work_date: string;
  people_needed: number;
  district_id: number | null;
  area: string;
  work: string;
  pay_note: string | null;
  contact_phone: string | null;
  status: "open" | "closed";
  closed_at: string | null;
  created_at: string;
};

type Application = {
  id: string;
  job_id: string;
  worker_id: string;
  message: string | null;
  status: string;
  created_at: string;
  profiles?: {
    full_name: string | null;
    area: string | null;
    phone: string | null;
    skills: string | null;
    experience: string | null;
  } | null;
};

function istToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function prettyDate(iso: string) {
  const base = new Date(iso + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const t = istToday();
  if (iso === t) return base + " · today";
  if (iso === addDays(t, 1)) return base + " · tomorrow";
  return base;
}

function isPast(iso: string) {
  return iso < istToday();
}

function useBusinessParam() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setId(new URLSearchParams(window.location.search).get("b"));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  return id;
}

function openBusiness(id: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("b", id);
  window.history.pushState({}, "", url.toString());
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function BusinessDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [state, setState] = useState<"loading" | "missing" | "closed" | "pending" | "rejected" | "open">("loading");
  const [b, setB] = useState<Business | null>(null);
  const [district, setDistrict] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.from("businesses").select("*").eq("id", id).maybeSingle();
      if (!alive) return;
      const row = (data as Business) ?? null;
      setB(row);
      if (!row) {
        const { data: st } = await supabase.rpc("business_state", { business_id: id });
        if (!alive) return;
        if (st === "pending") return setState("pending");
        if (st === "rejected") return setState("rejected");
        return setState("missing");
      }
      if (row.status === "pending") return setState("pending");
      if (row.status === "rejected") return setState("rejected");
      if (!row.active) return setState("closed");
      const d = row.district_id
        ? await supabase.from("districts").select("name").eq("id", row.district_id).maybeSingle()
        : { data: null };
      if (!alive) return;
      setDistrict((d.data as { name: string } | null)?.name ?? "");
      setState("open");
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  return (
    <div>
      <button className="link" onClick={onBack} style={{ marginBottom: 10 }}>
        Back to search
      </button>
      {state === "loading" && <p className="sub">Loading…</p>}
      {state === "pending" && (
        <div className="card">
          <h2>Waiting for approval</h2>
          <p className="sub" style={{ margin: 0 }}>
            This caterer has listed with CaterConnect and the listing is being checked. It will show up in search once it is approved.
          </p>
        </div>
      )}
      {state === "rejected" && (
        <div className="card">
          <h2>This listing is not available</h2>
          <p className="sub" style={{ margin: 0 }}>
            This caterer&apos;s listing was not approved, so it is not shown to customers.
          </p>
        </div>
      )}
      {(state === "missing" || state === "closed") && (
        <div className="card">
          <h2>This business is not available</h2>
          <p className="sub" style={{ margin: 0 }}>
            {state === "closed"
              ? "The owner has paused this listing. It is not taking customers right now."
              : "This listing has been removed. Try searching your district again."}
          </p>
        </div>
      )}
      {state === "open" && b && (
        <div className="item">
          <h3>{b.name}</h3>
          <div className="meta">{[b.area, district].filter(Boolean).join(", ")}</div>
          {b.description && <p style={{ margin: "8px 0 0", fontSize: 14 }}>{b.description}</p>}
          <div>
            {b.service_types?.map((t) => (
              <span className="tag" key={t}>{t}</span>
            ))}
            {b.min_plates ? <span className="tag">From {b.min_plates} plates</span> : null}
          </div>
          {b.phone && (
            <a href={`tel:${b.phone}`} style={{ display: "inline-block", marginTop: 10, color: "var(--brand)", fontWeight: 600 }}>
              Call {b.phone}
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [districts, setDistricts] = useState<District[]>([]);
  const [tab, setTab] = useState<"search" | "mine" | "work" | "admin">("search");
  const businessId = useBusinessParam();
  const clearBusiness = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("b");
    window.history.pushState({}, "", url.toString());
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    supabase
      .from("districts")
      .select("id,name")
      .order("name")
      .then(({ data }) => setDistricts((data as District[]) ?? []));
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setProfile(null);
      return;
    }
    supabase
      .from("profiles")
      .select("id,full_name,phone,role,district_id,area,skills,experience,is_admin")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(({ data }) => setProfile((data as Profile) ?? null));
  }, [session?.user?.id]);

  if (!ready) return <div className="app"><p className="sub">Loading…</p></div>;

  if (!session) return <AuthScreen />;

  if (!profile) return <div className="app"><p className="sub">Setting up your account…</p></div>;

  const activeTab = tab === "admin" && !profile.is_admin ? "search" : tab;
  const needsOnboarding = !profile.district_id || !profile.area;
  if (needsOnboarding) {
    return (
      <Onboarding
        profile={profile}
        districts={districts}
        onDone={(p) => setProfile(p)}
      />
    );
  }

  return (
    <div className="app">
      <div className="head">
        <div>
          <h1>CaterConnect</h1>
          <div className="who">
            {profile.full_name || "You"} · {profile.role === "owner" ? "Catering owner" : profile.role === "worker" ? "Catering worker" : "Customer"}
          </div>
        </div>
        <button className="link" onClick={() => void supabase.auth.signOut()}>
          Sign out
        </button>
      </div>

      <div className="tabs">
        <button className={activeTab === "search" ? "" : "ghost"} onClick={() => setTab("search")}>
          Find caterers
        </button>
        <button className={activeTab === "work" ? "" : "ghost"} onClick={() => setTab("work")}>
          Work
        </button>
        <button className={activeTab === "mine" ? "" : "ghost"} onClick={() => setTab("mine")}>
          {profile.role === "owner" ? "My business" : "Become an owner"}
        </button>
        {profile.is_admin && (
          <button className={activeTab === "admin" ? "" : "ghost"} onClick={() => setTab("admin")}>
            Admin
          </button>
        )}
      </div>

      {businessId ? (
        <BusinessDetail id={businessId} onBack={clearBusiness} />
      ) : activeTab === "search" ? (
        <SearchScreen profile={profile} districts={districts} />
      ) : activeTab === "work" ? (
        <WorkScreen profile={profile} districts={districts} />
      ) : activeTab === "admin" ? (
        <AdminScreen districts={districts} />
      ) : (
        <OwnerScreen profile={profile} districts={districts} onRoleChange={(r) => setProfile({ ...profile, role: r })} />
      )}
    </div>
  );
}

function AuthScreen() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setNote("");
    setBusy(true);
    if (mode === "up") {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() } },
      });
      setBusy(false);
      if (error) return setErr(error.message);
      if (!data.session) setNote("Account made. Check your email to confirm, then log in.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setErr(error.message);
  };

  return (
    <div className="app">
      <h1>CaterConnect</h1>
      <p className="sub">Catering customers, catering owners and catering workers, district by district.</p>
      <form className="card" onSubmit={submit}>
        <h2>{mode === "in" ? "Log in" : "Create an account"}</h2>
        {mode === "up" && (
          <>
            <label>Your name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" required />
          </>
        )}
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
        <label>Password</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" autoComplete={mode === "in" ? "current-password" : "new-password"} required />
        {err && <p className="err">{err}</p>}
        {note && <p className="ok">{note}</p>}
        <button disabled={busy}>{busy ? "Please wait…" : mode === "in" ? "Log in" : "Create account"}</button>
        <button type="button" className="ghost" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); setNote(""); }}>
          {mode === "in" ? "New here? Create an account" : "Already have an account? Log in"}
        </button>
      </form>
    </div>
  );
}

function Onboarding({ profile, districts, onDone }: { profile: Profile; districts: District[]; onDone: (p: Profile) => void }) {
  const [role, setRole] = useState<Role>(profile.role);
  const [districtId, setDistrictId] = useState<string>(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [name, setName] = useState(profile.full_name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const save = async () => {
    setErr("");
    if (!districtId) return setErr("Pick your district");
    if (!area.trim()) return setErr("Type your area or town");
    setBusy(true);
    const patch = {
      full_name: name.trim(),
      role,
      district_id: Number(districtId),
      area: area.trim(),
    };
    const { error } = await supabase.from("profiles").update(patch).eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    onDone({ ...profile, ...patch });
  };

  return (
    <div className="app">
      <h1>Where are you?</h1>
      <p className="sub">CaterConnect works district by district, then area by area. You can change this later.</p>
      <div className="card">
        <label>Your name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <label>I am a</label>
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="customer">Customer looking for catering</option>
          <option value="owner">Catering owner</option>
          <option value="worker">Catering worker</option>
        </select>
        <label>District</label>
        <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
          <option value="">Choose district</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <label>Area or town</label>
        <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="For example, Anna Nagar" />
        {err && <p className="err">{err}</p>}
        <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Continue"}</button>
      </div>
    </div>
  );
}

function SearchScreen({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [rows, setRows] = useState<Business[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const search = async () => {
    setLoading(true);
    setErr("");
    let q = supabase
      .from("businesses")
      .select("*")
      .eq("active", true)
      .eq("status", "approved")
      .order("created_at", { ascending: false });
    if (districtId) q = q.eq("district_id", Number(districtId));
    if (area.trim()) q = q.ilike("area", `%${area.trim()}%`);
    const { data, error } = await q.limit(50);
    setLoading(false);
    if (error) return setErr(error.message);
    setRows((data as Business[]) ?? []);
  };

  useEffect(() => {
    void search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  return (
    <div>
      <div className="card">
        <h2>Find a caterer near you</h2>
        <div className="row">
          <div>
            <label>District</label>
            <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
              <option value="">All districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Area</label>
            <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
          </div>
        </div>
        {err && <p className="err">{err}</p>}
        <button disabled={loading} onClick={() => void search()}>{loading ? "Searching…" : "Search"}</button>
      </div>

      {rows.length === 0 && !loading && <p className="empty">No caterers listed here yet. Owners who join in this district will show up here.</p>}

      <div className="list">
        {rows.map((b) => (
          <div className="item" key={b.id}>
            <h3>{b.name}</h3>
            <div className="meta">{[b.area, districtName(b.district_id)].filter(Boolean).join(", ")}</div>
            {b.description && <p style={{ margin: "8px 0 0", fontSize: 14 }}>{b.description}</p>}
            <div>
              {b.service_types?.map((s) => (
                <span className="tag" key={s}>{s}</span>
              ))}
              {b.min_plates ? <span className="tag">From {b.min_plates} plates</span> : null}
            </div>
            {b.phone && (
              <a href={`tel:${b.phone}`} style={{ display: "inline-block", marginTop: 10, color: "var(--brand)", fontWeight: 600 }}>
                Call {b.phone}
              </a>
            )}
            <button className="link" style={{ marginLeft: 14 }} onClick={() => openBusiness(b.id)}>
              Open
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function OwnerScreen({ profile, districts, onRoleChange }: { profile: Profile; districts: District[]; onRoleChange: (r: Role) => void }) {
  const [existing, setExisting] = useState<Business | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [area, setArea] = useState(profile.area ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [types, setTypes] = useState<string[]>([]);
  const [minPlates, setMinPlates] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    supabase
      .from("businesses")
      .select("*")
      .eq("owner_id", profile.id)
      .maybeSingle()
      .then(({ data }) => {
        const b = (data as Business) ?? null;
        setExisting(b);
        if (b) {
          setName(b.name);
          setDescription(b.description ?? "");
          setDistrictId(b.district_id ? String(b.district_id) : "");
          setArea(b.area ?? "");
          setPhone(b.phone ?? "");
          setTypes(b.service_types ?? []);
          setMinPlates(b.min_plates ? String(b.min_plates) : "");
        }
        setLoaded(true);
      });
  }, [profile.id]);

  const toggleType = (t: string) => setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const setActive = async (active: boolean) => {
    if (!existing) return;
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.from("businesses").update({ active }).eq("id", existing.id).select().maybeSingle();
    setBusy(false);
    if (error) return setErr(error.message);
    setExisting((data as Business) ?? { ...existing, active });
    setSaved(active ? "Listing is open again. Customers can find you." : "Listing paused. It is hidden from search but nothing is lost.");
  };

  const removeBusiness = async () => {
    if (!existing) return;
    setBusy(true);
    setErr("");
    const { error } = await supabase.from("businesses").delete().eq("id", existing.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setExisting(null);
    setName("");
    setDescription("");
    setTypes([]);
    setMinPlates("");
    setSaved("Business deleted. You can list again any time.");
  };

  const save = async () => {
    setErr("");
    setSaved("");
    if (!name.trim()) return setErr("Your business needs a name");
    if (!districtId) return setErr("Pick your district");
    if (!area.trim()) return setErr("Type your area");
    setBusy(true);
    const row = {
      owner_id: profile.id,
      name: name.trim(),
      description: description.trim() || null,
      district_id: Number(districtId),
      area: area.trim(),
      phone: phone.trim() || null,
      service_types: types,
      min_plates: minPlates ? Number(minPlates) : null,
      active: true,
    };
    const res = existing
      ? await supabase.from("businesses").update(row).eq("id", existing.id).select().maybeSingle()
      : await supabase.from("businesses").insert(row).select().maybeSingle();
    setBusy(false);
    if (res.error) return setErr(res.error.message);
    setExisting((res.data as Business) ?? null);
    if (existing && existing.status === "rejected") {
      await supabase.rpc("resubmit_business", { business_id: existing.id });
      setExisting((res.data as Business) ? { ...(res.data as Business), status: "pending" } : null);
    }
    if (profile.role !== "owner") {
      await supabase.from("profiles").update({ role: "owner" }).eq("id", profile.id);
      onRoleChange("owner");
    }
    const nextStatus = existing && existing.status !== "rejected" ? existing.status : "pending";
    setSaved(
      nextStatus === "approved"
        ? "Saved. Customers searching your area will see you."
        : "Saved. Your listing is waiting for approval, so customers cannot find you yet."
    );
  };

  if (!loaded) return <p className="sub">Loading…</p>;

  return (
    <div className="card">
      <h2>{existing ? "My catering business" : "List your catering business"}</h2>
      <p className="sub" style={{ marginBottom: 8 }}>
        Customers in your district and area find you here. Nothing is charged to list.
      </p>
      <label>Business name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="For example, Sri Balaji Catering" />
      <label>What you cook</label>
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Veg and non-veg, wedding feasts, 200 to 2000 plates" />
      <div className="row">
        <div>
          <label>District</label>
          <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
            <option value="">Choose</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label>Area</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area" />
        </div>
      </div>
      <div className="row">
        <div>
          <label>Phone</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
        </div>
        <div>
          <label>Minimum plates</label>
          <input value={minPlates} onChange={(e) => setMinPlates(e.target.value)} placeholder="100" inputMode="numeric" />
        </div>
      </div>
      <label>Services</label>
      <div>
        {SERVICE_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={types.includes(t) ? "chip on" : "chip"}
            aria-pressed={types.includes(t)}
            onClick={() => toggleType(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}
      <button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : existing ? "Save changes" : "Publish my business"}</button>

      {existing && (
        <>
          <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
            {existing.status !== "approved" && (
              <div
                style={{
                  border: "1px solid " + (existing.status === "rejected" ? "#7f1d1d" : "var(--line)"),
                  borderRadius: 12,
                  padding: 12,
                  marginBottom: 12,
                }}
              >
                <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>
                  {existing.status === "pending" ? "Waiting for approval" : "Not approved"}
                </p>
                <p className="sub" style={{ margin: "4px 0 0" }}>
                  {existing.status === "pending"
                    ? "CaterConnect checks new listings. Customers cannot find you until it is approved."
                    : "The listing was not approved, so customers cannot find you. Fix the details and send it again."}
                </p>
                {existing.status === "rejected" && (
                  <button
                    className="ghost"
                    disabled={busy}
                    style={{ marginTop: 8 }}
                    onClick={async () => {
                      setBusy(true);
                      setErr("");
                      const { error } = await supabase.rpc("resubmit_business", { business_id: existing.id });
                      setBusy(false);
                      if (error) return setErr(error.message);
                      setExisting({ ...existing, status: "pending" });
                      setSaved("Sent for approval again.");
                    }}
                  >
                    Send for approval again
                  </button>
                )}
              </div>
            )}
            <p className="sub" style={{ margin: 0 }}>
              Status:{" "}
              <b style={{ color: existing.status === "approved" && existing.active ? "var(--ok)" : "#fca5a5" }}>
                {existing.status !== "approved"
                  ? "Hidden from search until it is approved"
                  : existing.active
                    ? "Open, customers can find you"
                    : "Paused, hidden from search"}
              </b>
            </p>
            {existing.status === "approved" && (
              <button className="ghost" disabled={busy} onClick={() => void setActive(!existing.active)}>
                {existing.active ? "Pause my listing" : "Reopen my listing"}
              </button>
            )}
          </div>
          <div style={{ marginTop: 14 }}>
            {!confirmDelete ? (
              <button className="ghost" style={{ color: "#fca5a5" }} disabled={busy} onClick={() => setConfirmDelete(true)}>
                Delete my business
              </button>
            ) : (
              <div style={{ border: "1px solid #7f1d1d", borderRadius: 12, padding: 12 }}>
                <p style={{ margin: "0 0 6px", fontSize: 14 }}>Delete this business for good?</p>
                <p className="sub" style={{ margin: 0 }}>Customers lose it, and the details cannot be recovered. Pausing hides it without deleting.</p>
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep it</button>
                  <button style={{ background: "#b91c1c" }} disabled={busy} onClick={() => void removeBusiness()}>Yes, delete</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function WorkScreen({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [open, setOpen] = useState<Job[]>([]);
  const [mine, setMine] = useState<Job[]>([]);
  const [apps, setApps] = useState<Record<string, Application[]>>({});
  const [myApps, setMyApps] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [openApps, setOpenApps] = useState<string | null>(null);

  const [workDate, setWorkDate] = useState(addDays(istToday(), 1));
  const [people, setPeople] = useState("");
  const [area, setArea] = useState(profile.area ?? "");
  const [districtId, setDistrictId] = useState(profile.district_id ? String(profile.district_id) : "");
  const [work, setWork] = useState("");
  const [payNote, setPayNote] = useState("");
  const [phone, setPhone] = useState(profile.phone ?? "");

  const [wName, setWName] = useState(profile.full_name ?? "");
  const [wArea, setWArea] = useState(profile.area ?? "");
  const [wPhone, setWPhone] = useState(profile.phone ?? "");
  const [skills, setSkills] = useState(profile.skills ?? "");
  const [experience, setExperience] = useState(profile.experience ?? "");

  const isOwner = profile.role === "owner";
  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    await supabase.rpc("close_past_jobs");
    const today = istToday();
    const { data: openData, error: e1 } = await supabase
      .from("jobs")
      .select("*")
      .eq("status", "open")
      .gte("work_date", today)
      .neq("owner_id", profile.id)
      .order("work_date", { ascending: true })
      .limit(100);
    if (e1) setErr(e1.message);
    setOpen((openData as Job[]) ?? []);
    const { data: mineData } = await supabase
      .from("jobs")
      .select("*")
      .eq("owner_id", profile.id)
      .order("work_date", { ascending: false })
      .limit(100);
    setMine((mineData as Job[]) ?? []);
    const { data: myAppData } = await supabase
      .from("job_applications")
      .select("job_id")
      .eq("worker_id", profile.id);
    const map: Record<string, boolean> = {};
    ((myAppData as { job_id: string }[]) ?? []).forEach((r) => {
      map[r.job_id] = true;
    });
    setMyApps(map);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  const post = async () => {
    setErr("");
    setSaved("");
    if (!workDate) return setErr("Pick the date of the work");
    if (workDate < istToday()) return setErr("That date has passed. Pick today or a later date.");
    if (!people || Number(people) < 1) return setErr("How many people do you need?");
    if (!work.trim()) return setErr("Say what the work is");
    if (!area.trim()) return setErr("Which area is the work in?");
    setBusy(true);
    const { error } = await supabase.from("jobs").insert({
      owner_id: profile.id,
      work_date: workDate,
      people_needed: Number(people),
      district_id: districtId ? Number(districtId) : null,
      area: area.trim(),
      work: work.trim(),
      pay_note: payNote.trim() || null,
      contact_phone: phone.trim() || null,
      status: "open",
    });
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved("Posted. Workers in your district can see it now.");
    setWork("");
    setPeople("");
    setPayNote("");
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
    setSaved("Post closed. It is off the workers' list, and you still have the record.");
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
      .select("id,job_id,worker_id,message,status,created_at,profiles(full_name,area,phone,skills,experience)")
      .eq("job_id", jobId)
      .order("created_at");
    if (error) return setErr(error.message);
    setApps((p) => ({ ...p, [jobId]: (data as unknown as Application[]) ?? [] }));
  };

  const apply = async (job: Job) => {
    setErr("");
    setSaved("");
    setBusy(true);
    const { error } = await supabase
      .from("job_applications")
      .insert({ job_id: job.id, worker_id: profile.id });
    setBusy(false);
    if (error) return setErr(error.message);
    setMyApps((p) => ({ ...p, [job.id]: true }));
    setSaved("Applied. The owner sees your name, area and number.");
  };

  const saveWorker = async () => {
    setErr("");
    setSaved("");
    if (!wName.trim()) return setErr("Put your name");
    if (!wArea.trim()) return setErr("Put your area");
    setBusy(true);
    const patch = {
      full_name: wName.trim(),
      area: wArea.trim(),
      phone: wPhone.trim() || null,
      skills: skills.trim() || null,
      experience: experience.trim() || null,
    };
    const { error } = await supabase.from("profiles").update(patch).eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved("Work profile saved.");
  };

  return (
    <div>
      {err && <p className="err">{err}</p>}
      {saved && <p className="ok">{saved}</p>}

      {isOwner && (
        <div className="card">
          <h2>Post work</h2>
          <p className="sub" style={{ marginBottom: 8 }}>
            One post per requirement. Two orders on the same day means two posts. A post closes itself the day after the work date.
          </p>
          <label>Work date</label>
          <input type="date" value={workDate} min={istToday()} onChange={(e) => setWorkDate(e.target.value)} />
          <div className="row">
            <div>
              <label>People needed</label>
              <input value={people} onChange={(e) => setPeople(e.target.value)} placeholder="4" inputMode="numeric" />
            </div>
            <div>
              <label>Area</label>
              <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Anna Nagar" />
            </div>
          </div>
          <label>District</label>
          <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
            <option value="">Choose</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <label>What is the work</label>
          <textarea value={work} onChange={(e) => setWork(e.target.value)} placeholder="Serving for a wedding lunch, 300 guests" />
          <div className="row">
            <div>
              <label>Pay note</label>
              <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="800 per day plus food" />
            </div>
            <div>
              <label>Contact number</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
            </div>
          </div>
          <button disabled={busy} onClick={() => void post()}>{busy ? "Posting…" : "Post this work"}</button>
        </div>
      )}

      {isOwner && (
        <div style={{ marginTop: 18 }}>
          <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>My posts</h2>
          {mine.length === 0 && !loading && <p className="empty">No work posted yet.</p>}
          <div className="list">
            {mine.map((j) => {
              const closed = j.status === "closed" || isPast(j.work_date);
              const who = [j.area, districtName(j.district_id)].filter(Boolean).join(", ");
              return (
                <div className="item" key={j.id}>
                  <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15 }}>{prettyDate(j.work_date)}</div>
                  <h3 style={{ marginTop: 4 }}>{j.work}</h3>
                  <div className="meta">{who} · {j.people_needed} people needed</div>
                  {j.pay_note && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{j.pay_note}</p>}
                  <div>
                    <span className="tag" style={closed ? { color: "#fca5a5" } : { color: "var(--ok)" }}>
                      {j.status === "closed" ? "Closed" : isPast(j.work_date) ? "Date passed" : "Open"}
                    </span>
                  </div>
                  <div className="row" style={{ marginTop: 8 }}>
                    <button className="ghost" onClick={() => void loadApps(j.id)}>
                      {openApps === j.id ? "Hide applicants" : "Applicants"}
                    </button>
                    {!closed && (
                      <button className="ghost" disabled={busy} onClick={() => void closeJob(j)}>
                        Close this post
                      </button>
                    )}
                  </div>
                  {openApps === j.id && (
                    <div style={{ marginTop: 10, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                      {(apps[j.id] ?? []).length === 0 && (
                        <p className="sub" style={{ margin: 0 }}>No one has applied yet.</p>
                      )}
                      {(apps[j.id] ?? []).map((a) => (
                        <div key={a.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                          <b>{a.profiles?.full_name || "Worker"}</b>
                          <div className="meta">
                            {[a.profiles?.area, a.profiles?.skills].filter(Boolean).join(" · ")}
                          </div>
                          {a.profiles?.experience && (
                            <p style={{ margin: "4px 0 0", fontSize: 13 }}>{a.profiles.experience}</p>
                          )}
                          {a.profiles?.phone && (
                            <a href={`tel:${a.profiles.phone}`} style={{ color: "var(--brand)", fontWeight: 600, fontSize: 14 }}>
                              Call {a.profiles.phone}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!isOwner && (
        <div className="card">
          <h2>My work profile</h2>
          <p className="sub" style={{ marginBottom: 8 }}>Owners see this when you apply for their work.</p>
          <label>Name</label>
          <input value={wName} onChange={(e) => setWName(e.target.value)} placeholder="Your name" />
          <label>Area</label>
          <input value={wArea} onChange={(e) => setWArea(e.target.value)} placeholder="Your area" />
          <label>Phone</label>
          <input value={wPhone} onChange={(e) => setWPhone(e.target.value)} placeholder="Phone" inputMode="tel" />
          <label>Skills</label>
          <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Serving, kitchen help, vessel washing" />
          <label>Experience</label>
          <textarea value={experience} onChange={(e) => setExperience(e.target.value)} placeholder="3 years of wedding catering work" />
          <button className="ghost" disabled={busy} onClick={() => void saveWorker()}>Save work profile</button>
        </div>
      )}

      <h2 style={{ margin: "18px 0 8px", fontSize: 18 }}>Open work</h2>
      {loading && <p className="sub">Loading…</p>}
      {!loading && open.length === 0 && (
        <p className="empty">No open work right now. Owners post by date, so check again later.</p>
      )}
      <div className="list">
        {open.map((j) => {
          const who = [j.area, districtName(j.district_id)].filter(Boolean).join(", ");
          return (
            <div className="item" key={j.id}>
              <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15 }}>{prettyDate(j.work_date)}</div>
              <h3 style={{ marginTop: 4 }}>{j.work}</h3>
              <div className="meta">{who} · {j.people_needed} people needed</div>
              {j.pay_note && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{j.pay_note}</p>}
              {myApps[j.id] ? (
                <p className="ok" style={{ margin: "8px 0 0" }}>Applied</p>
              ) : (
                <button style={{ marginTop: 10 }} disabled={busy} onClick={() => void apply(j)}>
                  Apply for this work
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AdminScreen({ districts }: { districts: District[] }) {
  const [pending, setPending] = useState<Business[]>([]);
  const [reviewed, setReviewed] = useState<Business[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("businesses")
      .select("*")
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
    const ids = Array.from(new Set(rows.map((r) => r.owner_id)));
    if (ids.length) {
      const { data: profs } = await supabase.from("profiles").select("id,full_name").in("id", ids);
      const map: Record<string, string> = {};
      ((profs as { id: string; full_name: string | null }[]) ?? []).forEach((p) => {
        map[p.id] = p.full_name ?? "";
      });
      setOwners(map);
    }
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
    setSaved(status === "approved" ? b.name + " is approved and now shows in customer search." : b.name + " is rejected and stays out of search.");
    void load();
  };

  return (
    <div>
      <div className="card">
        <h2>Waiting for approval</h2>
        <p className="sub" style={{ marginBottom: 8 }}>Only you see this list. A business shows to customers after you approve it.</p>
        {err && <p className="err">{err}</p>}
        {saved && <p className="ok">{saved}</p>}
        {loading && <p className="sub">Loading…</p>}
        {!loading && pending.length === 0 && <p className="sub" style={{ margin: 0 }}>Nothing is waiting right now.</p>}
        {pending.map((b) => (
          <div key={b.id} style={{ padding: "12px 0", borderTop: "1px solid var(--line)" }}>
            <b style={{ fontSize: 16 }}>{b.name}</b>
            <div className="meta">{[b.area, districtName(b.district_id)].filter(Boolean).join(", ")}</div>
            {b.phone && <div className="meta">Phone {b.phone}</div>}
            {owners[b.owner_id] && <div className="meta">Owner {owners[b.owner_id]}</div>}
            {b.description && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{b.description}</p>}
            <div className="row" style={{ marginTop: 10 }}>
              <button disabled={busy === b.id} onClick={() => void review(b, "approved")}>Approve</button>
              <button
                className="ghost"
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

      <h2 style={{ margin: "18px 0 8px", fontSize: 18 }}>Already reviewed</h2>
      <div className="list">
        {reviewed.map((b) => (
          <div className="item" key={b.id}>
            <h3>{b.name}</h3>
            <div className="meta">{[b.area, districtName(b.district_id)].filter(Boolean).join(", ")}</div>
            <div>
              <span className="tag" style={b.status === "approved" ? { color: "var(--ok)" } : { color: "#fca5a5" }}>
                {b.status === "approved" ? "Approved" : "Rejected"}
              </span>
              {b.status === "approved" && !b.active && <span className="tag">Paused by owner</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
