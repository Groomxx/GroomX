export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "https://groomx-6lyg.onrender.com";

export type ApiErrorContext = {
  operation: string;
  fallback: string;
};

export class ApiRequestError extends Error {
  readonly status: number | null;
  readonly endpoint: string;
  readonly code: string | null;
  readonly requestId: string | null;

  constructor(
    message: string,
    status: number | null,
    endpoint: string,
    code: string | null,
    requestId: string | null,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.endpoint = endpoint;
    this.code = code;
    this.requestId = requestId;
  }
}

const unsafeErrorText =
  /(?:route not found|server does not exist|server is not running|network request failed|failed to fetch|internal server error|stack trace|backend|database|supabase|postgres|sql\b|table setup|schema|request failed|https?:\/\/|(?:econn|enotfound|ehostunreach|etimedout)|not configured in this app build|unknown shop category|bucket|storage|row.level security|\brls\b|\bjwt\b|refresh token|permission denied|invalid input syntax|constraint|schema cache|status code|http \d{3})/i;

function isSafeUserMessage(message: string): boolean {
  return message.length > 0 && message.length <= 500 && !unsafeErrorText.test(message);
}

function statusFallback(status: number, fallback: string): string {
  if (status === 401) return "Please sign in again to continue.";
  if (status === 403) return "You don't have permission to complete this action.";
  if (status === 404) return "This GroomX feature is not available on the current server version. Please try again after the server update.";
  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  if (status >= 500) return "We're having trouble connecting. Please try again.";
  return fallback;
}

export function apiErrorMessage(
  status: number,
  code: string | null,
  message: string,
  fallback: string,
): string {
  if (code === "PARTNER_PENDING" && isSafeUserMessage(message)) {
    return message;
  }
  if (status >= 500) {
    return statusFallback(status, fallback);
  }
  if (isSafeUserMessage(message)) {
    return message;
  }
  return statusFallback(status, fallback);
}

function endpointForDiagnostics(path: string): string {
  return path
    .split("?", 1)[0]
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id")
    .replace(/\/\d+(?=\/|$)/g, "/:id");
}

function getResponseError(payload: unknown): { message: string; code: string | null } {
  if (typeof payload !== "object" || payload === null) {
    return { message: "", code: null };
  }
  const record = payload as Record<string, unknown>;
  return {
    message: typeof record.error === "string" ? record.error : "",
    code: typeof record.code === "string" ? record.code : null,
  };
}

function logApiFailure(error: ApiRequestError, operation: string): void {
  console.error("GroomX API request failed", {
    operation,
    endpoint: error.endpoint,
    status: error.status,
    code: error.code,
    requestId: error.requestId,
    timestamp: new Date().toISOString(),
    stack: error.stack,
  });
}

export function getUserFacingError(error: unknown, fallback: string): string {
  if (error instanceof ApiRequestError) {
    return error.message;
  }
  if (!(error instanceof Error)) {
    return fallback;
  }

  const message = error.message.trim();
  if (/invalid login credentials|email or password is incorrect/i.test(message)) {
    return "Email or password is incorrect.";
  }
  if (/session expired|jwt expired|invalid jwt|invalid refresh token/i.test(message)) {
    return "Your session has expired. Please sign in again.";
  }
  if (/network request failed|failed to fetch|networkerror|internet connection/i.test(message)) {
    return "Check your internet connection and try again.";
  }
  if (isSafeUserMessage(message)) {
    return message;
  }
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit,
  context: ApiErrorContext,
): Promise<T> {
  const endpoint = endpointForDiagnostics(path);
  if (!API_URL) {
    const error = new ApiRequestError(
      "We're having trouble connecting. Please try again.",
      null,
      endpoint,
      "API_URL_MISSING",
      null,
    );
    logApiFailure(error, context.operation);
    throw error;
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL.replace(/\/+$/, "")}${path}`, init);
  } catch (reason) {
    const networkMessage = getUserFacingError(reason, "We're having trouble connecting. Please try again.");
    const error = new ApiRequestError(
      networkMessage,
      null,
      endpoint,
      reason instanceof Error ? reason.name : null,
      null,
    );
    logApiFailure(error, context.operation);
    throw error;
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    const error = new ApiRequestError(
      response.ok
        ? "The service returned an unexpected response. Please try again."
        : statusFallback(response.status, context.fallback),
      response.status,
      endpoint,
      "INVALID_RESPONSE",
      response.headers.get("x-request-id"),
    );
    logApiFailure(error, context.operation);
    throw error;
  }

  if (!response.ok) {
    const details = getResponseError(payload);
    const fallback =
      response.status === 404 && path.split("?", 1)[0] === "/auth/password"
        ? "Password updates are not available on the current GroomX server version. Please contact support."
        : context.fallback;
    const message =
      response.status === 404 && path.split("?", 1)[0] === "/auth/password"
        ? fallback
        : apiErrorMessage(response.status, details.code, details.message, fallback);
    const error = new ApiRequestError(
      message,
      response.status,
      endpoint,
      details.code,
      response.headers.get("x-request-id"),
    );
    if (response.status >= 500 || response.status === 404) {
      logApiFailure(error, context.operation);
    }
    throw error;
  }

  return payload as T;
}
