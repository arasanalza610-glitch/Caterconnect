import type { Role } from "./types";

export type TabIconName = "home" | "users" | "shop" | "bag" | "megaphone" | "chat" | "calendar" | "tool" | "plus";
export type RoleTab = { id: string; label: string; hidden?: boolean; icon?: TabIconName };

// A hidden tab is still reachable (an icon in the top bar, the profile circle or a
// card opens it) but it does not take a slot in the strip. Search and groups are
// always icon-opened pages, so no role keeps them in the strip: a page he opens
// from an icon shows that one thing and nothing else.
export function tabsForRole(role: Role): RoleTab[] {
  if (role === "owner") {
    return [
      { id: "home", label: "Home", icon: "home" },
      { id: "search", label: "Search", hidden: true },
    { id: "today", label: "Today", hidden: true },
      { id: "today", label: "Today", hidden: true },
      // The incharges list lives on Home now, so it keeps no slot in the strip.
      { id: "incharges", label: "Incharges", hidden: true },
      { id: "groups", label: "Groups", hidden: true },
      { id: "workers", label: "Team", icon: "users" },
      // An agent posts the work he passes down to incharges, so he keeps a Points tab
      // of his own, the same one an incharge has.
      { id: "points", label: "My posts", icon: "calendar" },
      { id: "messages", label: "Messages", icon: "chat" },
      { id: "me", label: "My details", hidden: true },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  if (role === "incharge") {
    return [
      { id: "home", label: "Home", icon: "home" },
      { id: "search", label: "Search", hidden: true },
    { id: "today", label: "Today", hidden: true },
      { id: "today", label: "Today", hidden: true },
      { id: "incharges", label: "Incharges", hidden: true },
      { id: "workers", label: "Team", icon: "users" },
      { id: "groups", label: "Groups", hidden: true },
      { id: "points", label: "My posts", icon: "calendar" },
      { id: "messages", label: "Messages", icon: "chat" },
      { id: "me", label: "My details", hidden: true },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  if (role === "worker") {
    return [
      { id: "home", label: "Home", icon: "home" },
      { id: "search", label: "Search", hidden: true },
    { id: "today", label: "Today", hidden: true },
      { id: "today", label: "Today", hidden: true },
      // Team sits right after Home, the same slot it has for every role.
      { id: "workers", label: "Team", icon: "users" },
      { id: "points", label: "Work", icon: "bag" },
      { id: "profile", label: "My profile", hidden: true },
      { id: "messages", label: "Messages", icon: "chat" },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  return [
    { id: "home", label: "Home", icon: "home" },
    { id: "search", label: "Find caterers", hidden: true },
    // A customer writes a post for the agents; the list itself is theirs only.
    { id: "posts", label: "Posts", hidden: true },
    // A customer's post form sits on Points, in the middle of the strip, and his own
    // posts sit on Work.
    { id: "points", label: "My posts", icon: "plus" },
    { id: "messages", label: "Messages", icon: "chat" },
    { id: "me", label: "My details", hidden: true },
    { id: "notifications", label: "Notifications", hidden: true },
  ];
}
