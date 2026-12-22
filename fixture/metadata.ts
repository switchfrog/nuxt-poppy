import { defineEventHandler } from "h3";

export default defineEventHandler(() => ({
  resource: "https://example.test",
  authorization_servers: ["https://auth.example.test"],
  resource_name: "App-owned resource",
}));
