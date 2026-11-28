import React from 'react';

interface EmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-6 px-4' : 'py-10 px-6'
      }`}
    >
      <div className="w-10 h-10 rounded-xl bg-[#EFF6F1] border border-[#E3EBE5] flex items-center justify-center text-[#0B6657] mb-3">
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-sm font-semibold text-[#1C302B]">{title}</p>
      {description && (
        <p className="text-xs text-[#82918A] mt-1 max-w-sm">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
