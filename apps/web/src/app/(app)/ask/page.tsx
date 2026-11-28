import type { Metadata } from "next";
import { ChatScreen } from "@/components/chat/chat-screen";

export const metadata: Metadata = { title: "Ask Lune" };

export default function AskPage() {
  return <ChatScreen />;
}
