import type { Role } from "./types";

export type RoleTab = { id: string; label: string; hidden?: boolean };

// A hidden tab is still reachable (the profile circle or a card opens it) but it
// does not take a slot in the strip.
export function tabsForRole(role: Role): RoleTab[] {
  if (role === "owner") {
    return [
      { id: "search", label: "Search" },
      { id: "incharges", label: "Incharges" },
      { id: "contractors", label: "Contractors" },
      { id: "groups", label: "Groups" },
      { id: "business", label: "My business" },
      { id: "messages", label: "Messages" },
      { id: "me", label: "My details", hidden: true },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  if (role === "incharge") {
    return [
      { id: "search", label: "Search" },
      { id: "incharges", label: "Incharges" },
      { id: "workers", label: "Workers" },
      { id: "groups", label: "Groups" },
      { id: "points", label: "Service points" },
      { id: "messages", label: "Messages" },
      { id: "me", label: "My details", hidden: true },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  if (role === "worker") {
    return [
      { id: "search", label: "Search" },
      { id: "points", label: "Service points" },
      { id: "profile", label: "My profile", hidden: true },
      { id: "messages", label: "Messages" },
      { id: "notifications", label: "Notifications", hidden: true },
    ];
  }
  return [
    { id: "search", label: "Find caterers" },
    { id: "messages", label: "Messages" },
    { id: "me", label: "My details", hidden: true },
    { id: "notifications", label: "Notifications", hidden: true },
  ];
}
