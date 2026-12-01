'use client';

import {
  AdminFeedbackListResponseSchema,
  type AdminFeedbackItem,
  type FeedbackKind,
} from '@rotationlab/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const KIND: Record<FeedbackKind, { label: string; cls: string }> = {
  idea: { label: 'Idea', cls: 'bg-accent/15 text-accent' },
  bug: { label: 'Bug', cls: 'bg-danger/15 text-danger' },
  other: { label: 'Other', cls: 'bg-white/10 text-text-muted' },
};

/** Admin: feedback from the landing page (FEATURES F25), newest first. Text only. */
export function AdminFeedback() {
  const qc = useQueryClient();
  const q = useInfiniteQuery({
    queryKey: ['admin', 'feedback'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      api(
        `/admin/feedback?limit=50${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`,
        { schema: AdminFeedbackListResponseSchema, signal },
      ),
    getNextPageParam: (last) => last.nextBefore,
    retry: false,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/feedback/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'feedback'] }),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.total ?? 0;

  return (
    <section aria-labelledby="feedback" className="surface-raised overflow-hidden rounded-panel">
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <h2 id="feedback" className="section-label mr-auto">
          Feedback {q.data ? `(${total})` : ''}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => void q.refetch()} disabled={q.isFetching}>
          Refresh
        </Button>
      </div>
      {q.isError && (
        <p role="alert" className="px-4 py-3 text-sm">
          Couldn&apos;t load feedback: {q.error.message}
        </p>
      )}
      {q.data && items.length === 0 && (
        <p className="px-4 py-6 text-sm text-text-muted">
          No feedback yet. It appears here when someone uses the Feedback button on the landing
          page.
        </p>
      )}
      <ul className="divide-y">
        {items.map((f) => (
          <FeedbackRow
            key={f.id}
            f={f}
            deleting={remove.isPending && remove.variables === f.id}
            onDelete={() => {
              remove.mutate(f.id);
            }}
          />
        ))}
      </ul>
      {q.hasNextPage && (
        <div className="border-t px-4 py-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void q.fetchNextPage()}
            disabled={q.isFetchingNextPage}
          >
            {q.isFetchingNextPage ? 'Loading…' : 'Load older'}
          </Button>
        </div>
      )}
    </section>
  );
}

function FeedbackRow({
  f,
  deleting,
  onDelete,
}: {
  f: AdminFeedbackItem;
  deleting: boolean;
  onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const k = KIND[f.kind];
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
        <span className={cn('rounded-full px-2 py-0.5 font-semibold', k.cls)}>{k.label}</span>
        <span>{dateTime.format(new Date(f.createdAt))}</span>
        <span>{f.username ? `@${f.username}` : 'not logged in'}</span>
        {f.page && <span>from {f.page}</span>}
        <span className="ml-auto flex gap-2">
          {confirm ? (
            <>
              <Button variant="destructive" size="sm" onClick={onDelete} disabled={deleting}>
                {deleting ? 'Deleting…' : 'Delete for good'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setConfirm(false);
                }}
              >
                Keep
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setConfirm(true);
              }}
            >
              Delete
            </Button>
          )}
        </span>
      </div>
      <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{f.message}</p>
      {f.contact && (
        <p className="text-xs text-text-muted">
          Reply to: <span className="text-text select-all">{f.contact}</span>
        </p>
      )}
    </li>
  );
}
