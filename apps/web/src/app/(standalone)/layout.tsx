import { PageTransition } from "@/components/shell/page-transition";
import { StatusBarScrim } from "@/components/shell/status-bar-scrim";

/** Screens that must stand alone (opened from notifications, the extension QR, links): no tab bar, no onboarding gate. */
export default function StandaloneLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <PageTransition>{children}</PageTransition>
      <StatusBarScrim />
    </>
  );
}
