/**
 * The paths whose layouts mount SessionProviders. ★A new such layout adds its segment here: session-boundaries.test.ts fails until
 * it does. AuthProvider reads it to know when its chunk was only prefetched by a link on a public page.
 */
export const APP_PATH = /^\/(dashboard|auth|onboarding|claim|reconnect)(\/|$)/;
