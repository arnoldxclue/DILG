import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { authApi } from "@/services/endpoints";
import { getStoredToken, setStoredToken, setUnauthorizedHandler } from "@/services/apiClient";
import { RoleName, UserProfile } from "@/types/api";

interface LoginResult {
  mfaRequired: boolean;
  username?: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (identifier: string, password: string, totpCode?: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: RoleName[]) => boolean;
  hasPermission: (...codes: string[]) => boolean;
}

const ADMIN_EQUIVALENTS: RoleName[] = [
  "ADMIN",
  "SUPER_ADMINISTRATOR",
  "DILG_ADMINISTRATOR",
  "REGIONAL_ADMINISTRATOR",
  "PROVINCIAL_ADMINISTRATOR"
];

const PERSONNEL_EQUIVALENTS: RoleName[] = [
  "DILG_PERSONNEL",
  "CITY_MUNICIPAL_ADMINISTRATOR",
  "ENCODER"
];

const REVIEWER_EQUIVALENTS: RoleName[] = ["REVIEWER", "APPROVING_OFFICER"];

const VIEWER_EQUIVALENTS: RoleName[] = ["VIEWER", "READ_ONLY_USER"];

function expandAllowedRoles(allowed: RoleName[]): Set<RoleName> {
  const expanded = new Set<RoleName>();
  for (const role of allowed) {
    expanded.add(role);
    if (role === "ADMIN") {
      for (const r of ADMIN_EQUIVALENTS) expanded.add(r);
    } else if (role === "DILG_PERSONNEL") {
      for (const r of PERSONNEL_EQUIVALENTS) expanded.add(r);
    } else if (role === "REVIEWER") {
      for (const r of REVIEWER_EQUIVALENTS) expanded.add(r);
    } else if (role === "VIEWER") {
      for (const r of VIEWER_EQUIVALENTS) expanded.add(r);
    }
  }
  return expanded;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const queryClient = useQueryClient();

  const clearSession = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const res = await authApi.me();
      setUser(res.data);
    } catch {
      clearSession();
    } finally {
      setIsLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    void refreshUser();
    return () => setUnauthorizedHandler(null);
  }, [clearSession, refreshUser]);

  const login = useCallback(
    async (identifier: string, password: string, totpCode?: string): Promise<LoginResult> => {
      const res = await authApi.login(identifier, password, totpCode);
      if (res.data.mfaRequired || !res.data.token) {
        return {
          mfaRequired: true,
          username: res.data.user?.username
        };
      }
      setStoredToken(res.data.token);
      setUser(res.data.user as UserProfile);
      queryClient.clear();
      return { mfaRequired: false };
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await authApi.logout();
      }
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const hasRole = useCallback(
    (...roles: RoleName[]) => {
      if (!user) return false;
      const expanded = expandAllowedRoles(roles);
      const userRoles = user.roles?.length ? user.roles : [user.role.name];
      return userRoles.some((r) => expanded.has(r));
    },
    [user]
  );

  const hasPermission = useCallback(
    (...codes: string[]) => {
      if (!user) return false;
      const userRoles = user.roles?.length ? user.roles : [user.role.name];
      if (userRoles.includes("SUPER_ADMINISTRATOR")) return true;
      const perms = user.permissions ?? [];
      if (perms.length === 0) {
        return ADMIN_EQUIVALENTS.includes(user.role.name);
      }
      return codes.some((code) => perms.includes(code));
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        logout,
        refreshUser,
        hasRole,
        hasPermission
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
