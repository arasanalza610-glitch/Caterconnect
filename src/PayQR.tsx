// The payment QR: a picture of a person's own UPI QR, shown on their card so the
// person who has to pay them can scan it. The picture is the source of truth; the
// Pay button opens it full size to be scanned from another phone.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export function PayQR({ userId, name }: { userId: string; name?: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      // Read through the one narrow call that returns only the picture's address.
      const { data } = await supabase.rpc("payment_qr", { p_user: userId });
      if (!alive) return;
      setUrl((data as string | null) || null);
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  if (!loaded) return null;
  if (!url) {
    return (
      <div className="payqr">
        <div className="payqr-empty">No payment QR yet</div>
      </div>
    );
  }

  return (
    <div className="payqr">
      <img className="payqr-img" src={url} alt="Payment QR" onClick={() => setBig(true)} />
      <button type="button" className="small" onClick={() => setBig(true)}>
        Pay
      </button>
      {big && (
        <div className="gviewer" onClick={() => setBig(false)}>
          <div style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <img src={url} alt="Payment QR" style={{ maxWidth: "min(88vw, 420px)", borderRadius: 12, background: "#fff", padding: 8 }} />
            <div className="sub" style={{ margin: "10px 0 6px" }}>{name ? name + "'s payment QR" : "Payment QR"}</div>
            <button type="button" className="ghost" onClick={() => setBig(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
