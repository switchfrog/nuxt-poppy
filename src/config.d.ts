declare module "#nuxt-poppy/config" {
  const config: Omit<
    ReturnType<typeof import("./options").parse>,
    "hosts" | "enabled" | "manageOAuthRoute"
  >;
  export default config;
}
