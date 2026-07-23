import assert from "node:assert/strict";
import test from "node:test";
import { getMemeConfig } from "./getMemeConfig";

test("getMemeConfig returns the facial-expression thresholds", async () => {
    const response = await getMemeConfig({} as never);
    const body = response.jsonBody as { thresholds: { eyeOpening: number; mouthPeek: number; mouthOpening: number; squinting: number; mouthAsymmetry: number } };

    assert.equal(response.status, 200);
    assert.deepEqual(body.thresholds, { eyeOpening: 0.025, mouthPeek: 0.018, mouthOpening: 0.055, squinting: 0.018, mouthAsymmetry: 0.014 });
});
