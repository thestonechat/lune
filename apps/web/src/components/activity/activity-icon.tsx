import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Repeat, ShieldAlert } from "lucide-react";
import type { ActivityTone } from "@/lib/describe";
import { Avatar, type AvatarTone } from "@/components/ui/avatar";

const map: Record<ActivityTone, { Icon: typeof ArrowUpRight; tone: AvatarTone }> = {
  out: { Icon: ArrowUpRight, tone: "accent" },
  in: { Icon: ArrowDownLeft, tone: "ok" },
  swap: { Icon: ArrowLeftRight, tone: "accent" },
  rule: { Icon: Repeat, tone: "accent" },
  blocked: { Icon: ShieldAlert, tone: "danger" },
};

export function ActivityIcon({ tone, size = 40 }: { tone: ActivityTone; size?: number }) {
  const { Icon, tone: color } = map[tone];
  return (
    <Avatar tone={color} size={size}>
      <Icon className="size-[45%]" strokeWidth={2} />
    </Avatar>
  );
}
