import { PageTransition } from "@/components/shell/page-transition";

/** Screens that must stand alone (opened from notifications, the extension QR, links): no tab bar, no onboarding gate. */
export default function StandaloneLayout({ children }: LayoutProps<"/">) {
  return <PageTransition>{children}</PageTransition>;
}
