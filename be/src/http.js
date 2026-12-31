/** Error with an HTTP status code; the global error handler turns it into a JSON response. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Express 4 does not catch rejected promises, so every async route is wrapped with this. */
const asyncHandler = (handler) => (request, response, next) =>
  Promise.resolve(handler(request, response, next)).catch(next);

/** Throws 400 when one of the given fields is missing or empty. */
function requireFields(body, fieldNames) {
  const missing = fieldNames.filter(
    (name) =>
      body[name] === undefined || body[name] === null || body[name] === "",
  );
  if (missing.length)
    throw new HttpError(400, `Missing field(s): ${missing.join(", ")}`);
}

/** Runs a side effect (e-mail, notification) without delaying the response; failures are only logged. */
function background(promise) {
  promise.catch((error) =>
    console.error("[background task failed]", error.message),
  );
}

module.exports = { HttpError, asyncHandler, requireFields, background };

/** Same as `background`, for several side effects at once: one failing task does not stop the others. */
function backgroundAll(tasks) {
  Promise.allSettled(tasks).then((results) =>
    results
      .filter((result) => result.status === "rejected")
      .forEach((result) =>
        console.error(
          "[background task failed]",
          result.reason?.message ?? result.reason,
        ),
      ),
  );
}
module.exports.backgroundAll = backgroundAll;
