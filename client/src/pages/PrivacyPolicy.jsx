import { motion } from 'framer-motion';
import AppShell from '../components/layout/AppShell';
import {
  ShieldCheck,
  Lock,
  EyeOff,
  Clock,
  FileWarning,
  MessageSquareLock,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Scale,
} from 'lucide-react';

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.3, delay, ease: [0.22, 1, 0.36, 1] },
});

const POLICY_PILLARS = [
  {
    icon: EyeOff,
    title: 'Anonymous by Default',
    description:
      'Every student is assigned a rotating anonymous handle (e.g., BraveBear#2503). Real names and university IDs are never exposed in peer chat, academic boards, or community posts.',
  },
  {
    icon: MessageSquareLock,
    title: 'Student-Only Peer Chat',
    description:
      'Peer matching and direct chat are strictly limited to verified students. Faculty and admins cannot read private peer conversations unless a formal safety escalation is approved.',
  },
  {
    icon: Clock,
    title: 'Data Retention & 72h Erasure',
    description:
      'Temporary chat logs and session metadata follow a 30-to-90-day retention window. Account deletion or erasure requests are processed within 72 hours.',
  },
  {
    icon: Scale,
    title: '2-Level Moderation & Appeals',
    description:
      'Complaints are reviewed at Level 1 (Faculty/Moderator) and escalated to Level 2 (Admin) only when required. Users can submit appeals for any moderation action.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Verify & Enter Anonymously',
    detail: 'Sign in with your campus credentials; PeerBridge generates a private anonymous alias for all public and peer interactions.',
  },
  {
    step: '02',
    title: 'Connect, Learn & Track Wellbeing',
    detail: 'Match with peers for academic help, share or browse study resources, and log daily mood check-ins privately.',
  },
  {
    step: '03',
    title: 'Report & 2-Level Review',
    detail: 'If a policy violation occurs, submit a complaint. Faculty review Level 1 cases; severe or unresolved cases escalate to Admin.',
  },
  {
    step: '04',
    title: 'Consent-Gated Identity Reveal',
    detail: 'Real identity is only revealed under strict administrative approval for verified safety emergencies, logged in the permanent audit trail.',
  },
];

export default function PrivacyPolicy() {
  return (
    <AppShell variant="sidebar" maxWidth="max-w-5xl" contentClassName="space-y-6">
      {/* Header */}
      <motion.div
        {...fadeUp(0)}
        className="glass-card rounded-3xl border border-eucalyptus-400/30 p-5 shadow-sm dark:border-eucalyptus-400/20 sm:p-7"
      >
        <div className="flex items-start gap-4">
          <div className="rounded-2xl border border-eucalyptus-400/30 bg-eucalyptus-100 p-3 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100 px-2.5 py-1 text-xs font-semibold text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
              <Lock className="h-3 w-3" />
              PeerBridge Governance &amp; Safety
            </span>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-surface-900 dark:text-white sm:text-3xl">
              Privacy, Policy &amp; Platform Workflow
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-surface-600 dark:text-surface-300">
              Important guidelines on anonymity, data protection, student-faculty boundaries, and how PeerBridge handles safety and moderation.
            </p>
          </div>
        </div>
      </motion.div>

      {/* Core Policy Pillars */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {POLICY_PILLARS.map((item, idx) => {
          const Icon = item.icon;
          return (
            <motion.div
              key={item.title}
              {...fadeUp(0.05 + idx * 0.04)}
              className="glass-card rounded-2xl border border-eucalyptus-400/25 p-5 shadow-sm transition-colors hover:-translate-y-0.5 hover:border-eucalyptus-500/50 dark:border-eucalyptus-400/15"
            >
              <div className="flex items-center gap-3">
                <div className="rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 p-2.5 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="font-display text-base font-bold text-surface-900 dark:text-white">
                  {item.title}
                </h2>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-surface-600 dark:text-surface-300">
                {item.description}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* Platform Flow */}
      <motion.div
        {...fadeUp(0.2)}
        className="glass-card rounded-3xl border border-eucalyptus-400/25 p-5 shadow-sm dark:border-eucalyptus-400/15 sm:p-6"
      >
        <div className="flex items-center gap-2.5 mb-4">
          <GitBranch className="h-5 w-5 text-[#697C70] dark:text-[#B3C9D6]" />
          <h2 className="text-lg font-bold text-[#2D3536] dark:text-[#F2EFE2]">
            End-to-End Platform Flow
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((w, idx) => (
            <div
              key={w.step}
              className="relative flex flex-col justify-between rounded-2xl border border-eucalyptus-400/25 bg-eucalyptus-50/50 p-4 dark:border-eucalyptus-400/15 dark:bg-surface-800/50"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold tracking-wider text-[#697C70] dark:text-[#B3C9D6]">
                    STEP {w.step}
                  </span>
                  {idx < WORKFLOW_STEPS.length - 1 && (
                    <ArrowRight className="hidden h-3.5 w-3.5 text-[#98AA9D] lg:block" />
                  )}
                </div>
                <h3 className="mt-1.5 text-sm font-bold text-[#2D3536] dark:text-[#F2EFE2]">
                  {w.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#697C70] dark:text-[#B3C9D6]/85">
                  {w.detail}
                </p>
              </div>
            </div>
          ))}
        </div>
      </motion.div>

      {/* Key Commitments */}
      <motion.div
        {...fadeUp(0.25)}
        className="glass-card rounded-3xl border border-eucalyptus-400/25 p-5 shadow-sm dark:border-eucalyptus-400/15 sm:p-6"
      >
        <div className="flex items-center gap-2.5 mb-3">
          <FileWarning className="h-5 w-5 text-[#697C70] dark:text-[#B3C9D6]" />
          <h2 className="text-lg font-bold text-[#2D3536] dark:text-[#F2EFE2]">
            Important Community &amp; Consent Rules
          </h2>
        </div>
        <ul className="space-y-2 text-sm text-[#697C70] dark:text-[#B3C9D6]/90">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#697C70] dark:text-[#98AA9D]" />
            <span>Do not share personal phone numbers, home addresses, or external social handles in anonymous channels.</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#697C70] dark:text-[#98AA9D]" />
            <span>Academic resources uploaded by students require faculty approval before appearing in the public Study Library.</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#697C70] dark:text-[#98AA9D]" />
            <span>Harassment, hate speech, or academic dishonesty results in automated trust-score penalties and moderator review.</span>
          </li>
        </ul>
      </motion.div>
    </AppShell>
  );
}
