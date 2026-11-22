import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Group, Macro, Settings, User, View } from "./types";

export const useAgents = () =>
  useQuery({ queryKey: ["agents"], queryFn: () => api.get<{ users: User[] }>("/users?role=staff&pageSize=200").then((r) => r.users) });

export const useGroups = () => useQuery({ queryKey: ["groups"], queryFn: () => api.get<{ groups: Group[] }>("/groups").then((r) => r.groups) });

export const useViews = () =>
  useQuery({ queryKey: ["views"], queryFn: () => api.get<{ views: View[] }>("/views").then((r) => r.views), refetchInterval: 30_000 });

export const useMacros = () => useQuery({ queryKey: ["macros"], queryFn: () => api.get<{ macros: Macro[] }>("/macros").then((r) => r.macros) });

export const useSettings = () =>
  useQuery({ queryKey: ["settings"], queryFn: () => api.get<{ settings: Settings }>("/settings").then((r) => r.settings), staleTime: 60_000 });
