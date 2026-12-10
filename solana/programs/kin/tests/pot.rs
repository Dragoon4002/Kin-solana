mod common;
use common::*;

fn pot_create(e: &mut Env, id: u64, target: u64, bens: Vec<Pubkey>, bps: Vec<u16>) -> Result<(Pubkey, Pubkey), String> {
    let alice = e.alice.insecure_clone();
    let p = pda(b"pot", &alice.pubkey(), id);
    let vault = ata(&p, &e.mint);
    let ix = mk(
        kin::instruction::PotCreate { id, target, bens, bps },
        kin::accounts::PotCreate {
            creator: alice.pubkey(),
            mint: e.mint,
            pot: p,
            vault,
            token_program: token::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        &[],
    );
    e.send(ix, &[&alice]).map(|_| (p, vault))
}

fn pot_contribute(e: &mut Env, who: &Keypair, p: Pubkey, vault: Pubkey, amount: u64, rem: &[Pubkey]) -> Result<(), String> {
    let ix = mk(
        kin::instruction::PotContribute { amount },
        kin::accounts::PotContribute {
            contributor: who.pubkey(),
            mint: e.mint,
            pot: p,
            vault,
            contributor_ata: ata(&who.pubkey(), &e.mint),
            token_program: token::ID,
        },
        rem,
    );
    e.send(ix, &[who])
}

fn pot_close(e: &mut Env, who: &Keypair, p: Pubkey, vault: Pubkey, rem: &[Pubkey]) -> Result<(), String> {
    let ix = mk(
        kin::instruction::PotClose {},
        kin::accounts::PotClose {
            closer: who.pubkey(),
            creator: e.alice.pubkey(),
            mint: e.mint,
            pot: p,
            vault,
            token_program: token::ID,
        },
        rem,
    );
    e.send(ix, &[who])
}

#[test]
fn pot_terms_rejected() {
    let mut e = setup_funded();
    let (b, c) = (e.bob.pubkey(), e.carol.pubkey());
    expect_err(pot_create(&mut e, 1, 0, vec![b], vec![10_000]), "greater than zero");
    expect_err(pot_create(&mut e, 1, ONE, vec![b, c], vec![5_000, 4_000]), "Invalid split"); // sum != 10000
    expect_err(pot_create(&mut e, 1, ONE, vec![b], vec![5_000, 5_000]), "Invalid split"); // len mismatch
    expect_err(pot_create(&mut e, 1, ONE, vec![], vec![]), "Invalid split");
    expect_err(pot_create(&mut e, 1, ONE, vec![b, c], vec![10_000, 0]), "Invalid split");
    expect_err(pot_create(&mut e, 1, ONE, vec![Pubkey::default()], vec![10_000]), "Invalid split");
    let six = vec![b; 6];
    expect_err(pot_create(&mut e, 1, ONE, six, vec![1_000, 1_000, 1_000, 1_000, 1_000, 5_000]), "Invalid split");
}

#[test]
fn pot_payout_and_close() {
    let mut e = setup_funded();
    let (alice, bob, carol, dave) =
        (e.alice.insecure_clone(), e.bob.insecure_clone(), e.carol.insecure_clone(), e.dave.insecure_clone());
    let (b_ata, c_ata) = (ata(&bob.pubkey(), &e.mint), ata(&carol.pubkey(), &e.mint));
    let (p, vault) = pot_create(&mut e, 1, 10 * ONE, vec![bob.pubkey(), carol.pubkey()], vec![7_000, 3_000]).unwrap();

    expect_err(pot_contribute(&mut e, &dave, p, vault, 0, &[]), "greater than zero");
    // under target: no payout, no remaining accounts needed; anyone can contribute
    pot_contribute(&mut e, &dave, p, vault, 6 * ONE, &[]).unwrap();
    assert_eq!(e.bal(&vault), 6 * ONE);
    // crossing target without payout accounts
    expect_err(pot_contribute(&mut e, &alice, p, vault, 6 * ONE, &[]), "Wrong accounts");
    // swapped beneficiary ATAs
    expect_err(pot_contribute(&mut e, &alice, p, vault, 6 * ONE, &[c_ata, b_ata]), "Wrong recipient");
    // non-beneficiary ATA
    let d_ata = ata(&dave.pubkey(), &e.mint);
    expect_err(pot_contribute(&mut e, &alice, p, vault, 6 * ONE, &[b_ata, d_ata]), "Wrong recipient");
    assert_eq!(e.bal(&vault), 6 * ONE); // all failed atomically

    pot_contribute(&mut e, &alice, p, vault, 6 * ONE, &[b_ata, c_ata]).unwrap();
    assert_eq!((e.ub(&bob), e.ub(&carol)), (107 * ONE, 103 * ONE));
    assert_eq!(e.bal(&vault), 2 * ONE); // excess carries over

    // multiple of target in one go: 2 + 20 = 22 -> pays 20
    pot_contribute(&mut e, &dave, p, vault, 20 * ONE, &[b_ata, c_ata]).unwrap();
    assert_eq!((e.ub(&bob), e.ub(&carol)), (121 * ONE, 109 * ONE));
    assert_eq!(e.bal(&vault), 2 * ONE);

    // close: stranger refused, wrong ATAs refused, beneficiary ok
    expect_err(pot_close(&mut e, &dave, p, vault, &[b_ata, c_ata]), "Not allowed");
    expect_err(pot_close(&mut e, &bob, p, vault, &[c_ata, b_ata]), "Wrong recipient");
    let before = e.svm.get_account(&alice.pubkey()).unwrap().lamports;
    pot_close(&mut e, &bob, p, vault, &[b_ata, c_ata]).unwrap();
    assert_eq!((e.ub(&bob), e.ub(&carol)), (121 * ONE + 1_400_000, 109 * ONE + 600_000));
    assert!(!e.exists(&p) && !e.exists(&vault));
    assert!(e.svm.get_account(&alice.pubkey()).unwrap().lamports > before); // rent to creator
    // double close impossible
    assert!(pot_close(&mut e, &bob, p, vault, &[b_ata, c_ata]).is_err());
}

#[test]
fn pot_creator_can_close_empty() {
    let mut e = setup_funded();
    let alice = e.alice.insecure_clone();
    let b_ata = ata(&e.bob.pubkey(), &e.mint);
    let bp = e.bob.pubkey();
    let (p, vault) = pot_create(&mut e, 2, ONE, vec![bp], vec![10_000]).unwrap();
    pot_close(&mut e, &alice, p, vault, &[b_ata]).unwrap();
    assert!(!e.exists(&p));
}

