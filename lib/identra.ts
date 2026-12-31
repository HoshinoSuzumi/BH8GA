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
  type AssurancePolicy,
  type ClientAuthMethod,
  type IdentraIdentity,
} from "@uniiem/identra/oidc";
import type { OIDCConfig } from "next-auth/providers";

const VALID_CLIENT_AUTH_METHODS: ReadonlySet<ClientAuthMethod> = new Set([
  "client_secret_basic",
  "client_secret_post",
  "none",
]);

const VALID_ACR_VALUES: ReadonlySet<OidcAcr> = new Set(Object.values(OIDC_ACR_VALUES));

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface IdentraConfig {
  issuer: string;
  clientId?: string;
  clientSecret?: string;
  clientAuthMethod: ClientAuthMethod;
  scopes: string;
  postLogoutRedirectUri?: string;
  allowInsecureRequests: boolean;
}

export type VerifyIdentraSignInResult =
  | { ok: true; identity: IdentraIdentity }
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

export function getIdentraAssurancePolicy(): AssurancePolicy {
  const rawRequireMfa = process.env.IDENTRA_REQUIRE_MFA?.trim().toLowerCase();
  let requireMfa = false;
  if (rawRequireMfa === "true" || rawRequireMfa === "1") {
    requireMfa = true;
  } else if (
    rawRequireMfa !== undefined &&
    rawRequireMfa !== "" &&
    rawRequireMfa !== "false" &&
    rawRequireMfa !== "0"
  ) {
    throw new IdentraConfigError(
      "INVALID_CONFIG",
      'IDENTRA_REQUIRE_MFA must be "true", "false", "1", or "0".',
    );
  }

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
    requireEmailVerified: true,
    requireMfa,
    ...(minAcr !== undefined ? { minAcr } : {}),
    ...(maxAuthAge !== undefined ? { maxAuthAge } : {}),
  };
}

export function isAuthorizedIdentraAdmin(identity: IdentraIdentity): boolean {
  const allowedSubs = (process.env.ADMIN_IDENTRA_SUB ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (allowedSubs.length > 0) {
    return allowedSubs.includes(identity.subject);
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  if (adminEmail) {
    return (
      identity.emailVerified === true &&
      typeof identity.email === "string" &&
      identity.email.trim().toLowerCase() === adminEmail.toLowerCase()
    );
  }

  return false;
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

    if (!isAuthorizedIdentraAdmin(identity)) {
      console.warn("[auth/uniiem] Sign-in rejected: NOT_AUTHORIZED_ADMIN");
      return { ok: false, reason: "NOT_AUTHORIZED_ADMIN" };
    }

    return { ok: true, identity };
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
        name: identity.name ?? identity.email ?? null,
        email: identity.email ?? null,
        image: identity.picture ?? null,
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
