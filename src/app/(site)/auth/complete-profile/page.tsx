"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateProfile, sendOtp, verifyOtp } from "@/lib/auth";
import { useAuth } from "@/providers/auth-provider";
import { Smartphone, UserRound } from "lucide-react";
import { ApiError } from "@/lib/api";
import { KitAuthCard, KitAuthHead, KitNotice } from "@/components/concept/kit/kit-auth";

type Step = "profile" | "otp";

export default function CompleteProfilePage() {
  const router = useRouter();
  const { refreshUser } = useAuth();

  const [step, setStep] = useState<Step>("profile");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await updateProfile({ name, mobile: mobile || undefined });
      await refreshUser();

      if (mobile) {
        // Send OTP for mobile verification
        await sendOtp(mobile);
        setStep("otp");
      } else {
        // Skip mobile verification, go to onboarding
        router.push("/onboarding/add-business");
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("That didn’t save. Try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!mobile) return;
    setError("");
    setLoading(true);

    try {
      await verifyOtp(mobile, otp);
      await refreshUser();
      router.push("/onboarding/add-business");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("That code didn’t work. Check it and try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    if (!mobile) return;
    setError("");
    try {
      await sendOtp(mobile);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("The code didn’t send. Try again.");
      }
    }
  }

  if (step === "otp") {
    return (
      <div className="kit-auth-main">
        <KitAuthCard>
          <KitAuthHead icon={Smartphone} title="Confirm your mobile number">
            We sent a 6-digit code to <strong>{mobile}</strong>
          </KitAuthHead>
          <form onSubmit={handleOtpSubmit} className="kit-form">
            {error && (
              <KitNotice tone="bad" role="alert">
                {error}
              </KitNotice>
            )}
            <div className="kit-field">
              <label htmlFor="otp">Verification code</label>
              <input
                id="otp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="000000"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                required
                autoFocus
                autoComplete="one-time-code"
                className="kit-in kit-otp"
              />
            </div>
            <button type="submit" className="btn dk" disabled={loading || otp.length !== 6}>
              {loading ? "Confirming…" : "Confirm"}
            </button>
            <div className="kit-auth-or">
              <button type="button" className="btn q kit-inline" onClick={handleResendOtp}>
                Resend code
              </button>
              <span aria-hidden>or</span>
              <button type="button" className="btn q kit-inline" onClick={() => router.push("/onboarding/add-business")}>
                Skip for now
              </button>
            </div>
          </form>
        </KitAuthCard>
      </div>
    );
  }

  return (
    <div className="kit-auth-main">
      <KitAuthCard>
        <KitAuthHead icon={UserRound} title="Finish your profile">
          Add your name to continue. A mobile number is optional.
        </KitAuthHead>
        <form onSubmit={handleProfileSubmit} className="kit-form">
          {error && (
            <KitNotice tone="bad" role="alert">
              {error}
            </KitNotice>
          )}
          <div className="kit-field">
            <label htmlFor="name">Full name</label>
            <input
              id="name"
              type="text"
              placeholder="Your full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="name"
              autoFocus
              className="kit-in"
            />
          </div>
          <div className="kit-field">
            <label htmlFor="mobile">Mobile number (optional)</label>
            <input
              id="mobile"
              type="tel"
              placeholder="+91 98765 43210"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              autoComplete="tel"
              aria-describedby="mobile-hint"
              className="kit-in"
            />
            <p id="mobile-hint" className="kit-small">
              If you add one, we&apos;ll text you a code to confirm it.
            </p>
          </div>
          <button type="submit" className="btn dk" disabled={loading || !name.trim()}>
            {loading ? "Saving…" : "Continue"}
          </button>
        </form>
      </KitAuthCard>
    </div>
  );
}
