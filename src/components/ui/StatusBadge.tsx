import React from 'react';

export type BadgeTone = 'success' | 'warning' | 'info' | 'danger' | 'neutral';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}

const BADGE_CLASSES: Record<BadgeTone, string> = {
  success: 'bg-[#DDF3E6] text-[#0B6657] border-[#C5E8D4]',
  warning: 'bg-[#FFF2D7] text-[#8C5A00] border-[#F6DFB0]',
  info: 'bg-[#E4EFFB] text-[#1B4F8A] border-[#C9DDF4]',
  danger: 'bg-[#FCE6E5] text-[#9F2D28] border-[#F4C8C6]',
  neutral: 'bg-[#EFF6F1] text-[#4C625B] border-[#E3EBE5]',
};

export function StatusBadge({
  label,
  tone = 'neutral',
  icon: Icon,
  className = '',
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-medium whitespace-nowrap leading-4 ${BADGE_CLASSES[tone]} ${className}`}
    >
      {Icon && <Icon className="w-3 h-3 shrink-0" />}
      <span>{label}</span>
    </span>
  );
}

export function appointmentStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'CONFIRMED':
    case 'COMPLETED':
      return 'success';
    case 'SCHEDULED':
      return 'info';
    case 'NO_SHOW':
    case 'CANCELLED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function flowStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'SEEN':
      return 'success';
    case 'WAITING':
      return 'warning';
    case 'IN_CONSULTATION':
      return 'info';
    case 'EXPECTED':
    default:
      return 'neutral';
  }
}

export function labStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'APPROVED':
    case 'RELEASED':
      return 'success';
    case 'UNDER_REVIEW':
    case 'SAMPLE_COLLECTED':
      return 'warning';
    case 'PROCESSING':
    case 'COMPLETED':
      return 'info';
    case 'REQUESTED':
    default:
      return 'neutral';
  }
}

export function labFlagTone(flag: string): BadgeTone {
  switch (flag) {
    case 'NORMAL':
      return 'success';
    case 'LOW':
    case 'HIGH':
      return 'warning';
    case 'CRITICAL':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function campaignStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'COMPLETED':
      return 'success';
    case 'SCHEDULED':
      return 'info';
    case 'DRAFT':
      return 'warning';
    case 'CANCELLED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function prescriptionStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'DISPENSED':
      return 'success';
    case 'PARTIALLY_DISPENSED':
    case 'UNDER_REVIEW':
      return 'warning';
    case 'PENDING':
      return 'info';
    case 'CANCELLED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function queueStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'COMPLETED':
      return 'success';
    case 'CALLED':
    case 'IN_CONSULTATION':
      return 'info';
    case 'WAITING':
    case 'SKIPPED':
      return 'warning';
    case 'CANCELLED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function queuePriorityTone(priority: string): BadgeTone {
  switch (priority) {
    case 'URGENT':
      return 'danger';
    case 'PRIORITY':
      return 'warning';
    case 'NORMAL':
    default:
      return 'neutral';
  }
}

export function stockAlertTone(status: string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
    case 'ADEQUATE':
      return 'success';
    case 'NEAR_EXPIRY':
    case 'LOW_STOCK':
      return 'warning';
    case 'EXPIRED':
    case 'OUT_OF_STOCK':
      return 'danger';
    default:
      return 'neutral';
  }
}

