mod common;
use common::*;
use kin::PacketMode::{self, Equal, Random};

const EXP: i64 = T0 + 1000;

fn receipt_pda(packet: &Pubkey, claimer: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"receipt", packet.as_ref(), claimer.as_ref()], &kin::id()).0
}

fn create_ix(e: &Env, id: u64, total: u64, shares: u8, mode: PacketMode, amounts: Vec<u64>, key: Pubkey, mint: Pubkey) -> (Instruction, Pubkey, Pubkey) {
    let alice = e.alice.pubkey();
    let packet = pda(b"packet", &alice, id);
    let vault = ata(&packet, &mint);
    let ix = mk(
        kin::instruction::PacketCreate { id, total, shares, mode, amounts, claim_key: key, expires_at: EXP },
        kin::accounts::PacketCreate {
            creator: alice,
            mint,
            packet,
            vault,
            creator_ata: ata(&alice, &e.mint),
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        &[],
    );
    (ix, packet, vault)
}

fn create(e: &mut Env, id: u64, total: u64, shares: u8, mode: PacketMode, amounts: Vec<u64>, key: &Keypair) -> Result<(Pubkey, Pubkey), String> {
    let (ix, p, v) = create_ix(e, id, total, shares, mode, amounts, key.pubkey(), e.mint);
    let alice = e.alice.insecure_clone();
    e.send(ix, &[&alice]).map(|_| (p, v))
}

fn claim_ix(e: &Env, key: &Pubkey, claimer: &Pubkey, packet: Pubkey, mint: Pubkey) -> Instruction {
    mk(
        kin::instruction::PacketClaim {},
        kin::accounts::PacketClaim {
            claim_key: *key,
            claimer: *claimer,
            creator: e.alice.pubkey(),
            mint,
            packet,
            receipt: receipt_pda(&packet, claimer),
            vault: ata(&packet, &e.mint),
            claimer_ata: ata(claimer, &e.mint),
            token_program: token::ID,
            system_program: system_program::ID,
        },
        &[],
    )
}

fn claim(e: &mut Env, key: &Keypair, who: &Keypair, packet: Pubkey) -> Result<(), String> {
    let ix = claim_ix(e, &key.pubkey(), &who.pubkey(), packet, e.mint);
    e.send(ix, &[who, key])
}

fn reclaim(e: &mut Env, who: &Keypair, packet: Pubkey) -> Result<(), String> {
    let ix = mk(
        kin::instruction::PacketReclaim {},
        kin::accounts::PacketReclaim {
            creator: who.pubkey(),
            mint: e.mint,
            packet,
            vault: ata(&packet, &e.mint),
            creator_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        &[],
    );
    e.send(ix, &[who])
}

/// Fresh wallet with SOL and an empty token account.
fn wallet(e: &mut Env) -> Keypair {
    let k = Keypair::new();
    e.svm.airdrop(&k.pubkey(), 1_000_000_000).unwrap();
    let payer = e.payer.insecure_clone();
    CreateAssociatedTokenAccount::new(&mut e.svm, &payer, &e.mint).owner(&k.pubkey()).send().unwrap();
    k
}

fn receipt_amount(e: &Env, packet: &Pubkey, claimer: &Pubkey) -> u64 {
    let d = e.svm.get_account(&receipt_pda(packet, claimer)).unwrap().data;
    u64::from_le_bytes(d[72..80].try_into().unwrap())
}

#[test]
fn packet_equal_remainder_goes_to_last_and_closes() {
    let mut e = setup();
    let key = Keypair::new();
    let (bob, carol, dave) = (e.bob.insecure_clone(), e.carol.insecure_clone(), e.dave.insecure_clone());
    let total = 10 * ONE + 1; // 3 shares: 3_333_333 ×2 + 3_333_335
    let (p, vault) = create(&mut e, 1, total, 3, Equal, vec![], &key).unwrap();
    assert_eq!(e.bal(&vault), total);
    assert_eq!(e.ub(&e.alice.insecure_clone()), 100 * ONE - total);
    let alice_sol = e.svm.get_account(&e.alice.pubkey()).unwrap().lamports;

    claim(&mut e, &key, &bob, p).unwrap();
    claim(&mut e, &key, &carol, p).unwrap();
    assert_eq!((e.ub(&bob), e.ub(&carol)), (3_333_333, 3_333_333));
    claim(&mut e, &key, &dave, p).unwrap();
    assert_eq!(e.ub(&dave), 3_333_335);
    assert_eq!(e.ub(&bob) + e.ub(&carol) + e.ub(&dave), total, "no dust lost");
    assert!(!e.exists(&p) && !e.exists(&vault), "last claim closes");
    assert!(e.svm.get_account(&e.alice.pubkey()).unwrap().lamports > alice_sol, "rent back to creator");
    // receipts keep who got how much
    assert_eq!(receipt_amount(&e, &p, &dave.pubkey()), 3_333_335);
    assert_eq!(receipt_amount(&e, &p, &bob.pubkey()), 3_333_333);
}

#[test]
fn packet_random_split_paid_in_claim_order() {
    let mut e = setup();
    let key = Keypair::new();
    let (bob, carol) = (e.bob.insecure_clone(), e.carol.insecure_clone());
    let (p, vault) = create(&mut e, 2, 10 * ONE, 2, Random, vec![7 * ONE, 3 * ONE], &key).unwrap();
    claim(&mut e, &key, &carol, p).unwrap();
    claim(&mut e, &key, &bob, p).unwrap();
    assert_eq!((e.ub(&carol), e.ub(&bob)), (7 * ONE, 3 * ONE));
    assert!(!e.exists(&p) && !e.exists(&vault));
}

#[test]
fn packet_create_rejects_bad_terms() {
    let mut e = setup();
    let key = Keypair::new();
    let bad = |m: PacketMode, total: u64, shares: u8, a: Vec<u64>| (m, total, shares, a);
    for (i, (m, total, shares, a)) in [
        bad(Random, 10 * ONE, 2, vec![6 * ONE, 3 * ONE]),        // sum mismatch
        bad(Random, 10 * ONE, 2, vec![10 * ONE, 0]),             // zero share
        bad(Random, 10 * ONE, 3, vec![5 * ONE, 5 * ONE]),        // count mismatch
        bad(Equal, 10 * ONE, 2, vec![5 * ONE, 5 * ONE]),         // amounts only for Random
        bad(Equal, 10 * ONE, 0, vec![]),                         // no shares
        bad(Equal, 100 * ONE, 51, vec![]),                       // > 50 shares
        bad(Equal, 2, 3, vec![]),                                // share would be 0
    ]
    .into_iter()
    .enumerate()
    {
        expect_err(create(&mut e, 10 + i as u64, total, shares, m, a, &key).map(|_| ()), "Invalid split");
    }
    expect_err(create(&mut e, 20, 0, 1, Equal, vec![], &key).map(|_| ()), "greater than zero");
    // no link key
    let (ix, ..) = create_ix(&e, 21, ONE, 1, Equal, vec![], Pubkey::default(), e.mint);
    let alice = e.alice.insecure_clone();
    expect_err(e.send(ix, &[&alice]), "Wrong claim mode");
    // expiry already passed
    e.warp(EXP);
    expect_err(create(&mut e, 22, ONE, 1, Equal, vec![], &key).map(|_| ()), "Invalid time window");
    // 50 shares max is fine
    e.warp(T0);
    create(&mut e, 23, 50 * ONE, 50, Equal, vec![], &key).unwrap();
}

#[test]
fn packet_claim_guards() {
    let mut e = setup();
    let key = Keypair::new();
    let (alice, bob, carol, dave) = (e.alice.insecure_clone(), e.bob.insecure_clone(), e.carol.insecure_clone(), e.dave.insecure_clone());
    let (p, vault) = create(&mut e, 3, 9 * ONE, 3, Equal, vec![], &key).unwrap();

    // wrong link key
    let thief = Keypair::new();
    expect_err(claim(&mut e, &thief, &bob, p), "Not allowed");
    // creator can't open own packet
    expect_err(claim(&mut e, &key, &alice, p), "Can't open your own packet");
    // one claim per wallet
    claim(&mut e, &key, &bob, p).unwrap();
    expect_err(claim(&mut e, &key, &bob, p), "already in use");
    assert_eq!(e.ub(&bob), 3 * ONE);
    // wrong mint
    let payer = e.payer.insecure_clone();
    let other = CreateMint::new(&mut e.svm, &payer).decimals(6).send().unwrap();
    let ix = claim_ix(&e, &key.pubkey(), &carol.pubkey(), p, other);
    expect_err(e.send(ix, &[&carol, &key]), "ConstraintAddress");
    // over-claim: all 3 shares go, a 4th wallet gets nothing
    claim(&mut e, &key, &carol, p).unwrap();
    claim(&mut e, &key, &dave, p).unwrap();
    let late = wallet(&mut e);
    expect_err(claim(&mut e, &key, &late, p), "");
    assert_eq!(e.ub(&late), 0);
    assert!(!e.exists(&vault));
}

#[test]
fn packet_create_wrong_mint() {
    let mut e = setup();
    let key = Keypair::new();
    let payer = e.payer.insecure_clone();
    let other = CreateMint::new(&mut e.svm, &payer).decimals(6).send().unwrap();
    // creator's token account is for e.mint, not `other`
    let (ix, ..) = create_ix(&e, 4, ONE, 1, Equal, vec![], key.pubkey(), other);
    let alice = e.alice.insecure_clone();
    expect_err(e.send(ix, &[&alice]), "ConstraintTokenMint");
}

#[test]
fn packet_expiry_and_reclaim() {
    let mut e = setup();
    let key = Keypair::new();
    let (alice, bob, carol) = (e.alice.insecure_clone(), e.bob.insecure_clone(), e.carol.insecure_clone());
    let (p, vault) = create(&mut e, 5, 10 * ONE, 4, Random, vec![ONE, 2 * ONE, 3 * ONE, 4 * ONE], &key).unwrap();
    claim(&mut e, &key, &bob, p).unwrap();
    assert_eq!(e.ub(&bob), ONE);

    expect_err(reclaim(&mut e, &alice, p), "Not expired yet");
    e.warp(EXP);
    expect_err(claim(&mut e, &key, &carol, p), "Expired");
    expect_err(reclaim(&mut e, &bob, p), ""); // not the creator (has_one / creator_ata)
    let before = e.ub(&alice);
    reclaim(&mut e, &alice, p).unwrap();
    assert_eq!(e.ub(&alice), before + 9 * ONE, "unclaimed shares come back");
    assert!(!e.exists(&p) && !e.exists(&vault));
    expect_err(reclaim(&mut e, &alice, p), "");
}

#[test]
fn packet_last_claim_sweeps_donation() {
    let mut e = setup();
    let key = Keypair::new();
    let bob = e.bob.insecure_clone();
    let (p, vault) = create(&mut e, 6, 5 * ONE, 1, Equal, vec![], &key).unwrap();
    let (payer, mint) = (e.payer.insecure_clone(), e.mint);
    MintTo::new(&mut e.svm, &payer, &mint, &vault, 7).send().unwrap();
    claim(&mut e, &key, &bob, p).unwrap();
    assert_eq!(e.ub(&bob), 5 * ONE + 7);
    assert!(!e.exists(&p) && !e.exists(&vault), "donation can't block close");
}
