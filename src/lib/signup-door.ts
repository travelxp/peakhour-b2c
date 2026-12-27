import { signupCta, type PlatformSignupMode, type SignupCta } from "@/lib/catalog";
import { trialStart, type TrialStart } from "@/lib/trial-copy";

/**
 * The signup door a marketing page shows, FAIL CLOSED: when the catalog could not be read (`knownMode` undefined) the
 * door is the plain "Get started" and no trial is promised anywhere (the button, the notes and the steps all agree),
 * exactly as Home does. One place so /pricing and /peaks cannot drift from it.
 */
export function signupDoor(knownMode: PlatformSignupMode | undefined, trialDays: number | null): {
  mode: PlatformSignupMode;
  cta: SignupCta;
  openSignup: boolean;
  when: TrialStart;
} {
  const mode = knownMode ?? "open";
  return {
    mode,
    cta: signupCta(mode, knownMode ? trialDays : null),
    openSignup: Boolean(knownMode) && mode === "open",
    when: trialStart(knownMode, trialDays),
  };
}
