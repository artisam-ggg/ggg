use super::*;
use soroban_sdk::{contract, contractimpl, contracttype};

#[contracttype]
#[derive(Clone)]
enum TestTokenKey {
    Balance(Address),
    Blocked,
}
#[contract]
struct FailingToken;
#[contractimpl]
impl FailingToken {
    pub fn balance(env: Env, id: Address) -> i128 {
        env.storage()
            .instance()
            .get(&TestTokenKey::Balance(id))
            .unwrap_or(0)
    }
    pub fn mint(env: Env, id: Address, amount: i128) {
        env.storage()
            .instance()
            .set(&TestTokenKey::Balance(id), &amount);
    }
    pub fn block(env: Env, id: Address) {
        env.storage().instance().set(&TestTokenKey::Blocked, &id);
    }
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        let blocked: Option<Address> = env.storage().instance().get(&TestTokenKey::Blocked);
        assert!(blocked != Some(to.clone()), "blocked recipient");
        let balance = Self::balance(env.clone(), from.clone());
        assert!(amount > 0 && balance >= amount, "insufficient balance");
        let recipient_balance = Self::balance(env.clone(), to.clone());
        env.storage()
            .instance()
            .set(&TestTokenKey::Balance(from), &(balance - amount));
        env.storage()
            .instance()
            .set(&TestTokenKey::Balance(to), &(recipient_balance + amount));
    }
}

#[test]
fn failing_second_sponsored_payout_rolls_back_first_payment_and_results() {
    let env = Env::default();
    env.mock_all_auths();
    let token_id = env.register(FailingToken, ());
    let token = FailingTokenClient::new(&env, &token_id);
    let organizer = Address::generate(&env);
    token.mint(&organizer, &100);
    let escrow = sponsored(&env, &token_id, &organizer, 0, 100);
    let first = Address::generate(&env);
    let second = Address::generate(&env);
    escrow.join_tournament(&first);
    escrow.join_tournament(&second);
    token.block(&second);
    assert!(escrow
        .try_finalize_results(&Vec::from_array(&env, [first.clone(), second.clone()]))
        .is_err());
    assert_eq!(token.balance(&first), 0);
    assert_eq!(token.balance(&second), 0);
    assert_eq!(escrow.get_pool(), 100);
    assert!(!escrow.is_finished());
    assert!(escrow.get_tournament().winners.is_empty());
    assert_eq!(escrow.get_tournament().sponsored_amount, 100);
}

#[test]
fn free_registration_still_requires_player_authentication() {
    let env = Env::default();
    env.mock_all_auths();
    let (token_addr, _, _) = create_token(&env, &Address::generate(&env));
    let escrow = sponsored(&env, &token_addr, &Address::generate(&env), 0, 0);
    env.mock_auths(&[]);
    assert!(escrow
        .try_join_tournament(&Address::generate(&env))
        .is_err());
    assert_eq!(escrow.get_players().len(), 0);
    assert_eq!(escrow.get_pool(), 0);
}

#[test]
fn funding_and_return_events_have_the_exact_subscriber_abi() {
    let env = Env::default();
    env.mock_all_auths();
    let organizer = Address::generate(&env);
    let (token_addr, sac, _) = create_token(&env, &Address::generate(&env));
    sac.mint(&organizer, &100);
    let escrow = sponsored(&env, &token_addr, &organizer, 0, 100);
    let funding = env.events().all().filter_by_contract(&escrow.address);
    assert_eq!(
        funding,
        std::vec![crate::PrizeFunded {
            organizer: organizer.clone(),
            amount: 100,
            pool_after: 100
        }
        .to_xdr(&env, &escrow.address)]
    );
    let soroban_sdk::xdr::ContractEventBody::V0(body) = &funding.events()[0].body;
    assert_eq!(
        body.topics[0],
        soroban_sdk::xdr::ScVal::Symbol("prize_funded".try_into().unwrap())
    );
    escrow.cancel_tournament();
    escrow.claim_sponsorship_refund();
    let returned = env.events().all().filter_by_contract(&escrow.address);
    assert_eq!(
        returned,
        std::vec![crate::SponsorRefunded {
            organizer,
            amount: 100
        }
        .to_xdr(&env, &escrow.address)]
    );
}

fn sponsored<'a>(
    env: &'a Env,
    token: &Address,
    organizer: &Address,
    fee: i128,
    initial: i128,
) -> EscrowClient<'a> {
    let id = env.register(
        Escrow,
        (
            organizer,
            Address::generate(env),
            token,
            fee,
            Vec::from_array(env, [6000u32, 4000]),
            valid_deadline(env),
            2u32,
            initial,
        ),
    );
    EscrowClient::new(env, &id)
}

