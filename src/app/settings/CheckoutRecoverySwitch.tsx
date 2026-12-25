import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMe, usePost, useTokenGetter } from "@/app/api";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/hairline/toast-stack";

type Preference = { enabled: boolean };

export function CheckoutRecoverySwitch() {
  const me = useMe();
  const token = useTokenGetter();
  const post = usePost();
  const cache = useQueryClient();
  const key = ["checkout-recovery-preference", me.data?.userId];
  const live = me.live && Boolean(me.data?.userId);
  const q = useQuery({
    queryKey: key,
    enabled: live,
    queryFn: async () => {
      const t = await token();
      const res = await fetch("/api/billing/checkout-recovery/preferences", { headers: t ? { Authorization: `Bearer ${t}` } : {}, cache: "no-store" });
      if (!res.ok) throw new Error("Could not read your checkout reminder preference.");
      const data = await res.json() as Preference;
      if (typeof data.enabled !== "boolean") throw new Error("Invalid preference response.");
      return data;
    },
  });
  const change = useMutation({
    mutationFn: async (enabled: boolean) => {
      const result = await post<Preference>("/billing/checkout-recovery/preferences", { enabled });
      if (typeof result.enabled !== "boolean") throw new Error("The saved preference could not be confirmed.");
      return result;
    },
    onSuccess: (result) => {
      cache.setQueryData(key, result);
      toast.success(result.enabled ? "Checkout reminders enabled" : "Checkout reminders turned off");
    },
    onError: () => toast.error("Preference couldn't be saved", { description: "Your previous setting is unchanged. Try again." }),
  });
  if (!live) return <span className="text-[11px] text-ink-3">Sign in to manage</span>;
  return (
    <div className="flex items-center gap-2">
      {q.isError && <button type="button" className="text-[11px] text-ink-3 underline" onClick={() => void q.refetch()}>Try again</button>}
      <Switch checked={q.data?.enabled === true} disabled={!q.data || q.isError || change.isPending} onCheckedChange={(enabled) => change.mutate(enabled)} aria-label="Checkout recovery reminders" />
    </div>
  );
}