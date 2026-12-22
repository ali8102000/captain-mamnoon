import { supabase } from "@/lib/supabase";

export type TripChangeKind = "destination" | "second_destination" | "trip_options";
export type TripChangeDecision = "approved" | "rejected";

export type TripChangeFinalizationResult = {
  success: true;
  proposalId: string;
  requestId: string;
  distanceKm?: number;
  durationMin?: number;
  priceEstimate?: number | null;
  routeSource?: string;
  tripType?: string;
  extraMinutes?: number;
  workHoursAdded?: number;
  workHoursTotal?: number;
  extraSitesCount?: number;
};

export type TripChangePayload = {
  dest_text?: string;
  dest_lat?: number;
  dest_lng?: number;
  extra_stops?: Array<{ label: string; lat: number; lng: number }>;
  trip_type?: "one_way" | "round_trip" | "second_trip" | "stop";
  extra_minutes?: number;
  extra_work_hours?: number;
};

export async function submitTripChangeProposal(
  requestId: string,
  changeType: TripChangeKind,
  payload: TripChangePayload,
): Promise<string> {
  const { data, error } = await (supabase as any).rpc("submit_trip_change_proposal", {
    _request_id: requestId,
    _change_type: changeType,
    _payload: payload,
  });
  if (error) throw error;
  if (typeof data !== "string" || !data) throw new Error("تعذّر إنشاء طلب تعديل الرحلة.");
  return data;
}

export async function finalizeApprovedTripChange(proposalId: string): Promise<TripChangeFinalizationResult> {
  const { data, error } = await supabase.functions.invoke("auto-taxi-pricing", {
    body: { action: "finalizeChange", proposalId },
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || "تعذّر اعتماد تعديل الرحلة.");
  return data as TripChangeFinalizationResult;
}

export async function respondToTripChangeProposal(
  proposalId: string,
  decision: TripChangeDecision,
  reason?: string,
): Promise<void> {
  const { error } = await (supabase as any).rpc("respond_trip_change_proposal", {
    _proposal_id: proposalId,
    _decision: decision,
    _reason: reason ?? null,
  });
  if (error) throw error;
  if (decision === "approved") await finalizeApprovedTripChange(proposalId);
}
