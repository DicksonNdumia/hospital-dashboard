import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PAD_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export function Card({ children, className = '', padding = 'none' }: CardProps) {
  return (
    <div
      className={`bg-white rounded-2xl border border-[#E3EBE5] shadow-[0_1px_2px_rgba(7,60,53,0.04)] ${PAD_CLASSES[padding]} ${className}`}
    >
      {children}
    </div>
  );
}

interface CardHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}

export function CardHeader({
  title,
  subtitle,
  action,
  className = '',
}: CardHeaderProps) {
  return (
    <div
      className={`px-5 py-4 border-b border-[#E3EBE5] flex items-center justify-between gap-3 ${className}`}
    >
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-[#1C302B] truncate">{title}</h2>
        {subtitle && (
          <p className="text-xs text-[#82918A] mt-0.5 truncate">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
