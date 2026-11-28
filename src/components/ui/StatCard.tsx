import React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

export type StatTone = 'default' | 'success' | 'warning' | 'info' | 'danger';

interface StatCardProps {
  label: string;
  value: string | number;
  supporting?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: StatTone;
  trend?: {
    label: string;
    direction?: 'up' | 'down' | 'neutral';
  };
  onClick?: () => void;
}

const ICON_TONE_CLASSES: Record<StatTone, string> = {
  default: 'bg-[#EFF6F1] text-[#073C35]',
  success: 'bg-[#DDF3E6] text-[#0B6657]',
  warning: 'bg-[#FFF2D7] text-[#8C5A00]',
  info: 'bg-[#E4EFFB] text-[#1B4F8A]',
  danger: 'bg-[#FCE6E5] text-[#9F2D28]',
};

const TREND_TONE_CLASSES: Record<'up' | 'down' | 'neutral', string> = {
  up: 'bg-[#DDF3E6] text-[#0B6657]',
  down: 'bg-[#FCE6E5] text-[#9F2D28]',
  neutral: 'bg-[#EFF6F1] text-[#52655E]',
};

export function StatCard({
  label,
  value,
  supporting,
  icon: Icon,
  tone = 'default',
  trend,
  onClick,
}: StatCardProps) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left bg-white rounded-2xl border border-[#E3EBE5] shadow-[0_1px_2px_rgba(7,60,53,0.04)] p-4 transition-colors ${
        onClick ? 'hover:border-[#0B6657]/40 cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#82918A] truncate">{label}</span>
        <div
          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${ICON_TONE_CLASSES[tone]}`}
        >
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <span className="font-display text-2xl font-bold text-[#1C302B] tabular-nums tracking-tight leading-none">
          {value}
        </span>
        {trend && (
          <span
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums shrink-0 ${
              TREND_TONE_CLASSES[trend.direction ?? 'neutral']
            }`}
          >
            {trend.direction === 'up' && <ArrowUpRight className="w-3 h-3" />}
            {trend.direction === 'down' && <ArrowDownRight className="w-3 h-3" />}
            {trend.label}
          </span>
        )}
      </div>

      {supporting && (
        <p className="mt-1.5 text-[11px] text-[#82918A] truncate">{supporting}</p>
      )}
    </Wrapper>
  );
}
