import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { ROLE_LABEL } from "./types";
import type { Business, District, Profile, Role } from "./types";
import { AuthScreen, ContractorApply, LanguageGate, PendingHold, RemovedScreen, RoleGate } from "./Entry";
import { BusinessDetail, SearchScreen } from "./Customer";
import { SearchAll } from "./Search";
import { MyProfile } from "./Profile";
import { LockedRole, type RoleAccess } from "./Billing";
import { ContractorsList, InchargesBrowse, MyBusiness } from "./Contractor";
import { ServicePoints } from "./Incharge";
import { Team } from "./Team";
import { Today } from "./Today";
import { WorkerHome } from "./Worker";
import { MessagesScreen } from "./Messages";
import { AdminScreen } from "./Admin";
import { GroupsScreen } from "./Groups";
import { tabsForRole } from "./preview";
import type { TabIconName } from "./preview";
import { NotificationsScreen } from "./Notifications";
import { PostsScreen } from "./Posts";
import { HomeScreen } from "./Home";
import { SettingsScreen } from "./Settings";
import { GuideButton, GuideCard } from "./Mascot";
import { readLang } from "./i18n";
import { CompleteProfile, missingProfileFields } from "./Complete";
import { RoleHome } from "./RoleHome";
import { BackButton, TapBackArea } from "./Back";
import { HardwareBack, firePop } from "./back";
import { useBack } from "./back";
import type { Role as ViewRole } from "./types";

type Tab = "home" | "today" | "settings" | "posts" | "search" | "notifications" | "incharges" | "contractors" | "groups" | "workers" | "points" | "business" | "platform" | "profile" | "me" | "admin" | "messages";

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
  firePop();
}

// A top-bar icon says nothing on its own, so a long press shows its name for a moment.
// The press that shows the name does not also open the page.
function IconBtn({
  label,
  className,
  onClick,
  ariaLabel,
  ariaCurrent,
  children,
}: {
  label: string;
  className: string;
  onClick?: () => void;
  ariaLabel?: string;
  ariaCurrent?: "page" | undefined;
  children: ReactNode;
}) {
  const [tip, setTip] = useState(false);
  // A quick flash on the icon the moment it is pressed, the same blue the bottom
  // bar lights up with, so a tap never feels lost.
  const [flash, setFlash] = useState(false);
  const flashTimer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const begin = () => {
    held.current = false;
    setFlash(true);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(false), 220);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      held.current = true;
      setTip(true);
    }, 420);
  };
  const end = () => window.clearTimeout(timer.current);
  useEffect(() => {
    if (!tip) return;
    const t = window.setTimeout(() => setTip(false), 1500);
    return () => window.clearTimeout(t);
  }, [tip]);
  return (
    <button
      className={className + (flash ? " tap-flash" : "")}
      aria-label={ariaLabel ?? label}
      aria-current={ariaCurrent}
      onPointerDown={begin}
      onPointerUp={end}
      onPointerLeave={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        onClick?.();
      }}
    >
      {children}
      {tip && <span className="icon-tip">{label}</span>}
    </button>
  );
}

