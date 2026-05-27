import { NavLink, useLocation } from "react-router-dom";
import { LayoutDashboard, Map, ListTodo, Calendar, NotebookPen, Settings as SettingsIcon, Rocket } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter,
} from "@/components/ui/sidebar";
import { useStore } from "@/lib/store";

const nav = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "Roadmap", url: "/roadmap", icon: Map },
  { title: "Tasks", url: "/tasks", icon: ListTodo },
  { title: "Calendar", url: "/calendar", icon: Calendar },
  { title: "Notes", url: "/notes", icon: NotebookPen },
  { title: "Settings", url: "/settings", icon: SettingsIcon },
];

export function AppSidebar() {
  const { pathname } = useLocation();
  const { overallProgress, settings } = useStore();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border/60 px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="size-8 rounded-lg gradient-primary flex items-center justify-center shadow-glow">
            <Rocket className="size-4 text-primary-foreground" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="text-sm font-semibold tracking-tight truncate">{settings.projectName}</div>
            <div className="text-[11px] text-muted-foreground">{overallProgress}% to launch</div>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.map((item) => {
                const active = item.url === "/" ? pathname === "/" : pathname.startsWith(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                      <NavLink to={item.url} end={item.url === "/"} className="gap-3">
                        <item.icon className="size-4" />
                        <span>{item.title}</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="px-4 py-3 border-t border-sidebar-border/60 group-data-[collapsible=icon]:hidden">
        <div className="rounded-lg gradient-soft p-3 border border-border/60">
          <div className="text-[11px] font-medium text-primary">Keep going</div>
          <div className="text-xs text-muted-foreground mt-0.5">You're one step closer to launch.</div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
