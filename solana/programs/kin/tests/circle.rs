mod common;
use common::*;

const CONTRIB: u64 = 10 * ONE;
const DEP: u64 = 20 * ONE; // (n-1) * contribution
const PERIOD: i64 = 100;

fn circle_create(e: &mut Env, id: u64, contribution: u64, n: u8, period: i64, deposit: u64) -> Result<(Pubkey, Pubkey), String> {
    let alice = e.alice.insecure_clone();
    let c = pda(b"circle", &alice.pubkey(), id);
    let vault = ata(&c, &e.mint);
    let ix = mk(
        kin::instruction::CircleCreate { id, contribution, members_n: n, period_secs: period, deposit },
        kin::accounts::CircleCreate {
            creator: alice.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            creator_ata: ata(&alice.pubkey(), &e.mint),
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        &[],
    );
    e.send(ix, &[&alice]).map(|_| (c, vault))
}

fn circle_join(e: &mut Env, who: &Keypair, c: Pubkey, vault: Pubkey) -> Result<(), String> {
    let ix = mk(
        kin::instruction::CircleJoin {},
        kin::accounts::CircleJoin {
            member: who.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            member_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[who])
}

fn circle_leave(e: &mut Env, who: &Keypair, c: Pubkey, vault: Pubkey) -> Result<(), String> {
    let ix = mk(
        kin::instruction::CircleLeave {},
        kin::accounts::CircleLeave {
            member: who.pubkey(),
            creator: e.alice.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            member_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[who])
}

fn circle_pay(e: &mut Env, who: &Keypair, c: Pubkey, vault: Pubkey, round: u8) -> Result<(), String> {
    let ix = mk(
        kin::instruction::CirclePay { round },
        kin::accounts::CirclePay {
            member: who.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            member_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[who])
}

fn circle_settle(e: &mut Env, c: Pubkey, vault: Pubkey, round: u8, payee: &Keypair, rem: &[Pubkey]) -> Result<(), String> {
    let cranker = e.dave.insecure_clone(); // anyone
    let ix = mk(
        kin::instruction::CircleSettle { round },
        kin::accounts::CircleSettle {
            creator: e.alice.pubkey(),
            mint: e.mint,
            circle: c,
            vault,
            payee_ata: ata(&payee.pubkey(), &e.mint),
            token_program: token::ID,
        },
        rem,
    );
    e.send(ix, &[&cranker])
}

fn trio(e: &mut Env, id: u64) -> (Pubkey, Pubkey, Vec<Keypair>, Vec<Pubkey>) {
    let (c, v) = circle_create(e, id, CONTRIB, 3, PERIOD, DEP).unwrap();
    let ms = vec![e.alice.insecure_clone(), e.bob.insecure_clone(), e.carol.insecure_clone()];
    for m in &ms[1..] {
        circle_join(e, m, c, v).unwrap();
    }
    let atas = ms.iter().map(|m| ata(&m.pubkey(), &e.mint)).collect();
    (c, v, ms, atas)
}

#[test]
fn circle_terms_rejected() {
    let mut e = setup_funded();
    expect_err(circle_create(&mut e, 1, 0, 3, PERIOD, DEP), "greater than zero");
    expect_err(circle_create(&mut e, 1, CONTRIB, 1, PERIOD, DEP), "Invalid terms");
    expect_err(circle_create(&mut e, 1, CONTRIB, 13, PERIOD, 120 * ONE), "Invalid terms");
    expect_err(circle_create(&mut e, 1, CONTRIB, 3, 0, DEP), "Invalid time window");
    expect_err(circle_create(&mut e, 1, CONTRIB, 3, PERIOD, DEP - 1), "Invalid terms"); // deposit too low
    expect_err(circle_create(&mut e, 1, u64::MAX, 2, PERIOD, u64::MAX), "Math overflow");
    assert_eq!(e.ub(&e.alice.insecure_clone()), 100 * ONE);
}

#[test]
fn circle_join_leave_refund() {
    let mut e = setup_funded();
    let (alice, bob, carol, dave) =
        (e.alice.insecure_clone(), e.bob.insecure_clone(), e.carol.insecure_clone(), e.dave.insecure_clone());
    let (c, v) = circle_create(&mut e, 1, CONTRIB, 3, PERIOD, DEP).unwrap();
    assert_eq!(e.ub(&alice), 80 * ONE);
    expect_err(circle_join(&mut e, &alice, c, v), "Already joined");
    circle_join(&mut e, &bob, c, v).unwrap();
    assert_eq!(e.bal(&v), 2 * DEP);
    // non-member can't leave
    expect_err(circle_leave(&mut e, &carol, c, v), "Not a member");
    // bob leaves (before start): refunded, slot freed
    circle_leave(&mut e, &bob, c, v).unwrap();
    assert_eq!(e.ub(&bob), 100 * ONE);
    assert_eq!(e.bal(&v), DEP);
    // order shifts: carol, bob re-join
    circle_join(&mut e, &carol, c, v).unwrap();
    circle_join(&mut e, &bob, c, v).unwrap(); // starts
    expect_err(circle_join(&mut e, &dave, c, v), "already started");
    expect_err(circle_leave(&mut e, &bob, c, v), "already started");
}

#[test]
fn circle_everyone_leaves_closes() {
    let mut e = setup_funded();
    let (alice, bob) = (e.alice.insecure_clone(), e.bob.insecure_clone());
    let (c, v) = circle_create(&mut e, 1, CONTRIB, 3, PERIOD, DEP).unwrap();
    circle_join(&mut e, &bob, c, v).unwrap();
    circle_leave(&mut e, &alice, c, v).unwrap(); // creator leaves first, circle persists
    assert!(e.exists(&c));
    circle_leave(&mut e, &bob, c, v).unwrap();
    assert!(!e.exists(&c) && !e.exists(&v));
    assert_eq!((e.ub(&alice), e.ub(&bob)), (100 * ONE, 100 * ONE));
}

#[test]
fn circle_full_cycle_all_honest() {
    let mut e = setup_funded();
    let (c, v, ms, atas) = trio(&mut e, 1);
    let dave = e.dave.insecure_clone();
    assert_eq!(e.bal(&v), 3 * DEP);
    expect_err(circle_join(&mut e, &dave, c, v), "already started");
    // not a member / wrong round
    expect_err(circle_pay(&mut e, &dave, c, v, 0), "Not a member");
    expect_err(circle_pay(&mut e, &ms[0], c, v, 1), "Wrong round");
    for r in 0..3u8 {
        // not everyone paid + period not over -> too early
        circle_pay(&mut e, &ms[0], c, v, r).unwrap();
        expect_err(circle_pay(&mut e, &ms[0], c, v, r), "Already paid");
        circle_pay(&mut e, &ms[1], c, v, r).unwrap();
        expect_err(circle_settle(&mut e, c, v, r, &ms[r as usize], &atas), "Round not over");
        circle_pay(&mut e, &ms[2], c, v, r).unwrap();
        // stale round / wrong payee ATA / wrong round
        expect_err(circle_settle(&mut e, c, v, r + 1, &ms[r as usize], &atas), "Wrong round");
        let wrong = &ms[(r as usize + 1) % 3];
        expect_err(circle_settle(&mut e, c, v, r, wrong, &atas), "Wrong recipient");
        if r == 2 {
            // final: remaining accounts must be exactly the member ATAs in order
            expect_err(circle_settle(&mut e, c, v, r, &ms[2], &[]), "Wrong accounts");
            let swapped = vec![atas[1], atas[0], atas[2]];
            expect_err(circle_settle(&mut e, c, v, r, &ms[2], &swapped), "Wrong recipient");
        }
        circle_settle(&mut e, c, v, r, &ms[r as usize], &atas).unwrap();
        if r < 2 {
            assert_eq!(e.ub(&ms[r as usize]), 100 * ONE - DEP - 10 * ONE * (r as u64 + 1) + 30 * ONE);
            // double settle of same round
            expect_err(circle_settle(&mut e, c, v, r, &ms[r as usize], &atas), "Wrong round");
        }
    }
    for m in &ms {
        assert_eq!(e.ub(m), 100 * ONE);
    }
    assert!(!e.exists(&c) && !e.exists(&v));
}

#[test]
fn circle_default_slashed_to_honest() {
    let mut e = setup_funded();
    let (c, v, ms, atas) = trio(&mut e, 1);
    // r0: bob skips; period passes; alice (payee) gets 10+10+10(covered from bob's deposit)
    circle_pay(&mut e, &ms[0], c, v, 0).unwrap();
    circle_pay(&mut e, &ms[2], c, v, 0).unwrap();
    expect_err(circle_settle(&mut e, c, v, 0, &ms[0], &atas), "Round not over");
    e.warp(T0 + PERIOD);
    circle_settle(&mut e, c, v, 0, &ms[0], &atas).unwrap();
    assert_eq!(e.ub(&ms[0]), 100 * ONE - DEP - 10 * ONE + 30 * ONE);
    // r1: bob is payee but defaulted: can't pay, payout forfeited
    expect_err(circle_pay(&mut e, &ms[1], c, v, 1), "Defaulted");
    circle_pay(&mut e, &ms[0], c, v, 1).unwrap();
    circle_pay(&mut e, &ms[2], c, v, 1).unwrap();
    e.warp(T0 + 2 * PERIOD);
    circle_settle(&mut e, c, v, 1, &ms[1], &atas).unwrap();
    assert_eq!(e.ub(&ms[1]), 100 * ONE - DEP); // got nothing
    // r2: carol payee; bob deposit exhausted (20 - 10 - 10) so pot is just 20
    circle_pay(&mut e, &ms[0], c, v, 2).unwrap();
    circle_pay(&mut e, &ms[2], c, v, 2).unwrap();
    e.warp(T0 + 3 * PERIOD);
    circle_settle(&mut e, c, v, 2, &ms[2], &atas).unwrap();
    // forfeited pot (30) split between alice & carol, deposits returned
    assert_eq!(e.ub(&ms[0]), 115 * ONE);
    assert_eq!(e.ub(&ms[2]), 105 * ONE);
    assert_eq!(e.ub(&ms[1]), 80 * ONE);
    assert!(!e.exists(&c) && !e.exists(&v));
}

#[test]
fn circle_double_default_covers_only_deposit() {
    // bob skips every round: deposit slashed round by round, never refunded
    let mut e = setup_funded();
    let (c, v, ms, atas) = trio(&mut e, 1);
    for r in 0..3u8 {
        circle_pay(&mut e, &ms[0], c, v, r).unwrap();
        circle_pay(&mut e, &ms[2], c, v, r).unwrap();
        e.warp(T0 + (r as i64 + 1) * PERIOD);
        circle_settle(&mut e, c, v, r, &ms[r as usize], &atas).unwrap();
    }
    assert_eq!(e.ub(&ms[1]), 80 * ONE);
    assert_eq!(e.ub(&ms[0]) + e.ub(&ms[2]), 220 * ONE);
}

