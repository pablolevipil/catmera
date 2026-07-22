import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { StatusCode } from "../shared/enums/StatusCodes";
import { getMemeConfig } from "../shared/logic/meme/getMemeConfig";
import { jsonResponse } from "../shared/utils/json.util";

export async function meme(request: HttpRequest, _context: InvocationContext): Promise<HttpResponseInit> {
    const { method, params } = request;
    const resource = params.resource || "config";

    const resources: Record<string, Record<string, (httpRequest: HttpRequest) => Promise<HttpResponseInit>>> = {
        GET: {
            config: getMemeConfig,
        },
    };

    const resourceHandler = resources[method]?.[resource];
    if (!resourceHandler) {
        return jsonResponse({ message: "Resource not found" }, StatusCode.NOT_FOUND);
    }

    return resourceHandler(request);
}

app.http("meme", {
    methods: ["GET"],
    authLevel: "anonymous",
    route: "meme/{resource?}",
    handler: meme,
});
