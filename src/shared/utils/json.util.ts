import { HttpResponseInit } from "@azure/functions";

export const jsonResponse = (bodyResponse: object, statusCode: number): HttpResponseInit => ({
    jsonBody: bodyResponse,
    status: statusCode,
    headers: {
        "content-type": "application/json; charset=utf-8",
    },
});
