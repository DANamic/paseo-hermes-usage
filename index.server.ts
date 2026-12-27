import type { PluginServerContext } from "@getpaseo/plugin/server";
import { discover, fetchUsage, inputSchema } from "./server/usage.js";

export default function contribute(server: PluginServerContext) {
  server.registerUsageSource({
    id: "hermes",
    label: "Hermes",
    icon: "icon.svg",
    providers: ["hermes"],
    input: inputSchema,
    discover: async (scope) => {
      if (scope.kind === "session" && scope.provider !== "hermes") return [];
      return discover(scope.kind === "session" ? scope.env : process.env);
    },
    fetch: (input) => fetchUsage(inputSchema.parse(input)),
  });
  return () => {};
}
