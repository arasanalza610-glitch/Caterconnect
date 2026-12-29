// Whether this person's role may reach people right now. A plan covers it, and so
// does the free first order: until one order is taken there is nothing to pay for.
// When it is false the work still shows, but Call, Message and the customer's number
// stay hidden.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export function useContactOk() {
  const [ok, setOk] = useState(true);
  useEffect(() => {
    let live = true;
    void supabase.rpc("contact_ok").then(({ data }) => {
      if (live && data === false) setOk(false);
    });
    return () => {
      live = false;
    };
  }, []);
  return ok;
}
