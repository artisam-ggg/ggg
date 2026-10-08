use super::*;

fn capped_escrow<'a>(env: &'a Env, token: &Address, cap: u32) -> EscrowClient<'a> {
    let id = env.register(
        Escrow,
        (
            Address::generate(env),
            Address::generate(env),
            token.clone(),
            1i128,
            Vec::from_array(env, [10_000u32]),
            valid_deadline(env),
            cap,
            0i128,
        ),
    );
    EscrowClient::new(env, &id)
}

#[test]
fn configurable_cap_last_place_and_competing_join_are_atomic() {
    let env = Env::default();
    env.mock_all_auths();
    let (token_addr, sac, token) = create_token(&env, &Address::generate(&env));
    let escrow = capped_escrow(&env, &token_addr, 2);
    let first = Address::generate(&env);
    let last = Address::generate(&env);
    let rejected = Address::generate(&env);
    for player in [&first, &last, &rejected] {
        sac.mint(player, &1);
    }
    escrow.join_tournament(&first);
    assert_eq!(escrow.get_tournament().player_count, 1);
    escrow.join_tournament(&last);
    assert_eq!(escrow.get_tournament().max_participants, 2);
    assert_eq!(
        escrow.try_join_tournament(&rejected),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            crate::Error::MaxPlayersReached as u32
        )))
    );
    assert_eq!(
        escrow.try_join_tournament(&last),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            crate::Error::AlreadyJoined as u32
        )))
    );
    assert_eq!(token.balance(&rejected), 1);
    assert_eq!(escrow.get_players().len(), 2);
    assert_eq!(escrow.get_pool(), 2);
    escrow.finalize_results(&Vec::from_array(&env, [first.clone()]));
    assert_eq!(token.balance(&first), 2);
    assert!(escrow.is_finished());
}

#[test]
fn full_tournaments_can_cancel_and_refund_or_expire() {
    for cancel in [true, false] {
        let env = Env::default();
        env.mock_all_auths();
        let (token_addr, sac, token) = create_token(&env, &Address::generate(&env));
        let escrow = capped_escrow(&env, &token_addr, 1);
        let player = Address::generate(&env);
        sac.mint(&player, &1);
        escrow.join_tournament(&player);
        if cancel {
            escrow.cancel_tournament();
        } else {
            let deadline = valid_deadline(&env);
            env.ledger().with_mut(|l| l.timestamp = deadline);
        }
        escrow.claim_refund(&player);
        assert_eq!(token.balance(&player), 1);
        assert_eq!(escrow.get_pool(), 0);
    }
}

#[test]
fn constructor_rejects_caps_outside_ceiling_or_below_rank_count() {
    for cap in [0u32, 101, 2] {
        let env = Env::default();
        env.mock_all_auths();
        let (token_addr, _, _) = create_token(&env, &Address::generate(&env));
        let failed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            env.register(
                Escrow,
                (
                    Address::generate(&env),
                    Address::generate(&env),
                    token_addr,
                    1i128,
                    bps(&env),
                    valid_deadline(&env),
                    cap,
                    0i128,
                ),
            );
        }));
        assert!(failed.is_err());
    }
}
