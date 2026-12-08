import {
  type BeforeRequestMiddleware,
  defineApp,
  version as platformVersion,
} from "zapier-platform-core";
import packageJson from "../package.json" with { type: "json" };
import authentication from "./authentication.js";
import momentDetected from "./triggers/moment-detected.js";

const addApiKey: BeforeRequestMiddleware = (request, _z, bundle) => {
  if (bundle?.authData.apiKey) {
    request.headers = { ...request.headers, "X-API-Key": bundle.authData.apiKey };
  }
  return request;
};

export default defineApp({
  version: packageJson.version,
  platformVersion,
  flags: { cleanInputData: false },
  authentication,
  beforeRequest: [addApiKey],
  triggers: { [momentDetected.key]: momentDetected },
});
