export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new HttpError(400, "bad_request", message, details);

export const unauthorized = (message = "Unauthorized") =>
  new HttpError(401, "unauthorized", message);

export const forbidden = (message = "Forbidden", details?: unknown) =>
  new HttpError(403, "forbidden", message, details);

export const notFound = (message = "Not found") => new HttpError(404, "not_found", message);

export const tooManyRequests = (message = "Rate limit exceeded") =>
  new HttpError(429, "rate_limit_exceeded", message);
