'use client';

import {
  FEEDBACK_KINDS,
  FEEDBACK_MESSAGE_MAX,
  FeedbackCreatedResponseSchema,
  type FeedbackKind,
} from '@rotationlab/shared';
import { MessageSquarePlus } from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { FieldError, Input, Label } from '@/components/ui/input';
import { Textarea } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

const KIND_LABEL: Record<FeedbackKind, string> = {
  idea: 'Idea',
  bug: 'Something broke',
  other: 'Other',
};

/**
 * "Send feedback" (FEATURES F25): a floating button on the landing page that opens a short
 * form. Notes go to POST /api/v1/feedback and show up for site admins in /admin.
 */
export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string>();
  const ids = useId();

  const reset = () => {
    setKind('idea');
    setMessage('');
    setContact('');
    setWebsite('');
    setState('idle');
    setError(undefined);
  };

  const submit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (message.trim().length < 3) {
      setError('Write at least a few words.');
      return;
    }
    setState('sending');
    setError(undefined);
    try {
      await api('/feedback', {
        method: 'POST',
        body: {
          kind,
          message: message.trim(),
          ...(contact.trim() ? { contact: contact.trim() } : {}),
          page: window.location.pathname.slice(0, 200),
          ...(website ? { website } : {}),
        },
        schema: FeedbackCreatedResponseSchema,
      });
      setState('sent');
    } catch (err) {
      setState('idle');
      setError(err instanceof ApiError ? err.message : 'Could not send. Try again.');
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next && state === 'sent') reset();
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="glass fixed bottom-[calc(16px+env(safe-area-inset-bottom))] left-[max(16px,env(safe-area-inset-left))] z-40 inline-flex h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold text-text shadow-lg transition-colors hover:border-accent/50"
        >
          <MessageSquarePlus aria-hidden className="size-4 text-accent" />
          Feedback
        </button>
      </DialogTrigger>
      <DialogContent
        title={state === 'sent' ? 'Thanks for the feedback' : 'Send feedback'}
        description={
          state === 'sent'
            ? 'It went straight to the RotationLab team. Every note gets read.'
            : 'Tell us what to fix or build next.'
        }
      >
        {state === 'sent' ? (
          <Button
            variant="accent"
            onClick={() => {
              setOpen(false);
            }}
          >
            Close
          </Button>
        ) : (
          <form
            method="post"
            onSubmit={(e) => void submit(e)}
            className="flex flex-col gap-4"
            noValidate
          >
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">What is it about?</legend>
              <div className="flex flex-wrap gap-2">
                {FEEDBACK_KINDS.map((k) => (
                  <label
                    key={k}
                    className={cn(
                      'inline-flex h-10 cursor-pointer items-center rounded-full border px-4 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                      kind === k
                        ? 'border-accent bg-accent/15 text-text'
                        : 'border-border text-text-muted hover:text-text',
                    )}
                  >
                    <input
                      type="radio"
                      name="kind"
                      value={k}
                      checked={kind === k}
                      onChange={() => {
                        setKind(k);
                      }}
                      className="sr-only"
                    />
                    {KIND_LABEL[k]}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-col gap-2">
              <Label htmlFor={`${ids}-msg`}>Your feedback</Label>
              <Textarea
                id={`${ids}-msg`}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                }}
                maxLength={FEEDBACK_MESSAGE_MAX}
                rows={5}
                required
                placeholder={
                  kind === 'bug'
                    ? 'What happened, and on which device?'
                    : 'What would make planning better for your squad?'
                }
                aria-describedby={error ? `${ids}-err` : `${ids}-count`}
                aria-invalid={error ? true : undefined}
              />
              <span id={`${ids}-count`} className="self-end text-xs text-text-muted">
                {message.length} / {FEEDBACK_MESSAGE_MAX}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor={`${ids}-contact`}>Email or Discord (optional)</Label>
              <Input
                id={`${ids}-contact`}
                value={contact}
                onChange={(e) => {
                  setContact(e.target.value);
                }}
                maxLength={254}
                autoComplete="email"
                placeholder="Only if you'd like a reply"
              />
            </div>

            {/* honeypot: hidden from people and screen readers, bots fill it in */}
            <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label>
                Website
                <input
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => {
                    setWebsite(e.target.value);
                  }}
                />
              </label>
            </div>

            <FieldError id={`${ids}-err`}>{error}</FieldError>
            <Button type="submit" variant="accent" disabled={state === 'sending'}>
              {state === 'sending' ? 'Sending…' : 'Send feedback'}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
