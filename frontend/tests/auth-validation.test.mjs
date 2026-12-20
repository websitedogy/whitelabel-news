import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractAuthErrorMessage,
  validateEmail,
  validatePassword,
  validateVerificationCode,
} from "../src/lib/auth-validation.ts";
import {
  hasAnyPermission,
  hasPermission,
  resolveDashboardRedirect,
} from "../src/lib/auth-routing.ts";
import { sanitizeRedirectPath } from "../src/lib/env.ts";

describe("Frontend Authentication Validation & Role Routing", () => {
  it("validates email addresses properly", () => {
    assert.equal(validateEmail(""), "Email address is required.");
    assert.equal(validateEmail("   "), "Email address is required.");
    assert.equal(validateEmail("not-an-email"), "Enter a valid email address.");
    assert.equal(validateEmail("user@domain"), "Enter a valid email address.");
    assert.equal(validateEmail("editor@portal.example"), null);
  });

  it("enforces minimum password length on signup and password reset", () => {
    assert.equal(validatePassword(""), "Password is required.");
    assert.equal(
      validatePassword("short7"),
      "Password must be at least 8 characters long.",
    );
    assert.equal(validatePassword("StrongPass123!"), null);
  });

  it("validates 6-digit email verification and reset codes", () => {
    assert.equal(
      validateVerificationCode(""),
      "Verification code is required.",
    );
    assert.equal(
      validateVerificationCode("12ab56"),
      "Enter the 6-digit verification code.",
    );
    assert.equal(
      validateVerificationCode("12345"),
      "Enter the 6-digit verification code.",
    );
    assert.equal(validateVerificationCode("123456"), null);
    assert.equal(validateVerificationCode(" 654321 "), null);
  });

  it("extracts readable error messages from authentication errors safely", () => {
    assert.equal(
      extractAuthErrorMessage({
        errors: [{ longMessage: "That email address is already taken." }],
      }),
      "That email address is already taken.",
    );
    assert.equal(
      extractAuthErrorMessage({ message: "Session expired" }),
      "Session expired",
    );
    assert.equal(
      extractAuthErrorMessage(null, "Fallback message"),
      "Fallback message",
    );
  });

  it("prevents open redirects via sanitizeRedirectPath", () => {
    assert.equal(
      sanitizeRedirectPath(null, "/auth/redirect"),
      "/auth/redirect",
    );
    assert.equal(
      sanitizeRedirectPath("https://evil.com/phish", "/auth/redirect"),
      "/auth/redirect",
    );
    assert.equal(
      sanitizeRedirectPath("//evil.com/phish", "/auth/redirect"),
      "/auth/redirect",
    );
    assert.equal(
      sanitizeRedirectPath("/admin/dashboard", "/auth/redirect"),
      "/admin/dashboard",
    );
    assert.equal(
      sanitizeRedirectPath("/editor/dashboard", "/auth/redirect"),
      "/editor/dashboard",
    );
  });

  it("resolves dashboard redirects strictly for the three supported roles and multi/zero-tenant edge cases", () => {
    assert.deepEqual(
      resolveDashboardRedirect({
        platformRole: "PLATFORM_SUPER_ADMIN",
        userStatus: "ACTIVE",
        memberships: [],
      }),
      {
        dashboardType: "PLATFORM_SUPER_ADMIN",
        redirectTo: "/super-admin/dashboard",
      },
    );

    assert.deepEqual(
      resolveDashboardRedirect({
        platformRole: "NONE",
        userStatus: "ACTIVE",
        memberships: [{ role: "ADMIN" }],
      }),
      { dashboardType: "TENANT_ADMIN", redirectTo: "/admin/dashboard" },
    );

    assert.deepEqual(
      resolveDashboardRedirect({
        platformRole: "NONE",
        userStatus: "ACTIVE",
        memberships: [{ role: "EDITOR" }],
      }),
      { dashboardType: "TENANT_EDITOR", redirectTo: "/editor/dashboard" },
    );

    assert.deepEqual(
      resolveDashboardRedirect({
        platformRole: "NONE",
        userStatus: "ACTIVE",
        memberships: [],
      }),
      { dashboardType: "UNPROVISIONED", redirectTo: "/access-denied" },
    );

    assert.deepEqual(
      resolveDashboardRedirect({
        platformRole: "NONE",
        userStatus: "ACTIVE",
        memberships: [{ role: "ADMIN" }, { role: "EDITOR" }],
      }),
      { dashboardType: "SELECT_TENANT", redirectTo: "/select-tenant" },
    );

    assert.deepEqual(
      resolveDashboardRedirect({
        platformRole: "PLATFORM_SUPER_ADMIN",
        userStatus: "SUSPENDED",
        memberships: [{ role: "ADMIN" }],
      }),
      { dashboardType: "UNPROVISIONED", redirectTo: "/access-denied" },
    );
  });

  it("checks granular editor permissions accurately", () => {
    const writerPerms = [
      "articles.view",
      "articles.create",
      "articles.edit_own",
    ];
    assert.equal(hasPermission(writerPerms, "articles.create"), true);
    assert.equal(hasPermission(writerPerms, "articles.publish"), false);
    assert.equal(
      hasAnyPermission(writerPerms, ["articles.approve", "articles.publish"]),
      false,
    );
    assert.equal(
      hasAnyPermission(writerPerms, ["articles.view", "articles.publish"]),
      true,
    );
  });
});
