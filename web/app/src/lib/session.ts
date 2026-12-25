/**
 * An Access session is not the app's session.
 *
 * Cloudflare Access answers a *navigation* with a 302 to its login page, but it answers a `fetch()`
 * with a bare `401 {"error":"invalid_token"}`. The app is an ordinary page with no cached shell, so
 * a reload is a real navigation: it reaches the edge, Access redirects to its login page, and the
 * returned page holds a fresh cookie. One reload per page load is enough — a second while Access is
 * still refusing calls would only loop.
 */
let reloading = false;

/** Called once per page load by `api.request` when Access refuses a call. */
export function markSessionExpired(): void {
  if (reloading) return;
  reloading = true;
  window.location.reload();
}

/** Test seam only: module state must not leak between cases. */
export function resetSession(): void {
  reloading = false;
}
