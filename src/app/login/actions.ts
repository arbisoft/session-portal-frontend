"use server";

import * as Sentry from "@sentry/nextjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { clearAccessCookies, writeAccessCookie } from "@/lib/authCookie";
import { apiUpstreamOrigin } from "@/lib/upstream";
import { LoginResponse } from "@/models/Auth";

// Server action for login - sets auth cookie
export async function loginAndSetCookie(
  formData: FormData
): Promise<LoginResponse | { error: "identity_conflict" | "account_denied" }> {
  const authToken = formData.get("auth_token") as string;

  if (!authToken) {
    throw new Error("Auth token is required");
  }

  try {
    // Call the login API
    const response = await fetch(`${apiUpstreamOrigin()}/api/v1/users/login`, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ auth_token: authToken }),
    });

    if (response.status === 409) return { error: "identity_conflict" };
    if (response.status === 403) return { error: "account_denied" };
    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || "Login failed");
    }

    const data = await response.json();

    if (!data.access) {
      throw new Error("Login response did not include an access token");
    }

    writeAccessCookie(await cookies(), data.access);
    // Tokens stay in the HttpOnly cookie; only the profile is returned to the client.
    return { ...data, access: null, refresh: null };
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    // Non-Error throws (rejected fetch abort reasons, thrown strings, etc.) lose their
    // detail once collapsed to a generic message; capture the original value so Sentry
    // still shows what actually failed.
    Sentry.captureException(error, { extra: { originalError: error } });
    throw new Error("Authentication failed", { cause: error });
  }
}

// Server action for logout - clears auth cookie
export async function logoutAndClearCookie() {
  clearAccessCookies(await cookies());

  // Redirect to login page
  redirect("/login");
}
