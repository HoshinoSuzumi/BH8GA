import {
  DEFAULT_CLOCK_TOLERANCE_SECONDS,
  DEFAULT_OIDC_SCOPES,
  IDENTRA_DEFAULT_ISSUER,
  OIDC_ACR_VALUES,
  type OidcAcr,
} from "@uniiem/identra/constants";
import {
  IdentraAssuranceError,
  IdentraConfigError,
  IdentraDiscoveryError,
  IdentraOidcError,
} from "@uniiem/identra/errors";
import {
  DiscoveryCache,
  assertAssurancePolicy,
  buildOidcEndSessionUrl,
  extractIdentraIdentity,
  fetchOidcUserInfo,
  type AssurancePolicy,
  type ClientAuthMethod,
  type IdentraIdentity,
  type IdentraUserInfo,
} from "@uniiem/identra/oidc";
import type { OIDCConfig } from "next-auth/providers";
import type { UserRole } from "@/types/next-auth";

const VALID_CLIENT_AUTH_METHODS: ReadonlySet<ClientAuthMethod> = new Set([
  "client_secret_basic",
  "client_secret_post",
  "none",
]);

const VALID_ACR_VALUES: ReadonlySet<OidcAcr> = new Set(Object.values(OIDC_ACR_VALUES));

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const ALLOWED_DEV_AVATAR_HOSTS = new Set(["localhost", "127.0.0.1"]);
const HAS_CONTROL_OR_BIDI_RE = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;
const STRIP_CONTROL_AND_BIDI_RE = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu;
const MAX_DISPLAY_NAME_LENGTH = 80;

export interface IdentraConfig {
  issuer: string;
  clientId?: string;
  clientSecret?: string;
  clientAuthMethod: ClientAuthMethod;
  scopes: string;
  postLogoutRedirectUri?: string;
  allowInsecureRequests: boolean;
}

export interface IdentraAdminClaimInput {
  subject?: string;
  email?: string;
  emailVerified?: boolean;
  acr?: OidcAcr;
  mfaVerified?: boolean;
  authTime?: number;
}

export type VerifyIdentraSignInResult =
  | { ok: true; identity: IdentraIdentity; isAdmin: boolean; role: UserRole }
  | { ok: false; reason: string };

let cachedDiscovery: { key: string; cache: DiscoveryCache } | null = null;

function isValidClientAuthMethod(value: string): value is ClientAuthMethod {
  return VALID_CLIENT_AUTH_METHODS.has(value as ClientAuthMethod);
}

function isValidOidcAcr(value: string): value is OidcAcr {
  return VALID_ACR_VALUES.has(value as OidcAcr);
}

function isLoopbackHttpUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function parseBooleanEnv(
  rawValue: string | undefined,
  envName: string,
  defaultValue: boolean,
): boolean {
  const normalized = rawValue?.trim().toLowerCase();
  if (normalized === undefined || normalized === "") {
    return defaultValue;
  }
  if (normalized === "true" || normalized === "1") {
    return true;
  }
  if (normalized === "false" || normalized === "0") {
    return false;
  }
  throw new IdentraConfigError(
    "INVALID_CONFIG",
    `${envName} must be "true", "false", "1", or "0".`,
  );
}

function formatErrorReason(error: unknown): string {
  if (
    error instanceof IdentraAssuranceError ||
    error instanceof IdentraOidcError ||
    error instanceof IdentraConfigError ||
    error instanceof IdentraDiscoveryError
  ) {
    return error.code;
  }
  if (error instanceof Error) {
    return error.name || "UNEXPECTED_ERROR";
  }
  return "UNEXPECTED_ERROR";
}

