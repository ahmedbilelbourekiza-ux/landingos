import type { Instrumentation } from "next";

/* OPS.1 — errors that escape every handler (a server component, a route that
 * does not use the shared wrappers, a render) reach the operator too. Errors
 * the wrappers catch and answer with a 500 are reported there, not here, so
 * nothing is reported twice. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("./lib/ops/alerts");
  reportError(error, {
    where: `request (${context.routeType})`,
    route: `${request.method} ${request.path}`,
  });
};
