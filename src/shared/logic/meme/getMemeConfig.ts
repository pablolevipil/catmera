import { HttpRequest, HttpResponseInit } from "@azure/functions";
import { StatusCode } from "../../enums/StatusCodes";
import { IMemeConfig } from "../../interfaces/IMeme";
import { jsonResponse } from "../../utils/json.util";

const memeConfig: IMemeConfig = {
    thresholds: {
        eyeOpening: 0.025,
        mouthPeek: 0.018,
        mouthOpening: 0.055,
        squinting: 0.018,
        mouthAsymmetry: 0.014,
    },
};

export async function getMemeConfig(_request: HttpRequest): Promise<HttpResponseInit> {
    try {
        return jsonResponse(memeConfig, StatusCode.OK);
    } catch (error) {
        console.error("ERROR GETTING MEME CONFIG", { error });
        return jsonResponse(
            { message: "An unexpected error occurred. Please try again later." },
            StatusCode.INTERNAL_SERVER_ERROR,
        );
    }
}