#[test]
fn free_registration_and_funded_or_zero_pool_settlement() {
    for prize in [0i128, 101] {
        let env = Env::default();
        env.mock_all_auths();
        let organizer = Address::generate(&env);
        let (token_addr, sac, token) = create_token(&env, &Address::generate(&env));
        sac.mint(&organizer, &prize);
        let escrow = sponsored(&env, &token_addr, &organizer, 0, prize);
        let first = Address::generate(&env);
        let second = Address::generate(&env);
        escrow.join_tournament(&first);
        escrow.join_tournament(&second);
        assert_eq!(token.balance(&first), 0);
        assert_eq!(token.balance(&second), 0);
        assert!(escrow.try_join_tournament(&first).is_err());
        assert!(escrow
            .try_join_tournament(&Address::generate(&env))
            .is_err());
        assert_eq!(escrow.get_tournament().sponsored_amount, prize);
        escrow.finalize_results(&Vec::from_array(&env, [first.clone(), second.clone()]));
        assert_eq!(token.balance(&first) + token.balance(&second), prize);
        assert_eq!(escrow.get_pool(), 0);
        assert!(escrow.is_finished());
        if prize == 101 {
            assert_eq!(token.balance(&first), 61);
        }
        assert!(escrow.try_claim_sponsorship_refund().is_err());
        assert!(escrow.try_fund_prize(&1).is_err());
    }
}

#[test]
fn sponsorship_returns_only_principal_on_cancel_or_expiry_in_either_claim_order() {
    for cancel in [true, false] {
        for sponsor_first in [true, false] {
            let env = Env::default();
            env.mock_all_auths();
            let organizer = Address::generate(&env);
            let (token_addr, sac, token) = create_token(&env, &Address::generate(&env));
            sac.mint(&organizer, &100);
            let escrow = sponsored(&env, &token_addr, &organizer, 7, 60);
            escrow.fund_prize(&40);
            let player = Address::generate(&env);
            sac.mint(&player, &7);
            escrow.join_tournament(&player);
            assert_eq!(escrow.get_pool(), 107);
            assert!(escrow.try_claim_sponsorship_refund().is_err());
            if cancel {
                escrow.cancel_tournament();
            } else {
                let deadline = valid_deadline(&env);
                env.ledger().with_mut(|l| l.timestamp = deadline);
            }
            assert!(escrow.try_fund_prize(&1).is_err());
            if sponsor_first {
                escrow.claim_sponsorship_refund();
                escrow.claim_refund(&player);
            } else {
                escrow.claim_refund(&player);
                escrow.claim_sponsorship_refund();
            }
            assert_eq!(token.balance(&organizer), 100);
            assert_eq!(token.balance(&player), 7);
            assert_eq!(escrow.get_pool(), 0);
            assert!(escrow.try_claim_sponsorship_refund().is_err());
            assert!(escrow.try_claim_refund(&player).is_err());
        }
    }
}

#[test]
fn empty_and_free_tournaments_return_sponsorship_without_player_refunds() {
    for joined in [true, false] {
        let env = Env::default();
        env.mock_all_auths();
        let organizer = Address::generate(&env);
        let (token_addr, sac, token) = create_token(&env, &Address::generate(&env));
        sac.mint(&organizer, &100);
        let escrow = sponsored(&env, &token_addr, &organizer, 0, 100);
        let player = Address::generate(&env);
        if joined {
            escrow.join_tournament(&player);
        }
        escrow.cancel_tournament();
        assert!(escrow.try_claim_refund(&player).is_err());
        assert_eq!(token.balance(&player), 0);
        escrow.claim_sponsorship_refund();
        assert_eq!(token.balance(&organizer), 100);
    }
}

#[test]
fn unauthorized_and_failed_funding_or_return_preserves_balances_and_state() {
    let env = Env::default();
    env.mock_all_auths();
    let organizer = Address::generate(&env);
    let (token_addr, sac, token) = create_token(&env, &Address::generate(&env));
    sac.mint(&organizer, &100);
    let escrow = sponsored(&env, &token_addr, &organizer, 0, 50);
    assert!(escrow.try_fund_prize(&51).is_err());
    assert!(escrow.try_fund_prize(&0).is_err());
    assert!(escrow.try_fund_prize(&-1).is_err());
    assert_eq!(escrow.get_pool(), 50);
    assert_eq!(escrow.get_tournament().sponsored_amount, 50);
    env.mock_auths(&[]);
    assert!(escrow.try_fund_prize(&1).is_err());
    env.mock_all_auths();
    escrow.cancel_tournament();
    env.mock_auths(&[]);
    assert!(escrow.try_claim_sponsorship_refund().is_err());
    assert_eq!(token.balance(&organizer), 50);
    env.mock_all_auths();
    env.as_contract(&escrow.address, || {
        token.transfer(&escrow.address, &Address::generate(&env), &50)
    });
    assert!(escrow.try_claim_sponsorship_refund().is_err());
    assert!(!escrow.get_tournament().sponsorship_returned);
    assert_eq!(escrow.get_pool(), 0);
    sac.mint(&escrow.address, &50);
    escrow.claim_sponsorship_refund();
    assert_eq!(token.balance(&organizer), 100);
}

#[test]
fn failed_initial_funding_rolls_back_constructor() {
    let env = Env::default();
    env.mock_all_auths();
    let organizer = Address::generate(&env);
    let (token_addr, _, _) = create_token(&env, &Address::generate(&env));
    let id = Address::generate(&env);
    let failure = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register_at(
            &id,
            Escrow,
            (
                &organizer,
                Address::generate(&env),
                &token_addr,
                0i128,
                Vec::from_array(&env, [10000u32]),
                valid_deadline(&env),
                1u32,
                100i128,
            ),
        );
    }));
    assert!(failure.is_err());
    assert_eq!(EscrowClient::new(&env, &id).get_settlement_deadline(), None);
}
