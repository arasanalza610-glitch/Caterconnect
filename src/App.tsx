import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { ROLE_LABEL, initials } from "./types";
import type { Business, District, Profile, Role } from "./types";
import { AuthScreen, ContractorApply, PendingHold, RemovedScreen, RoleGate } from "./Entry";
import { BusinessDetail, SearchScreen } from "./Customer";
import { SearchAll } from "./Search";
import { MyProfile } from "./Profile";
import { InchargesBrowse, MyBusiness } from "./Contractor";
import { InchargeWorkers, ServicePoints } from "./Incharge";
import { WorkerHome } from "./Worker";
import { MessagesScreen } from "./Messages";
import { AdminScreen } from "./Admin";
import { GroupsScreen } from "./Groups";
import { PreviewContext, PREVIEW_NOTE, VIEW_AS_KEY, VIEW_ROLES, tabsForRole } from "./preview";
import type { Role as ViewRole } from "./types";

type Tab = "search" | "incharges" | "groups" | "workers" | "points" | "business" | "profile" | "me" | "admin" | "messages";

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

export function openBusiness(id: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("b", id);
  window.history.pushState({}, "", url.toString());
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [districts, setDistricts] = useState<District[]>([]);
  const [business, setBusiness] = useState<Business | null>(null);
  const [businessLoaded, setBusinessLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("search");
  const [viewAs, setViewAs] = useState<ViewRole | null>(null);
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

  const loadProfile = useCallback(async () => {
    if (!session?.user) {
      setProfile(null);
      setProfileLoaded(false);
      return;
    }
    const { data } = await supabase
      .from("profiles")
      .select("id,full_name,phone,role,district_id,area,skills,experience,is_admin,age,avatar_url,photo_ok,can_give_stars,role_chosen,removed_at")
      .eq("id", session.user.id)
      .maybeSingle();
    setProfile((data as Profile) ?? null);
    setProfileLoaded(true);
  }, [session?.user]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const isAdmin = profile?.is_admin === true;
  const isContractor = profile?.role === "owner";

  // The platform owner can look at the site as any role. It is remembered between visits.
  useEffect(() => {
    if (!isAdmin) {
      setViewAs(null);
      return;
    }
    const saved = localStorage.getItem(VIEW_AS_KEY);
    if (saved === "worker" || saved === "owner" || saved === "incharge" || saved === "customer") {
      setViewAs(saved);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!profile) {
      setBusiness(null);
      setBusinessLoaded(false);
      return;
    }
    if (!isAdmin && !isContractor) {
      setBusiness(null);
      setBusinessLoaded(true);
      return;
    }
    setBusinessLoaded(false);
    supabase
      .from("businesses")
      .select("*")
      .eq("owner_id", profile.id)
      .eq("is_platform", false)
      .maybeSingle()
      .then(({ data }) => {
        setBusiness((data as Business) ?? null);
        setBusinessLoaded(true);
      });
  }, [profile, isAdmin, isContractor]);

  if (!ready) return <div className="app"><p className="sub">Loading…</p></div>;
  if (!session) return <AuthScreen />;
  if (!profileLoaded || !profile) return <div className="app"><p className="sub">Setting up your account…</p></div>;

  if (profile.removed_at && !isAdmin) {
    return <RemovedScreen onSignOut={() => void supabase.auth.signOut()} />;
  }

  if (!profile.role_chosen && !isAdmin && profile.role !== "incharge") {
    return (
      <RoleGate
        profile={profile}
        districts={districts}
        onDone={async () => {
          await loadProfile();
        }}
      />
    );
  }

  // A contractor only gets inside after the platform approves the listing.
  if (isContractor && !isAdmin) {
    if (!businessLoaded) return <div className="app"><p className="sub">Loading…</p></div>;
    if (!business) {
      return (
        <ContractorApply
          profile={profile}
          districts={districts}
          onDone={async () => {
            await loadProfile();
          }}
        />
      );
    }
    if (business.status !== "approved") {
      return <PendingHold profile={profile} business={business} />;
    }
  }

  const previewing = isAdmin && viewAs !== null;
  const effectiveRole: ViewRole = previewing ? (viewAs as ViewRole) : profile.role;
  const workerPoints = previewing ? viewAs === "worker" : profile.role === "worker" && !isAdmin;
  const joinAsWorker = previewing && viewAs === "worker";

  const adminTabs: { id: Tab; label: string; hidden?: boolean }[] = [
    { id: "search", label: "Search" },
    { id: "incharges", label: "Incharges" },
    { id: "workers", label: "Workers" },
    { id: "points", label: "Service points" },
    // The platform's own listing is opened from the Admin panel now.
    { id: "business", label: "Platform", hidden: true },
    { id: "admin", label: "Admin" },
    { id: "messages", label: "Messages" },
    // The profile circle opens this one.
    { id: "me", label: "My details", hidden: true },
  ];

  const tabs: { id: Tab; label: string; hidden?: boolean }[] =
    isAdmin && !previewing ? adminTabs : (tabsForRole(effectiveRole) as { id: Tab; label: string; hidden?: boolean }[]);

  const chooseView = (next: ViewRole | null) => {
    setViewAs(next);
    if (next) localStorage.setItem(VIEW_AS_KEY, next);
    else localStorage.removeItem(VIEW_AS_KEY);
    setTab(next ? ((tabsForRole(next)[0].id) as Tab) : "search");
  };

  const activeTab: Tab = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;

  return (
    <div className="app">
      <div className="appbar">
        <div className="brand">CaterConnect</div>
        <div className="appbar-actions">
          {tabs.some((t) => t.id === "search") && (
            <button className="iconbtn" aria-label="Search" onClick={() => setTab("search")}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.6-3.6" />
              </svg>
            </button>
          )}
          {isAdmin && (
            <button
              className="iconbtn"
              aria-label="Admin"
              onClick={() => {
                setViewAs(null);
                localStorage.removeItem(VIEW_AS_KEY);
                setTab("admin");
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 17.5l-1-9 5 3.2L12 5l4 6.7 5-3.2-1 9z" />
                <path d="M4.2 20.5h15.6" />
              </svg>
            </button>
          )}
          <button
            className="avatar-btn"
            aria-label="Profile"
            onClick={() => setTab(tabs.some((t) => t.id === "me") ? "me" : "profile")}
          >
            {profile.avatar_url ? <img className="avatar-img" src={profile.avatar_url} alt="" /> : initials(profile.full_name)}
          </button>
        </div>
      </div>

      {isAdmin && activeTab !== "admin" && (
        <div className={previewing ? "viewas on" : "viewas"}>
          <div className="viewas-row">
            <span className="viewas-label">View as</span>
            {VIEW_ROLES.map((r) => (
              <button key={r.id} className={viewAs === r.id ? "chip on" : "chip"} onClick={() => chooseView(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
          {previewing && (
            <div className="viewas-back">
              <span>{PREVIEW_NOTE}</span>
              <button className="small" onClick={() => chooseView(null)}>
                Back to Admin
              </button>
            </div>
          )}
        </div>
      )}

      <div className="tabs">
        {tabs.filter((t) => !t.hidden).map((t) => (
          <button
            key={t.id}
            className={activeTab === t.id ? "" : "ghost"}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <PreviewContext.Provider value={previewing}>
      {businessId ? (
        <BusinessDetail id={businessId} onBack={clearBusiness} districts={districts} profile={profile} />
      ) : activeTab === "search" ? (
        effectiveRole === "customer" ? (
          <SearchScreen profile={profile} districts={districts} />
        ) : (
          <SearchAll profile={profile} districts={districts} role={effectiveRole} />
        )
      ) : activeTab === "groups" ? (
        <GroupsScreen profile={profile} role={effectiveRole === "incharge" ? "incharge" : "owner"} />
      ) : activeTab === "incharges" ? (
        <InchargesBrowse profile={profile} districts={districts} />
      ) : activeTab === "workers" ? (
        <InchargeWorkers profile={profile} districts={districts} />
      ) : activeTab === "points" ? (
        workerPoints ? (
          <WorkerHome
            profile={profile}
            districts={districts}
            mode="work"
            onProfileChange={loadProfile}
            onOpenProfile={() => setTab("profile")}
          />
        ) : (
          <ServicePoints profile={profile} districts={districts} />
        )
      ) : activeTab === "business" ? (
        <MyBusiness profile={profile} districts={districts} business={business} isAdmin={isAdmin && !previewing} onBusinessChange={setBusiness} />
      ) : activeTab === "profile" ? (
        <WorkerHome profile={profile} districts={districts} mode="profile" joinAsWorker={joinAsWorker} onProfileChange={loadProfile} />
      ) : activeTab === "me" ? (
        effectiveRole === "worker" ? (
          <WorkerHome profile={profile} districts={districts} mode="profile" joinAsWorker={joinAsWorker} onProfileChange={loadProfile} />
        ) : (
          <MyProfile
            profile={profile}
            districts={districts}
            role={effectiveRole}
            business={business}
            onProfileChange={loadProfile}
            onOpenBusiness={() => setTab("business")}
          />
        )
      ) : activeTab === "messages" ? (
        <MessagesScreen profile={profile} isAdmin={isAdmin && !previewing} />
      ) : (
        <AdminScreen districts={districts} onOpenPlatform={() => setTab("business")} />
      )}
      </PreviewContext.Provider>

      <div className="foot">
        <span>
          {profile.full_name || "You"} · {previewing ? ROLE_LABEL[effectiveRole] : isAdmin ? "Admin" : ROLE_LABEL[profile.role]}
        </span>
        <button className="link" onClick={() => void supabase.auth.signOut()}>
          Sign out
        </button>
      </div>
    </div>
  );
}

export type { Role };
