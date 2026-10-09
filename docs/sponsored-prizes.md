# Organizer-sponsored prizes

Only the configured organizer can fund a tournament prize. Initial sponsorship
is part of the organizer-signed deployment; later additions use an organizer-signed
funding transaction. Funding is allowed only while the escrow is active and before
the settlement deadline. Funding does not grant a withdrawal right during play.

The contract records sponsored principal separately from participant entry fees.
On cancellation or inclusive deadline expiry, before any finalization, the organizer
may claim that sponsored principal exactly once. The contract authenticates the
organizer and always pays the configured organizer address. It never returns
participant entry fees as sponsorship. Players can reclaim only their own entry fee;
free entrants have no monetary refund to claim and cannot receive sponsored principal.

Settlement is atomic and single-shot, distributing the actual available pool to
the configured ranked winners with first-rank rounding dust. After successful
settlement, sponsorship is no longer returnable. Partial finalized payouts are
impossible: a failing transfer rolls back every payment and state change. Before
settlement, participant refunds and sponsor returns may occur in either order after
cancellation or deadline expiry; each claim retains separate accounting and replay
protection. The policy also applies when no players joined.

Free entry means no tournament entry fee. Stellar transaction fees and wallet/network
requirements still apply. A tournament with no prize can record registered winners
without attempting zero-value transfers.

Existing paid contracts retain their prior ABI and policy. New funding and free-entry
features require the regenerated ABI and a separately uploaded/configured artifact;
no existing contract is upgraded implicitly.
