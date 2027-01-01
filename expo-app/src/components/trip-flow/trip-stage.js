export const TRIP_STAGES = Object.freeze(["sent", "accepted", "arrived", "started", "done"]);

/** فهرس المرحلة الحالية من حالة الطلب، أو -1 للطلب الملغي وغير المعروف. */
export function tripStageIndex(status, arrivedAt) {
  if (status === "pending" || status === "searching") return 0;
  if (status === "accepted") return arrivedAt ? 2 : 1;
  if (status === "in_progress") return 3;
  if (status === "completed") return 4;
  return -1;
}
