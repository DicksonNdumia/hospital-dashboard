import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  Bell,
  Clock,
  Menu,
  Plus,
  LogOut,
  FlaskConical,
  UserPlus,
  Pill,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { Avatar } from '../ui/Avatar';
import { NADIA_AVATAR } from './Sidebar';

interface TopNavProps {
  onOpenMobileNav: () => void;
}

export function TopNav({ onOpenMobileNav }: TopNavProps) {
  const {
    settings,
    authUser,
    activeRoute,
    logout,
    totalUnreadMessages,
    unreadPortalNotificationsCount,
    portalOverview,
    analytics,
    pharmacyOverview,
    setActiveRoute,
    openAppointmentModal,
    openPatientModal,
  } = useClinic();

  const [now, setNow] = useState(() => new Date());
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  const role = authUser?.role ?? 'ADMIN';
  const isPatient = role === 'PATIENT';
  const isLabTech = role === 'LAB_TECHNICIAN';
  const isPharmacist = role === 'PHARMACIST';

  const alertCount = isPatient
    ? unreadPortalNotificationsCount
    : isPharmacist
    ? ((pharmacyOverview?.pendingPrescriptions ?? 0) > 0 ? 1 : 0) +
      ((pharmacyOverview?.lowStockCount ?? 0) > 0 ? 1 : 0) +
      (totalUnreadMessages > 0 ? 1 : 0)
    : (totalUnreadMessages > 0 ? 1 : 0) +
      ((analytics?.waitingCount ?? 0) > 0 ? 1 : 0) +
      ((analytics?.pendingLabOrders ?? 0) + (analytics?.underReviewLabOrders ?? 0) > 0
        ? 1
        : 0);

  return (
    <header className="h-14 shrink-0 bg-white border-b border-[#E3EBE5] px-4 sm:px-6 flex items-center justify-between gap-4 z-20">
      {/* Left: Mobile toggle + Clinic Name + Live Date & Time */}
      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 rounded-xl text-[#1C302B] hover:bg-[#EFF6F1] transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display font-semibold text-sm sm:text-[15px] text-[#1C302B] tracking-tight whitespace-nowrap truncate">
            {settings.clinicName}
          </span>
          {(isPatient || isLabTech || isPharmacist) && (
            <span className="hidden xs:inline-block text-xs text-[#82918A] whitespace-nowrap">
              · {isPatient ? 'Patient Portal' : isLabTech ? 'Laboratory' : 'Pharmacy'}
            </span>
          )}
        </div>

        <span
          className="hidden sm:inline-block h-4 w-px bg-[#E3EBE5]"
          aria-hidden="true"
        />

        <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#82918A] tabular-nums whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5 text-[#0B6657]" />
          <span className="font-mono font-medium text-[#1C302B]">
            {format(now, 'HH:mm')}
          </span>
          <span className="hidden md:inline text-[#82918A]">
            · {format(now, 'EEE, d MMM yyyy')}
          </span>
        </div>
      </div>

      {/* Right: Alerts Popover, User Profile, Sign Out, Contextual Primary CTA */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label={isPatient ? 'Patient notifications' : 'Clinic alerts'}
            className="relative w-9 h-9 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] flex items-center justify-center text-[#1C302B] transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {alertCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#20B875] ring-2 ring-white" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-[#E3EBE5] shadow-[0_12px_28px_rgba(7,60,53,0.12)] overflow-hidden z-50">
              <div className="px-4 py-3 border-b border-[#E3EBE5] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1C302B]">
                  {isPatient ? 'Portal Notifications' : 'Live Clinic Summary'}
                </span>
                {alertCount > 0 && (
                  <span className="text-[11px] font-medium text-[#0B6657] tabular-nums">
                    {isPatient
                      ? `${unreadPortalNotificationsCount} unread`
                      : 'Active updates'}
                  </span>
                )}
              </div>
              {isPatient ? (
                <div className="divide-y divide-[#E3EBE5]">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoute('portal_notifications');
                      setNotifOpen(false);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-[#EFF6F1] transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-[#1C302B]">
                      {unreadPortalNotificationsCount} unread notifications
                    </p>
                    <p className="text-[11px] text-[#82918A] mt-0.5">
                      Open clinic announcements & appointment alerts
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoute('portal_labs');
                      setNotifOpen(false);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-[#EFF6F1] transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-[#1C302B]">
                      {portalOverview?.releasedReports.length ?? 0} released lab reports
                    </p>
                    <p className="text-[11px] text-[#82918A] mt-0.5">
                      View laboratory results and download PDF files
                    </p>
                  </button>
                </div>
              ) : isPharmacist ? (
                <div className="divide-y divide-[#E3EBE5]">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoute('pharmacy_prescriptions');
                      setNotifOpen(false);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-[#EFF6F1] transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-[#1C302B]">
                      {pharmacyOverview?.pendingPrescriptions ?? 0} pending prescriptions
                    </p>
                    <p className="text-[11px] text-[#82918A] mt-0.5">
                      Review and dispense patient prescriptions
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoute('pharmacy_stock');
                      setNotifOpen(false);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-[#EFF6F1] transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-[#1C302B]">
                      {pharmacyOverview?.lowStockCount ?? 0} low stock ·{' '}
                      {pharmacyOverview?.nearExpiryCount ?? 0} near-expiry batches
                    </p>
                    <p className="text-[11px] text-[#82918A] mt-0.5">
                      Check batch alerts and inventory stock
                    </p>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#E3EBE5]">
                  {!isLabTech && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRoute('queue');
                        setNotifOpen(false);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#EFF6F1] transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#1C302B]">
                        {analytics?.waitingQueueCount ?? analytics?.waitingCount ?? 0} patients waiting in queue
                      </p>
                      <p className="text-[11px] text-[#82918A] mt-0.5">
                        {analytics?.inConsultationCount ?? 0} in consultation · Open live queue
                      </p>
                    </button>
                  )}
                  {(role === 'ADMIN' || role === 'DOCTOR' || isLabTech) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRoute('laboratory');
                        setNotifOpen(false);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#EFF6F1] transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#1C302B]">
                        {analytics?.pendingLabOrders ?? 0} active lab orders ·{' '}
                        {analytics?.underReviewLabOrders ?? 0} awaiting review
                      </p>
                      <p className="text-[11px] text-[#82918A] mt-0.5">
                        Open laboratory queue
                      </p>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoute('inbox');
                      setNotifOpen(false);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-[#EFF6F1] transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-[#1C302B]">
                      {totalUnreadMessages} unread internal messages
                    </p>
                    <p className="text-[11px] text-[#82918A] mt-0.5">
                      Open staff & patient messaging inbox
                    </p>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setActiveRoute(isPatient ? 'portal_profile' : 'settings')}
          title={`${authUser?.name ?? 'User'} · ${role.replace(/_/g, ' ')}`}
          className="hidden sm:flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl hover:bg-[#EFF6F1] transition-colors cursor-pointer"
        >
          <Avatar
            name={authUser?.name ?? 'Staff'}
            src={authUser?.name?.toLowerCase().includes('nadia') ? NADIA_AVATAR : undefined}
            size="sm"
          />
          <div className="hidden md:block text-left leading-tight">
            <p className="text-xs font-semibold text-[#1C302B]">
              {authUser?.name ?? 'Staff'}
            </p>
            <p className="text-[10px] text-[#82918A] uppercase tracking-wider">
              {role.replace(/_/g, ' ')}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={logout}
          title="Sign out"
          aria-label="Sign out"
          className="hidden sm:flex w-9 h-9 rounded-xl border border-[#E3EBE5] hover:bg-[#EFF6F1] items-center justify-center text-[#82918A] hover:text-[#1C302B] transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>

        {isPatient ? (
          <button
            type="button"
            onClick={() => setActiveRoute('portal_book')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Book appointment</span>
          </button>
        ) : isLabTech ? (
          <button
            type="button"
            onClick={() => setActiveRoute('laboratory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>Lab Queue</span>
          </button>
        ) : isPharmacist ? (
          <button
            type="button"
            onClick={() => setActiveRoute('pharmacy_prescriptions')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pill className="w-3.5 h-3.5" />
            <span>Prescriptions</span>
          </button>
        ) : activeRoute === 'patients' ? (
          <button
            type="button"
            onClick={() => openPatientModal({ mode: 'create' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>New patient</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openAppointmentModal({ mode: 'create' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New appointment</span>
          </button>
        )}
      </div>
    </header>
  );
}
