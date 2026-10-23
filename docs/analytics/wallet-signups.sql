-- PostHog SQL insight: unique wallet signups.
-- Optional, consented analytics only. The private GGG dashboard's database count
-- also includes historical confirmed wallets and users who decline analytics.
-- A repeated event or another network/role must not create a second signup.
SELECT
    properties.wallet_address AS wallet_address,
    min(timestamp) AS signup_at,
    max(timestamp) AS latest_signup_event_at,
    argMax(properties.role, timestamp) AS signup_flow_role,
    argMax(properties.network, timestamp) AS signup_network
FROM events
WHERE event = 'wallet_signed_up'
    AND properties.wallet_address IS NOT NULL
    AND properties.wallet_address != ''
    AND {filters}
GROUP BY wallet_address
ORDER BY signup_at DESC
LIMIT 1000
