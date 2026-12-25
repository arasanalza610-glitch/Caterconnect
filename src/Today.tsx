import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { istToday, prettyDate } from "./types";
import type { District, Job, Profile } from "./types";

// What is happening today, in one place: the events, where they are, how many people
// and which area. A man opens this in the morning and knows his day.
export function Today({ profile, districts }: { profile: Profile; districts: District[] }) {
  const [rows, setRows] = useState<Job[]>([]);
  const [where, setWhere] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const today = istToday();
      const { data } = await supabase
        .from("jobs")
        .select("*")
        .eq("work_date", today)
        .or(`owner_id.eq.${profile.id},claimed_by.eq.${profile.id}`)
        .order("work", { ascending: true })
        .limit(100);
      if (!alive) return;
      const list = (data as Job[]) ?? [];
      setRows(list);
      if (list.length > 0) {
        const { data: ad } = await supabase
          .from("job_address")
          .select("job_id,address_text,address_door,address_landmark")
          .in("job_id", list.map((j) => j.id));
        const map: Record<string, string> = {};
        ((ad as { job_id: string; address_text: string | null; address_door: string | null; address_landmark: string | null }[]) ?? []).forEach((r) => {
          const line = [r.address_door, r.address_text, r.address_landmark].filter(Boolean).join(", ");
          if (line) map[r.job_id] = line;
        });
        setWhere(map);
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [profile.id]);

  if (loading) return <></>;
  if (rows.length === 0) return <p className="empty">No event today.</p>;

  return (
    <div className="list">
      {rows.map((j) => (
        <div className="item" key={j.id}>
          <div style={{ color: "var(--brand)", fontWeight: 700, fontSize: 15 }}>{prettyDate(j.work_date)}</div>
          <h3 style={{ marginTop: 4 }}>{j.work}</h3>
          <div className="meta">
            {[j.area, districts.find((d) => d.id === j.district_id)?.name].filter(Boolean).join(" · ")}
          </div>
          {where[j.id] && (
            <div className="meta" style={{ marginTop: 2 }}>
              <span style={{ color: "var(--text)" }}>Place: </span>
              {where[j.id]}
            </div>
          )}
          <div className="meta" style={{ marginTop: 2 }}>{`${j.people_needed} people`}</div>
        </div>
      ))}
    </div>
  );
}
