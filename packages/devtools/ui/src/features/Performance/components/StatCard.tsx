import { component$ } from '@qwik.dev/core';

interface StatCardProps {
  label: string;
  value: string;
  subtitle?: string;
  compact?: boolean;
}

export const StatCard = component$<StatCardProps>(({ label, value, subtitle, compact }) => {
  return (
    <div
      class={[
        'border-border bg-card-item-bg hover:bg-card-item-hover-bg flex items-center gap-4 rounded-xl border transition-all duration-200',
        compact ? 'p-2' : 'p-5',
      ]}
    >
      <div class="flex-1">
        <div class="text-muted-foreground text-xs font-medium">{label}</div>
        <div class={['mt-1 font-semibold', compact ? 'text-sm' : 'text-3xl']}>{value}</div>
        {subtitle && <div class="text-muted-foreground mt-1 text-xs">{subtitle}</div>}
      </div>
    </div>
  );
});
