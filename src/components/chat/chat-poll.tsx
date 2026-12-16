"use client";

import type { ReactElement } from "react";
import { cn } from "@/lib/utils";

export type ChatPollProps = {
  name: string;
  options: readonly { name: string; votes: number }[];
  selectableCount: number;
  className?: string;
};

/**
 * A poll as WhatsApp draws it: the question, the options, and a bar per option
 * sized by its share of the votes. The counts come from the engine's stored
 * poll updates, so they are the real numbers, not a guess.
 */
export function ChatPoll({ name, options, selectableCount, className }: ChatPollProps): ReactElement {
  const total = options.reduce((sum, option) => sum + option.votes, 0);
  const max = Math.max(1, ...options.map((option) => option.votes));
  return (
    <div data-slot="chat-poll" className={cn("flex w-full min-w-[220px] flex-col gap-2", className)}>
      <p className="text-[13px] font-semibold leading-snug text-ink">{name}</p>
      <p className="text-[10.5px] text-ink-3">
        {selectableCount > 1 ? `Select up to ${selectableCount}` : "Select one"}
      </p>
      <ul className="flex flex-col gap-1.5">
        {options.map((option) => (
          <li
            key={option.name}
            className="relative overflow-hidden rounded-lg border border-line/70 bg-surface/50"
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-0 start-0 bg-brand/15"
              style={{ width: `${(option.votes / max) * 100}%` }}
            />
            <span className="relative flex items-center gap-2 px-2.5 py-1.5">
              <span
                aria-hidden="true"
                className="size-4 shrink-0 rounded-full border border-ink-3/60"
              />
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{option.name}</span>
              <span className="num shrink-0 text-[11px] text-ink-3">{option.votes}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[10px] text-ink-3">
        {total} {total === 1 ? "vote" : "votes"} · counted on WhatsApp
      </p>
    </div>
  );
}
