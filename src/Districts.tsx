import { useState } from "react";
import type { District } from "./types";

// A person can work in two or three districts, or in all of them. The choice lives in
// the profile; the pages then show only what is inside those districts.
export function DistrictPicker({
  districts,
  value,
  onChange,
}: {
  districts: District[];
  value: number[];
  onChange: (v: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const names = value.map((id) => districts.find((d) => d.id === id)?.name).filter(Boolean) as string[];
  const summary = names.length === 0 ? "All districts" : names.join(", ");

  return (
    <>
      <label>District</label>
      <button
        className="ghost"
        style={{ textAlign: "left", marginTop: 0 }}
        onClick={() => setOpen(true)}
      >
        {summary}
      </button>
      {open && (
        <div className="sheet" onClick={() => setOpen(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2 style={{ margin: 0 }}>Districts</h2>
              <button className="link sheet-x" onClick={() => setOpen(false)}>Done</button>
            </div>
            <p className="sub" style={{ margin: "6px 0 10px" }}>
              Pick the districts you work in. Pick none to see everything.
            </p>
            <button
              className={"chip" + (value.length === 0 ? " on" : "")}
              style={{ width: "auto" }}
              onClick={() => onChange([])}
            >
              All districts
            </button>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10, maxHeight: "55vh", overflowY: "auto" }}>
              {districts.map((d) => {
                const on = value.includes(d.id);
                return (
                  <button
                    key={d.id}
                    className={"chip" + (on ? " on" : "")}
                    style={{ width: "auto" }}
                    onClick={() => onChange(on ? value.filter((x) => x !== d.id) : [...value, d.id])}
                  >
                    {d.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// What this person is allowed to see: the districts they picked. An account with no
// pick at all falls back to its one district, and no district means everything.
export function viewDistricts(profile: { district_ids?: number[] | null; district_id: number | null }): number[] {
  const list = (profile.district_ids ?? []).filter((n) => typeof n === "number");
  if (list.length > 0) return list;
  return profile.district_id ? [profile.district_id] : [];
}

export function inDistricts<T>(rows: T[], ids: number[], get: (row: T) => number | null): T[] {
  if (ids.length === 0) return rows;
  return rows.filter((r) => {
    const d = get(r);
    return d != null && ids.includes(d);
  });
}

export function districtNames(districts: District[], ids: number[]): string {
  return ids.map((id) => districts.find((d) => d.id === id)?.name).filter(Boolean).join(", ");
}
