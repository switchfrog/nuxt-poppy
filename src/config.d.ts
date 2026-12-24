declare module "#nuxt-poppy/config" {
  const config: { config: import("poppy-core").ParsedOptions; cacheControl: string };
  export default config;
}
