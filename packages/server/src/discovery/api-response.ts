import type { ProblemDetails } from "@duang-ai/api";

/** A refusal in the words of RFC 9457, whose `type` names it under this deployment. */
export function problemResponse(
  status: 422,
  code: "invalid_input",
  detail: string,
  problemBaseUrl: string,
): Response {
  const problem: ProblemDetails = {
    type: `${problemBaseUrl.replace(/\/$/, "")}/${code}`,
    title: "Invalid input",
    status,
    detail,
  };
  return Response.json(problem, {
    status,
    headers: { "content-type": "application/problem+json" },
  });
}
