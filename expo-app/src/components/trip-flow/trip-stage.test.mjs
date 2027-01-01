import { expect, test } from "bun:test";
import { tripStageIndex as at } from "./trip-stage.js";

test("request status maps to the visible stage", () => {
  expect([at("pending"), at("accepted"), at("accepted", "2027-01-01"), at("in_progress"), at("completed"), at("cancelled")])
    .toEqual([0, 1, 2, 3, 4, -1]);
});
