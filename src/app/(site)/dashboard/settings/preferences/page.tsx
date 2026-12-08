"use client";

import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/providers/auth-provider";
import { updateProfile, type UserPreferences } from "@/lib/auth";
import { useLocale } from "@/hooks/use-locale";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Globe, CalendarDays, Check } from "lucide-react";
import { AvatarPicker } from "@/components/dashboard/avatar-picker";
import { InboxAlertsCard } from "@/components/inbox/inbox-alerts-card";
import { HelpfulEmailsCard } from "@/components/settings/helpful-emails-card";

const DATE_FORMAT_OPTIONS = [
  { value: "__browser__", label: "Browser default" },
  { value: "DD/MM/YYYY", label: "DD/MM/YYYY (31/12/2026)" },
  { value: "MM/DD/YYYY", label: "MM/DD/YYYY (12/31/2026)" },
  { value: "YYYY-MM-DD", label: "YYYY-MM-DD (2026-12-31)" },
  { value: "DD-MM-YY ddd", label: "DD-MM-YY ddd (31-12-26 Wed)" },
] as const;

export default function PreferencesPage() {
  const { user, refreshUser, org, orgs } = useAuth();
  const role = orgs.find((o) => o._id === org?._id)?.role ?? null;
  const { formatDate } = useLocale();
  const prefs = user?.preferences;
  const [saving, setSaving] = useState(false);
  const [dateFormat, setDateFormat] = useState(prefs?.dateFormat || "__browser__");

  const hasChanges =
    (dateFormat === "__browser__" ? undefined : dateFormat) !== prefs?.dateFormat;

  async function handleSave() {
    if (!user?.name) return;
    setSaving(true);
    try {
      await updateProfile({
        name: user.name,
        // Time zone and number format are saved on General; keep whatever is stored there.
        preferences: {
          ...(prefs ?? {}),
          dateFormat: dateFormat === "__browser__" ? undefined : dateFormat as UserPreferences["dateFormat"],
        },
      });
      await refreshUser();
      toast.success("Preferences saved");
    } catch {
      toast.error("Failed to save preferences");
    } finally {
      setSaving(false);
    }
  }

  const previewDate = new Date();

  return (
    <PageShell width="narrow">
      <PageHeader
        title="Preferences"
        description="How you appear, and how dates are shown"
      />

      {/* ★ABOVE THE FORMATTING CARD, AND ON THIS PAGE RATHER THAN SETTINGS →
          General. Everything here is scoped to the signed-in USER; General is
          scoped to the ORG (its name, category, budget, taxonomy). An avatar
          on that page would be the only personal control in a room full of
          business ones, and a teammate changing it would look like it changed
          for the company. */}
      <AvatarPicker />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle>Display Preferences</CardTitle>
              <CardDescription>
                Customise how dates are written
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-2 sm:grid-cols-2 sm:items-center">
            <div>
              <Label className="flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                Date format
              </Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                Preview: {formatDate(previewDate)}
              </p>
            </div>
            <Select value={dateFormat} onValueChange={setDateFormat}>
              <SelectTrigger aria-label="Date format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DATE_FORMAT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <p className="text-xs text-muted-foreground">
            Time zone and number format are set in{" "}
            <Link href="/dashboard/settings" className="underline underline-offset-2">Settings &gt; General</Link>.
          </p>

          {hasChanges && (
            <div className="flex justify-end pt-2">
              <Button onClick={handleSave} disabled={saving} size="sm" className="gap-1.5">
                {saving ? "Saving..." : <><Check className="h-3.5 w-3.5" /> Save preferences</>}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Inbox phase 1: personal, like everything on this page; owners and admins only, as they are who the emails go to. */}
      <InboxAlertsCard role={role} />

      {/* PE-14: the business's weekly listings summary and tips. A BUSINESS setting (an owner or admin changes it), the one the email's opt-out link also moves. */}
      <HelpfulEmailsCard role={role} />
    </PageShell>
  );
}
