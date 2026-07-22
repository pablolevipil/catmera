import { HttpResponseInit } from "@azure/functions";

/** Returns an object in `JSON` format or an array with `body` and `status` indicated in input params */
export const jsonResponse = (
  bodyResponse: object | object[],
  statusCode: number,
  headers: Record<string, string> = {},
): HttpResponseInit => {
  const response: HttpResponseInit = {
    jsonBody: bodyResponse,
    status: statusCode,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...headers,
    },
  }

  return response;
};
