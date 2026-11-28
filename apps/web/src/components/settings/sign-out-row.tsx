"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { ListGroup, ListRow } from "@/components/ui/list";
import { api } from "@/lib/api/client";
import { clearPersistedCache } from "@/lib/query-client";
import { clearSession, sessionId } from "@/lib/session";
import { useChatStore } from "@/stores/chat-store";

/** Ends this device's session. Its passkey stays, so Face ID signs back in from /welcome. */
export function SignOutRow() {
  const qc = useQueryClient();
  const router = useRouter();
  const signOut = () => {
    const id = sessionId();
    // Best effort: the token is forgotten here either way; revoking also kills it on the server.
    if (id) void api.revokeSession(id).catch(() => undefined);
    clearSession();
    useChatStore.getState().clear();
    qc.clear();
    clearPersistedCache();
    router.replace("/welcome");
  };
  return (
    <ListGroup>
      <ListRow
        onClick={signOut}
        leading={
          <Avatar tone="danger">
            <LogOut className="size-[45%]" aria-hidden />
          </Avatar>
        }
        title="Sign out"
        subtitle="Face ID signs you back in"
      />
    </ListGroup>
  );
}
