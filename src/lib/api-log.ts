import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/rate-limit";

/**
 * Logs an API route's HTTP method, path, status, latency, and client IP,
 * and catches unexpected unhandled errors with a safe 500 JSON response.
 */
export async function withApiLog(
  scope: string,
  request: Request,
  handler: () => Promise<Response>
): Promise<Response> {
  const start = Date.now();
  const method = request.method;
  const path = new URL(request.url).pathname;
  const ip = getClientIp(request);

  try {
    const response = await handler();
    const durationMs = Date.now() - start;
    const status = response.status;

    if (status >= 500) {
      logger.error(scope, "api_request", { method, path, status, durationMs, ip });
    } else if (status === 401 || status === 429) {
      logger.warn(scope, "api_request", { method, path, status, durationMs, ip });
    } else {
      logger.info(scope, "api_request", { method, path, status, durationMs, ip });
    }

    return response;
  } catch (err) {
    const durationMs = Date.now() - start;
    logger.error(scope, "api_unhandled_error", {
      method,
      path,
      durationMs,
      ip,
      error: err,
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