// The bottom bar is icons, the way a phone app works, with the name under each one.
function TabIcon({ name }: { name?: TabIconName }) {
  if (name === "home")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 11l8-6.6 8 6.6" />
        <path d="M6.6 10v9.2h10.8V10" />
      </svg>
    );
  if (name === "users")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3.6 19c0-3 2.4-5 5.4-5s5.4 2 5.4 5" />
        <path d="M15.8 5.4a3 3 0 0 1 0 5.6" />
        <path d="M17.4 14.4c1.8.7 3 2.4 3 4.6" />
      </svg>
    );
  if (name === "shop")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5h16" />
        <path d="M5.2 9.5V19h13.6V9.5" />
        <path d="M4 9.5l1.6-4.2h12.8L20 9.5" />
        <path d="M9.6 19v-4.6h4.8V19" />
      </svg>
    );
  if (name === "plus")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.4" />
        <path d="M12 8v8" />
        <path d="M8 12h8" />
      </svg>
    );
  if (name === "bag")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.5" y="7.5" width="17" height="12.2" rx="2.6" />
        <path d="M9 7.5V6a3 3 0 0 1 6 0v1.5" />
      </svg>
    );
  if (name === "megaphone")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3.6 10.8v2.6l9.2 4.4V6.4z" />
        <path d="M12.8 9.6h2.8a2.6 2.6 0 1 1 0 5.2h-2.8" />
        <path d="M6.6 14.2v4.6" />
      </svg>
    );
  if (name === "calendar")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.6" y="5.6" width="16.8" height="14.8" rx="2.6" />
        <path d="M8 3.6v4" />
        <path d="M16 3.6v4" />
        <path d="M3.6 10.6h16.8" />
      </svg>
    );
  if (name === "tool")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 17.4h16" />
        <path d="M6.2 17.4v-2.6a5.8 5.8 0 0 1 11.6 0v2.6" />
        <path d="M9.8 8.9V5.8h4.4v3.1" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 5.5h15v10.5h-8.2L7 19.5v-3.5H4.5z" />
      <path d="M8.5 9.5h7" />
      <path d="M8.5 12.5h4.5" />
    </svg>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Logging out ends the role you are in, not the account. The flag keeps the
  // account signed in and lands on the role list, on this device only.
  const [roleExit, setRoleExit] = useState(() => localStorage.getItem("hh_role_exit") === "1");
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [districts, setDistricts] = useState<District[]>([]);
  const [business, setBusiness] = useState<Business | null>(null);
  const [businessLoaded, setBusinessLoaded] = useState(false);
  // No tab until the role is known: the app opens on the role's own main page, which
  // is also where the home icon goes.
  const [tab, setTab] = useState<Tab | null>(null);
  // The little guide: shown once per role, and brought back from Settings or the
  // question mark on Home at any time.
  const [guideOpen, setGuideOpen] = useState(false);
  // The guide opens by itself once in a person's life, and after that only when they
  // tap the mascot. A role switch never brings it back.
  useEffect(() => {
    if (!profile) return;
    const key = "cc-guide-seen-" + profile.id;
    try {
      if (!localStorage.getItem(key)) setGuideOpen(true);
    } catch {
      // private mode: it simply does not auto-open
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);
  // What the plus in the top bar was pressed for: a group, or a post for a customer.
  const [createIntent, setCreateIntent] = useState<"group" | "post" | null>(null);
  // One plus for both things he can make: a group or a post, picked from a small menu.
  const [plusMenu, setPlusMenu] = useState(false);
  // A tap on Create while the plan is over: the pay screen, with a way back to the
  // work list. The work itself is never hidden behind it.
  const [paywall, setPaywall] = useState(false);
  // A long press on the role in the top bar switches the role, without leaving the page.
  const [roleSheet, setRoleSheet] = useState(false);
  const [roleList, setRoleList] = useState<string[]>([]);
  const [groupsFrom, setGroupsFrom] = useState<Tab>("search");
  const [unread, setUnread] = useState(0);
  const [notesFrom, setNotesFrom] = useState<Tab>("search");
  // What a notification was about, so a tap lands on that post or that job and not just
  // on the app. The push opens ./?open=post:<id>, which the page reads on its way in.
  const [focus, setFocus] = useState<{ kind: "post" | "job"; id: string } | null>(null);
  const [searchFrom, setSearchFrom] = useState<Tab>("search");
  const [meFrom, setMeFrom] = useState<Tab>("incharges");
  const [adminFrom, setAdminFrom] = useState<Tab>("incharges");
  const [settingsFrom, setSettingsFrom] = useState<Tab>("incharges");
  // The last main tab he was on. Back from a page opened inside another page (his
  // profile from the admin panel, the admin panel from search) goes to that tab,
  // never to the page he came from, so one tap always takes him back out.
  const lastStrip = useRef<Tab | null>(null);
  const [heldRoles, setHeldRoles] = useState<string[]>([]);
  // Whether the role he is standing in is paid for. Only the billed roles can lock;
  // a worker, a customer and the owner himself are never kept out.
  const [access, setAccess] = useState<RoleAccess | null>(null);
  const [threadWith, setThreadWith] = useState<{ id: string; name?: string; role?: Role } | null>(null);
  // A reset link lands back here with a recovery token: the person sets a new
  // password before anything else opens.
  const [recovery, setRecovery] = useState(() => window.location.hash.includes("type=recovery"));
  // Called here, above every early return, so the hook count never changes.
  const childBack = useBack();
  const businessId = useBusinessParam();

  const clearBusiness = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("b");
    window.history.pushState({}, "", url.toString());
    firePop();
  };

  // An icon always goes where it points, however deep the screen is: any page
  // opened on top of the tabs is closed first, then the tab is chosen.
  const goTab = (next: Tab) => {
    if (businessId) clearBusiness();
    setThreadWith(null);
    setCreateIntent(null);
    setTab(next);
    // A screen always opens at its own top, so its first card cannot sit hidden
    // behind the sticky header when the previous screen was scrolled down.
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Unread messages for this account: a live watch plus a slow poll as a backstop.
  useEffect(() => {
    const me = profile?.id;
    if (!me) {
      setUnread(0);
      return;
    }
    let alive = true;
    const refresh = async () => {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", me)
        // The bell belongs to the role you are in: another role's notices stay out.
        .eq("role", profile?.role ?? "customer")
        .is("read_at", null);
      if (alive) setUnread(count ?? 0);
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 30000);
    const channel = supabase
      .channel("unread-" + me)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${me}` }, () => void refresh())
      .subscribe();
    return () => {
      alive = false;
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
    // The bell counts the notices of the role he is in, so a role switch reloads it.
  }, [profile?.id, profile?.role]);

  // What the role he is in is worth right now: trial, paid, or locked. Paying
  // reloads it, so the role opens on the same tap.
  const [accessTick, setAccessTick] = useState(0);
  const reloadAccess = () => setAccessTick((n) => n + 1);
  useEffect(() => {
    const me = profile?.id;
    const role = profile?.role;
    if (!me || !role) {
      setAccess(null);
      return;
    }
    let alive = true;
    // Renewal prompts land on their own: three days before the plan ends, and on
    // the day it ends. Nothing is debited; they recharge when they choose to.
    // Plans that were set to turn on at a time turn on here, on the first load
    // after that moment. While plans are off these three do nothing at all.
    void supabase.rpc("plans_check");
    void supabase.rpc("nudge_qr").then(() => supabase.rpc("nudge_renewals"));
    // A payment the owner did not confirm inside a day dies on its own.
    void supabase.rpc("expire_stale_payments");
    void supabase.rpc("role_access", { p_role: role }).then(({ data, error }) => {
      if (!alive) return;
      if (error) return setAccess(null);
      setAccess((data as RoleAccess) ?? null);
    });
    return () => {
      alive = false;
    };
  }, [profile?.id, profile?.role, accessTick]);

  // The way out of a locked role that is not money: talk to the owner himself.
  const talkToOwner = async () => {
    const { data } = await supabase.rpc("platform_owner");
    const row = data as { id?: string; full_name?: string } | null;
    if (row?.id) setThreadWith({ id: row.id, name: row.full_name ?? undefined });
    goTab("messages");
  };

  // Every role this account holds, so a pending role never locks the app.
  useEffect(() => {
    const me = profile?.id;
    if (!me) {
      setHeldRoles([]);
      return;
    }
    let alive = true;
    void supabase
      .from("profile_roles")
      .select("role")
      .eq("user_id", me)
      .then(({ data }) => {
        if (alive) setHeldRoles(((data as { role: string }[]) ?? []).map((r) => r.role));
      });
    return () => {
      alive = false;
    };
  }, [profile?.id, profile?.role]);

  useEffect(() => {
    supabase
      .from("districts")
      .select("id,name")
      .order("name")
      .then(({ data }) => setDistricts((data as District[]) ?? []));
  }, []);

  // Read what a notification asked for on the way in, then take it out of the address
  // bar so a reload does not open the same card again. A job opens where that role
  // keeps its work list: a worker's own Work page, everyone else's Home.
  useEffect(() => {
    const me = profile?.id;
    if (!me) return;
    const open = new URLSearchParams(window.location.search).get("open");
    if (!open) return;
    const [kind, id] = open.split(":");
    if (!id || (kind !== "post" && kind !== "job")) return;
    setFocus({ kind, id });
    setTab(kind === "job" && profile?.role === "worker" ? "points" : "home");
    const url = new URL(window.location.href);
    url.searchParams.delete("open");
    window.history.replaceState({}, "", url.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const loadProfile = useCallback(async () => {
    if (!session?.user) {
      setProfile(null);
      setProfileLoaded(false);
      return;
    }
    const { data } = await supabase
      .from("profiles")
      .select("id,full_name,phone,role,district_id,district_ids,area,skills,experience,bio,is_admin,age,avatar_url,owner_photo_url,photo_ok,can_give_stars,role_chosen,removed_at,language_chosen,address_text,address_door,address_landmark,lat,lng,events_worked,payment_qr_url")
      .eq("id", session.user.id)
      .maybeSingle();
    setProfile((data as Profile) ?? null);
    setProfileLoaded(true);
  }, [session?.user]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const isAdmin = profile?.is_admin === true;
  // Switching role changes the whole page, the way switching an account does.
  const lastRole = useRef<string | null>(null);
  useEffect(() => {
    const r = profile?.role;
    if (!r) return;
    if (lastRole.current && lastRole.current !== r) {
      const first = (tabsForRole(r) as { id: string; hidden?: boolean }[]).find((t) => !t.hidden);
      setThreadWith(null);
      setTab((first?.id as Tab) ?? "messages");
    }
    lastRole.current = r;
  }, [profile?.role]);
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

  // Every screen opens at its own top, so its first card cannot sit hidden behind
  // the sticky header when the previous screen was scrolled down. This sits above
  // the early returns below, because a hook after them breaks the render.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [tab]);

  // An account with no profile row would sit on a blank page for ever, so it is
  // signed out and sent back to the sign-in screen.
  useEffect(() => {
    if (profileLoaded && !profile && session) void supabase.auth.signOut();
  }, [profileLoaded, profile, session]);

  if (!ready) return <div className="app"><></></div>;
  if (!session || recovery) return <AuthScreen recovery={recovery} onRecoveryDone={() => { setRecovery(false); }} />;
  if (!profileLoaded || !profile) return <div className="app"><></></div>;

  if (roleExit && !isAdmin) {
    return (
      <RoleHome
        profile={profile}
        onDone={async () => {
          localStorage.removeItem("hh_role_exit");
          setRoleExit(false);
          // A role opens at its own first page, not wherever the last role was left.
          setTab("home");
          await loadProfile();
        }}
        onSignOut={() => {
          localStorage.removeItem("hh_role_exit");
          setRoleExit(false);
          void (async () => {
            try {
              await supabase.auth.signOut();
            } catch {
              // fall through to the wipe below
            }
            for (const k of Object.keys(localStorage)) {
              if (k.includes("-auth-token") || k.startsWith("sb-")) localStorage.removeItem(k);
            }
            window.location.replace(window.location.pathname);
          })();
        }}
      />
    );
  }

  if (profile.removed_at && !isAdmin) {
    return <RemovedScreen onSignOut={() => void supabase.auth.signOut()} />;
  }

  // A brand new account picks the language it is read in before it picks a role.
  if (profile.language_chosen === false) {
    return <LanguageGate profile={profile} onDone={async () => { await loadProfile(); }} />;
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

  // Half a profile is not enough to post, take work or message: the gate holds
  // until the name, phone, district, area, address and photo are all there.
  if (!isAdmin && missingProfileFields(profile).length > 0) {
    return (
      <CompleteProfile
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
    if (!businessLoaded) return <div className="app"><></></div>;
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
      return (
        <PendingHold
          profile={profile}
          business={business}
          others={heldRoles.filter((r) => r !== "owner")}
          onSwitch={async (role) => {
            await supabase.rpc("set_active_role", { p_role: role });
            await loadProfile();
          }}
        />
      );
    }
  }

  const effectiveRole: ViewRole = profile.role;
  // What the Work tab shows depends on the role being viewed, not on admin rights: a
  // worker never gets a form that creates a service point, even when that account also
  // runs the platform. Service points are created from an incharge's Points tab.
  // The Work page is a person's own work list for a worker, an agent and a customer;
  // an incharge's Work page is where he posts the work for his workers.
  // An incharge and an agent both post work, so Points is their page for it. A worker
  // and a customer see the work list there instead.
  const workerPoints = effectiveRole === "worker" || effectiveRole === "customer";


  const openFocus = (kind: "post" | "job", id: string) => {
    setFocus({ kind, id });
    setTab(kind === "job" && profile.role === "worker" ? "points" : "home");
  };

  // His own account is a contractor's account. The strip is the same as any other
  // contractor's; everything only he can do is opened from the Admin panel the
  // crown leads to, so none of those tabs take a slot here.
  // Pages only he can open, all reached from the crown or the Admin panel.
  const adminTabs: { id: Tab; label: string; hidden?: boolean }[] = [
    { id: "workers", label: "Workers", hidden: true },
    { id: "points", label: "Posts", hidden: true },
    { id: "platform", label: "Platform listing", hidden: true },
    { id: "admin", label: "Admin", hidden: true },
  ];

  // The strip follows the role he is in, the way switching an account changes the
  // whole page. Only he can open the admin pages, so those ride along hidden.
  const roleTabs = tabsForRole(effectiveRole) as { id: Tab; label: string; hidden?: boolean; icon?: TabIconName }[];
  const tabs: { id: Tab; label: string; hidden?: boolean; icon?: TabIconName }[] = [
    ...(isAdmin
      ? [...roleTabs, ...adminTabs.filter((a) => a.hidden && !roleTabs.some((t) => t.id === a.id))]
      : roleTabs),
    // Settings belongs to every role and is opened from the gear, so it never takes a slot.
    { id: "settings" as Tab, label: "Settings", hidden: true },
  ];

  const stripTabs = tabs.filter((t) => !t.hidden);
  const activeTab: Tab = tab && tabs.some((t) => t.id === tab) ? tab : stripTabs[0]?.id ?? "messages";

  if (stripTabs.some((t) => t.id === activeTab)) lastStrip.current = activeTab;
  const pushedGroups = isAdmin && activeTab === "groups";
  const pushedNotes = activeTab === "notifications";
  const pushedSearch = activeTab === "search" && !businessId;
  // The strip belongs to the main tabs. Every page opened from an icon or a card is
  // its own page: it shows that one thing, and back returns to where he came from.
  const pushed =
    !!businessId || pushedGroups || pushedNotes || pushedSearch || !stripTabs.some((t) => t.id === activeTab);
  const homeTab: Tab = stripTabs[0]?.id ?? "messages";
  const sectionBack: { label: string; run: () => void } | null =
    !pushed || businessId || pushedGroups || pushedNotes || pushedSearch
      ? null
      : activeTab === "me" || activeTab === "profile"
      ? { label: "Back", run: () => setTab(meFrom) }
      : activeTab === "settings"
      ? { label: "Back", run: () => setTab(settingsFrom) }
      : activeTab === "admin"
      ? { label: "Back", run: () => setTab(adminFrom) }
      : // Any other page opened from an icon goes back where he came from. It never
        // lands on Admin, which is not where a person came from.
        { label: "Back", run: () => setTab(lastStrip.current ?? homeTab) };
  const back = pushedGroups
    ? { label: "Back", run: () => setTab(groupsFrom === "groups" ? homeTab : groupsFrom) }
    : pushedNotes
    ? { label: "Back", run: () => setTab(notesFrom === "notifications" ? homeTab : notesFrom) }
    : pushedSearch
    ? { label: "Back", run: () => setTab(searchFrom === "search" ? homeTab : searchFrom) }
    : childBack ?? sectionBack;

  return (
    <div className="app">
      {back && <TapBackArea run={back.run} />}
      <HardwareBack run={back ? back.run : null} />
      <div className="topbar">
      <div className="appbar">
        <div className="brand-wrap">
          <img className="brand-mark" src="./icon-192.png" alt="" />
          <div className="brand">heartyhands</div>
        </div>
        {/* The role he is in, centred in the bar: the one place it is said. */}
        <div
          className="appbar-role"
          aria-label="Role"
          onClick={() => {
            void (async () => {
                const { data } = await supabase.from("profile_roles").select("role").eq("user_id", profile.id);
                const held = ((data as { role: string }[]) ?? []).map((r) => r.role);
                setRoleList(held.length > 0 ? held : [profile.role]);
              setRoleSheet(true);
            })();
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {ROLE_LABEL[profile.role]}
        </div>
        <div className="appbar-actions">
          {tabs.some((t) => t.id === "search") && (
            <IconBtn
              className="iconbtn"
              label="Search"
              onClick={() => {
                setSearchFrom(activeTab === "search" ? homeTab : activeTab);
                goTab("search");
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.6-3.6" />
              </svg>
            </IconBtn>
          )}
          {/* One plus, and what it makes depends on who is holding the phone: a group for
              an agent or an incharge, a post for a customer. A worker has no plus at all. */}
          {effectiveRole !== "worker" && (
            <IconBtn
              className="iconbtn"
              label="Create"
              onClick={() => setPlusMenu(true)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
            </IconBtn>
          )}
          <IconBtn
            className="iconbtn bell"
            label="Notifications"
            ariaLabel={unread > 0 ? unread + " new notifications" : "Notifications"}
            onClick={() => {
              setNotesFrom(activeTab);
              goTab("notifications");
              setUnread(0);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5s1.5-1.5 1.5-5.5z" />
              <path d="M10 18.5a2 2 0 0 0 4 0" />
            </svg>
            {unread > 0 && <span className="bell-dot">{unread > 9 ? "9+" : unread}</span>}
          </IconBtn>
          {isAdmin && (
            <IconBtn
              className="iconbtn"
              label="Admin"
              onClick={() => {
                setAdminFrom(stripTabs.some((t) => t.id === activeTab) ? activeTab : lastStrip.current ?? homeTab);
                goTab("admin");
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 17.5l-1-9 5 3.2L12 5l4 6.7 5-3.2-1 9z" />
                <path d="M4.2 20.5h15.6" />
              </svg>
            </IconBtn>
          )}

        </div>
      </div>

      {plusMenu && (
        <div className="sheet" onClick={() => setPlusMenu(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>What are you making?</h3>
            <button
              onClick={() => {
                setPlusMenu(false);
                setGroupsFrom(activeTab);
                setCreateIntent("group");
                goTab("groups");
              }}
            >
              Group
            </button>
            {/* A worker writes no post anywhere, so the plus offers him no Post. */}
            {effectiveRole !== "worker" && (
              <button
                className="ghost"
                onClick={() => {
                  setPlusMenu(false);
                  // Posting new work is the one thing an ended plan still stops.
                  if (access && access.can_create === false) {
                    setPaywall(true);
                    return;
                  }
                  setCreateIntent("post");
                  goTab("posts");
                }}
              >
                Post
              </button>
            )}
            <button className="link" onClick={() => setPlusMenu(false)}>
              Close
            </button>
          </div>
        </div>
      )}

      {roleSheet && (
        <div className="sheet" onClick={() => setRoleSheet(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Switch role</h3>
            {/* Every role he holds, in one list: the one he is in is marked, and a tap on
                another one puts him in it. Nothing sits between the tap and the role. */}
            {roleList.map((r) => {
              const here = r === profile.role;
              return (
                <button
                  key={r}
                  disabled={here}
                  style={here ? { color: "var(--brand)", borderColor: "var(--brand)" } : undefined}
                  onClick={async () => {
                    if (here) return setRoleSheet(false);
                    setRoleSheet(false);
                    await supabase.rpc("set_active_role", { p_role: r });
                    await loadProfile();
                  }}
                >
                  {(ROLE_LABEL[r as Role] ?? r) + (here ? " \u2713" : "")}
                </button>
              );
            })}
            {roleList.length < 4 && (
              <button
                className="ghost"
                onClick={() => {
                  setRoleSheet(false);
                  goTab(tabs.some((t) => t.id === "me") ? "me" : "profile");
                }}
              >
                + Add a role
              </button>
            )}
          </div>
        </div>
      )}

      {back && (
        <div className="backrow">
          <BackButton onClick={back.run} label={back.label} />
        </div>
      )}
      {(() => {
        // A sub-page inside a tab names itself, so the heading never says one thing
        // while the screen shows another.
        const label =
          businessId ? "Caterer" : childBack?.title ?? tabs.find((t) => t.id === activeTab)?.label ?? "heartyhands";
        // The magnifier is the way into search, so that screen carries no word of its own.
        // Home carries no title of its own: the list starts at the top of the page.
        const quiet = (!businessId && activeTab === "search" && label === "Search") || (activeTab === "home" && !businessId);
        if (quiet) return null;
        return (
          <div className="screen-head">
            <h1>{label}</h1>
          </div>
        );
      })()}
      </div>



      {paywall && access ? (
        <LockedRole
          profile={profile}
          access={access}
          onTalk={() => void talkToOwner()}
          onPaid={() => void reloadAccess()}
          onBack={() => setPaywall(false)}
        />
      ) : businessId ? (
        <BusinessDetail id={businessId} onBack={clearBusiness} districts={districts} profile={profile} />
      ) : activeTab === "settings" ? (
        <SettingsScreen
          profile={profile}
          onShowGuide={() => setGuideOpen(true)}
          onTalkToOwner={() => void talkToOwner()}
          onBack={() => setTab(settingsFrom)}
          onSwitchRole={() => {
            localStorage.setItem("hh_role_exit", "1");
            setRoleExit(true);
          }}
          onLogout={() => {
            // Log out means the account, not just the role: the session is ended
            // and the device forgets it, then the page is reloaded so nothing of
            // the old session is left in memory.
            localStorage.removeItem("hh_role_exit");
            setRoleExit(false);
            void (async () => {
              try {
                await supabase.auth.signOut();
              } catch {
                // a failed network call must not leave the account on this phone
              }
              for (const k of Object.keys(localStorage)) {
                if (k.includes("-auth-token") || k.startsWith("sb-")) localStorage.removeItem(k);
              }
              window.location.replace(window.location.pathname);
            })();
          }}
        />
      ) : activeTab === "home" ? (
        effectiveRole === "worker" ? (
          // A worker's Home is his work: the same list the Work page carries.
          <WorkerHome
            profile={profile}
            districts={districts}
            mode="work"
            canVote
            focusJob={focus?.kind === "job" ? focus.id : null}
            onProfileChange={loadProfile}
          />
        ) : (
        <>
          {/* Today is the work side's screen: a customer's home carries no such door. */}
          {effectiveRole !== "customer" && (
            <button
              className="ghost"
              style={{ marginBottom: 10 }}
              onClick={() => {
                setTab("today" as Tab);
              }}
            >
              Today&apos;s events
            </button>
          )}
          <HomeScreen profile={profile} districts={districts} onOpen={(t) => setTab(t as Tab)} focus={focus} />
        </>
        )
      ) : activeTab === "today" ? (
        <Today profile={profile} districts={districts} />
      ) : activeTab === "search" ? (
        effectiveRole === "customer" ? (
          <SearchScreen profile={profile} districts={districts} />
        ) : (
          <SearchAll profile={profile} districts={districts} role={effectiveRole} />
        )
      ) : activeTab === "groups" ? (
        <GroupsScreen
          profile={profile}
          role={effectiveRole === "incharge" ? "incharge" : "owner"}
          startAdding={createIntent === "group"}
          onStartDone={() => setCreateIntent(null)}
        />
      ) : activeTab === "posts" ? (
        <PostsScreen
          profile={profile}
          districts={districts}
          startWriting={createIntent === "post"}
          onStartDone={() => setCreateIntent(null)}
          canCreate={access?.can_create !== false}
          onNeedPlan={() => setPaywall(true)}
        />
      ) : activeTab === "incharges" ? (
        <InchargesBrowse profile={profile} districts={districts} />
      ) : activeTab === "notifications" ? (
        <NotificationsScreen
          profile={profile}
          onBack={() => setTab(notesFrom === "notifications" ? homeTab : notesFrom)}
          onOpenThread={(actor) => {
            setThreadWith({ id: actor });
            setTab("messages");
          }}
          onOpenBusiness={(id) => openBusiness(id)}
          onOpenWork={() => setTab(homeTab)}
          onOpenPost={(id) => openFocus("post", id)}
          onOpenJob={(id) => openFocus("job", id)}
        />
      ) : activeTab === "contractors" ? (
        <ContractorsList profile={profile} districts={districts} />
      ) : activeTab === "workers" ? (
        <Team
          profile={profile}
          districts={districts}
          onMessage={(id, name, role) => {
            // goTab clears the pending chat, so the chat is named after the tab is set.
            goTab("messages");
            setThreadWith({ id, name, role: role ?? "worker" });
          }}
        />
      ) : activeTab === "points" ? (
        effectiveRole === "customer" ? (
          // The customer's Points page is the post form itself: what the event is, how
          // many people, the food and the number the agents can call.
          <PostsScreen
            profile={profile}
            districts={districts}
            startWriting={createIntent === "post"}
            embedded
            ownList
            onStartDone={() => setCreateIntent(null)}
            canCreate={access?.can_create !== false}
            onNeedPlan={() => setPaywall(true)}
          />
        ) : workerPoints ? (
          // A worker does not write posts: his page is the work he takes.
          <WorkerHome
            profile={profile}
            districts={districts}
            mode="work"
            canVote={effectiveRole === "worker"}
            focusJob={focus?.kind === "job" ? focus.id : null}
            onProfileChange={loadProfile}
            onOpenProfile={() => setTab("profile")}
          />
        ) : (
          <>
            <ServicePoints
              profile={profile}
              districts={districts}
              startWriting={createIntent === "post"}
              onStartDone={() => setCreateIntent(null)}
              canCreate={access?.can_create !== false}
              onNeedPlan={() => setPaywall(true)}
            />
            {/* My posts is his own posts only: other people's posts are in the Home
                feed, never here. */}
          </>
        )
      ) : activeTab === "business" ? (
        <MyBusiness profile={profile} districts={districts} business={business} isAdmin={false} onBusinessChange={setBusiness} />
      ) : activeTab === "platform" ? (
        <MyBusiness profile={profile} districts={districts} business={business} isAdmin onBusinessChange={setBusiness} />
      ) : activeTab === "profile" ? (
        <WorkerHome
          profile={profile}
          districts={districts}
          mode="profile"
          onProfileChange={loadProfile}
          onOpenSettings={() => {
            setSettingsFrom(activeTab);
            goTab("settings");
          }}
        />
      ) : activeTab === "me" ? (
        effectiveRole === "worker" ? (
          <WorkerHome
            profile={profile}
            districts={districts}
            mode="profile"
            onProfileChange={loadProfile}
            onOpenSettings={() => {
              setSettingsFrom(activeTab);
              goTab("settings");
            }}
          />
        ) : (
          <>
            <MyProfile
              profile={profile}
              districts={districts}
              role={effectiveRole}
              business={business}
              onProfileChange={loadProfile}
              onOpenBusiness={() => setTab("business")}
              onOpenSettings={() => {
                setSettingsFrom(activeTab);
                goTab("settings");
              }}
            />
          </>
        )
      ) : activeTab === "messages" ? (
        <MessagesScreen profile={profile} openWith={threadWith} onOpened={() => setThreadWith(null)} />
      ) : (
        <AdminScreen districts={districts} />
      )}

      {/* The guide: once per role on the way in, and on demand after that. */}
      {guideOpen ? (
        <GuideCard
          role={profile.role}
          lang={readLang()}
          onClose={() => {
            try {
              localStorage.setItem("cc-guide-seen-" + profile.id, "1");
            } catch {
              // private mode: it may open again next time
            }
            setGuideOpen(false);
          }}
        />
      ) : activeTab === "home" && !businessId ? (
        <GuideButton onOpen={() => setGuideOpen(true)} />
      ) : null}

      {/* The way around the app lives at the bottom of the screen, the way a phone app does. */}
      <nav className="bottomnav" aria-label="Sections">
        {stripTabs.map((t) => {
          const on = stripTabs.some((s) => s.id === activeTab) ? activeTab === t.id : lastStrip.current === t.id;
          return (
            <button
              key={t.id}
              className={on ? "on" : ""}
              aria-current={on ? "page" : undefined}
              onClick={() => {
                // A tap on the tab he is already in takes him back out: an inner page
                // first walks back to the tab's own root, and the root goes Home.
                if (on) {
                  if (back) back.run();
                  else if (t.id !== homeTab) goTab(homeTab);
                  return;
                }
                goTab(t.id);
              }}
            >
              <TabIcon name={t.icon} />
              <span>{t.label}</span>
            </button>
          );
        })}
        {/* His own corner: the avatar sits at the right end of the bar, the way a phone app does. */}
        <IconBtn
          className={"navme" + (activeTab === "me" || activeTab === "profile" ? " on" : "")}
          label="Profile"
          onClick={() => {
            const meTab = tabs.some((t) => t.id === "me") ? "me" : "profile";
            // The same rule as the tabs: a second tap on his own corner goes Home.
            if ((activeTab === "me" || activeTab === "profile") && !back) {
              if (activeTab !== homeTab) goTab(homeTab);
              return;
            }
            setMeFrom(stripTabs.some((t) => t.id === activeTab) ? activeTab : lastStrip.current ?? homeTab);
            goTab(meTab);
          }}
        >
          {profile.avatar_url ? (
            <img className="avatar-img navavatar" src={profile.avatar_url} alt="" />
          ) : (
            <img className="avatar-img navavatar" src="./default-avatar.svg" alt="" />
          )}
        </IconBtn>
      </nav>
    </div>
  );
}

export type { Role };
