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
  // A customer deals with the agents: the workers' and the incharges' lists are not his.
  const onlyAgents = profile.role === "customer";
  const [pick, setPick] = useState<Pick>(onlyAgents ? "agents" : "workers");
  const label: Record<Pick, string> = { workers: "Workers", incharges: "Incharge", agents: "Agents" };
  if (onlyAgents) {
    return (
      <div>
        <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>Agents</h2>
        <ContractorsList profile={profile} districts={districts} />
      </div>
    );
  }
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
