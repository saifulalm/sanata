"use client";

import { Package, MapPin, Globe, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui";

interface StatsCardsProps {
  stats: {
    totalItems: number;
    totalRegions: number;
    totalSources: number;
    recentImports: number;
    topItems: Array<{ name: string; count: number }>;
  };
}

interface StatCardProps {
  title: string;
  value: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
}

function StatCard({ title, value, description, icon: Icon, accentColor }: StatCardProps) {
  return (
    <Card className="overflow-hidden transition-shadow hover:shadow-md">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 bg-charcoal-800/80">
        <p className="text-xs font-semibold uppercase tracking-wider text-charcoal-400">{title}</p>
        <div className={`rounded-lg p-1.5 ${accentColor}`}>
          <Icon className="h-3.5 w-3.5" />
        </div>
      </CardHeader>
      <CardContent className="bg-charcoal-800/80">
        <p className="text-2xl font-bold tracking-tight text-charcoal-50">{value}</p>
        <p className="mt-0.5 text-xs text-charcoal-400">{description}</p>
      </CardContent>
    </Card>
  );
}

export function StatsCards({ stats }: StatsCardsProps) {
  const cards: StatCardProps[] = [
    {
      title: "Total Item",
      value: stats.totalItems.toLocaleString("id-ID"),
      description: "Harga referensi tersedia",
      icon: Package,
      accentColor: "bg-desert-400/10 text-desert-300",
    },
    {
      title: "Total Region",
      value: stats.totalRegions.toString(),
      description: "Daerah yang tercakup",
      icon: MapPin,
      accentColor: "bg-emerald-500/10 text-emerald-300",
    },
    {
      title: "Total Sumber",
      value: stats.totalSources.toString(),
      description: "Sumber data harga",
      icon: Globe,
      accentColor: "bg-violet-500/10 text-violet-300",
    },
    {
      title: "Import 7 Hari",
      value: stats.recentImports.toString(),
      description: "Data baru seminggu terakhir",
      icon: TrendingUp,
      accentColor: "bg-amber-500/10 text-amber-600",
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <StatCard key={card.title} {...card} />
      ))}
    </div>
  );
}
