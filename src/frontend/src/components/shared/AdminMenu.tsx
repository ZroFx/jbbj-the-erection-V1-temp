import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Coins, Radio } from "lucide-react";
import type { ReactNode } from "react";

const ITEMS = [
  {
    to: "/admin/settings",
    label: "Token settings",
    icon: Coins,
    ocid: "nav.admin.settings.link",
  },
  {
    to: "/admin/radio",
    label: "Radio approvals",
    icon: Radio,
    ocid: "nav.admin.radio.link",
  },
] as const;

const itemClass =
  "label-cine cursor-pointer gap-3 rounded-sm px-3 py-2.5 text-[10px] text-foreground/75 focus:bg-foreground/[0.06] focus:text-foreground";

interface AdminMenuProps {
  separator: ReactNode;
  active: boolean;
  triggerClass: string;
  activeTriggerClass: string;
}

/** Admin-only nav dropdown; renders nothing unless isCallerAdmin is true. */
export function AdminMenu({
  separator,
  active,
  triggerClass,
  activeTriggerClass,
}: AdminMenuProps) {
  const { isAdmin } = useIsAdmin();
  if (!isAdmin) return null;

  return (
    <div className="flex items-center">
      {separator}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          data-ocid="nav.admin.dropdown_menu"
          data-testid="nav-admin"
          aria-current={active ? "page" : undefined}
          className={`${active ? activeTriggerClass : triggerClass} gap-1`}
        >
          Admin
          <ChevronDown className="h-3 w-3" strokeWidth={1.5} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="center"
          sideOffset={6}
          onWheel={(e) => e.stopPropagation()}
          className="glass-panel w-56 rounded-sm border-0 p-1.5 text-foreground"
        >
          <DropdownMenuLabel className="label-cine px-3 py-2 text-[9px] text-muted-foreground">
            Admin review
          </DropdownMenuLabel>
          <DropdownMenuSeparator className="bg-foreground/10" />
          {ITEMS.map((item) => (
            <DropdownMenuItem key={item.to} asChild className={itemClass}>
              <Link to={item.to} data-ocid={item.ocid}>
                <item.icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                {item.label}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
