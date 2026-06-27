import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

const API_BASE = process.env.EXPO_PUBLIC_DOMAIN
  ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
  : "";

interface WatchlistContextType {
  watchlist: string[];
  addToWatchlist: (id: string) => void;
  removeFromWatchlist: (id: string) => void;
  isInWatchlist: (id: string) => boolean;
  toggleWatchlist: (id: string) => void;
  initFromServer: (getToken: () => Promise<string>) => Promise<void>;
  clearWatchlist: () => void;
}

const WatchlistContext = createContext<WatchlistContextType>({
  watchlist: [],
  addToWatchlist: () => {},
  removeFromWatchlist: () => {},
  isInWatchlist: () => false,
  toggleWatchlist: () => {},
  initFromServer: async () => {},
  clearWatchlist: () => {},
});

export function WatchlistProvider({ children }: { children: React.ReactNode }) {
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const getTokenRef = React.useRef<(() => Promise<string>) | null>(null);

  useEffect(() => {
    AsyncStorage.getItem("watchlist").then((val) => {
      if (val) setWatchlist(JSON.parse(val));
    });
  }, []);

  const saveLocal = useCallback((list: string[]) => {
    setWatchlist(list);
    AsyncStorage.setItem("watchlist", JSON.stringify(list));
  }, []);

  const syncToServer = useCallback(async (list: string[]) => {
    if (!getTokenRef.current) return;
    try {
      const token = await getTokenRef.current();
      if (!token) return;
      await fetch(`${API_BASE}/api/auth/watchlist/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ipoIds: list }),
      });
    } catch {
      // best-effort sync
    }
  }, []);

  const initFromServer = useCallback(async (getToken: () => Promise<string>) => {
    getTokenRef.current = getToken;
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch(`${API_BASE}/api/auth/watchlist`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ipoIds: string[] };
      if (data.ipoIds?.length > 0) {
        saveLocal(data.ipoIds);
      }
    } catch {
      // fall back to local state
    }
  }, [saveLocal]);

  const clearWatchlist = useCallback(() => {
    setWatchlist([]);
    AsyncStorage.removeItem("watchlist");
    getTokenRef.current = null;
  }, []);

  const addToWatchlist = useCallback(
    (id: string) => {
      if (!watchlist.includes(id)) {
        const next = [...watchlist, id];
        saveLocal(next);
        syncToServer(next);
      }
    },
    [watchlist, saveLocal, syncToServer]
  );

  const removeFromWatchlist = useCallback(
    (id: string) => {
      const next = watchlist.filter((w) => w !== id);
      saveLocal(next);
      syncToServer(next);
    },
    [watchlist, saveLocal, syncToServer]
  );

  const isInWatchlist = useCallback((id: string) => watchlist.includes(id), [watchlist]);

  const toggleWatchlist = useCallback(
    (id: string) => {
      if (watchlist.includes(id)) removeFromWatchlist(id);
      else addToWatchlist(id);
    },
    [watchlist, addToWatchlist, removeFromWatchlist]
  );

  return (
    <WatchlistContext.Provider
      value={{ watchlist, addToWatchlist, removeFromWatchlist, isInWatchlist, toggleWatchlist, initFromServer, clearWatchlist }}
    >
      {children}
    </WatchlistContext.Provider>
  );
}

export function useWatchlist() {
  return useContext(WatchlistContext);
}
