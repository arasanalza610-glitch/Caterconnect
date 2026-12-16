import { createContext, useContext } from "react";
import type { Role } from "./types";

export const VIEW_AS_KEY = "cc-view-as";

export const PREVIEW_SHORT = "Preview only: turned off while you view another role.";

export const PREVIEW_NOTE =
  "You are seeing the site as another role. Anything that would change real data is turned off here.";

export const VIEW_ROLES: { id: Role; label: string }[] = [
  { id: "worker", label: "Worker" },
  { id: "owner", label: "Contractor" },
  { id: "incharge", label: "Incharge" },
  { id: "customer", label: "Customer" },
];

export const PreviewContext = createContext(false);

export function usePreview() {
  return useContext(PreviewContext);
}

export type RoleTab = { id: string; label: string; hidden?: boolean };

// A hidden tab is still reachable (the profile circle opens it) but it does not
// take a slot in the strip.
export function tabsForRole(role: Role): RoleTab[] {
  if (role === "owner") {
    return [
      { id: "search", label: "Search" },
      { id: "incharges", label: "Incharges" },
      { id: "groups", label: "Groups" },
      { id: "business", label: "My business" },
      { id: "messages", label: "Messages" },
      { id: "me", label: "My details", hidden: true },
    ];
  }
  if (role === "incharge") {
    return [
      { id: "search", label: "Search" },
      { id: "workers", label: "Workers" },
      { id: "groups", label: "Groups" },
      { id: "points", label: "Service points" },
      { id: "messages", label: "Messages" },
      { id: "me", label: "My details", hidden: true },
    ];
  }
  if (role === "worker") {
    return [
      { id: "search", label: "Search" },
      { id: "points", label: "Service points" },
      { id: "profile", label: "My profile", hidden: true },
      { id: "messages", label: "Messages" },
    ];
  }
  return [
    { id: "search", label: "Find caterers" },
    { id: "messages", label: "Messages" },
    { id: "me", label: "My details", hidden: true },
  ];
}
