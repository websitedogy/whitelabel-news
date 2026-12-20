"use client";

import { create } from "zustand";

interface AppState {
  tenantSlug: string | null;
  sidebarOpen: boolean;
  setTenantSlug: (tenantSlug: string | null) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  tenantSlug: null,
  sidebarOpen: true,
  setTenantSlug: (tenantSlug) => set({ tenantSlug }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
}));
