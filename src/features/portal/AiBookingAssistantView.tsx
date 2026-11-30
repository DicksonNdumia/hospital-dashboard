import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  Stethoscope,
  User,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { ApiError } from '../../lib/api';
import type {
  AssistantBookedAppointment,
  AssistantPendingBooking,
  AssistantSlotOffer,
} from '../../types/clinic';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface ChatEntry {
  id: string;
  role: 'assistant' | 'patient';
  text: string;
  timestamp: string;
  offeredSlots?: AssistantSlotOffer[];
  bookedAppointment?: AssistantBookedAppointment | null;
}

const STARTER_PROMPTS = [
  'I want to book an appointment',
  'What doctors are available this week?',
  'Are there any afternoon slots tomorrow?',
  'What are your booking and cancellation rules?',
];

function createWelcomeMessage(): ChatEntry {
  return {
    id: 'welcome',
    role: 'assistant',
    text: 'Hello! I can help you explore Northfield Family Clinic services, check available doctors and open time slots, review booking policies, and schedule your appointment. What kind of visit are you looking for?',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

export function AiBookingAssistantView() {
  const {
    sendAssistantMessage,
    confirmAssistantBooking,
    resetAssistantConversation,
    setActiveRoute,
  } = useClinic();

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatEntry[]>(() => [createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [pendingBooking, setPendingBooking] = useState<AssistantPendingBooking | null>(null);
  const [latestBooked, setLatestBooked] = useState<AssistantBookedAppointment | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [preferenceNoteDraft, setPreferenceNoteDraft] = useState('');

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingBooking, isSending, latestBooked]);

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || isSending || isConfirming) return;

    setErrorMessage(null);
    if (!rawText) setInput('');

    const patientEntry: ChatEntry = {
      id: `user-${Date.now()}`,
      role: 'patient',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, patientEntry]);
    setIsSending(true);

    try {
      const response = await sendAssistantMessage({
        message: text,
        conversationId,
      });

      setConversationId(response.conversationId);
      setPendingBooking(response.pendingBooking);
      if (response.bookedAppointment) {
        setLatestBooked(response.bookedAppointment);
      }

      const assistantEntry: ChatEntry = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        text: response.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        offeredSlots: response.offeredSlots,
        bookedAppointment: response.bookedAppointment,
      };
      setMessages((prev) => [...prev, assistantEntry]);
    } catch (err) {
      const msg =
        err instanceof ApiError && err.status === 504
          ? 'The AI booking assistant took too long to respond. Please try sending a shorter message or try again.'
          : err instanceof ApiError && (err.status === 502 || err.status === 503) && err.message.startsWith('Request failed')
          ? 'Unable to reach the AI booking assistant right now. Please try again or use Step-by-Step Booking.'
          : err instanceof Error
          ? err.message
          : 'Unable to reach the AI booking assistant right now.';
      setErrorMessage(msg);
    } finally {
      setIsSending(false);
    }
  };

  const handleSelectSlot = async (offer: AssistantSlotOffer, time: string) => {
    const msg = `I'd like to select the ${time} slot on ${offer.date} with ${offer.doctorName} (${offer.doctorId}). Please prepare the booking summary for me to confirm.`;
    await handleSend(msg);
  };

  const handleConfirmBooking = async () => {
    if (!conversationId || !pendingBooking || isConfirming) return;
    setErrorMessage(null);
    setIsConfirming(true);

    try {
      const res = await confirmAssistantBooking({
        conversationId,
        confirmationToken: pendingBooking.confirmationToken,
        preferencesNote: preferenceNoteDraft.trim() || undefined,
      });

      setPendingBooking(null);
      setPreferenceNoteDraft('');
      setLatestBooked(res.appointment);
      setMessages((prev) => [
        ...prev,
        {
          id: `confirmed-${Date.now()}`,
          role: 'assistant',
          text: res.confirmationMessage,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          bookedAppointment: res.appointment,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to complete your booking. Please select another available slot.';
      setErrorMessage(msg);
      if (msg.toLowerCase().includes('conflict') || msg.toLowerCase().includes('already')) {
        setPendingBooking(null);
      }
    } finally {
      setIsConfirming(false);
    }
  };

  const handleNewConversation = async () => {
    await resetAssistantConversation(conversationId);
    setConversationId(undefined);
    setPendingBooking(null);
    setLatestBooked(null);
    setPreferenceNoteDraft('');
    setErrorMessage(null);
    setInput('');
    setMessages([createWelcomeMessage()]);
  };

  const showStarterPrompts = messages.length <= 1 && !isSending;

  return (
    <div className="space-y-4 max-w-5xl">
      <PageHeader
        title="AI Booking Assistant"
        subtitle="Conversationally discover clinic services, open doctor schedules, and confirm appointments"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNewConversation}
              disabled={isSending || isConfirming}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#0B6657]" />
              New Conversation
            </button>
            <button
              type="button"
              onClick={() => setActiveRoute('portal_book')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <CalendarPlus className="w-3.5 h-3.5 text-[#0B6657]" />
              Step-by-Step Booking
            </button>
          </div>
        }
      />

      {/* Medical & Privacy Disclaimer */}
      <div className="rounded-xl border border-[#E3EBE5] bg-white px-4 py-3 flex items-start gap-3 text-xs text-[#1C302B]">
        <ShieldAlert className="w-4 h-4 text-[#0B6657] shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-semibold text-[#1C302B]">
            Appointment Scheduling Assistant Only
          </p>
          <p className="text-[#82918A] leading-relaxed">
            This assistant is intended solely for booking clinic appointments and is not a medical
            professional. It cannot diagnose conditions, provide medical advice, or view your
            medical records. If you are experiencing urgent or emergency symptoms, please seek
            immediate medical care.
          </p>
        </div>
      </div>

      {/* Main Chat Container */}
      <Card padding="none" className="overflow-hidden flex flex-col">
        {/* Conversation Feed */}
        <div className="p-4 sm:p-5 space-y-4 max-h-[540px] min-h-[340px] overflow-y-auto bg-[#EFF6F1]/45">
          {messages.map((msg) => {
            const isPatientMsg = msg.role === 'patient';
            return (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${isPatientMsg ? 'justify-end' : 'justify-start'}`}
              >
                {!isPatientMsg && (
                  <div className="w-8 h-8 rounded-xl bg-[#073C35] text-[#20B875] flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] sm:max-w-[78%] space-y-2.5 ${
                    isPatientMsg ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`rounded-2xl px-4 py-3 text-xs sm:text-[13px] leading-relaxed ${
                      isPatientMsg
                        ? 'bg-[#073C35] text-white'
                        : 'bg-white border border-[#E3EBE5] text-[#1C302B]'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 text-[11px] mb-1 ${
                        isPatientMsg ? 'text-[#B5CFC7]' : 'text-[#82918A]'
                      }`}
                    >
                      <span className="font-medium">
                        {isPatientMsg ? 'You' : 'CareFlow Booking Assistant'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{msg.timestamp}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  </div>

                  {/* Selectable Slot Options */}
                  {!isPatientMsg && msg.offeredSlots && msg.offeredSlots.length > 0 && (
                    <div className="rounded-2xl border border-[#E3EBE5] bg-white p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#1C302B] flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#0B6657]" />
                          Available Appointment Slots
                        </span>
                        <span className="text-[11px] text-[#82918A]">
                          Select a time to review summary
                        </span>
                      </div>

                      <div className="space-y-3">
                        {msg.offeredSlots.map((offer) => (
                          <div
                            key={`${offer.doctorId}-${offer.date}`}
                            className="space-y-2 pt-2 border-t border-[#E3EBE5] first:pt-0 first:border-t-0"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-[#1C302B] flex items-center gap-1.5">
                                <Stethoscope className="w-3.5 h-3.5 text-[#0B6657]" />
                                {offer.doctorName}
                                <span className="text-[#82918A] font-normal">
                                  · {offer.specialty}
                                </span>
                              </span>
                              <span className="text-[11px] text-[#82918A] tabular-nums">
                                {offer.date} · {offer.durationMinutes} min
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {offer.slots.slice(0, 14).map((slotTime) => (
                                <button
                                  key={`${offer.doctorId}-${offer.date}-${slotTime}`}
                                  type="button"
                                  disabled={isSending || isConfirming}
                                  onClick={() => handleSelectSlot(offer, slotTime)}
                                  className="px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/70 hover:bg-[#073C35] hover:text-white hover:border-[#073C35] text-xs font-mono font-medium text-[#1C302B] tabular-nums transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {slotTime}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Booked Confirmation Card */}
                  {!isPatientMsg && msg.bookedAppointment && (
                    <div className="rounded-2xl border border-[#C5E8D4] bg-[#DDF3E6]/50 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#073C35]">
                          <CheckCircle2 className="w-4 h-4 text-[#0B6657]" />
                          {msg.bookedAppointment.requiresClinicApproval
                            ? 'Appointment Request Submitted'
                            : 'Appointment Confirmed'}
                        </span>
                        <StatusBadge
                          label={msg.bookedAppointment.status}
                          tone={
                            msg.bookedAppointment.status === 'CONFIRMED' ? 'success' : 'warning'
                          }
                        />
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <p className="text-[#82918A]">Service</p>
                          <p className="font-semibold text-[#1C302B] mt-0.5">
                            {msg.bookedAppointment.service}
                          </p>
                        </div>
                        <div>
                          <p className="text-[#82918A]">Doctor</p>
                          <p className="font-semibold text-[#1C302B] mt-0.5">
                            {msg.bookedAppointment.doctorName}
                          </p>
                        </div>
                        <div>
                          <p className="text-[#82918A]">Date & Time</p>
                          <p className="font-semibold text-[#1C302B] mt-0.5 tabular-nums">
                            {msg.bookedAppointment.date} · {msg.bookedAppointment.time}
                          </p>
                        </div>
                        <div>
                          <p className="text-[#82918A]">Duration</p>
                          <p className="font-semibold text-[#1C302B] mt-0.5 tabular-nums">
                            {msg.bookedAppointment.durationMinutes} min
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveRoute('portal_appointments')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer transition-colors"
                        >
                          <CalendarDays className="w-3.5 h-3.5" />
                          View My Appointments
                        </button>
                        <button
                          type="button"
                          onClick={handleNewConversation}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer transition-colors"
                        >
                          Book Another Visit
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {isPatientMsg && (
                  <div className="w-8 h-8 rounded-xl bg-[#DDF3E6] text-[#073C35] flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {/* Starter Prompts */}
          {showStarterPrompts && (
            <div className="pl-10 flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#DDF3E6]/60 hover:border-[#0B6657]/40 text-xs text-[#1C302B] transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Loading Indicator */}
          {isSending && (
            <div className="flex items-center gap-2.5 text-xs text-[#82918A]">
              <div className="w-8 h-8 rounded-xl bg-[#073C35] text-[#20B875] flex items-center justify-center shrink-0">
                <Loader2 className="w-4 h-4 animate-spin" />
              </div>
              <div className="rounded-2xl border border-[#E3EBE5] bg-white px-4 py-2.5 text-xs text-[#82918A]">
                Checking clinic services and live doctor schedules...
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Pending Booking Confirmation Summary */}
        {pendingBooking && (
          <div className="border-t border-[#E3EBE5] bg-[#EFF6F1] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarCheck2 className="w-4 h-4 text-[#0B6657]" />
                <h3 className="text-xs sm:text-sm font-semibold text-[#1C302B]">
                  Review Booking Summary
                </h3>
              </div>
              <StatusBadge
                label={
                  pendingBooking.requiresClinicApproval
                    ? 'Pending clinic confirmation'
                    : 'Instant confirmation'
                }
                tone={pendingBooking.requiresClinicApproval ? 'warning' : 'success'}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-white rounded-xl border border-[#E3EBE5] p-3.5 text-xs">
              <div>
                <p className="text-[#82918A]">Service</p>
                <p className="font-semibold text-[#1C302B] mt-0.5">{pendingBooking.serviceName}</p>
              </div>
              <div>
                <p className="text-[#82918A]">Doctor</p>
                <p className="font-semibold text-[#1C302B] mt-0.5">{pendingBooking.doctorName}</p>
                <p className="text-[11px] text-[#82918A]">{pendingBooking.specialty}</p>
              </div>
              <div>
                <p className="text-[#82918A]">Date</p>
                <p className="font-semibold text-[#1C302B] mt-0.5 tabular-nums">
                  {pendingBooking.date}
                </p>
              </div>
              <div>
                <p className="text-[#82918A]">Time</p>
                <p className="font-semibold text-[#1C302B] mt-0.5 tabular-nums font-mono">
                  {pendingBooking.time}
                </p>
              </div>
              <div>
                <p className="text-[#82918A]">Duration</p>
                <p className="font-semibold text-[#1C302B] mt-0.5 tabular-nums">
                  {pendingBooking.durationMinutes} min
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <input
                type="text"
                maxLength={200}
                value={preferenceNoteDraft}
                onChange={(e) => setPreferenceNoteDraft(e.target.value)}
                placeholder="Optional non-medical scheduling note (e.g., wheelchair access)..."
                className="cf-input flex-1 rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-xs text-[#1C302B]"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isConfirming || isSending}
                  onClick={() => {
                    setPendingBooking(null);
                    handleSend('I would like to choose a different date or time.');
                  }}
                  className="px-3.5 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer disabled:opacity-50"
                >
                  Change Slot
                </button>
                <button
                  type="button"
                  disabled={isConfirming || isSending}
                  onClick={handleConfirmBooking}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#20B875] hover:bg-[#19a466] text-[#073C35] text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {isConfirming ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {isConfirming ? 'Booking...' : 'Confirm & Book Appointment'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Inline Error Banner */}
        {errorMessage && (
          <div className="border-t border-[#F4C7C5] bg-[#FCE6E5] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#8C1D18]">
            <span className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveRoute('portal_book')}
                className="text-xs font-semibold underline cursor-pointer"
              >
                Use Step-by-Step Booking
              </button>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Chat Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="border-t border-[#E3EBE5] bg-white p-3 sm:p-4 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            maxLength={800}
            disabled={isSending || isConfirming}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about services, doctors, available times, or type your preferred day..."
            aria-label="Message AI Booking Assistant"
            className="cf-input flex-1 rounded-xl border border-[#E3EBE5] px-3.5 py-2.5 text-xs sm:text-sm text-[#1C302B] placeholder:text-[#82918A]"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending || isConfirming}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] disabled:opacity-45 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      </Card>
    </div>
  );
}
