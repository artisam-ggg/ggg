import { DashboardNav } from "@/components/dashboard/DashboardNav";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 bg-background">
      <DashboardNav />
      {children}
    </div>
  );
}
