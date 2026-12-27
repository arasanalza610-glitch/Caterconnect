// One star control, used wherever a person has to give a star for a closed event:
// the agent to his incharge, the incharge to each worker. It says what it did, and
// it never shows a second time for the same event.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export function StarGive({
  kind,
  personId,
  jobId,
  name,
}: {
  kind: "worker" | "incharge";
  personId: string;
  jobId: string;
  name?: string | null;
}) {
  // The value that was awarded for this person on this event, or null when none.
  const [given, setGiven] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase
        .from(kind === "worker" ? "worker_stars" : "incharge_stars")
        .select("stars")
        .eq("given_by", (await supabase.auth.getUser()).data.user?.id ?? "")
        .eq(kind === "worker" ? "worker_id" : "incharge_id", personId)
        .eq("work_id", jobId)
        .limit(1);
      if (alive) {
        const row = ((data as { stars: number }[]) ?? [])[0];
        setGiven(row ? row.stars ?? 1 : null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [kind, personId, jobId]);

  const give = async (stars: number) => {
    setBusy(true);
    setErr("");
    const me = (await supabase.auth.getUser()).data.user?.id ?? "";
    const { error } =
      kind === "worker"
        ? await supabase.from("worker_stars").insert({ worker_id: personId, given_by: me, stars, work_id: jobId })
        : await supabase.from("incharge_stars").insert({ incharge_id: personId, given_by: me, stars, work_id: jobId });
    setBusy(false);
    // The star for this person on this event is already there: that is the same
    // thing this tap wanted, so it is done, not an error. A refused row is said in
    // words; a database message never goes on the screen.
    if (error) {
      if ((error as { code?: string }).code === "23505") {
        setGiven(stars);
        return;
      }
      return setErr("That star could not be saved. Try again.");
    }
    setGiven(stars);
  };

  if (given) {
    return (
      <span className="tag" style={{ color: "var(--ok)" }}>
        {"★".repeat(given) + " Star given" + (name ? " to " + name : "")}
      </span>
    );
  }

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span className="meta">{name ? "Star for " + name : "Give a star"}</span>
      {/* One award per person per event, and the giver picks how many: 3 is the
          normal one, so it is the bright tap; 1 and 2 stay there for a smaller award. */}
      {[1, 2, 3].map((n) => (
        <button
          key={n}
          type="button"
          className="link tiny"
          style={{ width: "auto", margin: 0, padding: "0 1px", fontSize: n === 3 ? 20 : 17, opacity: n === 3 ? 1 : 0.6 }}
          disabled={busy}
          aria-label={"Give " + n + " star" + (n > 1 ? "s" : "")}
          onClick={() => void give(n)}
        >
          ★
        </button>
      ))}
      {err && <span className="meta" style={{ color: "#fca5a5" }}>{err}</span>}
    </span>
  );
}
