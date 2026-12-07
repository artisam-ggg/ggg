-- PostHog SQL insight: Wallet overview (table visualization).
-- Role describes the wallet's flow, not account permissions.
WITH wallet_events AS (
    SELECT
        timestamp,
        event,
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
        properties.tx_hash AS tx_hash,
        properties.transaction_type AS transaction_type,
        properties.username AS username,
        properties.email AS email,
        properties.contact_number AS contact_number
    FROM events
    WHERE event IN ('wallet_signed_up', 'wallet_connected', 'wallet_transaction_succeeded')
        AND properties.wallet_address IS NOT NULL
        AND properties.wallet_address != ''
        AND {filters}
)
SELECT
    wallet_address,
    network,
    role,
    min(timestamp) AS first_seen,
    max(timestamp) AS last_seen,
    countIf(event = 'wallet_connected') AS connections,
    uniqExactIf(tx_hash, event = 'wallet_transaction_succeeded') AS successful_transactions,
    argMaxIf(tx_hash, timestamp, event = 'wallet_transaction_succeeded') AS latest_tx_hash,
    argMaxIf(transaction_type, timestamp, event = 'wallet_transaction_succeeded') AS latest_transaction_type,
    argMaxIf(username, timestamp, event = 'wallet_transaction_succeeded' AND transaction_type = 'join') AS latest_participant_name,
    argMaxIf(email, timestamp, event = 'wallet_transaction_succeeded' AND transaction_type = 'join') AS latest_participant_email,
    argMaxIf(contact_number, timestamp, event = 'wallet_transaction_succeeded' AND transaction_type = 'join') AS latest_participant_contact_number
FROM wallet_events
GROUP BY wallet_address, network, role
ORDER BY last_seen DESC
LIMIT 1000
