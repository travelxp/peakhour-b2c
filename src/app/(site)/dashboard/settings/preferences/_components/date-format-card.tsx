"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/providers/auth-provider";
import { updateProfile, type UserPreferences } from "@/lib/auth";
import { useLocale } from "@/hooks/use-locale";

export const BROWSER_DEFAULT = "__browser__";

export const DATE_FORMAT_OPTIONS = [
  { value: BROWSER_DEFAULT, label: "Browser default" },
  { value: "DD/MM/YYYY", label: "DD/MM/YYYY (31/12/2026)" },
  { value: "MM/DD/YYYY", label: "MM/DD/YYYY (12/31/2026)" },
  { value: "YYYY-MM-DD", label: "YYYY-MM-DD (2026-12-31)" },
  { value: "DD-MM-YY ddd", label: "DD-MM-YY ddd (31-12-26 Wed)" },
] as const;

/**
 * Settings > Preferences: how dates are written. Like the other cards on the page it SAVES AT ONCE: the page has no Save button, so every
 * control behaves the same way. The select shows what is stored, never a guess, so a failed save leaves it where it was.
 *
 * ★"Browser default" can be shown but not chosen once a format is stored: the api cannot clear `dateFormat` (its schema has no null for it,
 * and an absent key is a merge no-op), so the option is disabled with its reason rather than pretending to work.
 */
export function DateFormatCard() {
  const { user, refreshUser } = useAuth();
  const { formatDate } = useLocale();
  const [saving, setSaving] = useState<string | null>(null);
  const stored = user?.preferences?.dateFormat ?? BROWSER_DEFAULT;
  const shown = saving ?? stored;

  async function change(next: string) {
    if (saving || next === stored) return;
    // the api requires a name on every profile write: say so rather than a select that snaps back with no reason
    if (!user?.name) return void toast.error("Add your name to your profile first, then try again.");
    if (next === BROWSER_DEFAULT) return;
    setSaving(next);
    try {
      await updateProfile({ name: user.name, preferences: { dateFormat: next as UserPreferences["dateFormat"] } });
    } catch {
      toast.error("Couldn't save that. Try again in a moment.");
      setSaving(null);
      return;
    }
    // saved. A refresh that fails only leaves the old value showing until the next load: that is not "couldn't save".
    await refreshUser().catch(() => undefined);
    setSaving(null);
    toast.success("Date format saved");
  }

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <div className="flex items-start gap-2">
          <CalendarDays aria-hidden className="mt-0.5 h-5 w-5 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <CardTitle>Dates</CardTitle>
            <CardDescription>Choose how dates are written. Saved when you change it.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2 sm:items-center">
          <div>
            <Label htmlFor="date-format">Date format</Label>
            <p className="mt-0.5 text-xs text-muted-foreground">Preview: {formatDate(new Date())}</p>
          </div>
          <Select value={shown} onValueChange={(v) => void change(v)} disabled={saving !== null}>
            <SelectTrigger id="date-format" aria-label="Date format">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DATE_FORMAT_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} disabled={opt.value === BROWSER_DEFAULT && stored !== BROWSER_DEFAULT}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">
          Time zone and number format are set in <Link href="/dashboard/settings" className="underline underline-offset-2">Settings &gt; General</Link>.
        </p>
      </CardContent>
    </Card>
  );
}
