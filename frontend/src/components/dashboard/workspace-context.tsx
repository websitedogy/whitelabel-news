"use client";

import { createContext, useContext } from "react";
import type { SessionContextResponse } from "@/lib/auth-routing";

export interface WorkspaceContextValue {
  session: SessionContextResponse;
  refreshSession: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider = WorkspaceContext.Provider;

export function useWorkspaceContext(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspaceContext must be used inside a dashboard layout.");
  }
  return ctx;
}
