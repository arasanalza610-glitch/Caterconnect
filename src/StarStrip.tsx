// The row of round faces at the top of Home: the people this role deals with, best
// starred first, one line that scrolls sideways and never wraps.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { initials, starText, ROLE_LABEL } from "./types";
import { inDistricts, viewDistricts } from "./Districts";
import type { District, Profile } from "./types";
import { PayQR } from "./PayQR";

type Person = {
  id: string;
  name: string;
  role: string;
  area: string | null;
  district_id: number | null;
  avatar_url: string | null;
  star_total: number;
  events_worked: number;
};

export function StarStrip({
  profile,
  districts,
}: {
  profile: Profile;
  districts: District[];
}) {
  const [people, setPeople] = useState<Person[]>([]);
  const [open, setOpen] = useState<Person | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.rpc("star_strip", { p_role: profile.role, p_district: null });
      if (!alive) return;
      const ids = viewDistricts(profile);
      const list = inDistricts((data as Person[]) ?? [], ids, (p) => p.district_id).filter(
        (p) => p.id !== profile.id
      );
      setPeople(list.slice(0, 14));
    })();
    return () => {
      alive = false;
    };
  }, [profile.id, profile.role]);

  if (people.length === 0) return null;
  const districtName = (id: number | null) => districts.find((d) => d.id === id)?.name ?? "";

  return (
    <>
      <div className="stripx">
        <div className="stripx-head">Top stars</div>
        <div className="strip">
          {people.map((p) => (
            <button key={p.id} className="strip-item" type="button" onClick={() => setOpen(p)}>
              <span className="strip-ring">
                {p.avatar_url ? (
                  <img src={p.avatar_url} alt="" />
                ) : (
                  <span className="strip-empty">{initials(p.name)}</span>
                )}
                <span className="strip-badge">★ {p.star_total}</span>
              </span>
              <span className="strip-name">{(p.name || ROLE_LABEL[p.role as keyof typeof ROLE_LABEL] || "").split(" ")[0]}</span>
              <span className="strip-role">
                {p.events_worked > 0 ? p.events_worked + (p.events_worked === 1 ? " event" : " events") : ROLE_LABEL[p.role as keyof typeof ROLE_LABEL] ?? ""}
              </span>
            </button>
          ))}
        </div>
      </div>

      {open && (
        <div className="sheet" onClick={() => setOpen(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              {open.avatar_url ? (
                <img className="avatar big" src={open.avatar_url} alt="" />
              ) : (
                <div className="avatar big empty-avatar">{initials(open.name)}</div>
              )}
              <div style={{ minWidth: 0 }}>
                <h2 style={{ margin: 0 }}>{open.name || ROLE_LABEL[open.role as keyof typeof ROLE_LABEL]}</h2>
                <div className="meta">
                  {[ROLE_LABEL[open.role as keyof typeof ROLE_LABEL], open.area, districtName(open.district_id)]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <button className="ghost small sheet-x" onClick={() => setOpen(null)} aria-label="Close">Close</button>
            </div>
            <div className="stars" style={{ marginTop: 10, fontSize: 18 }}>{starText(open.star_total)}</div>
            <PayQR userId={open.id} name={open.name} />
            <p className="sub" style={{ margin: "6px 0 0" }}>
              {open.star_total} star{open.star_total === 1 ? "" : "s"} · {open.events_worked} event
              {open.events_worked === 1 ? "" : "s"} worked
            </p>
          </div>
        </div>
      )}
    </>
  );
}
