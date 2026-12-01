export type AuthDeepLinkTokens = {
  type: string | null;
  tokenHash: string | null;
  accessToken: string | null;
  refreshToken: string | null;
};

export function parseAuthDeepLink(url: string): AuthDeepLinkTokens {
  const parsed = new URL(url);
  const query = parsed.searchParams;
  const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  const read = (key: string) => query.get(key) ?? fragment.get(key);
  return {
    type: read("type"),
    tokenHash: read("token_hash"),
    accessToken: read("access_token"),
    refreshToken: read("refresh_token"),
  };
}