export function sanitizeAvatarUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || HAS_CONTROL_OR_BIDI_RE.test(trimmed)) {
    return null;
  }

  // Relative same-origin path (reject protocol-relative `//` and backslashes)
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("\\")) {
      return null;
    }
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    if (parsed.protocol === "http:" && ALLOWED_DEV_AVATAR_HOSTS.has(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

export function deriveDisplayName(input: { name?: string | null; email?: string | null }): string {
  const cleanName = (input.name ?? "")
    .replace(STRIP_CONTROL_AND_BIDI_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleanName) {
    return cleanName.slice(0, MAX_DISPLAY_NAME_LENGTH);
  }

  // Fallback to email local-part only so the full email address is never exposed publicly as a name.
  const rawEmail = (input.email ?? "").trim();
  if (rawEmail) {
    const atIndex = rawEmail.indexOf("@");
    const localPart = (atIndex > 0 ? rawEmail.slice(0, atIndex) : rawEmail)
      .replace(STRIP_CONTROL_AND_BIDI_RE, "")
      .replace(/\s+/g, " ")
      .trim();
    if (localPart) {
      return localPart.slice(0, MAX_DISPLAY_NAME_LENGTH);
    }
  }

  return "Uniiem User";
}

export function getIdentraConfig(): IdentraConfig {
  const rawIssuer = process.env.IDENTRA_ISSUER?.trim() || IDENTRA_DEFAULT_ISSUER;

  let parsedIssuer: URL;
  try {
    parsedIssuer = new URL(rawIssuer);
  } catch {
    throw new IdentraConfigError("INVALID_ISSUER", "IDENTRA_ISSUER must be a valid HTTP(S) URL.");
  }

  if (parsedIssuer.protocol !== "https:" && parsedIssuer.protocol !== "http:") {
    throw new IdentraConfigError("INVALID_ISSUER", "IDENTRA_ISSUER must use https:// or http://.");
  }

  if (parsedIssuer.username || parsedIssuer.password) {
    throw new IdentraConfigError(
      "INVALID_ISSUER",
      "IDENTRA_ISSUER must not contain embedded credentials.",
    );
  }

  if (parsedIssuer.search || parsedIssuer.hash) {
    throw new IdentraConfigError(
      "INVALID_ISSUER",
      "IDENTRA_ISSUER must not contain query parameters or fragments.",
    );
  }

  const issuer = `${parsedIssuer.origin}${parsedIssuer.pathname.replace(/\/+$/, "")}`;

  const clientId = process.env.IDENTRA_CLIENT_ID?.trim() || undefined;
  const clientSecret = process.env.IDENTRA_CLIENT_SECRET?.trim() || undefined;

  const rawAuthMethod = process.env.IDENTRA_CLIENT_AUTH_METHOD?.trim();
  let clientAuthMethod: ClientAuthMethod;
  if (rawAuthMethod) {
    if (!isValidClientAuthMethod(rawAuthMethod)) {
      throw new IdentraConfigError(
        "INVALID_CONFIG",
        'IDENTRA_CLIENT_AUTH_METHOD must be one of "client_secret_basic", "client_secret_post", or "none".',
      );
    }
    clientAuthMethod = rawAuthMethod;
  } else {
    clientAuthMethod = clientSecret ? "client_secret_basic" : "none";
  }

  const rawScopes = process.env.IDENTRA_SCOPES?.trim();
  const scopeTokens = rawScopes
    ? rawScopes.split(/\s+/).filter((token) => token.length > 0)
    : [...DEFAULT_OIDC_SCOPES];
  if (!scopeTokens.includes("openid")) {
    scopeTokens.unshift("openid");
  }
  const scopes = scopeTokens.join(" ");

  const postLogoutRedirectUri = process.env.IDENTRA_POST_LOGOUT_REDIRECT_URI?.trim() || undefined;

  return {
    issuer,
    clientId,
    clientSecret,
    clientAuthMethod,
    scopes,
    postLogoutRedirectUri,
    allowInsecureRequests: parsedIssuer.protocol === "http:",
  };
}

/**
 * Returns the Uniiem ID account management URL where users edit their profile.
 * Defaults to `${IDENTRA_ISSUER}/account` (i.e. `https://id.uniiem.com/account`)
 * and can be overridden via `IDENTRA_ACCOUNT_URL`.
 */
export function getIdentraAccountUrl(): string {
  const override = process.env.IDENTRA_ACCOUNT_URL?.trim();
  if (override) {
    try {
      const parsed = new URL(override);
      if (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        !parsed.username &&
        !parsed.password
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through to issuer default if override is malformed.
    }
  }

  try {
    return `${getIdentraConfig().issuer}/account`;
  } catch {
    return `${IDENTRA_DEFAULT_ISSUER}/account`;
  }
}

/**
 * Base assurance policy enforced for ALL Uniiem ID users (including regular readers).
 * `requireEmailVerified` defaults to `false` so unverified regular users can sign in
 * when email verification is disabled in Uniiem ID center.
 */
export function getIdentraAssurancePolicy(): AssurancePolicy {
  const requireEmailVerified = parseBooleanEnv(
    process.env.IDENTRA_REQUIRE_EMAIL_VERIFIED,
    "IDENTRA_REQUIRE_EMAIL_VERIFIED",
    false,
  );

  return {
    requireEmailVerified,
  };
}

/**
 * Optional hardened assurance policy enforced ONLY for the single unique administrator,
 * so enabling MFA/ACR/maxAuthAge hardening never blocks regular commenters.
 */
export function getIdentraAdminAssurancePolicy(): AssurancePolicy {
  const requireMfa = parseBooleanEnv(process.env.IDENTRA_REQUIRE_MFA, "IDENTRA_REQUIRE_MFA", false);

  const rawMinAcr = process.env.IDENTRA_MIN_ACR?.trim();
  let minAcr: OidcAcr | undefined;
  if (rawMinAcr) {
    if (!isValidOidcAcr(rawMinAcr)) {
      throw new IdentraConfigError(
        "INVALID_CONFIG",
        `IDENTRA_MIN_ACR must be one of: ${Object.values(OIDC_ACR_VALUES).join(", ")}.`,
      );
    }
    minAcr = rawMinAcr;
  }

  const rawMaxAuthAge = process.env.IDENTRA_MAX_AUTH_AGE?.trim();
  let maxAuthAge: number | undefined;
  if (rawMaxAuthAge) {
    if (!/^\d+$/.test(rawMaxAuthAge)) {
      throw new IdentraConfigError(
        "INVALID_CONFIG",
        "IDENTRA_MAX_AUTH_AGE must be a positive integer (seconds).",
      );
    }
    const parsedMaxAuthAge = Number(rawMaxAuthAge);
    if (!Number.isSafeInteger(parsedMaxAuthAge) || parsedMaxAuthAge <= 0) {
      throw new IdentraConfigError(
        "INVALID_CONFIG",
        "IDENTRA_MAX_AUTH_AGE must be a positive integer (seconds).",
      );
    }
    maxAuthAge = parsedMaxAuthAge;
  }

  return {
    requireMfa,
    ...(minAcr !== undefined ? { minAcr } : {}),
    ...(maxAuthAge !== undefined ? { maxAuthAge } : {}),
  };
}

function getConfiguredAdminSub(): string | null {
  const raw = process.env.ADMIN_IDENTRA_SUB?.trim();
  if (!raw) {
    return null;
  }
  if (raw.includes(",") || /\s/.test(raw)) {
    throw new IdentraConfigError(
      "INVALID_CONFIG",
      "ADMIN_IDENTRA_SUB must specify a single Uniiem ID subject (single-admin mode).",
    );
  }
  return raw;
}

function matchesConfiguredAdminIdentity(
  claims: Pick<IdentraAdminClaimInput, "subject" | "email" | "emailVerified">,
  options?: { warnOnUnverifiedEmailMatch?: boolean },
): boolean {
  const adminSub = getConfiguredAdminSub();
  if (adminSub) {
    // Strict single-subject mode: ignores ADMIN_EMAIL and works regardless of email_verified.
    return typeof claims.subject === "string" && claims.subject === adminSub;
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  if (!adminEmail) {
    return false;
  }

  const emailMatches =
    typeof claims.email === "string" &&
    claims.email.trim().toLowerCase() === adminEmail.toLowerCase();
  if (!emailMatches) {
    return false;
  }

  // Never allow unverified email fallback to grant administrator privileges.
  if (claims.emailVerified !== true) {
    if (options?.warnOnUnverifiedEmailMatch) {
      console.warn(
        "[auth/uniiem] Sign-in email matched ADMIN_EMAIL, but email_verified is not true; admin role withheld. Configure ADMIN_IDENTRA_SUB or verify the admin email in Uniiem ID.",
      );
    }
    return false;
  }

  return true;
}

function assertAdminAssurancePolicyForClaims(claims: IdentraAdminClaimInput): void {
  const adminPolicy = getIdentraAdminAssurancePolicy();
  if (
    !adminPolicy.requireMfa &&
    adminPolicy.minAcr === undefined &&
    adminPolicy.maxAuthAge === undefined
  ) {
    return;
  }

  const syntheticIdentity: IdentraIdentity = {
    issuer: "",
    subject: claims.subject ?? "",
    audience: "",
    amr: [],
    mfaVerified: claims.mfaVerified === true,
    ...(claims.acr !== undefined ? { acr: claims.acr } : {}),
    ...(claims.authTime !== undefined ? { authTime: claims.authTime } : {}),
    issuedAt: 0,
    expiresAt: 0,
  };

  assertAssurancePolicy(syntheticIdentity, adminPolicy, {
    clockToleranceSeconds: DEFAULT_CLOCK_TOLERANCE_SECONDS,
  });
}

/**
 * Evaluates whether the given verified OIDC / JWT claims belong to the single
 * unique administrator AND satisfy any configured admin assurance policy.
 * Always fails closed on invalid config or unmet assurance.
 */
export function isAuthorizedIdentraAdminClaims(
  claims: IdentraAdminClaimInput,
  options?: { enforceAssurance?: boolean; warnOnUnverifiedEmailMatch?: boolean },
): boolean {
  try {
    if (!matchesConfiguredAdminIdentity(claims, options)) {
      return false;
    }
    if (options?.enforceAssurance !== false) {
      assertAdminAssurancePolicyForClaims(claims);
    }
    return true;
  } catch (error) {
    const reason = formatErrorReason(error);
    console.warn(`[auth/uniiem] Admin authorization check failed closed: ${reason}`);
    return false;
  }
}

export function isAuthorizedIdentraAdmin(identity: IdentraIdentity): boolean {
  return isAuthorizedIdentraAdminClaims(identity);
}

export function verifyIdentraSignIn(
  rawProfile: Record<string, unknown>,
): VerifyIdentraSignInResult {
  try {
    const config = getIdentraConfig();
    const identity = extractIdentraIdentity(rawProfile);

    if (identity.issuer.replace(/\/+$/, "") !== config.issuer) {
      console.warn("[auth/uniiem] Sign-in rejected: ISSUER_MISMATCH");
      return { ok: false, reason: "ISSUER_MISMATCH" };
    }

    if (!config.clientId) {
      console.warn("[auth/uniiem] Sign-in rejected: MISSING_CLIENT_ID");
      return { ok: false, reason: "MISSING_CLIENT_ID" };
    }

    const audiences = Array.isArray(identity.audience) ? identity.audience : [identity.audience];
    if (!audiences.includes(config.clientId)) {
      console.warn("[auth/uniiem] Sign-in rejected: AUDIENCE_MISMATCH");
      return { ok: false, reason: "AUDIENCE_MISMATCH" };
    }

    assertAssurancePolicy(identity, getIdentraAssurancePolicy(), {
      clockToleranceSeconds: DEFAULT_CLOCK_TOLERANCE_SECONDS,
    });

    const isAdminIdentity = matchesConfiguredAdminIdentity(identity, {
      warnOnUnverifiedEmailMatch: true,
    });

    if (isAdminIdentity) {
      assertAssurancePolicy(identity, getIdentraAdminAssurancePolicy(), {
        clockToleranceSeconds: DEFAULT_CLOCK_TOLERANCE_SECONDS,
      });
    }

    return {
      ok: true,
      identity,
      isAdmin: isAdminIdentity,
      role: isAdminIdentity ? "admin" : "user",
    };
  } catch (error) {
    const reason = formatErrorReason(error);
    console.warn(`[auth/uniiem] Sign-in rejected: ${reason}`);
    return { ok: false, reason };
  }
}

export function createUniiemProvider(): OIDCConfig<Record<string, unknown>> {
  const config = getIdentraConfig();

  return {
    id: "uniiem",
    name: "Uniiem ID",
    type: "oidc",
    issuer: config.issuer,
    clientId: config.clientId,
    clientSecret: config.clientAuthMethod === "none" ? undefined : config.clientSecret,
    client: {
      token_endpoint_auth_method: config.clientAuthMethod,
    },
    authorization: {
      params: {
        scope: config.scopes,
      },
    },
    checks: ["pkce", "state", "nonce"],
    idToken: true,
    style: {
      brandColor: "#101C35",
      logo: "/brand/uniiem-id.svg",
    },
    profile(rawProfile) {
      const identity = extractIdentraIdentity(rawProfile);
      return {
        id: identity.subject,
        name: deriveDisplayName(identity),
        email: identity.email ?? null,
        image: sanitizeAvatarUrl(identity.picture),
        provider: "uniiem",
      };
    },
  };
}

function getDiscoveryCache(
  issuer: string,
  clientId: string,
  allowInsecureRequests: boolean,
): DiscoveryCache {
  const key = `${issuer}\0${clientId}\0${allowInsecureRequests ? "1" : "0"}`;
  if (cachedDiscovery && cachedDiscovery.key === key) {
    return cachedDiscovery.cache;
  }

  const cache = new DiscoveryCache({
    issuer,
    clientId,
    allowInsecureRequests,
  });
  cachedDiscovery = { key, cache };
  return cache;
}

export async function fetchIdentraUserInfo(
  accessToken: string,
  expectedSubject: string,
): Promise<{ ok: true; userInfo: IdentraUserInfo } | { ok: false; reason: string }> {
  try {
    const config = getIdentraConfig();
    if (!config.clientId) {
      return { ok: false, reason: "MISSING_CLIENT_ID" };
    }

    const cache = getDiscoveryCache(config.issuer, config.clientId, config.allowInsecureRequests);
    const userInfo = await fetchOidcUserInfo(cache, accessToken, expectedSubject);
    return { ok: true, userInfo };
  } catch (error) {
    const reason = formatErrorReason(error);
    console.warn(`[auth/uniiem] Failed to fetch UserInfo: ${reason}`);
    return { ok: false, reason };
  }
}

export async function buildIdentraEndSessionUrl(options?: {
  idTokenHint?: string;
  state?: string;
}): Promise<string | null> {
  try {
    const config = getIdentraConfig();
    if (!config.clientId) {
      return null;
    }

    const idTokenHint = options?.idTokenHint?.trim() || undefined;
    const state = options?.state?.trim() || undefined;
    const postLogoutRedirectUri = config.postLogoutRedirectUri;

    const allowInsecure = config.allowInsecureRequests || isLoopbackHttpUrl(postLogoutRedirectUri);
    const cache = getDiscoveryCache(config.issuer, config.clientId, allowInsecure);

    return await buildOidcEndSessionUrl(cache, {
      ...(idTokenHint ? { idTokenHint } : {}),
      ...(postLogoutRedirectUri ? { postLogoutRedirectUri } : {}),
      ...(state ? { state } : {}),
      ...(!idTokenHint && postLogoutRedirectUri
        ? { extraParams: { client_id: config.clientId } }
        : {}),
    });
  } catch (error) {
    const reason = formatErrorReason(error);
    console.warn(`[auth/uniiem] Failed to build end-session URL: ${reason}`);
    return null;
  }
}
