import { Router, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../db.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import {
  AssistantConfigError,
  AssistantTimeoutError,
  AssistantUpstreamError,
  AiAssistantManager,
  defaultAiAssistantManager,
} from '../services/aiAssistantService.ts';
import {
  BookingConflictError,
  BookingValidationError,
} from '../services/aiBookingTools.ts';

const chatBodySchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1, 'Please enter a message.')
      .max(800, 'Message must be 800 characters or fewer.'),
    conversationId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{8,64}$/, 'Invalid conversation identifier.')
      .optional(),
  })
  .strict();

const confirmBodySchema = z
  .object({
    conversationId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{8,64}$/, 'Invalid conversation identifier.'),
    confirmationToken: z
      .string()
      .regex(/^[a-f0-9]{16,128}$/, 'Invalid confirmation token.'),
    preferencesNote: z.string().max(200).optional(),
  })
  .strict();

const resetBodySchema = z
  .object({
    conversationId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{8,64}$/)
      .optional(),
  })
  .strict();

export function createAssistantRateLimiter(options?: {
  maxPerMinute?: number;
  maxPerHour?: number;
}) {
  const maxPerMinute = options?.maxPerMinute ?? 15;
  const maxPerHour = options?.maxPerHour ?? 60;
  const windows = new Map<string, number[]>();

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const userId = req.authUser?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const now = Date.now();
    const oneHourAgo = now - 60 * 60 * 1000;
    const oneMinuteAgo = now - 60 * 1000;

    const history = (windows.get(userId) ?? []).filter((ts) => ts > oneHourAgo);
    const lastMinuteCount = history.filter((ts) => ts > oneMinuteAgo).length;

    if (lastMinuteCount >= maxPerMinute || history.length >= maxPerHour) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({
        error: 'Too many assistant requests. Please wait a minute before sending another message.',
      });
      return;
    }

    history.push(now);
    windows.set(userId, history);

    // Opportunistic cleanup to keep memory bounded
    if (windows.size > 1000) {
      for (const [key, timestamps] of windows.entries()) {
        if (timestamps.every((ts) => ts <= oneHourAgo)) {
          windows.delete(key);
        }
      }
    }

    next();
  };
}

export function createAssistantRouter(options?: {
  manager?: AiAssistantManager;
  rateLimiterOptions?: { maxPerMinute?: number; maxPerHour?: number };
}) {
  const router = Router();
  const manager = options?.manager ?? defaultAiAssistantManager;
  const rateLimiter = createAssistantRateLimiter(options?.rateLimiterOptions);

  async function resolveActivePatientId(
    req: AuthenticatedRequest,
    res: Response
  ): Promise<string | null> {
    if (req.authUser?.role !== 'PATIENT' || !req.authUser.patientId) {
      res.status(403).json({ error: 'Patient account is not linked to a clinic record' });
      return null;
    }

    const patient = await prisma.patient.findUnique({
      where: { id: req.authUser.patientId },
      select: { id: true, status: true },
    });
    if (!patient || patient.status === 'Archived') {
      res.status(403).json({ error: 'Patient account is inactive or unavailable' });
      return null;
    }

    return patient.id;
  }

  // POST /api/portal/assistant/chat
  router.post(
    '/chat',
    requireAuth,
    requireRole('PATIENT'),
    rateLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const patientId = await resolveActivePatientId(req, res);
        if (!patientId || !req.authUser) return;

        const parsed = chatBodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid assistant request payload.',
          });
          return;
        }

        const result = await manager.sendMessage({
          authUser: req.authUser,
          patientId,
          message: parsed.data.message,
          conversationId: parsed.data.conversationId,
        });

        res.json(result);
      } catch (error) {
        if (error instanceof AssistantConfigError) {
          res.status(error.statusCode).json({ error: error.message });
          return;
        }
        if (error instanceof AssistantTimeoutError) {
          res.status(error.statusCode).json({ error: error.message });
          return;
        }
        if (error instanceof AssistantUpstreamError) {
          res.status(error.statusCode).json({ error: error.message });
          return;
        }
        if (error instanceof BookingConflictError) {
          res.status(409).json({ error: error.message });
          return;
        }
        if (error instanceof BookingValidationError) {
          res.status(400).json({ error: error.message });
          return;
        }
        console.error(
          'Assistant chat processing error:',
          error instanceof Error ? error.name : 'UnknownError'
        );
        res.status(500).json({
          error: 'Unable to process your booking request right now. Please try again.',
        });
      }
    }
  );

  // POST /api/portal/assistant/confirm
  router.post(
    '/confirm',
    requireAuth,
    requireRole('PATIENT'),
    rateLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const patientId = await resolveActivePatientId(req, res);
        if (!patientId || !req.authUser) return;

        const parsed = confirmBodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid booking confirmation payload.',
          });
          return;
        }

        const confirmed = await manager.confirmPendingBooking({
          authUser: req.authUser,
          patientId,
          conversationId: parsed.data.conversationId,
          confirmationToken: parsed.data.confirmationToken,
          preferencesNote: parsed.data.preferencesNote,
        });

        res.status(201).json(confirmed);
      } catch (error) {
        if (error instanceof BookingConflictError) {
          res.status(409).json({ error: error.message });
          return;
        }
        if (error instanceof BookingValidationError) {
          res.status(400).json({ error: error.message });
          return;
        }
        console.error(
          'Assistant booking confirmation error:',
          error instanceof Error ? error.name : 'UnknownError'
        );
        res.status(500).json({
          error: 'Unable to confirm your appointment right now. Please try again.',
        });
      }
    }
  );

  // POST /api/portal/assistant/reset
  router.post(
    '/reset',
    requireAuth,
    requireRole('PATIENT'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const patientId = await resolveActivePatientId(req, res);
        if (!patientId || !req.authUser) return;

        const parsed = resetBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid reset request.' });
          return;
        }

        manager.resetSession(req.authUser.id, parsed.data.conversationId);
        res.json({ success: true });
      } catch (error) {
        console.error(
          'Assistant reset error:',
          error instanceof Error ? error.name : 'UnknownError'
        );
        res.status(500).json({ error: 'Unable to reset conversation.' });
      }
    }
  );

  return router;
}

export default createAssistantRouter();
