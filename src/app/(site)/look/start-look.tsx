"use client";

import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/api";
import { HOME_ROUTE } from "@/lib/nav-home";
import { cmsAddress, keepLook } from "@/lib/support-look-run";

const USED = "This link was already used, or it is too old. Open it again from the CMS.";

export function StartLook() {
  const [failure, setFailure] = useState("");
  const started = useRef(false);
  useEffect(() => {
    // the code works once: a second run of this effect must not spend it again
    if (started.current) return;
    started.current = true;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    window.history.replaceState(null, "", window.location.pathname);
    void (async () => {
      try {
        const code = hash.get("code");
        // ★no cookies: whoever is signed in here as themselves has nothing to do with this look
        const res = code ? await fetch(`${API_BASE_URL}/v1/look/start`, { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }) : null;
        const body = (await res?.json().catch(() => null)) as { ok?: boolean; data?: { token: string } } | null;
        if (!res?.ok || !body?.data) return setFailure(!res || res.status === 401 ? USED : "This did not open. Open it again from the CMS.");
        keepLook(body.data.token, cmsAddress(hash.get("cms")));
        window.location.replace(HOME_ROUTE);
      } catch {
        setFailure("This did not open. Open it again from the CMS.");
      }
    })();
  }, []);
  return (
    <main className="flex min-h-[60svh] items-center justify-center p-6">
      <p role={failure ? "alert" : "status"} className="text-center text-sm">
        {failure || "Opening the merchant’s Dashboard…"}
      </p>
    </main>
  );
}
