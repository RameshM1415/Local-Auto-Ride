import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  FileText,
  Lock,
  Mail,
  PhoneCall,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

const PRIVACY_SUPPORT_EMAIL = 'localautoride@zohomail.in';
const PRIVACY_SUPPORT_MAILTO =
  'mailto:localautoride@zohomail.in?subject=Privacy%20%26%20Data%20Request';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Privacy and Safety Policy"
    >
      {/* Top Sticky Header */}
      <header className="shrink-0 bg-white dark:bg-[#111827] border-b border-[#E2E8F0] dark:border-slate-800 px-4 py-3.5 shadow-2xs dark:shadow-none">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="w-10 h-10 rounded-xl bg-[#F4F7FB] hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#0F172A] dark:text-slate-100 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.4]" />
            </button>

            <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#0F172A] flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5 stroke-[2.3]" />
            </div>

            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A] dark:text-white truncate leading-tight">
                Privacy &amp; Safety Policy
              </h2>
              <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                Effective Date: December 2026 | Local Auto Ride (India)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Privacy and Safety Policy"
            className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </header>

      {/* Scrollable Full-Screen Policy Content */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-2xl mx-auto space-y-4 pb-8">
          {/* 1. Introduction */}
          <section className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 p-4 sm:p-5 space-y-2.5 shadow-xs dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-200 dark:border-[#FACC15]/30 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
                1. Introduction
              </h3>
            </div>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              Local Auto Ride connects local passengers with verified Auto-Rickshaw and E-Rickshaw
              (Toto) drivers for local and reserve rides. We respect your privacy and protect your
              personal information under Indian data protection standards.
            </p>
          </section>

          {/* 2. Information We Collect */}
          <section className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-xs dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
                2. Information We Collect
              </h3>
            </div>
            <ul className="space-y-2.5 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#0F172A] dark:text-white">Passenger Details:</strong>{' '}
                  Name, mobile number, pickup/drop route details, and complaint/feedback messages.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#0F172A] dark:text-white">Driver Details:</strong> Name,
                  mobile number, vehicle registration number, driving license/ID verification
                  details, and live availability status.
                </span>
              </li>
            </ul>
          </section>

          {/* 3. How We Use Your Information */}
          <section className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-xs dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-200 dark:border-[#FACC15]/30 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
                3. How We Use Your Information
              </h3>
            </div>
            <ul className="space-y-2.5 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  To connect passengers with nearby available Auto/Toto drivers via direct Call,
                  WhatsApp, or Ride OTP booking.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  To verify drivers, resolve complaints, prevent fraud, and improve local ride
                  safety.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  We <strong className="text-[#0F172A] dark:text-white">NEVER</strong> sell or rent
                  user or driver personal data to third-party advertisers.
                </span>
              </li>
            </ul>
          </section>

          {/* 4. Passenger & Driver Safety Guidelines */}
          <section className="rounded-2xl bg-amber-50/70 dark:bg-[#111827] border border-amber-200 dark:border-[#FACC15]/35 p-4 sm:p-5 space-y-3 shadow-xs dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#FACC15] text-[#0F172A] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4.5 h-4.5 stroke-[2.3]" />
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-[#FACC15]">
                4. Passenger &amp; Driver Safety Guidelines
              </h3>
            </div>
            <ul className="space-y-2.5 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Always verify the{' '}
                  <strong className="text-[#0F172A] dark:text-white">vehicle number plate</strong>{' '}
                  and driver name in the app before starting a ride.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Confirm the fare (local or reserve) clearly before starting the trip.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Never share bank OTPs or make unverified advance payments before a ride.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <span>
                  In any emergency, immediately dial{' '}
                  <a
                    href="tel:112"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs align-middle transition-colors"
                  >
                    <PhoneCall className="w-3 h-3" />
                    <span>112</span>
                  </a>{' '}
                  (National Emergency Police Helpline).
                </span>
              </li>
            </ul>
          </section>

          {/* 5. Data Security & Account Deletion */}
          <section className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-xs dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
                5. Data Security &amp; Account Deletion
              </h3>
            </div>
            <ul className="space-y-2.5 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>All booking and complaint records are stored securely.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Any user or driver can request account or data deletion anytime by emailing our
                  official support team.
                </span>
              </li>
            </ul>
          </section>

          {/* 6. Contact Us & Grievance Support */}
          <section className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 p-4 sm:p-5 space-y-3.5 shadow-xs dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-200 dark:border-[#FACC15]/30 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
                6. Contact Us &amp; Grievance Support
              </h3>
            </div>

            <p className="text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              For privacy questions, grievance redressal, or account/data deletion requests, contact
              our official Indian support team:
            </p>

            <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Official Support Email
                </p>
                <a
                  href={PRIVACY_SUPPORT_MAILTO}
                  className="mt-0.5 block text-sm font-extrabold text-[#0F172A] dark:text-white hover:text-emerald-700 dark:hover:text-[#FACC15] hover:underline truncate"
                >
                  {PRIVACY_SUPPORT_EMAIL}
                </a>
              </div>

              <a
                href={PRIVACY_SUPPORT_MAILTO}
                className="min-h-[38px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.98] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-xs transition-all whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Email</span>
              </a>
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Action Footer */}
      <footer className="shrink-0 px-4 py-3.5 border-t border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className="max-w-2xl mx-auto">
          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.99] text-[#0F172A] font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 stroke-[2.4]" />
            <span>Back / Close</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
