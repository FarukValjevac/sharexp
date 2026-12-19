import { pingDb } from "@/db/client";
import { healthResponse } from "./health";

export const dynamic = "force-dynamic";

export function GET(): Promise<Response> {
  return healthResponse(pingDb);
}
