import { useState } from "react";
import type { District, Profile } from "./types";
import { InchargeWorkers } from "./Incharge";
import { InchargesBrowse, ContractorsList } from "./Contractor";

// One place for the people around him: the workers, the incharges and the agents.
// Each choice is the same list the app already had, with the full profile behind a tap.
type Pick = "workers" | "incharges" | "agents";

export function Team({
  profile,
  districts,
  onMessage,
}: {
  profile: Profile;
  districts: District[];
  onMessage: (id: string, name: string) => void;
}) {
  // Every role sees the same three lists: the workers, the incharges and the agents.
  const [pick, setPick] = useState<Pick>("workers");
  const label: Record<Pick, string> = { workers: "Workers", incharges: "Incharge", agents: "Agents" };
  return (
    <div>
      <div className="card" style={{ paddingTop: 10, paddingBottom: 10 }}>
        {(["workers", "incharges", "agents"] as Pick[]).map((p) => (
          <button
            key={p}
            className={"chip" + (pick === p ? " on" : "")}
            style={{ width: "auto" }}
            onClick={() => setPick(p)}
          >
            {label[p]}
          </button>
        ))}
      </div>
      {pick === "workers" && <InchargeWorkers profile={profile} districts={districts} onMessage={onMessage} />}
      {pick === "incharges" && <InchargesBrowse profile={profile} districts={districts} />}
      {pick === "agents" && <ContractorsList profile={profile} districts={districts} />}
    </div>
  );
}
