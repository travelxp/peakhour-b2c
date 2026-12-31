"use client";

import { createContext } from "react";
import type { AuthUser } from "@/lib/auth";

// ★Its own module: AuthProvider fills this and must not carry the public pages' own session read (header-session.tsx) into the app.

/** What the site header reads. */
export interface HeaderSession {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSessionUnknown: boolean;
  logout: () => void;
}

/** Filled by AuthProvider where there is one (the sign-in pages); absent on a public page. */
export const HeaderSessionContext = createContext<HeaderSession | null>(null);
