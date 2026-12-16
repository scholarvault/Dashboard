/**
 * Settings → Privacy: "Save my chats to improve answers" (13 Dec 2026). The value is
 * user_profiles.notification_preferences.ai_training (default on), read by the Worker before it saves a turn
 * (worker/ai-learn.ts). Explained here only; the chat itself carries no notice.
 */
import { useEffect, useState } from "react";
import { MessageSquareText } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/hairline/toast-stack";
import { usePost, useTokenGetter } from "@/app/api";

export const AI_TRAINING_ICON = MessageSquareText;

export function useAiTraining() {
  const getToken = useTokenGetter();
  const post = usePost();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const t = await getToken();
        const r = await fetch("/api/chat/privacy", { headers: t ? { Authorization: `Bearer ${t}` } : {} });
        const j = (await r.json().catch(() => ({}))) as { aiTraining?: boolean };
        if (live) setOn(j.aiTraining !== false);
      } catch {
        if (live) setOn(true);
      }
    })();
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = async (next: boolean) => {
    const before = on;
    setOn(next);
    try {
      await post("/chat/privacy", { aiTraining: next });
      toast.success(next ? "Chats help improve answers" : "Chats are no longer saved", { description: next ? "Thanks. You can turn this off at any time." : "New questions aren't kept. Ratings you send still reach us." });
    } catch (e) {
      setOn(before);
      toast.error("That didn't save", { description: e instanceof Error ? e.message : "Try again in a moment." });
    }
  };
  return { on, set };
}

export const aiTrainingHint = (on: boolean | null) =>
  on === false
    ? "Off: your questions and answers in Ask AI aren't kept. Thumbs and \"Tell us\" reports you send still reach us."
    : "Your questions, the answers and which tools ran are kept so we can fix wrong or missing answers. Never shared or sold; files you attach are not kept.";

export function AiTrainingSwitch({ on, set }: { on: boolean | null; set: (v: boolean) => void }) {
  return <Switch checked={on !== false} disabled={on === null} onCheckedChange={set} aria-label="Save my chats to improve answers" />;
}
