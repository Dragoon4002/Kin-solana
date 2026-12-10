mod common;
use common::*;

fn mandate_create(e: &mut Env, id: u64, payee: Pubkey, amount: u64, period: i64, periods: u32, start: i64) -> Result<(Pubkey, Pubkey), String> {
    let alice = e.alice.insecure_clone();
    let m = pda(b"mandate", &alice.pubkey(), id);
    let vault = ata(&m, &e.mint);
    let ix = mk(
        kin::instruction::MandateCreate { id, amount, period_secs: period, periods, start },
        kin::accounts::MandateCreate {
            payer: alice.pubkey(),
            payee,
            mint: e.mint,
            mandate: m,
            vault,
            payer_ata: ata(&alice.pubkey(), &e.mint),
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        &[],
    );
    e.send(ix, &[&alice]).map(|_| (m, vault))
}

fn collect(e: &mut Env, m: Pubkey, vault: Pubkey, payee_ata: Pubkey) -> Result<(), String> {
    let dave = e.dave.insecure_clone(); // anyone
    let ix = mk(
        kin::instruction::MandateCollect {},
        kin::accounts::MandateCollect {
            payer: e.alice.pubkey(),
            mint: e.mint,
            mandate: m,
            vault,
            payee_ata,
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[&dave])
}

fn cancel(e: &mut Env, who: &Keypair, m: Pubkey, vault: Pubkey, payee_ata: Pubkey) -> Result<(), String> {
    let ix = mk(
        kin::instruction::MandateCancel {},
        kin::accounts::MandateCancel {
            payer: e.alice.pubkey(),
            mint: e.mint,
            mandate: m,
            vault,
            payee_ata,
            payer_ata: ata(&e.alice.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    // `who` signs as the alice meta slot only when it is alice; otherwise forge signer slot
    let mut ix = ix;
    ix.accounts[0].pubkey = who.pubkey();
    ix.accounts[0].is_signer = true;
    e.send(ix, &[who])
}

#[test]
fn mandate_terms_rejected() {
    let mut e = setup_funded();
    let (bob, alice) = (e.bob.pubkey(), e.alice.pubkey());
    expect_err(mandate_create(&mut e, 1, bob, 0, 100, 4, T0), "greater than zero");
    expect_err(mandate_create(&mut e, 1, bob, 5 * ONE, 100, 0, T0), "greater than zero");
    expect_err(mandate_create(&mut e, 1, bob, 5 * ONE, 0, 4, T0), "Invalid time window");
    expect_err(mandate_create(&mut e, 1, bob, 5 * ONE, -5, 4, T0), "Invalid time window");
    expect_err(mandate_create(&mut e, 1, bob, 5 * ONE, 100, 4, -1), "Invalid time window");
    expect_err(mandate_create(&mut e, 1, bob, u64::MAX, 100, 4, T0), "Math overflow");
    expect_err(mandate_create(&mut e, 1, bob, ONE, i64::MAX, 4, T0), "Math overflow");
    expect_err(mandate_create(&mut e, 1, alice, ONE, 100, 4, T0), "Wrong recipient");
    // more than balance
    assert!(mandate_create(&mut e, 1, bob, 50 * ONE, 100, 4, T0).is_err());
}

#[test]
fn mandate_collect_and_finish() {
    let mut e = setup_funded();
    let (alice, bob) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    let (b_ata, a_ata) = (ata(&bob.pubkey(), &e.mint), ata(&alice.pubkey(), &e.mint));
    let (m, v) = mandate_create(&mut e, 1, bob.pubkey(), 5 * ONE, 100, 4, T0).unwrap();
    assert_eq!((e.bal(&v), e.ub(&alice)), (20 * ONE, 80 * ONE));
    // first payment is one period after start
    expect_err(collect(&mut e, m, v, b_ata), "Nothing to withdraw");
    e.warp(T0 + 99);
    expect_err(collect(&mut e, m, v, b_ata), "Nothing to withdraw");
    // wrong payee ATA
    e.warp(T0 + 250);
    expect_err(collect(&mut e, m, v, a_ata), "Wrong recipient");
    collect(&mut e, m, v, b_ata).unwrap();
    assert_eq!((e.ub(&bob), e.bal(&v)), (110 * ONE, 10 * ONE));
    // no double collect
    expect_err(collect(&mut e, m, v, b_ata), "Nothing to withdraw");
    // wrong signer cancel
    let carol = e.carol.insecure_clone();
    assert!(cancel(&mut e, &carol, m, v, b_ata).is_err());
    // finish: pays rest, closes
    e.warp(T0 + 10_000);
    collect(&mut e, m, v, b_ata).unwrap();
    assert_eq!(e.ub(&bob), 120 * ONE);
    assert!(!e.exists(&m) && !e.exists(&v));
    assert!(collect(&mut e, m, v, b_ata).is_err());
}

#[test]
fn mandate_future_start_and_cancel() {
    let mut e = setup_funded();
    let (alice, bob) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    let b_ata = ata(&bob.pubkey(), &e.mint);
    let (m, v) = mandate_create(&mut e, 2, bob.pubkey(), 5 * ONE, 100, 4, T0 + 1_000).unwrap();
    e.warp(T0 + 1_050);
    expect_err(collect(&mut e, m, v, b_ata), "Nothing to withdraw");
    e.warp(T0 + 1_150); // 1 due
    // only payer can cancel
    let dave = e.dave.insecure_clone();
    assert!(cancel(&mut e, &dave, m, v, b_ata).is_err());
    assert_eq!(e.bal(&v), 20 * ONE);
    cancel(&mut e, &alice, m, v, b_ata).unwrap();
    assert_eq!(e.ub(&bob), 105 * ONE); // due payment
    assert_eq!(e.ub(&alice), 95 * ONE); // 80 + 15 refund
    assert!(!e.exists(&m) && !e.exists(&v));
}

#[test]
fn mandate_cancel_before_first_due_refunds_all() {
    let mut e = setup_funded();
    let (alice, bob) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    let b_ata = ata(&bob.pubkey(), &e.mint);
    let (m, v) = mandate_create(&mut e, 3, bob.pubkey(), 5 * ONE, 100, 4, T0).unwrap();
    cancel(&mut e, &alice, m, v, b_ata).unwrap();
    assert_eq!((e.ub(&alice), e.ub(&bob)), (100 * ONE, 100 * ONE));
}

