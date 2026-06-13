import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

interface WatchlistContextType {
  watchlist: string[];
  addToWatchlist: (id: string) => void;
  removeFromWatchlist: (id: string) => void;
  isInWatchlist: (id: string) => boolean;
  toggleWatchlist: (id: string) => void;
}

const WatchlistContext = createContext<WatchlistContextType>({
  watchlist: [],
  addToWatchlist: () => {},
  removeFromWatchlist: () => {},
  isInWatchlist: () => false,
  toggleWatchlist: () => {},
});

export function WatchlistProvider({ children }: { children: React.ReactNode }) {
  const [watchlist, setWatchlist] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem("watchlist").then((val) => {
      if (val) setWatchlist(JSON.parse(val));
    });
  }, []);

  const save = useCallback((list: string[]) => {
    setWatchlist(list);
    AsyncStorage.setItem("watchlist", JSON.stringify(list));
  }, []);

  const addToWatchlist = useCallback(
    (id: string) => {
      if (!watchlist.includes(id)) save([...watchlist, id]);
    },
    [watchlist, save]
  );

  const removeFromWatchlist = useCallback(
    (id: string) => save(watchlist.filter((w) => w !== id)),
    [watchlist, save]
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
      value={{ watchlist, addToWatchlist, removeFromWatchlist, isInWatchlist, toggleWatchlist }}
    >
      {children}
    </WatchlistContext.Provider>
  );
}

export function useWatchlist() {
  return useContext(WatchlistContext);
}
