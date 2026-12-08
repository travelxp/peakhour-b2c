/** Error wording for the WordPress reconnect page, by API error code. */
export function errCopy(code: string, fallback: string): { title: string; body: string } {
  switch (code) {
    case "RECONNECT_CODE_MISMATCH":
      return { title: "That code doesn't match", body: "Check the code shown in your WordPress plugin and try again." };
    case "RECONNECT_EXPIRED":
      return { title: "This request expired", body: "Select Reconnect in WordPress again to get a new code." };
    case "RECONNECT_NONE":
      return { title: "Nothing to reconnect", body: "Select Reconnect in WordPress first, then enter the code here." };
    case "RECONNECT_FORBIDDEN":
      return {
        title: "This site belongs to another account",
        body: "Sign in to the Peakhour account that owns this site and approve the code there. A site set up automatically from WordPress moves to your account through the claim link in your WordPress admin, not through Reconnect.",
      };
    case "INTEGRATION_MISMATCH":
    case "INTEGRATION_NEEDS_CONFIRMATION":
      return { title: "Different brand", body: "This site looks like a different brand from your current workspace. Connect it to its own workspace to keep your content on-message." };
    case "RECONNECT_NOT_FOUND":
      return { title: "Site not found", body: "This site is no longer available to reconnect." };
    default:
      return { title: "Something went wrong", body: fallback };
  }
}
