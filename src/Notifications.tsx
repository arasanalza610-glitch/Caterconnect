import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { useBackHandler } from "./back";
import { ROLE_LABEL, type Profile } from "./types";

type Note = {
  id: string;
  kind: string;
  actor_id: string | null;
  // Which role the notification came from, so one common list still says whose it is.
  role: string | null;
  business_id: string | null;
  // What the notification is about, so a tap opens that post or that job.
  post_id: string | null;
  job_id: string | null;
  title: string;
  body: string | null;
  created_at: string;
  read_at: string | null;
};

function when(iso: string) {
  const then = new Date(iso).getTime();
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + (mins === 1 ? " minute ago" : " minutes ago");
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours + (hours === 1 ? " hour ago" : " hours ago");
  const days = Math.round(hours / 24);
  if (days < 7) return days + (days === 1 ? " day ago" : " days ago");
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

// Notifications are their own thing: what happened around this account, newest first.
export function NotificationsScreen({
  profile,
  onBack,
  onOpenThread,
  onOpenBusiness,
  onOpenWork,
  onOpenPost,
  onOpenJob,
}: {
  profile: Profile;
  onBack: () => void;
  onOpenThread?: (actorId: string) => void;
  onOpenBusiness?: (businessId: string) => void;
  onOpenWork?: () => void;
  onOpenPost?: (postId: string) => void;
  onOpenJob?: (jobId: string) => void;
}) {
  const [rows, setRows] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useBackHandler("Back", onBack);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id,kind,actor_id,role,business_id,post_id,job_id,title,body,created_at,read_at")
        .eq("user_id", profile.id)
        // Inside a role you see that role's notifications only.
        .eq("role", profile.role)
        .order("created_at", { ascending: false })
        .limit(100);
      if (!alive) return;
      if (error) {
        setErr(error.message);
        setLoading(false);
        return;
      }
      const list = (data as Note[]) ?? [];
      setRows(list);
      setLoading(false);
      // Opening the list is reading it.
      const unread = list.filter((n) => !n.read_at).map((n) => n.id);
      if (unread.length > 0) {
        await supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", unread);
      }
    })();
    return () => {
      alive = false;
    };
  }, [profile.id]);

  return (
    <div>
      {err && <p className="err">{err}</p>}
      {loading && <></>}
      {!loading && rows.length === 0 && <p className="empty">Nothing yet.</p>}
      <div className="list">
        {rows.map((n) => {
          // A notification opens what it is about: a message opens that chat, a
          // visit opens that listing.
          const openThread = n.kind === "message" && !!n.actor_id && !!onOpenThread;
          const openListing = !!n.business_id && !!onOpenBusiness;
          // A new post opens that post; new work opens that job, where it can be taken.
          const openPost = (n.kind === "post" || n.kind === "poster") && !!n.post_id && !!onOpenPost;
          const openJob = !!n.job_id && !!onOpenJob;
          const openWork = !openJob && n.kind === "job" && !!onOpenWork;
          const canOpen = openThread || openListing || openWork || openPost || openJob;
          const inner = (
            <>
              <div style={{ minWidth: 0, textAlign: "left" }}>
                <div className="note-head">
                  <b>{n.title}</b>
                  {n.role && <span className="role-chip">{ROLE_LABEL[n.role as keyof typeof ROLE_LABEL] ?? n.role}</span>}
                </div>
                {n.body && <div className="meta">{n.body}</div>}
                <div className="meta">{when(n.created_at)}</div>
              </div>
              {!n.read_at && <span className="dot" />}
            </>
          );
          return canOpen ? (
            <button
              className={n.read_at ? "item note-row" : "item note-row note-unread"}
              key={n.id}
              onClick={() => {
                if (openThread) onOpenThread?.(n.actor_id as string);
                else if (openPost) onOpenPost?.(n.post_id as string);
                else if (openJob) onOpenJob?.(n.job_id as string);
                else if (openWork) onOpenWork?.();
                else if (openListing) onOpenBusiness?.(n.business_id as string);
              }}
            >
              {inner}
            </button>
          ) : (
            <div className={n.read_at ? "item" : "item note-unread"} key={n.id}>
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}
