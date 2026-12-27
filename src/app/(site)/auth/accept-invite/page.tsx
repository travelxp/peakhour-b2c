"use client";

import { useEffect, useState, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { acceptInvite, sendMagicLink } from "@/lib/auth";
import { useAuth } from "@/providers/auth-provider";
import { CheckCircle2, XCircle, Mail, Loader2 } from "lucide-react";
import { KitAuthCard, KitAuthHead, KitNotice } from "@/components/concept/kit/kit-auth";
import { Suspense } from "react";
import { HOME_ROUTE } from "@/lib/nav-home";

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={
      <div className="kit-auth-main" role="status">
        <Loader2 className="kit-spin" aria-hidden width={32} height={32} />
        <span className="sr-only">Loading</span>
      </div>
    }>
      <AcceptInviteContent />
    </Suspense>
  );
}

function AcceptInviteContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { refreshUser } = useAuth();

  const token = params.get("token");
  const email = params.get("email");

  const [status, setStatus] = useState<
    "loading" | "joined" | "signup" | "error"
  >("loading");
  const [message, setMessage] = useState("");
  const [orgName, setOrgName] = useState("");
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [sendError, setSendError] = useState("");
  const calledRef = useRef(false);

  useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;

    if (!token || !email) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time validation of URL search params on mount; necessary to surface the error UI
      setStatus("error");
      setMessage("This invitation link is incomplete. Ask the person who invited you to send it again.");
      return;
    }

    let redirectTimer: ReturnType<typeof setTimeout>;

    (async () => {
      try {
        const res = await acceptInvite(token, email);
        if (res.status === "joined") {
          setStatus("joined");
          setMessage(res.message);
          await refreshUser();
          redirectTimer = setTimeout(() => router.push(HOME_ROUTE), 2000);
        } else if (res.status === "signup_required") {
          setStatus("signup");
          setMessage(res.message);
          setOrgName(res.orgName || "the team");
        } else {
          setStatus("error");
          setMessage(res.message || "Something went wrong");
        }
      } catch (err: unknown) {
        setStatus("error");
        const message =
          err instanceof Error ? err.message : "";
        setMessage(
          message || "This invitation has expired or was already used. Ask for a new one."
        );
      }
    })();

    return () => clearTimeout(redirectTimer);
  }, [token, email, refreshUser, router]);

  const handleSignup = async () => {
    if (!email) return;
    setSendError("");
    try {
      await sendMagicLink(email);
      setMagicLinkSent(true);
    } catch {
      // the cause (a network or API string) is not copy a person can act on
      setSendError("The sign-in link didn’t send. Try again in a moment.");
    }
  };

  return (
    <div className="kit-auth-main">
      <KitAuthCard>
        {status === "loading" && (
          <div role="status" className="kit-auth-wait">
            <Loader2 className="kit-spin" aria-hidden width={36} height={36} />
            <h1>Opening your invitation…</h1>
          </div>
        )}

        {status === "joined" && (
          <>
            <KitAuthHead icon={CheckCircle2} tone="ok" title="You’ve joined the team">
              <span role="status">{message}</span>
            </KitAuthHead>
            <p className="kit-auth-lede">Taking you to your dashboard…</p>
          </>
        )}

        {status === "signup" && !magicLinkSent && (
          <>
            <KitAuthHead icon={Mail} title={<>You&apos;re invited to {orgName}</>}>
              Create your account to join. We&apos;ll email a sign-in link to{" "}
              <strong>{email}</strong>.
            </KitAuthHead>
            {sendError && (
              <KitNotice tone="bad" role="alert">
                {sendError}
              </KitNotice>
            )}
            <div className="kit-auth-actions">
              <button type="button" className="btn dk" onClick={handleSignup}>
                Send sign-in link
              </button>
            </div>
          </>
        )}

        {status === "signup" && magicLinkSent && (
          <KitAuthHead icon={CheckCircle2} tone="ok" title="Check your email">
            We sent a sign-in link to <strong>{email}</strong>. Open it
            to create your account and join {orgName}.
          </KitAuthHead>
        )}

        {status === "error" && (
          <>
            <KitAuthHead icon={XCircle} tone="bad" title="This invitation can’t be used">
              <span role="alert">{message}</span>
            </KitAuthHead>
            <div className="kit-auth-actions">
              <button type="button" className="btn ln" onClick={() => router.push("/auth")}>
                Go to sign in
              </button>
            </div>
          </>
        )}
      </KitAuthCard>
    </div>
  );
}
