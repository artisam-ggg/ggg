-- PostHog SQL insight: Wallet transactions (table visualization).
-- Participant details belong to this event's successful join only.
SELECT
    timestamp,
    properties.wallet_address AS wallet_address,
    coalesce(nullIf(properties.network, ''), 'UNKNOWN') AS network,
    coalesce(
        nullIf(properties.role, ''),
        CASE
            WHEN properties.transaction_type IN ('join', 'claim_refund') THEN 'PLAYER'
            WHEN properties.transaction_type = 'finalize' THEN 'REFEREE'
            WHEN properties.transaction_type IN (
                'deploy', 'cancel', 'fund_prize', 'claim_sponsorship_refund'
            ) THEN 'ORGANIZER'
            ELSE 'UNKNOWN'
        END
    ) AS role,
    properties.tournament_id AS tournament_id,
    properties.tx_hash AS tx_hash,
    properties.transaction_type AS transaction_type,
    properties.username AS participant_name,
    properties.email AS participant_email,
    properties.contact_number AS participant_contact_number
FROM events
WHERE event = 'wallet_transaction_succeeded'
    AND properties.wallet_address IS NOT NULL
    AND properties.wallet_address != ''
    AND {filters}
ORDER BY timestamp DESC
LIMIT 1000
