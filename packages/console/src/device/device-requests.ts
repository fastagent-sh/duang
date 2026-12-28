import { isRecord, RequestError, request, requestDone } from "../lib/http";

export interface DeviceRequest {
  /** The code as the server keeps it, which the person compares with what the terminal shows. */
  readonly userCode: string;
  readonly status: "pending" | "approved" | "denied";
  /**
   * Whether the request is this person's to answer. The server tells only whoever opened the
   * request first what it is, and everyone else only that it exists.
   */
  readonly mine: boolean;
  /** What the device called itself, as it said it: text it chose, which anyone could have. */
  readonly label: string;
}

function isDeviceStatus(
  value: unknown,
): value is "pending" | "approved" | "denied" {
  return value === "pending" || value === "approved" || value === "denied";
}

export async function fetchDeviceRequest(
  userCode: string,
): Promise<DeviceRequest> {
  const raw = await request<unknown>({
    method: "GET",
    path: `/api/auth/device?user_code=${encodeURIComponent(userCode)}`,
  });
  if (
    !isRecord(raw) ||
    typeof raw.user_code !== "string" ||
    !isDeviceStatus(raw.status) ||
    (raw.client_id !== undefined && typeof raw.client_id !== "string") ||
    (raw.device_label !== undefined && typeof raw.device_label !== "string")
  ) {
    throw new RequestError({ kind: "unexpected" });
  }
  return {
    userCode: raw.user_code,
    status: raw.status,
    mine: raw.client_id !== undefined,
    label: raw.device_label ?? "",
  };
}

export function approveDevice(userCode: string, teamId: string): Promise<void> {
  return requestDone({
    method: "POST",
    path: "/api/auth/device/authorize",
    body: { user_code: userCode, team_id: teamId },
  });
}

export function denyDevice(userCode: string): Promise<void> {
  return requestDone({
    method: "POST",
    path: "/api/auth/device/deny",
    body: { userCode },
  });
}
