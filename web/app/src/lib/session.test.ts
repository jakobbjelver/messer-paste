import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, api, isSessionExpiredError } from "@/api";
import { markSessionExpired, resetSession } from "@/lib/session";

afterEach(() => {
  resetSession();
  vi.unstubAllGlobals();
});

describe("session expiry", () => {
  it("reloads the page once, not once per refused call", () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });

    markSessionExpired();
    markSessionExpired();
    markSessionExpired();

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("is not confused with the app's own 401", () => {
    expect(isSessionExpiredError(new ApiError(401, "invalid_token"))).toBe(true);
    expect(isSessionExpiredError(new ApiError(401, "E_LOCKED"))).toBe(false);
    expect(isSessionExpiredError(new ApiError(500, "invalid_token"))).toBe(false);
    expect(isSessionExpiredError(new Error("Load failed"))).toBe(false);
  });

  it("reads Access's flat error body and reloads the page", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    // Exactly what the edge answers a browser with no session: a 401 whose `error` is a string.
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: "invalid_token",
              error_description: "Missing or invalid access token",
            }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    let caught: unknown;
    try {
      await api.config();
    } catch (error) {
      caught = error;
    }

    expect(isSessionExpiredError(caught)).toBe(true);
    expect((caught as ApiError).message).toBe("Missing or invalid access token");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves the app's own 401 alone", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { code: "E_LOCKED", message: "Locked" } }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    let caught: unknown;
    try {
      await api.config();
    } catch (error) {
      caught = error;
    }

    expect((caught as ApiError).code).toBe("E_LOCKED");
    expect(isSessionExpiredError(caught)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
