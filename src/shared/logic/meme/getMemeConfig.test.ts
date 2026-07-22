import assert from "node:assert/strict";
import test from "node:test";
import { getMemeConfig } from "./getMemeConfig";

test("getMemeConfig returns the facial-expression thresholds", async () => {
    const response = await getMemeConfig({} as never);
    const body = response.jsonBody as { thresholds: { eyeOpening: number; mouthOpening: number; squinting: number; mouthAsymmetry: number } };

    assert.equal(response.status, 200);
    assert.deepEqual(body.thresholds, { eyeOpening: 0.025, mouthOpening: 0.03, squinting: 0.018, mouthAsymmetry: 0.014 });
});
