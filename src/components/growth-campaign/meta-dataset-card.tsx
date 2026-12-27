"use client";

/**
 * Meta conversions dataset card: which dataset purchases from Facebook and Instagram ads are sent to. Lives under Growth › Tracking
 * (moved out of the old Meta panel on the Ads page, which Campaigns no longer carries).
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RoleFence } from "@/components/role-fence";
import { metaAdsApi, type MetaAdAccount } from "@/lib/api/meta-ads";
import { useAuth } from "@/providers/auth-provider";
import { metaAdsErrorMessage, metaAdAccountBareId, metaAdAccountOptionLabel } from "@/lib/meta-ads-view";

export function MetaDatasetCard({ accounts, defaultAccountId }: { accounts: MetaAdAccount[]; defaultAccountId: string | null }) {
  const queryClient = useQueryClient();
  // ★Business-scoped keys: a session that switches business must not see the last one's dataset.
  const businessId = useAuth().business?._id ?? "none";
  const [accountPick, setAccountPick] = useState<string>("");
  const [choice, setChoice] = useState<string>("");
  const [editing, setEditing] = useState(false);

  const selected = useQuery({
    queryKey: ["meta-ads-dataset", businessId, "selected"],
    queryFn: () => metaAdsApi.getSelectedDataset(),
    retry: false,
  });
  const current = selected.data?.selected ?? null;
  // The merchant's pick comes first, then the account the dataset in use belongs to (a change keeps it unless another is
  // picked), then the business's default.
  const account =
    accounts.find((a) => a.id === accountPick) ??
    (current ? accounts.find((a) => metaAdAccountBareId(a.id) === metaAdAccountBareId(current.adAccountId)) : undefined) ??
    accounts.find((a) => a.id === defaultAccountId) ??
    accounts[0]!;
  const datasets = useQuery({
    queryKey: ["meta-ads-dataset", businessId, "list", account.id],
    queryFn: () => metaAdsApi.listDatasets(account.id),
    enabled: editing,
    retry: false,
  });

  const save = useMutation({
    mutationFn: (v: { adAccountId: string; datasetId: string }) =>
      metaAdsApi.selectDataset(v.adAccountId, v.datasetId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["meta-ads-dataset"] });
      setEditing(false);
      setChoice("");
      setAccountPick("");
      toast.success("Purchases from Meta ads will be sent to that dataset.");
    },
    onError: (err) => toast.error(metaAdsErrorMessage(err, "Couldn't save that choice. Try again.")),
  });

  const options = datasets.data?.datasets ?? [];
  const chosen = options.find((d) => d.id === choice);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Target className="size-4" />
          Conversions dataset
        </CardTitle>
        <CardDescription>
          For each order that came from a click on a Meta ad, PeakHour sends Meta the
          order&apos;s value and currency, the click id Meta put on the link, and the
          customer&apos;s country, hashed — so Meta can credit your ads. No name, email or
          phone number is sent. Nothing is sent until you choose a dataset. This costs
          no Peaks.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {selected.isLoading ? (
          <Skeleton className="h-5 w-64" />
        ) : selected.isError ? (
          <p role="status">
            {metaAdsErrorMessage(selected.error, "Couldn't read which dataset is chosen.")}
          </p>
        ) : current ? (
          <p>
            Sending to <span className="font-medium">{current.name ?? current.id}</span>{" "}
            <span className="text-muted-foreground">
              (dataset {current.id}, ad account {current.adAccountId})
            </span>
          </p>
        ) : (
          <p className="text-muted-foreground">No dataset chosen — nothing is being sent.</p>
        )}

        {/* Choosing where purchases are sent changes what Meta is told: an editor's or above, as the api's role check. */}
        <RoleFence needs="edit" what="change the conversions dataset" className="space-y-2">
        {editing ? (
          <div className="space-y-2">
            {accounts.length > 1 ? (
              <Select
                value={account.id}
                onValueChange={(v) => {
                  setAccountPick(v);
                  setChoice("");
                }}
              >
                <SelectTrigger aria-label="Dataset ad account" className="w-80">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {metaAdAccountOptionLabel(a)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {datasets.isLoading ? (
              <Skeleton className="h-9 w-80" />
            ) : datasets.isError ? (
              <p role="status">
                {metaAdsErrorMessage(datasets.error, "Couldn't load this ad account's datasets.")}
              </p>
            ) : options.length === 0 ? (
              <p className="text-muted-foreground">
                This ad account has no datasets. Create one in Meta Events Manager first.
              </p>
            ) : (
              <Select value={choice} onValueChange={setChoice}>
                <SelectTrigger aria-label="Dataset" className="w-80">
                  <SelectValue placeholder="Choose a dataset" />
                </SelectTrigger>
                <SelectContent>
                  {options.map((d) => (
                    // ★AN UNAVAILABLE DATASET IS SHOWN, DISABLED, WITH ITS
                    //  REASON — the api's discovery deliberately does not
                    //  filter it, because a dataset that vanishes from a list
                    //  is indistinguishable from one that does not exist.
                    <SelectItem key={d.id} value={d.id} disabled={d.isUnavailable === true}>
                      {d.name}
                      {d.isUnavailable === true ? " — unavailable at Meta" : ""}
                      {d.lastFiredTime ? ` · last event ${d.lastFiredTime.slice(0, 10)}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={!chosen || save.isPending}
                aria-busy={save.isPending}
                onClick={() => chosen && save.mutate({ adAccountId: account.id, datasetId: chosen.id })}
              >
                {save.isPending ? "Saving…" : "Send conversions here"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  // Cancel forgets the pick, so the next edit starts from the dataset in use again.
                  setEditing(false);
                  setAccountPick("");
                  setChoice("");
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={selected.isError}>
            {current ? "Change dataset" : "Choose a dataset"}
          </Button>
        )}
        </RoleFence>

        {/* ⚠️The M-09 hazard, said where the merchant decides. Our event id
            cannot match the one the Facebook & Instagram sales channel's own
            Pixel sends, so a store running both reports each purchase twice. */}
        <p className="text-xs text-muted-foreground">
          If your store also runs Meta&apos;s own Pixel for purchases (for example through the
          Facebook &amp; Instagram sales channel on Shopify), Meta may count those purchases
          twice in this dataset.
        </p>
      </CardContent>
    </Card>
  );
}
