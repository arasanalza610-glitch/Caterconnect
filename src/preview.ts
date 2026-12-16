import type { Role } from "./types";

export type RoleTab = { id: string; label: string; hidden?: boolean; icon?: "message" };

// A hidden tab is still reachable (an icon in the top bar, the profile circle or a
// card opens it) but it does not take a slot in the strip. Search and groups are
// always icon-opened pages, so no role keeps them in the strip: a page he opens
// from an icon shows that one thing and nothing else.
export function tabsForRole(role: Role): RoleTab[] {
  if (role === "owner") {
    return [
      { id: "search", label: "Search", hidden: true },
      { id: "incharges", label: "Incharges" },
      { id: "contractors", label: "Agents" },
      { id: "groups", label: "Groups", hidden: true },
      { id: "business", label: "Business" },
      { id: "posts", label: "Posts" },
      { id: "messages", label: "Messages", icon: "message" },
      { id: "me", label: "My details", hidden: true },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  if (role === "incharge") {
    return [
      { id: "search", label: "Search", hidden: true },
      { id: "incharges", label: "Incharges" },
      { id: "workers", label: "Workers" },
      { id: "groups", label: "Groups", hidden: true },
      { id: "points", label: "Points" },
      { id: "posts", label: "Posts" },
      { id: "messages", label: "Messages", icon: "message" },
      { id: "me", label: "My details", hidden: true },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  if (role === "worker") {
    return [
      { id: "search", label: "Search", hidden: true },
      { id: "points", label: "Work" },
      { id: "profile", label: "My profile", hidden: true },
      { id: "posts", label: "Posts" },
      { id: "messages", label: "Messages", icon: "message" },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  return [
    { id: "search", label: "Find caterers", hidden: true },
    { id: "posts", label: "Posts" },
    { id: "messages", label: "Messages", icon: "message" },
    { id: "me", label: "My details", hidden: true },
    { id: "notifications", label: "Notifications", hidden: true },
  ];
}
