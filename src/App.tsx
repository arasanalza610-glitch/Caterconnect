import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { ROLE_LABEL } from "./types";
import type { Business, District, Profile, Role } from "./types";
import { AuthScreen, ContractorApply, PendingHold, RemovedScreen, RoleGate } from "./Entry";
import { BusinessDetail, CustomerDetails, SearchScreen } from "./Customer";
import { MyBusiness, WorkersBrowse, WorkPosts } from "./Contractor";
import { WorkerHome } from "./Worker";
import { AdminScreen } from "./Admin";

type Tab = "search" | "workers" | "work" | "business" | "profile" | "me" | "admin";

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
  if (!profileLoaded) return <div className="app"><p className="sub">Setting up your account…</p></div>;
  if (!profile) return <div className="app"><p className="sub">Setting up your account…</p></div>;

  if (profile.removed_at && !isAdmin) {
    return <RemovedScreen onSignOut={() => void supabase.auth.signOut()} />;
  }

  if (!profile.role_chosen && !isAdmin) {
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

  const tabs: { id: Tab; label: string }[] = [];
  if (isAdmin) {
    tabs.push({ id: "search", label: "Search" });
    tabs.push({ id: "workers", label: "Workers" });
    tabs.push({ id: "work", label: "Work posts" });
    tabs.push({ id: "business", label: "Platform" });
    tabs.push({ id: "admin", label: "Admin" });
  } else if (isContractor) {
    tabs.push({ id: "workers", label: "Workers" });
    tabs.push({ id: "work", label: "Work posts" });
    tabs.push({ id: "business", label: "My business" });
  } else if (profile.role === "worker") {
    tabs.push({ id: "profile", label: "My profile" });
    tabs.push({ id: "work", label: "Open work" });
  } else {
    tabs.push({ id: "search", label: "Find caterers" });
    tabs.push({ id: "me", label: "My details" });
  }

  const activeTab: Tab = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;

  return (
    <div className="app">
      <div className="head">
        <div>
          <h1>CaterConnect</h1>
          <div className="who">
            {profile.full_name || "You"} · {isAdmin ? "Admin" : ROLE_LABEL[profile.role]}
          </div>
        </div>
        <button className="link" onClick={() => void supabase.auth.signOut()}>
          Sign out
        </button>
      </div>

      <div className="tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={activeTab === t.id ? "" : "ghost"}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {businessId ? (
        <BusinessDetail id={businessId} onBack={clearBusiness} districts={districts} />
      ) : activeTab === "search" ? (
        <SearchScreen profile={profile} districts={districts} />
      ) : activeTab === "workers" ? (
        <WorkersBrowse profile={profile} districts={districts} />
      ) : activeTab === "work" ? (
        profile.role === "worker" && !isAdmin ? (
          <WorkerHome profile={profile} districts={districts} mode="work" onProfileChange={loadProfile} />
        ) : (
          <WorkPosts profile={profile} districts={districts} />
        )
      ) : activeTab === "business" ? (
        <MyBusiness profile={profile} districts={districts} business={business} isAdmin={isAdmin} onBusinessChange={setBusiness} />
      ) : activeTab === "profile" ? (
        <WorkerHome profile={profile} districts={districts} mode="profile" onProfileChange={loadProfile} />
      ) : activeTab === "me" ? (
        <CustomerDetails profile={profile} onProfileChange={loadProfile} />
      ) : (
        <AdminScreen districts={districts} />
      )}
    </div>
  );
}

export type { Role };
