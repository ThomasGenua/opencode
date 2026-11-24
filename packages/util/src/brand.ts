/**
 * Suite LLM brand constants — the single source of truth for the thin-overlay rebrand of OpenCode.
 *
 * Only user-facing branding reads these values. Internal package names (`@opencode/*`), config file
 * names (`opencode.json`), environment variables (`OPENCODE_*`), and protocol identifiers are
 * intentionally unchanged so this fork stays easy to merge with upstream.
 */
export const Brand = {
  /** Full product name shown to users. */
  productName: "Suite LLM",
  /** Short display name. */
  shortName: "Suite",
  /** CLI command name (the `suitellm` alias added next to `opencode`). */
  cliName: "suitellm",
  /** Placeholder domain, overridable via the `SUITE_LLM_DOMAIN` environment variable. */
  domain: () => (typeof process !== "undefined" ? process.env.SUITE_LLM_DOMAIN : undefined) ?? "SUITE_LLM_DOMAIN",
  /** The upstream project this distribution is based on. */
  upstreamName: "OpenCode",
  upstreamUrl: "https://github.com/anomalyco/opencode",
  /** Response header identifying this server and its upstream. */
  serverHeader: "X-Powered-By",
  serverHeaderValue: "Suite LLM (OpenCode)",
} as const
