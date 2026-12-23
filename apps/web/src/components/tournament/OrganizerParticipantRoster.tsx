"use client";

import { useState } from "react";
import { Lock, User, Copy, Check, Search } from "lucide-react";

export interface OrganizerParticipant {
  playerAddr: string;
  name?: string | null;
  contactNumber?: string | null;
  email?: string | null;
  joinedAt: string | null;
  joinTxHash?: string | null;
}

function trunc(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

export function OrganizerParticipantRoster({
  participants,
}: {
  participants: OrganizerParticipant[];
}) {
  const [search, setSearch] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const filtered = participants.filter((p) => {
    const q = search.toLowerCase();
    const nameMatch = p.name ? p.name.toLowerCase().includes(q) : false;
    const addrMatch = p.playerAddr.toLowerCase().includes(q);
    const contactMatch = p.contactNumber ? p.contactNumber.toLowerCase().includes(q) : false;
    return nameMatch || addrMatch || contactMatch || (p.email?.toLowerCase().includes(q) ?? false);
  });

  function handleCopyContact(contact: string, index: number) {
    void navigator.clipboard.writeText(contact);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  }

  function handleCopyAll() {
    const text = participants
      .map(
        (p) =>
          `${p.name ?? "Anonymous"}: ${p.contactNumber ?? "N/A"}, ${p.email ?? "N/A"} (${p.playerAddr})`,
      )
      .join("\n");
    void navigator.clipboard.writeText(text);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  }

  return (
    <section
      aria-label="Organizer Participant Roster"
      className="kinetic-glass rounded-2xl border border-outline-variant p-6 shadow-xl"
    >
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-on-surface">Participant Roster</h2>
            <span className="flex items-center gap-1 rounded-full border border-electric-violet/40 bg-electric-violet/10 px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase text-electric-violet">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Confidential · Organizer Only
            </span>
          </div>
          <p className="mt-1 text-xs text-on-surface-variant">
            Participant contact details are visible only to you for tournament logistics and match
            scheduling.
          </p>
        </div>

        {participants.length > 0 && (
          <button
            type="button"
            onClick={handleCopyAll}
            className="flex items-center gap-1.5 rounded-lg border border-outline px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-on-surface hover:bg-surface-variant/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            {copiedAll ? (
              <>
                <Check className="h-3.5 w-3.5 text-acid-yellow" aria-hidden="true" />
                Copied All
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-on-surface-variant" aria-hidden="true" />
                Copy Roster Contacts
              </>
            )}
          </button>
        )}
      </header>

      {participants.length > 0 && (
        <div className="mt-4">
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search participants by name, wallet, contact, or email…"
              className="w-full rounded-lg border border-outline bg-background/50 py-2 pl-9 pr-3 text-xs text-on-surface placeholder:text-on-surface-variant/50 focus:border-acid-yellow focus:outline-none focus:ring-1 focus:ring-acid-yellow"
            />
          </div>
        </div>
      )}

      {participants.length === 0 ? (
        <p className="mt-6 text-center text-sm text-on-surface-variant py-4">
          No registered participants yet.
        </p>
      ) : filtered.length === 0 ? (
        <p className="mt-6 text-center text-sm text-on-surface-variant py-4">
          No participants match your search query.
        </p>
      ) : (
        <div
          role="region"
          aria-label="Participant contact details"
          tabIndex={0}
          className="mt-4 overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
        >
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-outline-variant text-[11px] uppercase tracking-wider text-on-surface-variant">
                <th scope="col" className="pb-2.5 font-semibold">
                  Player Name
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  Wallet Address
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  Confidential Contact
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  Confidential Email
                </th>
                <th scope="col" className="pb-2.5 text-right font-semibold">
                  Registered At
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {filtered.map((p, idx) => {
                const joinedDate = p.joinedAt ? new Date(p.joinedAt) : null;
                const isCopied = copiedIndex === idx;

                return (
                  <tr key={p.playerAddr} className="group hover:bg-surface-variant/20">
                    <td className="py-3 font-semibold text-on-surface">
                      <div className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-acid-yellow/80" aria-hidden="true" />
                        <span>{p.name || "Anonymous Player"}</span>
                      </div>
                    </td>
                    <td className="py-3">
                      <span className="data-mono text-acid-yellow">{trunc(p.playerAddr)}</span>
                    </td>
                    <td className="py-3">
                      {p.contactNumber ? (
                        <div className="flex items-center gap-2">
                          <span className="data-mono font-medium text-electric-violet">
                            {p.contactNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyContact(p.contactNumber!, idx)}
                            aria-label={`Copy contact for ${p.name || p.playerAddr}`}
                            className="rounded p-1 text-on-surface-variant transition-colors hover:bg-surface-variant/50 hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
                          >
                            {isCopied ? (
                              <Check className="h-3.5 w-3.5 text-acid-yellow" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-on-surface-variant/60 italic">Not provided</span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      {p.email ? (
                        <span className="data-mono text-electric-violet">{p.email}</span>
                      ) : (
                        <span className="text-on-surface-variant/60 italic">Not provided</span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      {joinedDate && !Number.isNaN(joinedDate.getTime()) ? (
                        <time
                          dateTime={joinedDate.toISOString()}
                          className="data-mono text-on-surface-variant"
                        >
                          {new Intl.DateTimeFormat("en-US", {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          }).format(joinedDate)}
                        </time>
                      ) : (
                        <span className="text-on-surface-variant">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
