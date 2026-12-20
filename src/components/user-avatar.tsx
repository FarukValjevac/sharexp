import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { type AvatarColour, avatarColour, initials } from "@/lib/users/avatar";

// Whole class names, so Tailwind finds them.
const COLOUR_CLASS: Record<AvatarColour, string> = {
  1: "bg-avatar-1",
  2: "bg-avatar-2",
  3: "bg-avatar-3",
  4: "bg-avatar-4",
  5: "bg-avatar-5",
  6: "bg-avatar-6",
};

type Props = {
  userId: string;
  /** The label the app shows for the user (`displayUser`): initials come from it. */
  label: string;
  size?: "sm" | "default" | "lg";
  className?: string;
};

/**
 * A user's initials on a colour that stays the same for them. Decorative: the name always shows next
 * to it, so screen readers skip it.
 */
export function UserAvatar({ userId, label, size = "default", className }: Props) {
  return (
    <Avatar
      size={size}
      aria-hidden
      className={cn("border-ink rounded-md border-2 data-[size=lg]:size-10", className)}
    >
      <AvatarFallback
        className={cn(
          "text-avatar-foreground rounded-none text-xs font-extrabold",
          COLOUR_CLASS[avatarColour(userId)],
        )}
      >
        {initials(label)}
      </AvatarFallback>
    </Avatar>
  );
}
