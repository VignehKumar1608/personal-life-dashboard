import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient, type Api } from "./client";

const TOKEN_KEY = "pld.token";
const URL_KEY = "pld.server";

interface Session {
  ready: boolean;
  signedIn: boolean;
  serverUrl: string | null;
  api: Api;
  /** Where to fetch a file from the API, with the session token to send. Null when signed out. */
  fileAccess: () => { base: string; token: string } | null;
  signIn: (serverUrl: string, token: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  // The client reads through refs so it never needs rebuilding when these change.
  const tokenRef = useRef<string | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [t, u] = await Promise.all([SecureStore.getItemAsync(TOKEN_KEY), SecureStore.getItemAsync(URL_KEY)]);
        tokenRef.current = t;
        urlRef.current = u;
        setToken(t);
        setServerUrl(u);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const signOut = useCallback(async () => {
    tokenRef.current = null;
    setToken(null);
    await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
  }, []);

  const api = useMemo(
    () => createClient({ getBaseUrl: () => urlRef.current, getToken: () => tokenRef.current, onUnauthorized: () => void signOut() }),
    [signOut],
  );

  const signIn = useCallback(async (url: string, t: string) => {
    await SecureStore.setItemAsync(URL_KEY, url);
    await SecureStore.setItemAsync(TOKEN_KEY, t);
    urlRef.current = url;
    tokenRef.current = t;
    setServerUrl(url);
    setToken(t);
  }, []);

  const fileAccess = useCallback(() => (urlRef.current && tokenRef.current ? { base: urlRef.current, token: tokenRef.current } : null), []);

  const value = useMemo<Session>(() => ({ ready, signedIn: !!token, serverUrl, api, fileAccess, signIn, signOut }), [ready, token, serverUrl, api, fileAccess, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const v = useContext(Ctx);
  if (!v) throw new Error("SessionProvider missing");
  return v;
}

/** Load-on-mount data hook with pull-to-refresh support. */
export function useApi<T>(path: string) {
  const { api } = useSession();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload };
}
